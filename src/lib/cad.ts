import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { aiConfig } from "./aiHints.ts";
import { assertSafeCadSource, CadError, CAD_KEY, renderCadSource, scadCode, SCAD_NUMBER } from "./cadRender.ts";
import type { CadParameter, CadResult, CadValues } from "./cadTypes.ts";
import { DATA_DIR } from "./store.ts";

export const CAD_DIR = path.join(DATA_DIR, "cad");
const MAX_RENDERS = 5;
const CAD_ID = /^cad_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const pending = ((globalThis as { __cadRenders?: Map<string, Promise<unknown>> }).__cadRenders ??= new Map());

type CadModelInput = Pick<CadResult, "title" | "summary" | "params" | "scad">;
type RenderRecord = { id: string; at: string; values: CadValues; renderMs: number };
type CadMeta = Omit<CadResult, "stlUrl" | "renderId"> & { renders: RenderRecord[] };

const CAD_PROMPT = String.raw`你是机械零件建模工程师。根据用户的中文尺寸描述生成可直接渲染、可读可改的参数化 OpenSCAD 2021.01 源码。只返回以下结构的合法 JSON，不要 Markdown 围栏或额外说明。
{"title":"零件标题","summary":"一句话说明用途","params":[{"key":"arm_a","label":"长边","value":60,"min":5,"max":200,"step":1,"unit":"mm"}],"scad":"arm_a = 60;\n$fn = 32;\n..."}

要求：
- 所有需要编辑的尺寸都放进 params。每个 key 使用英文字母、数字和下划线，以字母或下划线开头，互不重复。
- 每个参数必须在源码顶部以顶层变量赋值声明，默认值须为与 value 相等的数值字面量，例如 arm_a = 60;。建模表达式实际引用这些变量，让 CLI 通过 -D 覆盖参数。
- value、min、max、step 都是数字，min ≤ value ≤ max，step > 0。每个参数单位统一 mm。严格按 mm 建模，尊重指定尺寸和孔径。
- 只生成一个实体，或在用户明确要求时生成多个实体。包围盒任何轴均不得超过 260 mm。
- 使用 $fn = 32;，不调整 $fa 或 $fs。
- 禁用 import()、surface()、include、use、dxf_*、import_stl、import_dxf、import_off。`;

function isObject(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw);
}

function isNumber(raw: unknown): raw is number {
  return typeof raw === "number" && Number.isFinite(raw);
}

function parseModel(raw: unknown): CadModelInput {
  if (!isObject(raw)) throw new Error("响应必须是 JSON 对象。");
  const { title, summary, params, scad } = raw;
  if (typeof scad === "string") assertSafeCadSource(scad);
  if (typeof title !== "string" || !title.trim() || typeof summary !== "string" || !summary.trim()
    || typeof scad !== "string" || !scad.trim() || !Array.isArray(params) || !params.length) {
    throw new Error("必须提供 title、summary、scad 和非空的 params。");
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
  const assignment = new RegExp("^\\s*([\\w$]+)\\s*=\\s*(" + SCAD_NUMBER + ")\\s*;", "i");
  let code = scadCode(scad);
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
  return { title: title.trim(), summary: summary.trim(), params: parameters, scad };
}

async function generateCadSource(prompt: string): Promise<CadModelInput> {
  const config = aiConfig();
  if (!config) throw new CadError("请先在设置中启用 AI 并填写 API Key。", 503, "ai_config");

  const messages = [
    { role: "system", content: CAD_PROMPT },
    { role: "user", content: prompt },
  ];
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

function resultOf(meta: CadMeta): CadResult {
  const { id, title, summary, prompt, params, scad, values, createdAt, size, triangles, volume, watertight, warnings, renderMs, renders } = meta;
  return {
    id, title, summary, prompt, params, scad, values, createdAt, size, triangles, volume, watertight, warnings, renderMs,
    renderId: renders[0].id,
    stlUrl: "/api/cad/" + id + "/stl",
  };
}

function renderRecord(values: CadValues, renderMs: number): RenderRecord {
  return { id: crypto.randomUUID(), at: new Date().toISOString(), values, renderMs };
}

export async function createCadModel(prompt: string, model: CadModelInput, rawValues?: unknown): Promise<CadResult> {
  const input = parseModel(model);
  const defaults = Object.fromEntries(input.params.map(({ key, value }) => [key, value]));
  const values = rawValues === undefined ? defaults : normalizeValues(input.params, defaults, rawValues);
  const id = "cad_" + crypto.randomUUID();
  const { stl, ...report } = await renderCadSource(input.scad, values);
  const render = renderRecord(values, report.renderMs);
  const meta: CadMeta = { ...input, ...report, id, prompt, createdAt: render.at, values, renders: [render] };

  fs.mkdirSync(CAD_DIR, { recursive: true });
  const staging = fs.mkdtempSync(path.join(CAD_DIR, ".cad-"));
  try {
    fs.writeFileSync(path.join(staging, "meta.json"), JSON.stringify(meta, null, 2));
    fs.writeFileSync(path.join(staging, "model.stl"), stl);
    fs.renameSync(staging, path.join(CAD_DIR, id));
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
  return resultOf(meta);
}

export async function generateCadModel(prompt: string): Promise<CadResult> {
  return createCadModel(prompt, await generateCadSource(prompt));
}

function readMeta(id: string): CadMeta {
  if (!CAD_ID.test(id)) throw new CadError("零件不存在。", 404, "not_found");
  try {
    return JSON.parse(fs.readFileSync(path.join(CAD_DIR, id, "meta.json"), "utf8")) as CadMeta;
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
  const { stl, ...report } = await renderCadSource(meta.scad, values);
  const render = renderRecord(values, report.renderMs);
  const next = { ...meta, ...report, values, renders: [render, ...meta.renders].slice(0, MAX_RENDERS) };
  saveRender(meta, next, stl);
  return { meta: next, stl };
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
