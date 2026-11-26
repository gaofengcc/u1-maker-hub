import { connection } from "next/server";
import { listCadModels } from "@/lib/cad.ts";
import { cadErrorResponse } from "@/lib/cadHttp.ts";

export async function GET() {
  await connection();
  try {
    return Response.json(listCadModels(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
