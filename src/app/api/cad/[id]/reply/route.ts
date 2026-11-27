import { replyCadConversation } from "@/lib/cadChat.ts";
import { cadErrorResponse, readCadRequest } from "@/lib/cadHttp.ts";

/** 回答 AI 的反问，或在已有模型上提出修改要求。两者走同一条路径。 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readCadRequest(request);
    const message = body.message;
    if (typeof message !== "string" || !message.trim()) {
      return Response.json({ error: "请输入内容。", code: "message" }, { status: 400 });
    }
    return Response.json(await replyCadConversation(id, message.trim()), { status: 200 });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
