import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { aiConfig } from "./aiHints.ts";
import { assertSafeCadSource, CadError, CAD_KEY, renderCadSource, scadCode, SCAD_NUMBER } from "./cadRender.ts";
import { assertSafeBuild123dSource, renderBuild123d } from "./cadEngine.ts";
import type { CadDimensionCheck, CadMessage, CadParameter, CadResult, CadValues } from "./cadTypes.ts";
import { DATA_DIR } from "./store.ts";

export const CAD_DIR = path.join(DATA_DIR, "cad");
const MAX_RENDERS = 5;
const CAD_ID = /^cad_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const pending = ((globalThis as { __cadRenders?: Map<string, Promise<unknown>> }).__cadRenders ??= new Map());

export type CadModelInput = Pick<CadResult, "title" | "summary" | "params"> & {
  scad?: string;
  script?: string;
  engine?: "b3d" | "scad";
  features?: CadFeature[];
};
type ParsedCadModel = Omit<CadModelInput, "scad" | "engine"> & {
  scad: string;
  engine: "b3d" | "scad";
};
type RenderRecord = { id: string; at: string; values: CadValues; renderMs: number };
type CadMeta = Omit<CadResult, "stlUrl" | "renderId" | "scad" | "script" | "engine" | "features"> & {
  scad?: string;
  script?: string;
  engine?: "b3d" | "scad";
  features?: CadFeature[];
  renders: RenderRecord[];
};
export type CadFeature = { label: string; valueMm: number; axis: "X" | "Y" | "Z" };

export const CAD_PROMPT = String.raw`你是机械零件建模工程师。根据用户的中文尺寸描述生成可直接由 build123d 0.13 执行的参数化 Python。只返回以下结构的合法 JSON，不要 Markdown 围栏、解释文字或 JSON 以外的内容。
{"title":"零件标题","summary":"一句话说明用途","params":[{"key":"bar_w","label":"宽度","value":40,"min":5,"max":200,"step":1,"unit":"mm"},{"key":"bar_d","label":"深度","value":20,"min":5,"max":200,"step":1,"unit":"mm"},{"key":"bar_h","label":"高度","value":10,"min":1,"max":200,"step":1,"unit":"mm"}],"features":[{"label":"宽度","valueMm":40,"axis":"X"},{"label":"深度","valueMm":20,"axis":"Y"},{"label":"高度","valueMm":10,"axis":"Z"}],"script":"bar_w = 40\nbar_d = 20\nbar_h = 10\npart = Box(bar_w, bar_d, bar_h, align=(Align.CENTER, Align.CENTER, Align.MIN))"}

要求：
- 目标引擎是 build123d 0.13。script 必须是纯 Python 源码，最终实体必须赋给全局变量 part。worker 已注入 build123d 的公开名字（包括 Box、Cylinder、Sphere、Cone、Torus、Pos、Rot、fillet、chamfer、Axis、Plane、Align、Mode、Sketch、Rectangle、Circle、Polygon、extrude、revolve、loft、sweep、make_face 等），不需要也不要写 import；仅允许 import math。不要自己调用任何导出函数（export_* 已被沙箱禁用），worker 负责导出 STL/STEP。
- 按最终打印姿态建模，Z 轴朝上，零件站在自己最大的平面上，底面 z=0。避免依赖运行时文件、网络、环境变量、子进程或动态执行。
- 向下的斜面与水平夹角达到 45° 或更大才免支撑。设计悬垂时遵守这一角度，必要时调整几何形状。
- FDM 立壁厚度至少 0.8 mm，承力壁厚度至少 2 mm。孔直径至少 1 mm，并且能沿 Z 轴竖直打印时就采用竖直方向。
- 滑动配合的单边间隙至少 0.2 mm。间隙不超过 0.76 mm 时会粘死，必须增大间隙或明确采用其他配合。
- 外露竖直边默认倒圆角，但圆角半径不得超过相邻最薄壁厚的 1/3：壁厚 3~5 mm 用 0.8~1.2 mm，壁厚 <3 mm 不要圆角，厚实件才用 2 mm。只有用户明确要求尖角时才保留尖角。
- 布尔运算（相减、相交）切出的边不要直接 fillet，容易抛 ChFi3d_Builder 错误；要圆角就只选原始实体的外轮廓竖边（如 part.edges().filter_by(Axis.Z) 里长度足够、且不在孔口的那几条）。
- 圆角失败必须自己降级：把半径改小或整段去掉 fillet，绝不能让整次生成因圆角失败。
- 用户说“洞穿”“穿过”或“卡进去”时，必须用布尔减法（-）挖出真正贯穿的通道，通道两端都要开口，不能只做表面凹槽或盲孔。
- 悬臂长度超过 40 mm 时，增加加强筋或加厚结构，并在 features 中记录相关尺寸。
- 所有可测尺寸都放在 script 开头逐行作顶层数值赋值，例如 bar_w = 40。后续建模只引用这些变量，不要重复写尺寸字面量。每个可调尺寸都必须有对应 params 项，key 只使用英文字母、数字和下划线且以字母或下划线开头，不能重复。参数默认值必须与 script 顶部赋值和 params.value 完全一致，value、min、max、step 都是有限数字，且 min ≤ value ≤ max、step > 0，单位只能是 mm 或 个。
- 参数应按毫米建模，尊重用户给出的尺寸和孔径。除用户明确要求外，零件包围盒任何轴不得超过 260 mm，避免生成无关实体。
- 先根据用户要求列出 features 特征表，再编写 script。features 必须是数组，每项包含 label、valueMm、axis，valueMm 为数字，axis 使用 X、Y 或 Z。完成 script 后逐条自检特征尺寸、方向、壁厚、间隙、圆角、洞穿状态和打印姿态，并确保 features 与实际几何一致。
- 遵守服务端安全检查：不要定义 class 或 lambda，不要使用装饰器、反射、动态执行、文件访问、网络访问、异常逃逸或任何双下划线属性。不要调用 eval、exec、compile、open、getattr 等名字。
- 只输出 JSON。script 字段必须是纯 Python 文本，不要包含 Markdown 代码块标记。`;

function isObject(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw);
}

function isNumber(raw: unknown): raw is number {
  return typeof raw === "number" && Number.isFinite(raw);
}

export function parseModel(raw: unknown): ParsedCadModel {
  if (!isObject(raw)) throw new Error("响应必须是 JSON 对象。");
  const { title, summary, params } = raw;
  // 以"哪个源码字段真有内容"作为判据：AI 常带一个空的 scad:""，
  // 旧模型只有 scad，新模型只有 script。
  const scriptText = typeof raw.script === "string" ? raw.script.trim() : "";
  const scadText = typeof raw.scad === "string" ? raw.scad.trim() : "";
  const engine: "b3d" | "scad" = scriptText ? "b3d" : scadText ? "scad" : raw.engine === "scad" ? "scad" : "b3d";
  const source = engine === "b3d" ? scriptText : scadText;
  if (typeof source === "string") {
    if (engine === "b3d") assertSafeBuild123dSource(source);
    else assertSafeCadSource(source);
  }
  if (process.env.CAD_DEBUG_RAW) {
    try {
      require("node:fs").writeFileSync("/tmp/cad-ai-raw.txt", JSON.stringify(raw, null, 2));
    } catch { /* 调试日志失败不影响主流程 */ }
  }
  if (typeof title !== "string" || !title.trim() || typeof summary !== "string" || !summary.trim()
    || typeof source !== "string" || !source.trim() || !Array.isArray(params) || !params.length) {
    throw new Error("必须提供 title、summary、script/scad 和非空的 params。");
  }
  const keys = new Set<string>();
  const parameters: CadParameter[] = params.map((item: unknown) => {
    if (!isObject(item)) throw new Error("params 中的每一项必须是对象。");
    const { key, label, value, min, max, step, unit } = item;
    if (typeof key !== "string" || !CAD_KEY.test(key) || keys.has(key)) throw new Error("参数 key 无效或重复。");
    const unitOk = unit === "mm" || unit === "个";
    const integerOk = unit === "个" ? Number.isInteger(value) && Number.isInteger(min) && Number.isInteger(max) : true;
    if (typeof label !== "string" || !label.trim() || !unitOk
      || !isNumber(value) || !isNumber(min) || !isNumber(max) || !isNumber(step)
      || min > value || value > max || step <= 0 || !integerOk) {
      throw new Error("参数 " + key + " 的名称、数值、范围、步长或单位无效。");
    }
    keys.add(key);
    return { key, label: label.trim(), value, min, max, step, unit: unit as CadParameter["unit"] };
  });
  const defaults = new Map<string, number>();
  const assignment = engine === "b3d"
    ? new RegExp("^([a-z_][a-z0-9_]*)\\s*=\\s*(" + SCAD_NUMBER + ")\\s*(?:#.*)?$", "im")
    : new RegExp("^\\s*([\\w$]+)\\s*=\\s*(" + SCAD_NUMBER + ")\\s*;", "i");
  let code = engine === "b3d" ? source : scadCode(source);
  for (let match = assignment.exec(code); match; match = assignment.exec(code)) {
    const [, key, number] = match;
    if (keys.has(key) && defaults.has(key)) throw new Error("参数 " + key + " 在源码顶部重复赋值。");
    defaults.set(key, Number(number));
    code = code.slice(match[0].length);
  }
  for (const param of parameters) {
    if (defaults.get(param.key) !== param.value) {
      throw new Error("参数 " + param.key + " 必须在源码顶部赋值为 " + param.value + "。");
    }
  }
  // 后面的同名顶层赋值会改变默认值。括号中的形参和块内的局部变量另有作用域。
  let depth = 0;
  for (const [token, key] of code.matchAll(/([a-z_$][\w$]*)\s*=(?!=)|[()[\]{}]/gi)) {
    if (key) {
      if (depth === 0 && keys.has(key)) throw new Error("参数 " + key + " 不能在源码后面重复赋值。");
    } else {
      depth += "([{".includes(token) ? 1 : -1;
    }
  }
  const features = Array.isArray(raw.features) ? raw.features.filter((feature): feature is CadFeature => isObject(feature)
    && typeof feature.label === "string" && isNumber(feature.valueMm)
    && (feature.axis === "X" || feature.axis === "Y" || feature.axis === "Z")) : undefined;
  return {
    title: title.trim(), summary: summary.trim(), params: parameters,
    engine, scad: engine === "scad" ? source : "", script: engine === "b3d" ? source : undefined, features,
  };
}

async function generateCadSource(prompt: string, feedback?: string): Promise<CadModelInput> {
  const config = aiConfig();
  if (!config) throw new CadError("请先在设置中启用 AI 并填写 API Key。", 503, "ai_config");

  const messages: { role: string; content: string }[] = [
    { role: "system", content: CAD_PROMPT },
    { role: "user", content: prompt },
  ];
  if (feedback) {
    messages.push({ role: "user", content: feedback });
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(config.baseUrl + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.apiKey },
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          max_tokens: 6000,
          response_format: { type: "json_object" },
          messages,
        }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new CadError("无法连接 AI 接口或请求超时。", 502, "ai_upstream");
    }
    if (!response.ok) throw new CadError("AI 接口返回 HTTP " + response.status + "。", 502, "ai_upstream");

    let content = "";
    try {
      const payload = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
      const raw = payload?.choices?.[0]?.message?.content;
      if (typeof raw !== "string") throw new Error("缺少 AI 消息文本。");
      content = raw;
      return parseModel(JSON.parse(content));
    } catch (err) {
      if (err instanceof CadError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      if (attempt === 1) {
        throw new CadError("AI 返回的零件 JSON 无法解析：" + message, 502, "ai_format", content.slice(0, 500));
      }
      messages.push(
        { role: "assistant", content },
        { role: "user", content: "上次输出解析失败：" + message + "。请修正并返回完整的 JSON 对象。" },
      );
    }
  }
  throw new Error("AI 生成流程未返回结果。");
}

function normalizeValues(params: CadParameter[], previous: CadValues, raw: unknown): CadValues {
  if (!isObject(raw)) throw new CadError("values 必须是包含数字的对象。", 400, "values");
  const known = new Set(params.map((param) => param.key));
  for (const [key, value] of Object.entries(raw)) {
    if (!known.has(key) || !isNumber(value)) {
      throw new CadError("未知参数或参数值不是有效数字：" + key, 400, "values");
    }
  }
  return Object.fromEntries(params.map(({ key, min, max, unit }) => {
    const value = Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] as number : previous[key];
    const clamped = Math.min(max, Math.max(min, value));
    // 计数类参数（孔数/行列数）必须是整数，否则 OpenSCAD 的 for 循环会出现半次
    return [key, unit === "个" ? Math.round(clamped) : clamped];
  }));
}

function dimensionChecksFor(
  features: CadResult["features"],
  size: [number, number, number],
): CadDimensionCheck[] {
  const axisIndex = { X: 0, Y: 1, Z: 2 } as const;
  const checks: CadDimensionCheck[] = [];
  for (const feature of features ?? []) {
    const index = axisIndex[feature.axis];
    if (index === undefined || !Number.isFinite(feature.valueMm)) continue;
    const measured = size[index];
    if (!Number.isFinite(measured) || measured <= 0) continue;
    const declared = feature.valueMm;
    const tolerance = Math.max(0.5, measured * 0.02);
    if (declared > measured + tolerance) {
      // 声明的尺寸比整体包围盒还大，几何上不可能，一定是模型或标注错了。
      checks.push({ label: feature.label, axis: feature.axis, declared, measured, ok: false, kind: "exceeds" });
    } else if (Math.abs(declared - measured) <= tolerance) {
      checks.push({ label: feature.label, axis: feature.axis, declared, measured, ok: true, kind: "overall" });
    } else {
      checks.push({ label: feature.label, axis: feature.axis, declared, measured, ok: true, kind: "fits" });
    }
  }
  return checks;
}

function resultOf(meta: CadMeta): CadResult {
  const { id, title, summary, prompt, params, scad, script, engine, features, values, createdAt, size, triangles, volume, watertight, warnings, renderMs, renders, messages } = meta;
  const checks = dimensionChecksFor(features, size);
  return {
    id, title, summary, prompt, params, scad: scad ?? "", script, engine: engine ?? (script ? "b3d" : "scad"), features, values, createdAt, size, triangles, volume, watertight, warnings, renderMs,
    renderId: renders[0].id,
    messages: messages ?? [],
    status: "model",
    stlUrl: "/api/cad/" + id + "/stl",
    dimensionChecks: checks,
    stepUrl: engine === "b3d" || script ? "/api/cad/" + id + "/step" : undefined,
  };
}

function renderRecord(values: CadValues, renderMs: number): RenderRecord {
  return { id: crypto.randomUUID(), at: new Date().toISOString(), values, renderMs };
}

/** 读取模型的对话上下文（供对话层拼 prompt）。 */
export function loadCadConversation(id: string) {
  const meta = readMeta(id);
  return {
    title: meta.title,
    prompt: meta.prompt,
    script: meta.script,
    params: meta.params,
    values: meta.values,
    messages: meta.messages ?? [],
    createdAt: meta.createdAt,
  };
}

/** 只更新对话历史，不动几何（AI 本轮只反问时用）。 */
export function saveCadConversation(id: string, messages: CadMessage[]): void {
  const meta = readMeta(id);
  const file = path.join(CAD_DIR, id, "meta.json");
  const staged = file + ".tmp";
  fs.writeFileSync(staged, JSON.stringify({ ...meta, messages }, null, 2));
  fs.renameSync(staged, file);
}

export async function createCadModel(prompt: string, model: CadModelInput, rawValues?: unknown, messages: CadMessage[] = []): Promise<CadResult> {
  const input = parseModel(model);
  const defaults = Object.fromEntries(input.params.map(({ key, value }) => [key, value]));
  const values = rawValues === undefined ? defaults : normalizeValues(input.params, defaults, rawValues);
  const id = "cad_" + crypto.randomUUID();
  let stl: Buffer;
  let normalized: Pick<CadMeta, "size" | "triangles" | "volume" | "watertight" | "warnings" | "renderMs">;
  let renderedStep: Buffer | undefined;
  if (input.engine === "b3d") {
    const result = await renderBuild123d(input.script!, values);
    stl = result.stl;
    renderedStep = result.step;
    normalized = { size: result.size, triangles: result.triangles, volume: result.volumeCm3, watertight: result.volumeCm3 !== null, warnings: [...result.warnings], renderMs: result.execMs };
  } else {
    const result = await renderCadSource(input.scad!, values);
    stl = result.stl;
    normalized = { size: result.size, triangles: result.triangles, volume: result.volume, watertight: result.watertight, warnings: result.warnings, renderMs: result.renderMs };
  }
  const render = renderRecord(values, normalized.renderMs);
  const meta: CadMeta = { ...input, ...normalized, id, prompt, createdAt: render.at, values, renders: [render], messages, status: "model" };

  fs.mkdirSync(CAD_DIR, { recursive: true });
  const staging = fs.mkdtempSync(path.join(CAD_DIR, ".cad-"));
  try {
    fs.writeFileSync(path.join(staging, "meta.json"), JSON.stringify(meta, null, 2));
    fs.writeFileSync(path.join(staging, "model.stl"), stl);
    if (renderedStep) fs.writeFileSync(path.join(staging, "model.step"), renderedStep);
    fs.renameSync(staging, path.join(CAD_DIR, id));
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
  return resultOf(meta);
}

export async function generateCadModel(prompt: string): Promise<CadResult> {
  const model = await generateCadSource(prompt);
  try {
    return await createCadModel(prompt, model);
  } catch (err) {
    // 几何/渲染失败说明脚本能跑但形状不成立，把真实错误回给模型改一次。
    const repairable = err instanceof CadError && (err.code === "render" || err.code === "runtime");
    if (!repairable) throw err;
    const reason = err instanceof Error ? err.message : String(err);
    const feedback = [
      "上一次生成的脚本在 build123d 渲染时失败，错误如下：",
      reason.slice(0, 500),
      "请修正脚本后重新输出完整 JSON。常见原因：圆角半径过大、对布尔运算切出的边倒角、布尔运算次序错误、尺寸互相冲突。若无法保证圆角成立，直接不用 fillet。",
    ].join("\n");
    const repaired = await generateCadSource(prompt, feedback);
    return await createCadModel(prompt, repaired);
  }
}

function readMeta(id: string): CadMeta {
  if (!CAD_ID.test(id)) throw new CadError("零件不存在。", 404, "not_found");
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(CAD_DIR, id, "meta.json"), "utf8")) as Partial<CadMeta>;
    return {
      ...meta,
      engine: meta.engine ?? "scad",
      scad: meta.scad ?? "",
      renders: meta.renders ?? [],
    } as CadMeta;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new CadError("零件不存在。", 404, "not_found");
    throw err;
  }
}

export function listCadModels(): CadResult[] {
  if (!fs.existsSync(CAD_DIR)) return [];
  return fs.readdirSync(CAD_DIR)
    .filter((id) => CAD_ID.test(id))
    .map((id) => readMeta(id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30)
    .map(resultOf);
}

function saveRender(meta: CadMeta, next: CadMeta, stl: Buffer): void {
  const dir = path.join(CAD_DIR, meta.id);
  const currentFile = path.join(dir, "model.stl");
  const archivedFile = path.join(dir, "render-" + meta.renders[0].id + ".stl");
  const stagedFile = path.join(dir, ".render.stl");
  const stagedMeta = path.join(dir, ".meta.json");
  // 同一零件串行渲染。同步切换模型和元数据，写入失败时恢复上一份 STL。
  try {
    fs.writeFileSync(stagedFile, stl);
    fs.writeFileSync(stagedMeta, JSON.stringify(next, null, 2));
    fs.linkSync(currentFile, archivedFile);
    let replaced = false;
    try {
      fs.renameSync(stagedFile, currentFile);
      replaced = true;
      fs.renameSync(stagedMeta, path.join(dir, "meta.json"));
    } catch (err) {
      if (replaced) fs.renameSync(archivedFile, currentFile);
      else fs.unlinkSync(archivedFile);
      throw err;
    }
  } finally {
    fs.rmSync(stagedFile, { force: true });
    fs.rmSync(stagedMeta, { force: true });
  }
  for (const render of meta.renders.slice(MAX_RENDERS - 1)) {
    fs.rmSync(path.join(dir, "render-" + render.id + ".stl"), { force: true });
  }
}

async function withCadModel<T>(id: string, action: (meta: CadMeta) => Promise<T>): Promise<T> {
  if (!CAD_ID.test(id)) throw new CadError("零件不存在。", 404, "not_found");
  const previous = pending.get(id) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(() => action(readMeta(id)));
  pending.set(id, result);
  try {
    return await result;
  } finally {
    if (pending.get(id) === result) pending.delete(id);
  }
}

async function renderAndSave(meta: CadMeta, values: CadValues) {
  let stl: Buffer;
  let report: Pick<CadMeta, "size" | "triangles" | "volume" | "watertight" | "warnings" | "renderMs">;
  if (meta.engine === "b3d") {
    const result = await renderBuild123d(meta.script!, values);
    stl = result.stl;
    report = { size: result.size, triangles: result.triangles, volume: result.volumeCm3, watertight: result.volumeCm3 !== null, warnings: [...result.warnings], renderMs: result.execMs };
  } else {
    const result = await renderCadSource(meta.scad ?? "", values);
    stl = result.stl;
    report = { size: result.size, triangles: result.triangles, volume: result.volume, watertight: result.watertight, warnings: result.warnings, renderMs: result.renderMs };
  }
  const render = renderRecord(values, report.renderMs);
  const next: CadMeta = { ...meta, ...report, values, renders: [render, ...meta.renders].slice(0, MAX_RENDERS) };
  saveRender(meta, next, stl);
  return { meta: next, stl };
}

/** 按当前参数重新渲染并导出 STEP。旧 OpenSCAD 模型没有 STEP。 */
export async function exportCadStep(id: string): Promise<Buffer> {
  return withCadModel(id, async (meta) => {
    const engine = meta.engine ?? (meta.script ? "b3d" : "scad");
    if (engine !== "b3d" || !meta.script) {
      throw new CadError("旧版 OpenSCAD 模型没有 STEP 文件，重新生成一次即可获得。", 409, "step_unsupported");
    }
    const result = await renderBuild123d(meta.script, meta.values, true);
    if (!result.step) throw new CadError("STEP 导出失败。", 502, "step_failed");
    return result.step;
  });
}

/** 在已有模型上应用 AI 的新一版脚本：保留 id、更新源码与参数、重渲染。 */
export async function reviseCadModel(
  id: string,
  model: CadModelInput,
  messages: CadMessage[],
): Promise<CadResult> {
  const input = parseModel(model);
  return withCadModel(id, async (meta) => {
    const nextMeta: CadMeta = {
      ...meta,
      ...input,
      messages,
      status: "model",
      // 引擎可能从 scad 迁到 b3d，旧字段要清掉避免判定歧义
      scad: input.scad ?? "",
      script: input.script,
    };
    const defaults = Object.fromEntries(input.params.map(({ key, value }) => [key, value]));
    // 只保留"用户手动改过"的参数：当前值 ≠ 上一版该参数的默认值。
    // 否则 AI 改出来的新默认值会被旧值盖回去（踩过：说好长度改 200，实测还是 160）。
    const kept: CadValues = {};
    for (const param of meta.params) {
      const current = meta.values[param.key];
      if (!(param.key in defaults) || !Number.isFinite(current)) continue;
      if (Math.abs(current - param.value) > 1e-9) kept[param.key] = current;
    }
    const values = normalizeValues(input.params, defaults, { ...kept });
    return resultOf((await renderAndSave(nextMeta, values)).meta);
  });
}

export async function rerenderCadModel(id: string, raw: unknown): Promise<CadResult> {
  return withCadModel(id, async (meta) => {
    const values = normalizeValues(meta.params, meta.values, raw);
    return resultOf((await renderAndSave(meta, values)).meta);
  });
}

export function readCadStl(id: string, renderId?: string): { title: string; stl: Buffer } {
  const { title, renders } = readMeta(id);
  const index = renderId === undefined ? 0 : renders.findIndex((render) => render.id === renderId);
  if (index < 0) throw new CadError("这次渲染的 STL 已过期。", 404, "not_found");
  const file = index === 0 ? "model.stl" : "render-" + renders[index].id + ".stl";
  return { title, stl: fs.readFileSync(path.join(CAD_DIR, id, file)) };
}

export async function prepareCadSlice(id: string, raw?: unknown): Promise<{ title: string; stl: Buffer }> {
  return withCadModel(id, async (meta) => {
    if (raw !== undefined) {
      const values = normalizeValues(meta.params, meta.values, raw);
      if (meta.params.some(({ key }) => values[key] !== meta.values[key])) {
        return { title: meta.title, stl: (await renderAndSave(meta, values)).stl };
      }
    }
    return readCadStl(id);
  });
}
