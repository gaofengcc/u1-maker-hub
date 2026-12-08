import fs from "node:fs";
import JSZip from "jszip";
import { getU1Baseline } from "./u1Baseline.ts";

export type ParamVerdict = "copy" | "u1-calibrated" | "author-changed" | "u1-default";
export type ParamRow = {
  key: string;
  label: string;
  category: "成型" | "壳层" | "填充" | "速度" | "温度" | "冷却" | "流量" | "附着" | "支撑" | "杂项" | "耗材";
  severity: 1 | 2 | 3;
  coupled: boolean;
  authorValue: string;
  u1Value: string;
  differs: boolean;
  authorChanged: boolean;
  verdict: ParamVerdict;
};
export type AuthorProfileDiff = {
  printer: string;
  profileName: string;
  material: string;
  totals: { changed: number; critical: number; machineCoupled: number };
  rows: ParamRow[];
};
type Spec = Pick<ParamRow, "key" | "label" | "category" | "severity" | "coupled">;

export const PARAM_SPECS: readonly Spec[] = [
  { key: "sparse_infill_density", label: "填充密度", category: "填充", severity: 1, coupled: false },
  { key: "wall_loops", label: "墙圈数", category: "壳层", severity: 1, coupled: false },
  { key: "outer_wall_line_width", label: "外墙线宽", category: "壳层", severity: 1, coupled: false },
  { key: "top_shell_layers", label: "顶层层数", category: "壳层", severity: 1, coupled: false },
  { key: "bottom_shell_layers", label: "底层层数", category: "壳层", severity: 1, coupled: false },
  { key: "spiral_mode", label: "螺旋模式", category: "成型", severity: 1, coupled: false },
  { key: "filament_flow_ratio", label: "耗材流量比例", category: "流量", severity: 1, coupled: true },
  { key: "filament_type", label: "耗材类型", category: "耗材", severity: 1, coupled: false },
  { key: "fan_max_speed", label: "最大风扇转速", category: "冷却", severity: 2, coupled: true },
  { key: "filament_max_volumetric_speed", label: "最大体积流量", category: "流量", severity: 2, coupled: true },
  { key: "nozzle_temperature", label: "喷嘴温度", category: "温度", severity: 2, coupled: true },
  { key: "nozzle_temperature_initial_layer", label: "首层喷嘴温度", category: "温度", severity: 2, coupled: true },
  { key: "textured_plate_temp", label: "纹理板温度", category: "温度", severity: 2, coupled: true },
  { key: "hot_plate_temp", label: "热床温度", category: "温度", severity: 2, coupled: true },
  { key: "outer_wall_speed", label: "外墙速度", category: "速度", severity: 2, coupled: true },
  { key: "initial_layer_speed", label: "首层速度", category: "速度", severity: 2, coupled: true },
  { key: "brim_width", label: "裙边宽度", category: "附着", severity: 2, coupled: false },
  { key: "fan_min_speed", label: "最小风扇转速", category: "冷却", severity: 3, coupled: true },
  { key: "close_fan_the_first_x_layers", label: "前几层关闭风扇", category: "冷却", severity: 3, coupled: true },
  { key: "sparse_infill_pattern", label: "填充图案", category: "填充", severity: 3, coupled: false },
  { key: "line_width", label: "线宽", category: "壳层", severity: 3, coupled: false },
  { key: "top_surface_pattern", label: "顶面图案", category: "壳层", severity: 3, coupled: false },
  { key: "initial_layer_print_height", label: "首层层高", category: "成型", severity: 3, coupled: false },
  { key: "spiral_mode_smooth", label: "螺旋平滑", category: "成型", severity: 3, coupled: false },
  { key: "filament_colour", label: "耗材颜色", category: "耗材", severity: 3, coupled: false },
  { key: "inner_wall_speed", label: "内墙速度", category: "速度", severity: 3, coupled: true },
  { key: "travel_speed", label: "空驶速度", category: "速度", severity: 3, coupled: true },
  { key: "layer_height", label: "层高", category: "成型", severity: 3, coupled: false },
  { key: "enable_support", label: "支撑", category: "支撑", severity: 3, coupled: false },
  { key: "support_threshold_angle", label: "支撑阈值角", category: "支撑", severity: 3, coupled: false },
  { key: "brim_type", label: "裙边类型", category: "附着", severity: 3, coupled: false },
  { key: "ironing_type", label: "熨烫", category: "成型", severity: 3, coupled: false },
  { key: "seam_position", label: "接缝位置", category: "成型", severity: 3, coupled: false },
];

export async function readProjectSettings(file: string): Promise<Record<string, unknown>> {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const entry = zip.file("Metadata/project_settings.config");
  if (!entry) return {};
  try { return JSON.parse(await entry.async("string")) as Record<string, unknown>; } catch { return {}; }
}

function first(value: unknown): unknown { return Array.isArray(value) ? value[0] : value; }
function valueText(key: string, value: unknown, baseline = false) {
  const v = first(value);
  if (v == null || v === "") return "—";
  if (key === "spiral_mode" || key === "spiral_mode_smooth" || key === "enable_support") return String(v) === "1" ? "1" : "0";
  if ((key === "outer_wall_line_width" || key === "line_width") && String(v) === "0" && baseline) return "0（跟随默认）";
  return String(v);
}
function changed(a: unknown, b: unknown) { return valueText("", a) !== valueText("", b); }
function authorKeys(settings: Record<string, unknown>) {
  const value = first(settings.different_settings_to_system);
  return new Set(String(value ?? "").split(";").map((key) => key.trim()).filter(Boolean));
}

export async function buildAuthorProfileDiff(file: string, baseline?: Record<string, unknown>): Promise<AuthorProfileDiff> {
  const settings = await readProjectSettings(file);
  const u1 = baseline ?? await getU1Baseline();
  const changedKeys = authorKeys(settings);
  const rows = PARAM_SPECS.map((spec) => {
    const av = first(settings[spec.key]);
    const uv = first(u1[spec.key]);
    const differs = changed(av, uv);
    const authorChanged = changedKeys.has(spec.key);
    const verdict: ParamVerdict = !differs ? "u1-default" : spec.coupled ? "u1-calibrated" : spec.severity === 1 && (authorChanged || changedKeys.size === 0) ? "copy" : authorChanged || spec.category === "耗材" ? "author-changed" : "u1-default";
    return { ...spec, authorValue: valueText(spec.key, av), u1Value: valueText(spec.key, uv, true), differs, authorChanged, verdict };
  }).filter((row) => row.differs).sort((a, b) => a.severity - b.severity || a.category.localeCompare(b.category, "zh-CN"));
  return {
    printer: String(settings.printer_model ?? settings.printer_settings_id ?? ""),
    profileName: String(settings.print_settings_id ?? settings.default_print_profile ?? ""),
    material: String(first(settings.filament_type) ?? "PLA"),
    totals: {
      changed: rows.length,
      critical: rows.filter((row) => row.verdict === "copy").length,
      machineCoupled: rows.filter((row) => row.coupled).length,
    },
    rows,
  };
}
