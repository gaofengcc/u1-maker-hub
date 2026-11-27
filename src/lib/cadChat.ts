import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { aiConfig } from "./aiHints.ts";
import { CAD_PROMPT, createCadModel, loadCadConversation, parseModel, reviseCadModel, saveCadConversation, type CadModelInput } from "./cad.ts";
import { CadError } from "./cadRender.ts";
import type { CadMessage, CadParameter, CadQuestion, CadResult, CadValues } from "./cadTypes.ts";
import { DATA_DIR } from "./store.ts";

const DRAFT_DIR = path.join(DATA_DIR, "cad-drafts");
const AI_TIMEOUT_MS = 240_000;
const MAX_HISTORY = 14;

/** AI 只反问、还没出模型时的返回。前端拿 id 继续对话即可。 */
export type CadQuestionsResult = {
  id: string;
  status: "questions";
  prompt: string;
  questions: CadQuestion[];
  messages: CadMessage[];
  createdAt: string;
};

type Draft = {
  id: string;
  prompt: string;
  messages: CadMessage[];
  createdAt: string;
};

type Turn =
  | { kind: "questions"; questions: CadQuestion[]; why?: string }
  | { kind: "model"; model: CadModelInput; changes?: string };

const CONVERSATION_RULES = String.raw`

【工作方式】你不是一次性生成器，而是一个会追问、会迭代的零件设计助手。每一轮只返回下面两种 JSON 之一，不要输出 JSON 以外的内容。

1) 信息不足、需要澄清时：
{"type":"questions","why":"一句话说明缺什么信息","questions":[{"id":"bar_size","question":"铝条的截面尺寸是多少？","hint":"例如 40×16 mm 或型材型号 4040"}]}

2) 可以建模时：
{"type":"model","title":"零件标题","summary":"一句话用途","params":[...],"features":[...],"script":"...","changes":"本轮相对上一版改了什么；首轮写 初版"}

【什么时候必须问】只有这些情况才反问：
- 决定几何的关键尺寸缺失（配合件尺寸、孔径、板厚），猜错就完全不是用户要的
- 连接方式不明（夹持 / 螺钉 / 粘接 / 卡扣），不同方式结构完全不同
- 受力方向和安装位置不明，导致结构方案不同
能合理默认的不要问：材料默认 PLA，圆角按规则给，滑动间隙默认单边 0.2 mm，壁厚按承力壁 ≥2 mm。最多问 4 个，每个问题要能被一句话回答，并给出 hint 示例。用户已经给出数字的尺寸不要重复问。

【连续迭代】如果上下文里出现【当前模型】，说明用户这一句是对它的修改要求：
- 在已有脚本上改，不要推倒重写
- params 里已有的 key 必须保持不变（用户保存的参数值要能继续用），只有新增尺寸才加新 key
- 只改用户要求的部分，其余结构、圆角、壁厚、已经验证过的配合尺寸保持不变
- 仍然返回完整 script（不是 diff），并在 changes 里说明改了什么
- 如果修改要求与现有几何冲突（例如要求孔比壁还厚、要求洞穿但没空间），不要硬做：用 questions 形式提出，why 里写清冲突

【第一轮】如果用户第一次描述就足够具体，直接出模型，不要为了保险起见反问。`;

const CHAT_PROMPT = CAD_PROMPT + CONVERSATION_RULES;

function draftPath(id: string): string {
  return path.join(DRAFT_DIR, id + ".json");
}

function readDraft(id: string): Draft {
  try {
    const raw = JSON.parse(fs.readFileSync(draftPath(id), "utf8")) as Draft;
    if (raw?.id === id && Array.isArray(raw.messages)) return raw;
  } catch {
    /* 落到下面统一报错 */
  }
  throw new CadError("这段对话已失效，请重新描述零件。", 404, "not_found");
}

function writeDraft(draft: Draft): void {
  fs.mkdirSync(DRAFT_DIR, { recursive: true });
  fs.writeFileSync(draftPath(draft.id), JSON.stringify(draft, null, 2));
}

function dropDraft(id: string): void {
  fs.rmSync(draftPath(id), { force: true });
}

function now(): string {
  return new Date().toISOString();
}

function questionsText(questions: CadQuestion[], why?: string): string {
  const head = why ? "需要先确认：" + why : "需要先确认几个信息：";
  const items = questions.map((q, i) => `${i + 1}. ${q.question}${q.hint ? `（${q.hint}）` : ""}`);
  return [head, ...items].join("\n");
}

function modelText(model: CadModelInput, changes?: string): string {
  return `已生成模型：${model.title}${changes ? `｜${changes}` : ""}`;
}

function trim(history: CadMessage[]): CadMessage[] {
  return history.slice(-MAX_HISTORY);
}

type Current = { title: string; script: string; params: CadParameter[]; values: CadValues };

function buildMessages(history: CadMessage[], current?: Current): { role: string; content: string }[] {
  const messages: { role: string; content: string }[] = [{ role: "system", content: CHAT_PROMPT }];
  if (current && current.script) {
    const defaults = Object.fromEntries(current.params.map((p) => [p.key, current.values[p.key] ?? p.value]));
    messages.push({
      role: "system",
      content: [
        "【当前模型】用户要在这个模型上继续修改，请保留它的结构与参数 key。",
        `标题：${current.title}`,
        `当前参数值：${JSON.stringify(defaults)}`,
        "脚本：",
        "```python",
        current.script,
        "```",
      ].join("\n"),
    });
  }
  for (const item of trim(history)) messages.push({ role: item.role, content: item.content });
  return messages;
}

/** 调一次模型。返回"反问"或"模型"两种结果之一。 */
async function askAi(history: CadMessage[], current?: Current): Promise<Turn> {
  const config = aiConfig();
  if (!config) throw new CadError("请先在设置中启用 AI 并填写 API Key。", 503, "ai_config");

  const messages = buildMessages(history, current);
  const isThinking = /^deepseek-v4/.test(config.model);
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: 0,
    max_tokens: 16000,
    response_format: { type: "json_object" },
  };
  // 思考模式：deepseek-v4 系列默认就带思考；thinking 传布尔会 422，只能传对象。
  if (isThinking) body.thinking = { type: "enabled" };

  let content = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(config.baseUrl + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
    } catch {
      throw new CadError("无法连接 AI 接口或请求超时。", 502, "ai_upstream");
    }
    if (!response.ok) throw new CadError("AI 接口返回 HTTP " + response.status + "。", 502, "ai_upstream");

    try {
      const payload = (await response.json()) as {
        choices?: { message?: { content?: unknown }; finish_reason?: string }[];
      };
      const choice = payload?.choices?.[0];
      const raw = choice?.message?.content;
      // deepseek-v4-flash 默认带思考，推理和正文共用 max_tokens。
      // 推理写长了正文会被挤空或截断，这时必须重试并要求精简推理。
      if (typeof raw !== "string" || !raw.trim()) {
        throw new Error(choice?.finish_reason === "length"
          ? "输出被长度上限截断（推理占满了配额）"
          : "缺少 AI 消息文本");
      }
      content = raw;
      const parsed = JSON.parse(content) as Record<string, unknown>;

      const questions = Array.isArray(parsed.questions) ? parsed.questions : null;
      const wantsQuestions = parsed.type === "questions" || (questions !== null && parsed.type !== "model");
      if (wantsQuestions) {
        const list: CadQuestion[] = (questions ?? [])
          .map((item, index) => {
            if (typeof item === "string") return { id: "q" + (index + 1), question: item };
            if (item && typeof item === "object") {
              const obj = item as Record<string, unknown>;
              const text = typeof obj.question === "string" ? obj.question : "";
              if (!text.trim()) return null;
              return {
                id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : "q" + (index + 1),
                question: text.trim(),
                hint: typeof obj.hint === "string" ? obj.hint.trim() : undefined,
              };
            }
            return null;
          })
          .filter((item): item is CadQuestion => item !== null)
          .slice(0, 4);
        if (list.length === 0) throw new Error("反问内容为空。");
        const why = typeof parsed.why === "string" ? parsed.why.trim() : undefined;
        return { kind: "questions", questions: list, why };
      }

      const model = parseModel(parsed);
      const changes = typeof parsed.changes === "string" ? parsed.changes.trim() : undefined;
      return { kind: "model", model, changes };
    } catch (err) {
      if (err instanceof CadError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      if (attempt === 1) {
        throw new CadError("AI 返回的内容无法解析：" + message, 502, "ai_format", content.slice(0, 500));
      }
      // 上一轮被推理长度挤爆或格式坏了：第二次压低推理强度重来。
      // 实测 reasoning_effort=low 能把 completion 从 8k 降到 6k、耗时从 38s 降到 28s。
      if (isThinking) body.reasoning_effort = "low";
      body.messages = [
        ...(body.messages as { role: string; content: string }[]),
        ...(content.trim() ? [{ role: "assistant", content }] : []),
        {
          role: "user",
          content: "上一轮失败：" + message + "。这一次不要长篇推理，直接按协议输出完整 JSON；" +
            "script 必须闭合，params 与 features 完整。",
        },
      ];
    }
  }
  throw new CadError("AI 没有返回可用结果。", 502, "ai_format");
}

/** 首轮：给一句话描述，可能直接出模型，也可能先反问。 */
export async function startCadConversation(prompt: string): Promise<CadResult | CadQuestionsResult> {
  const history: CadMessage[] = [{ role: "user", content: prompt, at: now() }];
  const turn = await askAi(history);

  if (turn.kind === "model") {
    history.push({ role: "assistant", content: modelText(turn.model, turn.changes), at: now() });
    return createCadModel(prompt, turn.model, undefined, history);
  }

  const id = "draft_" + crypto.randomUUID();
  history.push({ role: "assistant", content: questionsText(turn.questions, turn.why), at: now() });
  writeDraft({ id, prompt, messages: history, createdAt: now() });
  return { id, status: "questions", prompt, questions: turn.questions, messages: history, createdAt: now() };
}

/** 后续轮：回答反问，或者在已有模型上提修改要求。 */
export async function replyCadConversation(id: string, message: string): Promise<CadResult | CadQuestionsResult> {
  const at = now();

  // 还没出模型的草稿
  if (id.startsWith("draft_")) {
    const draft = readDraft(id);
    draft.messages.push({ role: "user", content: message, at });
    const turn = await askAi(draft.messages);
    if (turn.kind === "model") {
      draft.messages.push({ role: "assistant", content: modelText(turn.model, turn.changes), at: now() });
      const result = await createCadModel(draft.prompt, turn.model, undefined, draft.messages);
      dropDraft(id);
      return result;
    }
    draft.messages.push({ role: "assistant", content: questionsText(turn.questions, turn.why), at: now() });
    writeDraft(draft);
    return {
      id,
      status: "questions",
      prompt: draft.prompt,
      questions: turn.questions,
      messages: draft.messages,
      createdAt: draft.createdAt,
    };
  }

  // 已有模型：在它上面迭代
  return reviseWithHistory(id, message, at);
}

/** 供 cad.ts 之外调用：加载模型、追加对话、让 AI 改脚本、重渲染。 */
async function reviseWithHistory(id: string, message: string, at: string): Promise<CadResult | CadQuestionsResult> {
  const snapshot = loadCadConversation(id);
  const history: CadMessage[] = [...snapshot.messages, { role: "user", content: message, at }];
  const current: Current = {
    title: snapshot.title,
    script: snapshot.script ?? "",
    params: snapshot.params,
    values: snapshot.values,
  };
  const turn = await askAi(history, current);

  if (turn.kind === "model") {
    history.push({ role: "assistant", content: modelText(turn.model, turn.changes), at: now() });
    return reviseCadModel(id, turn.model, history);
  }

  history.push({ role: "assistant", content: questionsText(turn.questions, turn.why), at: now() });
  saveCadConversation(id, history);
  return { id, status: "questions", prompt: snapshot.prompt, questions: turn.questions, messages: history, createdAt: snapshot.createdAt };
}
