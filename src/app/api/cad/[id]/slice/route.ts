import { prepareCadSlice } from "@/lib/cad.ts";
import { cadErrorResponse, readCadRequest } from "@/lib/cadHttp.ts";
import { createJob } from "@/lib/jobs.ts";
import { resolveSite } from "@/lib/sites.ts";
import { DEFAULT_OPTIONS } from "@/lib/slicer.ts";
import { saveUpload } from "@/lib/uploads.ts";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { values, send } = await readCadRequest(request);
    const { title, stl } = await prepareCadSlice(id, values);
    // 切片任务保存独立 STL，后续改参数不会影响已提交的任务。
    const upload = await saveUpload(title + ".stl", stl, "cad");
    const job = createJob({
      site: resolveSite(),
      designId: 0,
      instanceId: 0,
      title,
      cover: "",
      mode: "fast",
      options: { ...DEFAULT_OPTIONS },
      plate: 0,
      upload: { id: upload.id, name: upload.name, kind: "stl" },
      filamentToTool: [0],
      send: send === true,
      print: false,
    });
    return Response.json({ jobId: job.id }, { status: 201 });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
