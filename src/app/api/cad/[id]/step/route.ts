import { exportCadStep } from "@/lib/cad.ts";
import { cadErrorResponse } from "@/lib/cadHttp.ts";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const step = await exportCadStep(id);
    return new Response(new Uint8Array(step), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(step.length),
        "Content-Disposition": 'attachment; filename="' + id + '.step"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
