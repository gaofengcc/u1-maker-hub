import { readCadStl } from "@/lib/cad.ts";
import { cadErrorResponse } from "@/lib/cadHttp.ts";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const revision = new URL(request.url).searchParams.get("render") ?? undefined;
    const { stl } = readCadStl(id, revision);
    return new Response(new Uint8Array(stl), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(stl.length),
        "Content-Disposition": 'attachment; filename="' + id + '.stl"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
