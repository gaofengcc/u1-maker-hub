"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { CadParameter, CadResult, CadValues } from "@/lib/cadTypes";
import { api } from "@/lib/format";
import type { Job } from "@/lib/jobs";
import { U1_BED } from "@/lib/packing";
import { loadCadMesh, type MeshData } from "@/lib/previewMesh";
import type { ToolLoad } from "@/lib/slicer";
import { BedViewer } from "./BedViewer";
import { DownloadIcon, LayersIcon, SendIcon } from "./Icons";
import { JobProgress } from "./PrintSetup";

const EXAMPLES = ["L 型角码 60×40 M4", "线缆夹 内径 8", "轴承座 内径 22"];
const dimensionFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });

type Settings = { printerConfigured: boolean; tools: ToolLoad[] };
type Draft = Record<string, string>;
type CadTemplateSummary = {
  id: string;
  name: string;
  summary: string;
  tags: string[];
  params: CadParameter[];
};

function formatSize(size: CadResult["size"]) {
  return size.map((value) => dimensionFormat.format(value)).join(" × ") + " mm";
}

type CadChatMessage = { role: "user" | "assistant"; content: string; at: string };
type CadQuestion = { id: string; question: string; hint?: string };

/** AI 先反问、还没出模型时的返回。 */
type CadQuestions = {
  id: string;
  status: "questions";
  prompt: string;
  questions: CadQuestion[];
  messages: CadChatMessage[];
  createdAt: string;
};

type CadTurn = CadResult | CadQuestions;

async function cadPost<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.ok) return response.json() as Promise<T>;
  const payload = (await response.json().catch(() => null)) as { error?: string; raw?: string } | null;
  throw new Error([payload?.error ?? `请求失败（${response.status}）`, payload?.raw].filter(Boolean).join("\n\n"));
}

function generateCad(prompt: string): Promise<CadTurn> {
  return cadPost<CadTurn>("/api/cad/generate", { prompt });
}

/** 回答反问，或在已有模型上提修改要求。 */
function replyCad(id: string, message: string): Promise<CadTurn> {
  return cadPost<CadTurn>(`/api/cad/${encodeURIComponent(id)}/reply`, { message });
}

async function generateTemplate(templateId: string): Promise<CadResult> {
  return api<CadResult>("/api/cad/from-template", {
    method: "POST",
    body: JSON.stringify({ templateId }),
  });
}

function Failure({ message, retry, busy }: { message: string; retry: () => void; busy: boolean }) {
  return (
    <section className="notice error cad-error" role="alert">
      <span>{message}</span>
      <button type="button" className="btn btn-sm" onClick={retry} disabled={busy}>让 AI 重试</button>
    </section>
  );
}

export function CadView({ settings }: { settings: Settings }) {
  const [prompt, setPrompt] = useState("");
  const [recent, setRecent] = useState<CadResult[]>([]);
  const [templates, setTemplates] = useState<CadTemplateSummary[]>([]);
  const [result, setResult] = useState<CadResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null);
  const [pending, setPending] = useState<CadQuestions | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [chatText, setChatText] = useState("");
  // 思考模型单轮要 30~60 秒，必须让用户看到还在跑
  const [busySince, setBusySince] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  const applyTurn = useCallback((next: CadTurn) => {
    if (next.status === "questions") {
      setPending(next);
      setAnswers({});
      setResult(null);
      setError(null);
      return;
    }
    setPending(null);
    setAnswers({});
    setResult(next);
    setRecent((items) => [next, ...items.filter((item) => item.id !== next.id)].slice(0, 30));
  }, []);

  const sendMessage = async (text: string) => {
    const id = pending?.id ?? result?.id;
    if (!id || !text.trim() || generating) return;
    setGenerating(true);
    setError(null);
    setBusySince(Date.now());
    try {
      applyTurn(await replyCad(id, text.trim()));
      setChatText("");
    } catch (e) {
      setError({ message: (e as Error).message, retry: () => void sendMessage(text) });
    } finally {
      setGenerating(false);
      setBusySince(0);
    }
  };

  /** 把表单里的逐条回答拼成一段话交给模型。 */
  const submitAnswers = () => {
    if (!pending) return;
    const lines = pending.questions
      .map((q, i) => {
        const value = (answers[q.id] ?? "").trim();
        return value ? `${i + 1}. ${q.question}\n回答：${value}` : "";
      })
      .filter(Boolean);
    if (lines.length === 0) return;
    void sendMessage(lines.join("\n"));
  };

  useEffect(() => {
    if (!busySince) {
      setElapsed(0);
      return;
    }
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - busySince) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busySince]);

  const updateRecent = useCallback((next: CadResult) => {
    setRecent((items) => items.map((item) => item.id === next.id ? next : item));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<CadResult[]>("/api/cad/list", { cache: "no-store", signal: controller.signal })
      .then((items) => setRecent((current) => [
        ...current,
        ...items.filter((item) => !current.some((saved) => saved.id === item.id)),
      ].slice(0, 30)))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<CadTemplateSummary[]>("/api/cad/templates", { cache: "no-store", signal: controller.signal })
      .then(setTemplates)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const generate = async (description: string) => {
    if (!description.trim() || generating) return;
    setGenerating(true);
    setError(null);
    setBusySince(Date.now());
    try {
      applyTurn(await generateCad(description.trim()));
    } catch (e) {
      setError({ message: (e as Error).message, retry: () => void generate(description) });
    } finally {
      setGenerating(false);
      setBusySince(0);
    }
  };

  const useTemplate = async (template: CadTemplateSummary) => {
    if (generating) return;
    setGenerating(true);
    setError(null);
    try {
      const next = await generateTemplate(template.id);
      setResult(next);
      setRecent((items) => [next, ...items].slice(0, 30));
    } catch (e) {
      setError({ message: (e as Error).message, retry: () => void useTemplate(template) });
    } finally {
      setGenerating(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void generate(prompt);
  };

  return (
    <main className="container cad-page">
      <section className="panel cad-template-panel" aria-labelledby="cad-templates-title">
        <div className="cad-panel-title">
          <h1 id="cad-templates-title">常用零件</h1>
          {generating && <span className="small muted cad-render-status"><span className="cad-spinner" aria-hidden="true" />思考中… {elapsed}s</span>}
        </div>
        <div className="cad-templates" role="list">
          {templates.map((template) => (
            <button
              type="button"
              className="cad-template-card"
              key={template.id}
              role="listitem"
              onClick={() => void useTemplate(template)}
              disabled={generating}
            >
              <strong>{template.name}</strong>
              <span>{template.summary}</span>
            </button>
          ))}
          {templates.length === 0 && <span className="small muted">正在加载模板…</span>}
        </div>
      </section>
      <form className="panel cad-input-panel" onSubmit={submit}>
        <h1>或者用一句话描述</h1>
        <label className="sr-only" htmlFor="cad-prompt">零件描述</label>
        <textarea id="cad-prompt" className="input cad-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="例如，做一个 60×40 的 L 型角码，M4 螺丝孔，壁厚 4 mm" rows={3} />
        <div className="cad-examples" role="group" aria-label="示例描述">
          {EXAMPLES.map((example) => <button type="button" className="chip" key={example} onClick={() => setPrompt(example)}>{example}</button>)}
        </div>
        <div className="cad-input-actions">
          <button className="btn btn-primary" disabled={!prompt.trim() || generating}>
            {generating && <span className="cad-spinner" aria-hidden="true" />}
            {generating ? "生成中…" : "生成"}
          </button>
          {recent.length > 0 && (
            <select
              className="select"
              aria-label="最近生成"
              value={result?.id ?? ""}
              disabled={generating}
              onChange={(event) => {
                const selected = recent.find((item) => item.id === event.currentTarget.value);
                if (!selected) return;
                setResult(selected);
                setPrompt(selected.prompt);
                setError(null);
              }}
            >
              <option value="" disabled>最近生成</option>
              {recent.map((item) => <option value={item.id} key={item.id}>{item.title} · {formatSize(item.size)}</option>)}
            </select>
          )}
        </div>
      </form>

      {error && <Failure message={error.message} busy={generating} retry={error.retry} />}
      {pending && (
        <section className="panel cad-questions" aria-labelledby="cad-questions-title">
          <h1 id="cad-questions-title">还差几个信息</h1>
          <p className="small muted">补齐后就能出模型。只填你知道的，其余留空让 AI 按常规取值。</p>
          {pending.questions.map((question, index) => (
            <label className="cad-question" key={question.id}>
              <span>{index + 1}. {question.question}</span>
              <input
                className="input"
                value={answers[question.id] ?? ""}
                onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })}
                placeholder={question.hint ?? "填写具体数值"}
                disabled={generating}
              />
            </label>
          ))}
          <div className="cad-input-actions">
            <button type="button" className="btn btn-primary" onClick={submitAnswers} disabled={generating || Object.values(answers).every((value) => !value.trim())}>
              {generating ? `生成中… ${elapsed}s` : "提交并生成"}
            </button>
            <span className="small muted">对话 {pending.messages.length} 条</span>
          </div>
        </section>
      )}
      {result && (
        <section className="panel cad-chat" aria-labelledby="cad-chat-title">
          <h1 id="cad-chat-title">继续调整</h1>
          <p className="small muted">
            直接说要改什么，模型会在当前这版上改，不会推倒重来。已对话 {(result.messages ?? []).length} 条。
          </p>
          <textarea
            className="input cad-prompt"
            rows={2}
            value={chatText}
            onChange={(event) => setChatText(event.target.value)}
            placeholder="例如：托板长度改到 200，孔改成 M5"
            disabled={generating}
          />
          <div className="cad-input-actions">
            <button type="button" className="btn btn-primary" onClick={() => void sendMessage(chatText)} disabled={generating || !chatText.trim()}>
              {generating ? `修改中… ${elapsed}s` : "发送修改要求"}
            </button>
            {error && <span className="small muted">{error.message.slice(0, 80)}</span>}
          </div>
        </section>
      )}
      {result && (
        <CadPart
          key={result.id}
          initial={result}
          settings={settings}
          generating={generating}
          onRetry={() => void generate(result.prompt)}
          onRendered={updateRecent}
        />
      )}
    </main>
  );
}

function renderValues(params: CadParameter[], draft: Draft): CadValues | null {
  const entries: [string, number][] = [];
  for (const param of params) {
    const raw = draft[param.key];
    const number = Number(raw);
    if (raw === "" || !Number.isFinite(number)) return null;
    entries.push([param.key, Math.max(param.min, Math.min(param.max, number))]);
  }
  return Object.fromEntries(entries);
}

function CadPart({ initial, settings, generating, onRetry, onRendered }: {
  initial: CadResult;
  settings: Settings;
  generating: boolean;
  onRetry: () => void;
  onRendered: (result: CadResult) => void;
}) {
  const [result, setResult] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => Object.fromEntries(initial.params.map(({ key, value }) => [key, String(initial.values[key] ?? value)])));
  const [rendering, setRendering] = useState(false);
  const [failure, setFailure] = useState<{ message: string; draft: Draft } | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [slicing, setSlicing] = useState(false);
  const [sliceError, setSliceError] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState("");

  const values = useMemo(() => renderValues(result.params, draft), [result.params, draft]);
  const changed = values !== null && result.params.some(({ key, value }) => (result.values[key] ?? value) !== values[key]);
  const renderError = failure?.draft === draft ? failure.message : null;

  useEffect(() => {
    if (!values || !changed || rendering || renderError || generating) return;
    const timer = window.setTimeout(() => {
      setRendering(true);
      api<CadResult>(`/api/cad/${encodeURIComponent(result.id)}/render`, { method: "POST", body: JSON.stringify({ values }) })
        .then((next) => {
          setResult(next);
          onRendered(next);
        })
        .catch((error: Error) => setFailure({ message: error.message, draft }))
        .finally(() => setRendering(false));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [values, changed, rendering, renderError, generating, result.id, draft, onRendered]);

  const slice = async (send: boolean) => {
    if (!values || changed || rendering || slicing) return;
    setSliceError(null);
    setJobId(null);
    setSlicing(true);
    try {
      const job = await api<{ jobId: string }>(`/api/cad/${encodeURIComponent(result.id)}/slice`, {
        method: "POST",
        body: JSON.stringify({ values, send }),
      });
      setJobId(job.jobId);
    } catch (e) {
      setSliceError((e as Error).message);
    } finally {
      setSlicing(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.script ?? result.scad);
      setCopyMessage("已复制");
    } catch {
      setCopyMessage("复制失败，请选中源码复制");
    }
  };

  const sliceDisabled = !values || changed || rendering || slicing || generating;
  const stlUrl = `${result.stlUrl}?render=${encodeURIComponent(result.renderId)}`;

  return (
    <>
      {renderError && <Failure message={renderError} busy={generating} retry={onRetry} />}
      <div className="cad-layout">
        <section className="panel cad-preview-panel">
          <div className="cad-panel-title">
            <h2>{result.title}</h2>
            {rendering && (
              <span className="small muted cad-render-status" role="status">
                <span className="cad-spinner" aria-hidden="true" />渲染中…
              </span>
            )}
          </div>
          <p className="small muted">{result.summary}</p>
          <CadPreview key={result.renderId} result={result} />
        </section>

        <section className="panel cad-info-panel">
          <output className="cad-size" aria-label="包围盒尺寸">{formatSize(result.size)}</output>
          <div className="cad-stats">
            <span>三角面数 <strong>{result.triangles.toLocaleString("zh-CN")}</strong></span>
            <span>体积 <strong>{result.volume == null ? "—" : `${result.volume.toFixed(2)} cm³`}</strong></span>
            <span>水密 <strong>{result.watertight ? "是" : "否"}</strong></span>
          </div>
          {result.warnings.length > 0 && <div className="notice">{result.warnings.join("；")}</div>}
          {(() => {
            // 只有"与整体尺寸吻合"或"超出整体（必然错误）"才值得展示；
            // 壁厚/孔径这类内部特征比包围盒小是正常的，列出来只会是噪音。
            const rows = (result.dimensionChecks ?? []).filter((check) => check.kind !== "fits");
            if (rows.length === 0) return null;
            const bad = rows.filter((check) => !check.ok).length;
            return (
              <div className="cad-checks">
                <h2>尺寸核对 {bad > 0 ? `· ${bad} 项异常` : "· 通过"}</h2>
                <table>
                  <thead>
                    <tr><th>特征</th><th>声明</th><th>实测包围盒</th><th>判定</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((check) => (
                      <tr key={check.label + check.axis} className={check.ok ? undefined : "cad-check-bad"}>
                        <td>{check.label}</td>
                        <td>{Number(check.declared.toFixed(2))} mm</td>
                        <td>{check.measured.toFixed(1)} mm <em className="small muted">({check.axis})</em></td>
                        <td>{check.ok ? "符合" : "超出整体"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
          <div className="cad-params">
            <h2>参数</h2>
            {result.params.map((param) => (
              <label className="cad-param" key={param.key}>
                <span>{param.label}</span>
                <input
                  className="input"
                  type="number"
                  min={param.min}
                  max={param.max}
                  step={param.step}
                  value={draft[param.key]}
                  onChange={(event) => setDraft({ ...draft, [param.key]: event.target.value })}
                  onBlur={() => {
                    if (values && String(values[param.key]) !== draft[param.key]) {
                      setDraft({ ...draft, [param.key]: String(values[param.key]) });
                    }
                  }}
                />
                <em>{param.unit}</em>
              </label>
            ))}
          </div>
          <details className="cad-source">
            <summary>{result.engine === "b3d" ? "build123d Python 源码" : "OpenSCAD 源码"}</summary>
            <div className="cad-source-actions">
              <button type="button" className="btn btn-sm" onClick={() => void copy()}>复制源码</button>
              {copyMessage && <span className="small muted" role="status">{copyMessage}</span>}
            </div>
            <pre><code>{result.script ?? result.scad}</code></pre>
          </details>
        </section>
      </div>

      {sliceError && <div className="notice error" role="alert">{sliceError}</div>}
      {jobId && <CadJob key={jobId} id={jobId} settings={settings} />}

      <section className="panel mobile-sticky-actions cad-actions" aria-label="零件操作">
        <a className="btn" href={stlUrl} download><DownloadIcon size={17} />下载 STL</a>
        {result.stepUrl && (
          <a className="btn" href={result.stepUrl} download><DownloadIcon size={17} />下载 STEP</a>
        )}
        <button type="button" className="btn" onClick={() => void slice(false)} disabled={sliceDisabled}><LayersIcon size={17} />切片</button>
        <button type="button" className="btn btn-primary" onClick={() => void slice(true)} disabled={sliceDisabled || !settings.printerConfigured}><SendIcon size={17} />切片并发送</button>
      </section>
    </>
  );
}

function CadPreview({ result }: { result: CadResult }) {
  const [mesh, setMesh] = useState<MeshData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    loadCadMesh(result.id, result.renderId)
      .then((next) => alive && setMesh(next))
      .catch((error: Error) => alive && setError(error.message));
    return () => { alive = false; };
  }, [result.id, result.renderId]);

  const parts = useMemo(() => mesh ? [{
    key: result.renderId,
    mesh,
    x: (U1_BED.minX + U1_BED.maxX) / 2,
    y: (U1_BED.minY + U1_BED.maxY) / 2,
    scale: 1,
    rotation: 0,
    colors: ["#2f8f62"],
  }] : [], [mesh, result.renderId]);

  return (
    <div className="cad-preview-wrap">
      {mesh ? <BedViewer parts={parts} fit /> : (
        <div className="cad-loading" role="status">{error || "加载预览…"}</div>
      )}
    </div>
  );
}

function CadJob({ id, settings }: { id: string; settings: Settings }) {
  const [job, setJob] = useState<Job | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const next = await api<Job>(`/api/jobs/${encodeURIComponent(id)}`, { cache: "no-store" });
        if (!alive) return;
        setJob(next);
        if (next.status !== "running") return;
      } catch {
        if (!alive) return;
      }
      timer = window.setTimeout(refresh, 1000);
    };
    void refresh();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [id]);

  return (
    <section className="panel">
      <h2>切片任务</h2>
      {job
        ? <JobProgress job={job} printerConfigured={settings.printerConfigured} tools={settings.tools} />
        : <p className="small muted" role="status">正在读取切片进度…</p>}
    </section>
  );
}
