import net from "node:net";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { CadError, shiftStlZ, stlMinZ } from "./cadRender.ts";

const SOCKET_PATH = "/run/cad-worker/cad.sock";
const REQUEST_TIMEOUT_MS = 35_000;

export type EngineResult = {
  stl: Buffer;
  size: [number, number, number];
  triangles: number;
  volumeCm3: number | null;
  step?: Buffer;
  execMs: number;
  warnings: string[];
};

type WorkerResponse = {
  id?: string;
  ok?: boolean;
  stlPath?: string;
  stepPath?: string | null;
  size?: [number, number, number];
  triangles?: number;
  volumeCm3?: number | null;
  execMs?: number;
  error?: string;
  kind?: string;
  warnings?: string[];
};

function unavailable(): CadError {
  return new CadError("生成服务暂时不可用。", 503, "engine");
}

function requestWorker(payload: Record<string, unknown>): Promise<WorkerResponse> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let data = "";
    const socket = net.createConnection(SOCKET_PATH);
    const finish = (error?: Error, response?: WorkerResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(response!);
    };
    const timer = setTimeout(() => finish(unavailable()), REQUEST_TIMEOUT_MS);
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(JSON.stringify(payload) + "\n"));
    socket.on("data", (chunk: string) => {
      data += chunk;
      const lineEnd = data.indexOf("\n");
      if (lineEnd < 0) return;
      const line = data.slice(0, lineEnd);
      try {
        const parsed = JSON.parse(line) as WorkerResponse;
        finish(undefined, parsed);
      } catch {
        finish(unavailable());
      }
    });
    socket.on("error", () => finish(unavailable()));
    socket.on("close", () => {
      if (!settled) finish(unavailable());
    });
  });
}

/** 与 worker 保持同一组基础静态限制，在请求离开 Next.js 进程前先拒绝明显逃逸。 */
export function assertSafeBuild123dSource(source: string): void {
  if (source.length > 20_000 || source.includes("\0")) {
    throw new CadError("Python 源码超过 20000 字符或包含空字节。", 422, "sandbox");
  }
  if (/^\s*(?:from\s+|import\s+)(?!math\b)/m.test(source)
    || /\b(?:eval|exec|compile|open|__import__|globals|locals|vars|getattr|setattr|delattr|input|breakpoint|memoryview|type|object|super|classmethod|staticmethod|property)\b/.test(source)
    || /(?:^|\.)__\w/.test(source)
    || /^\s*class\s+/m.test(source)
    || /\blambda\b[^:]*=[^,:]+\(/.test(source)) {
    throw new CadError("Python 沙箱拒绝了不安全语法。", 422, "sandbox");
  }
  for (const match of source.matchAll(/(['"])(?:\\.|(?!\1)[\s\S])*\1/g)) {
    const value = match[0];
    if (value.length > 80 && /import|open\(|__/.test(value)) {
      throw new CadError("Python 沙箱拒绝了可疑字符串。", 422, "sandbox");
    }
  }
}

export async function renderBuild123d(
  script: string,
  values: Record<string, number>,
  wantStep = false,
): Promise<EngineResult> {
  assertSafeBuild123dSource(script);
  for (const [key, value] of Object.entries(values)) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(key) || !Number.isFinite(value)) {
      throw new CadError("参数名或参数值无效。", 400, "values");
    }
  }
  let response: WorkerResponse;
  try {
    response = await requestWorker({ id: crypto.randomUUID(), script, values, wantStep });
  } catch (error) {
    if (error instanceof CadError) throw error;
    throw unavailable();
  }
  if (!response.ok || typeof response.stlPath !== "string") {
    const kind = response.kind === "timeout" ? "timeout" : response.kind === "sandbox" ? "sandbox" : "render";
    const message = kind === "timeout" ? "生成服务执行超时。" : kind === "sandbox" ? (response.error ?? "Python 沙箱拒绝了脚本。") : (response.error ?? "生成服务渲染失败。");
    throw new CadError(message, kind === "timeout" ? 504 : 422, kind);
  }
  try {
    let stl: Buffer<ArrayBufferLike> = Buffer.from(await fs.readFile(response.stlPath));
    const minZ = stlMinZ(stl);
    if (minZ !== null && Math.abs(minZ) > 0.01) stl = Buffer.from(shiftStlZ(stl, -minZ));
    const step = wantStep && response.stepPath ? await fs.readFile(response.stepPath) : undefined;
    if (!Array.isArray(response.size) || response.size.length !== 3
      || !response.size.every((value) => Number.isFinite(value))
      || !Number.isFinite(response.triangles) || !Number.isFinite(response.execMs)) {
      throw unavailable();
    }
    const size = response.size as [number, number, number];
    const triangles = response.triangles as number;
    const execMs = response.execMs as number;
    return {
      stl,
      size,
      triangles,
      volumeCm3: response.volumeCm3 ?? null,
      warnings: response.warnings ?? [],
      step,
      execMs,
    };
  } catch (error) {
    if (error instanceof CadError) throw error;
    throw new CadError("生成服务输出文件不可读。", 503, "engine");
  }
}
