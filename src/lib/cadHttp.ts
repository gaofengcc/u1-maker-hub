import { CadError } from "./cadRender.ts";

export function cadErrorResponse(err: unknown): Response {
  if (err instanceof CadError) {
    return Response.json({ error: err.message, code: err.code, raw: err.raw }, { status: err.status });
  }
  console.error(err);
  return Response.json({ error: "零件服务暂时不可用。", code: "internal" }, { status: 500 });
}

export async function readCadRequest(request: Request): Promise<Record<string, unknown>> {
  try {
    const text = await request.text();
    const body: unknown = text.trim() ? JSON.parse(text) : {};
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // 下面统一返回请求格式错误。
  }
  throw new CadError("请求必须是 JSON 对象。", 400, "request");
}
