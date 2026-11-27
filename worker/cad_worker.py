#!/opt/cad-env/bin/python
"""build123d CAD worker.

The long lived process imports build123d once.  Each request is executed in a
new process so that resource limits and a timeout can be applied independently.
"""

from __future__ import annotations

import ast
import builtins
import json
import math
import os
import re
import resource
import select
import shutil
import signal
import socket
import struct
import tempfile
import time
import traceback
from pathlib import Path
from typing import Any

import build123d
from build123d import *  # noqa: F401,F403 - the script contract exposes build123d.__all__


SOCKET_PATH = os.environ.get("CAD_WORKER_SOCKET", "/run/cad-worker/cad.sock")
OUTPUT_DIR = Path(os.environ.get("CAD_WORKER_OUTPUT", "/run/cad-worker/out"))
MAX_SOURCE = 20_000
MAX_NODES = 20_000
REQUEST_TIMEOUT = 30.0
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,100}$")
ASSIGNMENT_RE = re.compile(
    r"(?m)^([A-Za-z_]\w*)[ \t]*=[ \t]*"
    r"([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)[ \t]*(?:#.*)?$"
)

FORBIDDEN_NAMES = {
    "eval", "exec", "compile", "open", "__import__", "globals", "locals", "vars",
    "getattr", "setattr", "delattr", "input", "breakpoint", "memoryview", "type",
    "object", "super", "classmethod", "staticmethod", "property",
}
SAFE_BUILTINS = {
    name: getattr(builtins, name)
    for name in (
        "abs", "all", "any", "bool", "dict", "divmod", "enumerate", "filter", "float",
        "format", "int", "len", "list", "map", "max", "min", "pow", "print", "range",
        "repr", "reversed", "round", "set", "slice", "sorted", "str", "sum", "tuple",
        "zip", "isinstance",
    )
}


class SandboxError(Exception):
    pass


def _safe_import(name: str, globals_: Any = None, locals_: Any = None, fromlist: Any = (), level: int = 0):
    if level or name != "math":
        raise SandboxError(f"沙箱拒绝导入模块：{name}")
    return math


def check_ast(source: str) -> None:
    if len(source) > MAX_SOURCE:
        raise SandboxError("沙箱拒绝源码长度超过 20000 字符")
    try:
        tree = ast.parse(source, mode="exec")
    except SyntaxError as exc:
        raise SyntaxError(f"Python 语法错误：{exc.msg}（第 {exc.lineno} 行）") from exc
    nodes = list(ast.walk(tree))
    if len(nodes) > MAX_NODES:
        raise SandboxError("沙箱拒绝 AST 节点数超过 20000")
    for node in nodes:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            if isinstance(node, ast.Import) and all(alias.name == "math" for alias in node.names):
                continue
            if isinstance(node, ast.ImportFrom) and node.module == "math" and node.level == 0:
                continue
            raise SandboxError("沙箱拒绝导入非 math 模块")
        if isinstance(node, ast.Name) and node.id.startswith(("import_", "export_")):
            raise SandboxError(f"沙箱拒绝文件读写函数：{node.id}")
        if isinstance(node, ast.Name) and node.id in FORBIDDEN_NAMES:
            raise SandboxError(f"沙箱拒绝使用危险名称：{node.id}")
        if isinstance(node, ast.Attribute) and node.attr.startswith(("import_", "export_")):
            raise SandboxError(f"沙箱拒绝文件读写方法：{node.attr}")
        if isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise SandboxError(f"沙箱拒绝访问双下划线属性：{node.attr}")
        if isinstance(node, ast.ClassDef):
            raise SandboxError("沙箱拒绝 class 定义")
        if isinstance(node, ast.Lambda):
            for default in [*node.args.defaults, *node.args.kw_defaults]:
                if default is not None and isinstance(default, ast.Call):
                    raise SandboxError("沙箱拒绝 lambda 默认参数调用")
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.decorator_list:
            raise SandboxError("沙箱拒绝装饰器")
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and len(node.value) > 80:
            lowered = node.value.lower()
            if "import" in lowered or "open(" in lowered or "__" in lowered:
                raise SandboxError("沙箱拒绝可疑字符串常量")


def prepare_script(source: str, values: dict[str, Any]) -> tuple[str, dict[str, float]]:
    """Remove top-level numeric defaults and return the effective globals."""
    defaults: dict[str, float] = {}
    for match in ASSIGNMENT_RE.finditer(source):
        defaults[match.group(1)] = float(match.group(2))
    for key, value in values.items():
        if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z_]\w*", key):
            raise SandboxError(f"参数名无效：{key}")
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise SandboxError(f"参数值无效：{key}")
        defaults[key] = float(value)
    stripped = ASSIGNMENT_RE.sub("", source)
    return stripped, defaults


def _set_limits() -> None:
    limits = (
        (resource.RLIMIT_CPU, 25, 25),
        (resource.RLIMIT_AS, 3 * 1024**3, 3 * 1024**3),
        (resource.RLIMIT_FSIZE, 120 * 1024**2, 120 * 1024**2),
        (resource.RLIMIT_NOFILE, 128, 128),
        # 该用户在共享主机上可能已有超过 64 个进程，Linux 按用户计数会
        # 让 OpenCascade 导出器连线程都无法创建。systemd unit 仍限制服务，
        # 这里仅在可安全设置时尝试该上限。
        (resource.RLIMIT_NPROC, 64, 64),
    )
    for kind, soft, hard in limits:
        if kind == resource.RLIMIT_NPROC:
            try:
                # RLIMIT_NPROC is per UID. Avoid making an already busy shared
                # development account unable to create OpenCascade threads.
                if sum(1 for entry in os.listdir("/proc") if entry.isdigit()) > 64:
                    continue
            except OSError:
                pass
        try:
            resource.setrlimit(kind, (soft, hard))
        except (ValueError, OSError):
            pass


def _binary_stl_metrics(data: bytes) -> tuple[tuple[float, float, float], int, float]:
    if len(data) < 84:
        raise ValueError("STL 文件过短")
    count = struct.unpack_from("<I", data, 80)[0]
    if len(data) != 84 + count * 50:
        raise ValueError("STL 文件长度与三角面数不一致")
    if count == 0:
        raise ValueError("STL 没有三角面")
    mins = [float("inf")] * 3
    maxs = [float("-inf")] * 3
    signed_volume = 0.0
    for i in range(count):
        off = 84 + i * 50 + 12
        p1 = struct.unpack_from("<3f", data, off)
        p2 = struct.unpack_from("<3f", data, off + 12)
        p3 = struct.unpack_from("<3f", data, off + 24)
        for point in (p1, p2, p3):
            for axis in range(3):
                mins[axis] = min(mins[axis], point[axis])
                maxs[axis] = max(maxs[axis], point[axis])
        signed_volume += (
            p1[0] * (p2[1] * p3[2] - p2[2] * p3[1])
            - p1[1] * (p2[0] * p3[2] - p2[2] * p3[0])
            + p1[2] * (p2[0] * p3[1] - p2[1] * p3[0])
        ) / 6.0
    size = tuple(maxs[i] - mins[i] for i in range(3))
    return size, count, abs(signed_volume) / 1000.0


def _child_main(source: str, values: dict[str, Any], stl_path: str, step_path: str | None, pipe: int) -> None:
    try:
        os.setsid()
        _set_limits()
        work_dir = tempfile.mkdtemp(prefix="cad-task-")
        os.chdir(work_dir)
        script, defaults = prepare_script(source, values)
        namespace = {
            name: getattr(build123d, name)
            for name in build123d.__all__
            # import_*/export_* 会读写任意路径，绝不注入给脚本
            if not name.startswith(("import_", "export_"))
        }
        namespace.update(defaults)
        namespace["__builtins__"] = {**SAFE_BUILTINS, "__import__": _safe_import}
        exec(compile(script, "<cad-script>", "exec"), namespace, namespace)
        part = namespace.get("part")
        if not isinstance(part, (build123d.Solid, build123d.Compound)):
            raise ValueError("脚本必须将 build123d Solid 或 Compound 赋给 part")
        build123d.export_stl(part, stl_path, tolerance=0.05, angular_tolerance=0.2)
        if step_path:
            build123d.export_step(part, step_path)
        with open(stl_path, "rb") as handle:
            size, triangles, volume = _binary_stl_metrics(handle.read())
        payload = {"ok": True, "size": size, "triangles": triangles, "volumeCm3": volume}
    except SyntaxError as exc:
        payload = {"ok": False, "kind": "syntax", "error": f"Python 语法错误：{exc}"}
    except SandboxError as exc:
        payload = {"ok": False, "kind": "sandbox", "error": str(exc)}
    except Exception as exc:  # worker must turn task failures into a response
        detail = "".join(traceback.format_exception_only(type(exc), exc)).strip()
        payload = {"ok": False, "kind": "geometry" if "export" in detail.lower() else "runtime", "error": detail[:1000]}
    try:
        os.write(pipe, json.dumps(payload, ensure_ascii=False).encode("utf-8"))
    finally:
        os.close(pipe)


def execute(source: str, values: dict[str, Any], task_id: str, want_step: bool) -> dict[str, Any]:
    check_ast(source)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    stl_path = OUTPUT_DIR / f"{task_id}.stl"
    step_path = OUTPUT_DIR / f"{task_id}.step" if want_step else None
    read_fd, write_fd = os.pipe()
    started = time.monotonic()
    pid = os.fork()
    if pid == 0:
        os.close(read_fd)
        _child_main(source, values, str(stl_path), str(step_path) if step_path else None, write_fd)
        os._exit(0)
    os.close(write_fd)
    chunks: list[bytes] = []
    timed_out = False
    child_reaped = False
    while True:
        remaining = REQUEST_TIMEOUT - (time.monotonic() - started)
        if remaining <= 0:
            timed_out = True
            break
        ready, _, _ = select.select([read_fd], [], [], min(remaining, 0.2))
        if ready:
            piece = os.read(read_fd, 65536)
            if piece:
                chunks.append(piece)
            else:
                break
        result_pid, _ = os.waitpid(pid, os.WNOHANG)
        if result_pid:
            child_reaped = True
            if not ready:
                piece = os.read(read_fd, 65536)
                if piece:
                    chunks.append(piece)
            break
    os.close(read_fd)
    elapsed_ms = round((time.monotonic() - started) * 1000)
    if timed_out:
        try:
            os.killpg(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        if not child_reaped:
            os.waitpid(pid, 0)
        return {"ok": False, "error": "脚本执行超过 30 秒，已终止", "kind": "timeout", "execMs": elapsed_ms}
    if not child_reaped:
        os.waitpid(pid, 0)
    try:
        result = json.loads(b"".join(chunks).decode("utf-8"))
    except Exception:
        if elapsed_ms >= 24_000:
            return {"ok": False, "error": "脚本执行超时，已终止", "kind": "timeout", "execMs": elapsed_ms}
        return {"ok": False, "error": "worker 子进程未返回有效结果", "kind": "runtime"}
    result["execMs"] = elapsed_ms
    if result.get("ok"):
        result.update({"id": task_id, "stlPath": str(stl_path), "stepPath": str(step_path) if step_path else None})
    else:
        stl_path.unlink(missing_ok=True)
        if step_path:
            step_path.unlink(missing_ok=True)
    return result


def handle_request(raw: bytes) -> dict[str, Any]:
    try:
        request = json.loads(raw)
        if not isinstance(request, dict):
            raise ValueError("请求必须是 JSON 对象")
        task_id = request.get("id")
        source = request.get("script")
        values = request.get("values", {})
        if not isinstance(task_id, str) or not ID_RE.fullmatch(task_id):
            raise ValueError("id 无效")
        if not isinstance(source, str):
            raise ValueError("script 必须是字符串")
        if not isinstance(values, dict):
            raise ValueError("values 必须是对象")
        result = execute(source, values, task_id, bool(request.get("wantStep")))
        result.setdefault("id", task_id)
        return result
    except SandboxError as exc:
        return {"id": request.get("id") if isinstance(locals().get("request"), dict) else None, "ok": False, "error": str(exc), "kind": "sandbox"}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "kind": "runtime"}


def serve() -> None:
    socket_path = Path(SOCKET_PATH)
    socket_path.parent.mkdir(parents=True, exist_ok=True)
    socket_path.unlink(missing_ok=True)
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as server:
        server.bind(str(socket_path))
        os.chmod(socket_path, 0o660)
        server.listen(16)
        while True:
            conn, _ = server.accept()
            conn.settimeout(120)
            with conn:
                buffer = b""
                while True:
                    chunk = conn.recv(65536)
                    if not chunk:
                        break
                    buffer += chunk
                    while b"\n" in buffer:
                        line, buffer = buffer.split(b"\n", 1)
                        if line.strip():
                            conn.sendall(json.dumps(handle_request(line), ensure_ascii=False).encode("utf-8") + b"\n")


if __name__ == "__main__":
    serve()
