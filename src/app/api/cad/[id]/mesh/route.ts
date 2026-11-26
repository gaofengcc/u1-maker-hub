import { readCadStl } from "@/lib/cad.ts";
import { cadErrorResponse } from "@/lib/cadHttp.ts";
import { encodeMesh } from "@/lib/meshFile.ts";
import { parseStl } from "@/lib/stl.ts";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const revision = new URL(request.url).searchParams.get("render") ?? undefined;
    const { stl } = readCadStl(id, revision);
    const mesh = encodeMesh(parseStl(stl));
    return new Response(new Uint8Array(mesh), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(mesh.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
