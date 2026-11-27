import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { checkStl, parseStl } from "./stl.ts";
import type { CadResult, CadValues } from "./cadTypes.ts";

const RENDER_TIMEOUT_MS = 25_000;
const MAX_STL_BYTES = 80 * 1024 * 1024;
const MAX_FACETS = 64;
const FORBIDDEN_SOURCE = /import\(|surface\(|include ?<|use ?<|dxf_|import_stl/i;
const FORBIDDEN_CODE = /\b(?:(?:import(?:_dxf|_off|_stl)?|surface)\s*\(|(?:include|use)\s*<)/i;
export const CAD_KEY = /^[a-z_][a-z0-9_]*$/i;
export const SCAD_NUMBER = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?`;

export class CadError extends Error {
  readonly status: number;
  readonly code: string;
  readonly raw?: string;

  constructor(message: string, status: number, code: string, raw?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.raw = raw;
  }
}

/** 去除注释并用占位符保留字符串位置，避免把字符串内容当作代码。 */
export function scadCode(source: string): string {
  return source.replace(/"(?:[^"\\]|\\[\s\S])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (token) =>
    token.startsWith('"') ? '""' : " ",
  );
}

export function assertSafeCadSource(source: string): void {
  if (source.length > 20_000 || source.includes("\0")) {
    throw new CadError("OpenSCAD 源码超过 20000 字符或包含空字节。", 422, "sandbox");
  }
  const code = scadCode(source);
  if (FORBIDDEN_SOURCE.test(source) || FORBIDDEN_CODE.test(code)) {
    throw new CadError("OpenSCAD 沙箱拒绝了外部文件访问指令。", 422, "sandbox");
  }

  // 模块和函数形参可以被位置参数覆盖，无法验证实际细分值。
  for (const definition of code.matchAll(/\b(?:module|function)\s*(?:[\w$]+\s*)?\(/g)) {
    const start = definition.index! + definition[0].length;
    let end = start;
    let depth = 1;
    while (depth && end < code.length) {
      const char = code[end++];
      if (char === "(") depth += 1;
      if (char === ")") depth -= 1;
    }
    if (/(?<![\w$])\$(fn|fa|fs)\b/i.test(code.slice(start, end))) {
      throw new CadError("OpenSCAD 沙箱拒绝将曲面细分设置声明为形参。", 422, "sandbox");
    }
  }
  const literal = new RegExp("^\\s*(" + SCAD_NUMBER + ")\\s*(?=[,;)])", "i");
  for (const match of code.matchAll(/(?<![\w$])\$(fn|fa|fs)\s*=(?!=)/gi)) {
    const field = match[1].toLowerCase();
    const number = Number(literal.exec(code.slice(match.index! + match[0].length))?.[1]);
    // $fn 为零时，360 / $fa 为圆周细分数提供上限。拒绝依赖运行时的分辨率设置。
    if (!Number.isFinite(number)
      || (field === "fn" && Math.abs(number) > MAX_FACETS)
      || (field === "fa" && number < 360 / MAX_FACETS)
      || (field === "fs" && number <= 0)) {
      throw new CadError("OpenSCAD 沙箱拒绝了过高或无法静态验证的曲面细分设置。", 422, "sandbox");
    }
  }
}

type CadRender = Pick<CadResult, "size" | "triangles" | "volume" | "watertight" | "warnings" | "renderMs"> & { stl: Buffer };

function runOpenScad(workDir: string, args: string[]): Promise<{ renderMs: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const child = spawn("/usr/bin/openscad", args, {
      cwd: workDir,
      env: { LANG: "C.UTF-8", HOME: workDir, XDG_CONFIG_HOME: workDir, NODE_ENV: "production" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    let timedOut = false;
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-800);
    });
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, RENDER_TIMEOUT_MS);
    child.once("error", (err) => {
      clearTimeout(timeout);
      reject(new CadError("无法启动 OpenSCAD：" + err.message, 500, "render"));
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      const renderMs = Math.round(performance.now() - start);
      const detail = stderr.trim() ? "\n" + stderr.trim() : "";
      if (timedOut) reject(new CadError("OpenSCAD 渲染超时（25 秒）。" + detail, 504, "timeout"));
      else if (code !== 0) reject(new CadError("OpenSCAD 渲染失败。" + detail, 422, "render"));
      else resolve({ renderMs, stderr: detail });
    });
  });
}

/** 读二进制 STL 的最低 z（OpenSCAD 用 --export-format=binstl，输出必为二进制）。 */
export function stlMinZ(stl: Buffer): number | null {
  if (stl.length < 84) return null;
  const count = stl.readUInt32LE(80);
  if (stl.length !== 84 + count * 50) return null;
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < count; i += 1) {
    const base = 84 + i * 50;
    for (let v = 0; v < 3; v += 1) {
      const z = stl.readFloatLE(base + 12 + v * 12 + 8);
      if (z < min) min = z;
    }
  }
  return Number.isFinite(min) ? min : null;
}

/** 整体沿 z 平移二进制 STL。 */
export function shiftStlZ(stl: Buffer, dz: number): Buffer {
  const out = Buffer.from(stl);
  const count = out.readUInt32LE(80);
  for (let i = 0; i < count; i += 1) {
    const base = 84 + i * 50;
    for (let v = 0; v < 3; v += 1) {
      const off = base + 12 + v * 12 + 8;
      out.writeFloatLE(out.readFloatLE(off) + dz, off);
    }
  }
  return out;
}

export async function renderCadSource(source: string, values: CadValues = {}): Promise<CadRender> {
  assertSafeCadSource(source);
  const args = ["--export-format=binstl", "-o", "model.stl"];
  for (const [key, value] of Object.entries(values)) {
    if (!CAD_KEY.test(key) || !Number.isFinite(value)) {
      throw new CadError("OpenSCAD 参数名或数值无效。", 400, "values");
    }
    args.push("-D", key + "=" + value);
  }
  args.push("model.scad");

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "cad-openscad-"));
  try {
    await fs.writeFile(path.join(workDir, "model.scad"), source);
    const { renderMs, stderr } = await runOpenScad(workDir, args);
    const output = path.join(workDir, "model.stl");
    const stats = await fs.stat(output).catch(() => null);
    if (!stats || stats.size === 0) {
      throw new CadError("OpenSCAD 没有输出 STL。" + stderr, 422, "render");
    }
    if (stats.size > MAX_STL_BYTES) throw new CadError("输出的 STL 超过 80 MB。", 422, "stl_size");
    let stl = await fs.readFile(output);
    let report;
    try {
      report = checkStl(parseStl(stl));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new CadError("OpenSCAD 输出的 STL 无法读取：" + message + stderr, 422, "render");
    }
    // 落床修正：模型可能整体在 z 负半轴或悬空，切片会打在床下/空中。
    const bedWarnings: string[] = [];
    const minZ = stlMinZ(stl);
    if (minZ !== null && Math.abs(minZ) > 0.01) {
      stl = shiftStlZ(stl, -minZ) as typeof stl;
      report = checkStl(parseStl(stl));
      bedWarnings.push(
        minZ < 0
          ? `零件原本低于热床 ${Math.abs(minZ).toFixed(2)} mm，已自动抬到 z=0。`
          : `零件原本悬空 ${minZ.toFixed(2)} mm，已自动落到热床。`,
      );
    }
    const { size, triangles, volume } = report;
    if (size.some((axis) => axis > 270)) {
      throw new CadError("零件包围盒有一轴超过 270 mm：" + size.map((n) => n.toFixed(2)).join(" × ") + " mm。", 422, "bounds");
    }
    const warnings: string[] = [...bedWarnings];
    if (triangles > 400_000) warnings.push("模型超过 40 万个三角面，预览和切片可能较慢。");
    if (volume === null) warnings.push("模型网格不水密，切片时请检查层预览。");
    return { stl, renderMs, size, triangles, volume, watertight: volume !== null, warnings };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
