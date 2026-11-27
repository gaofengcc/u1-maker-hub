import { isIP } from "node:net";
import { startCadConversation } from "@/lib/cadChat.ts";
import { cadErrorResponse, readCadRequest } from "@/lib/cadHttp.ts";

const WINDOW_MS = 60_000;
const attempts = new Map<string, number[]>();
let sweepAt = 0;

function retryAfter(request: Request): number {
  // 公网入口应覆盖客户端提交的转发头。直连时 Next.js 会用连接地址补齐该头。
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded && isIP(forwarded) ? forwarded : "local";
  const now = Date.now();
  if (now >= sweepAt) {
    for (const [key, times] of attempts) {
      if (times[times.length - 1] <= now - WINDOW_MS) attempts.delete(key);
    }
    sweepAt = now + WINDOW_MS;
  }
  const recent = attempts.get(ip)?.filter((time) => time > now - WINDOW_MS) ?? [];
  if (recent.length >= 12) return Math.ceil((recent[0] + WINDOW_MS - now) / 1000);
  attempts.set(ip, [...recent, now]);
  return 0;
}

export async function POST(request: Request) {
  const seconds = retryAfter(request);
  if (seconds) {
    return Response.json({ error: "生成太频繁，请等一分钟再试。", code: "rate_limit" }, {
      status: 429,
      headers: { "Retry-After": String(seconds) },
    });
  }
  try {
    const { prompt } = await readCadRequest(request);
    if (typeof prompt !== "string" || !prompt.trim()) {
      return Response.json({ error: "请输入零件说明。", code: "prompt" }, { status: 400 });
    }
    return Response.json(await startCadConversation(prompt.trim()), { status: 201 });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
