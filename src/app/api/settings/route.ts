import { NextResponse } from "next/server";
import { publicSettings, readSettings, writeSettings } from "@/lib/store.ts";
import { readJson } from "@/lib/http.ts";
import type { ToolLoad } from "@/lib/slicer.ts";
import { DEFAULT_PRICE_PER_KG } from "@/lib/format.ts";
import { isPlugRef } from "@/lib/homeassistant.ts";
import { resolveSite } from "@/lib/sites.ts";
import { checkLanTarget } from "@/lib/lanOnly.ts";
import { parseHhMm } from "@/lib/quietHours.ts";

export async function GET() {
  return NextResponse.json(publicSettings());
}

/**
 * Saves the printer address, the Home Assistant plug and what is loaded in each toolhead, with its price.
 * The Bambu token is managed by /api/auth/token. An empty Home Assistant token keeps the saved one; null removes it.
 */
export async function PUT(req: Request) {
  if (process.env.DEMO_MODE === "1") return NextResponse.json(publicSettings());
  const body = await readJson<{
    printerHost?: string; tools?: ToolLoad[]; haUrl?: string; haToken?: string | null; haPlug?: string; site?: string;
    aiEnabled?: boolean; aiBaseUrl?: string; aiModel?: string; aiKey?: string | null;
    quietHours?: { sleep?: unknown; lowNoise?: unknown };
  }>(req);
  const patch: Parameters<typeof writeSettings>[0] = {
    site: body.site ? resolveSite(body.site) : readSettings().site ?? resolveSite(),
  };
  if (body.quietHours && typeof body.quietHours === "object") {
    const current = readSettings().quietHours ?? {};
    const next = { ...current };
    const sleep = body.quietHours.sleep;
    if (isQuietWindow(sleep)) next.sleep = sleep;
    const lowNoise = body.quietHours.lowNoise;
    if (isLowNoiseWindow(lowNoise)) next.lowNoise = lowNoise;
    patch.quietHours = next;
  }
  if (typeof body.printerHost === "string") {
    const host = body.printerHost.trim();
    if (host && !/^(https?:\/\/)?[\w.-]+(:\d+)?\/?$/.test(host)) {
      return NextResponse.json({ error: "Use an address like 192.168.1.42 or u1.local:7125." }, { status: 400 });
    }
    // 服务端会主动去请求这个地址，因此只允许局域网目标，避免被当成 SSRF 跳板。
    if (host) {
      const check = checkLanTarget(host);
      if (!check.ok) return NextResponse.json({ error: `Printer address rejected: ${check.reason}` }, { status: 400 });
    }
    patch.printerHost = host;
  }
  if (typeof body.haUrl === "string") {
    const url = body.haUrl.trim().replace(/\/+$/, "");
    if (url && !/^https?:\/\/[\w.-]+(:\d+)?$/.test(url)) {
      return NextResponse.json({ error: "Use a Home Assistant address like http://homeassistant.local:8123." }, { status: 400 });
    }
    if (url) {
      const check = checkLanTarget(url);
      if (!check.ok) return NextResponse.json({ error: `Home Assistant address rejected: ${check.reason}` }, { status: 400 });
    }
    patch.haUrl = url;
  }
  if (typeof body.haPlug === "string") {
    const plug = body.haPlug.trim();
    if (plug && !isPlugRef(plug)) {
      return NextResponse.json({ error: "Use the plug's entity id (switch.…) or its device id from the Home Assistant device page." }, { status: 400 });
    }
    patch.haPlug = plug;
  }
  if (body.haToken === null) patch.haToken = undefined;
  else if (typeof body.haToken === "string" && body.haToken.trim()) patch.haToken = body.haToken.trim();
  // AI 接口：key 留空=保持原值，null=清除；只存 data/settings.json（0o600，且该目录不入库）。
  if (typeof body.aiEnabled === "boolean" || typeof body.aiBaseUrl === "string" || typeof body.aiModel === "string" || body.aiKey !== undefined) {
    const saved = readSettings().ai ?? {};
    const nextAi = { ...saved };
    if (typeof body.aiEnabled === "boolean") nextAi.enabled = body.aiEnabled;
    if (typeof body.aiBaseUrl === "string") {
      const url = body.aiBaseUrl.trim().replace(/\/+$/, "");
      if (url && !/^https?:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(url)) {
        return NextResponse.json({ error: "接口地址要像 https://api.deepseek.com/v1" }, { status: 400 });
      }
      nextAi.baseUrl = url || undefined;
    }
    if (typeof body.aiModel === "string") nextAi.model = body.aiModel.trim() || undefined;
    if (body.aiKey === null) nextAi.apiKey = undefined;
    else if (typeof body.aiKey === "string" && body.aiKey.trim()) nextAi.apiKey = body.aiKey.trim();
    patch.ai = nextAi;
  }
  if (Array.isArray(body.tools) && body.tools.length === 4) {
    patch.tools = body.tools.map((t) => {
      const price = Number(t.pricePerKg);
      return {
        preset: String(t.preset),
        color: /^#[0-9a-fA-F]{6}$/.test(t.color) ? t.color.toUpperCase() : "#FFFFFF",
        pricePerKg: Number.isFinite(price) && price >= 0 ? Math.min(1000, Math.round(price * 100) / 100) : DEFAULT_PRICE_PER_KG,
      };
    });
  }
  writeSettings(patch);
  return NextResponse.json(publicSettings());
}

export const POST = PUT;

function isQuietWindow(value: unknown): value is { enabled: boolean; start: string; end: string } {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.enabled === "boolean" && typeof item.start === "string" && parseHhMm(item.start) !== null && typeof item.end === "string" && parseHhMm(item.end) !== null;
}

function isLowNoiseWindow(value: unknown): value is { enabled: boolean; start: string; end: string; speedPct: number; cavityFanPct: number } {
  if (!isQuietWindow(value)) return false;
  const item = value as Record<string, unknown>;
  return Number.isInteger(item.speedPct) && Number(item.speedPct) >= 20 && Number(item.speedPct) <= 100 && Number.isInteger(item.cavityFanPct) && Number(item.cavityFanPct) >= 0 && Number(item.cavityFanPct) <= 100;
}
