import { rerenderCadModel } from "@/lib/cad.ts";
import { cadErrorResponse, readCadRequest } from "@/lib/cadHttp.ts";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { values } = await readCadRequest(request);
    return Response.json(await rerenderCadModel(id, values));
  } catch (err) {
    return cadErrorResponse(err);
  }
}
