import { connection } from "next/server";
import { CAD_TEMPLATES } from "@/lib/cadTemplates.ts";
import { cadErrorResponse } from "@/lib/cadHttp.ts";

export async function GET() {
  await connection();
  try {
    return Response.json(CAD_TEMPLATES.map(({ scad: _scad, ...template }) => template), {
      headers: { "Cache-Control": "public, max-age=3600" },
    });
  } catch (err) {
    return cadErrorResponse(err);
  }
}
