import { createCadModel } from "@/lib/cad.ts";
import { cadErrorResponse, readCadRequest } from "@/lib/cadHttp.ts";
import { findTemplate } from "@/lib/cadTemplates.ts";

export async function POST(request: Request) {
  try {
    const body = await readCadRequest(request);
    const templateId = body.templateId;
    if (typeof templateId !== "string" || !templateId.trim()) {
      return Response.json({ error: "templateId 必须是字符串。", code: "template" }, { status: 400 });
    }
    const template = findTemplate(templateId);
    if (!template) {
      return Response.json({ error: "内置模板不存在。", code: "not_found" }, { status: 404 });
    }
    // createCadModel 需要 title 字段，模板用的是 name，这里做一次映射
    const input = {
      title: template.name,
      summary: template.summary,
      params: template.params,
      script: template.script,
    };
    return Response.json(await createCadModel(`内置模板：${template.name}`, input, body.values), { status: 201 });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
