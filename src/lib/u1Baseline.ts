import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { flattenPreset, presetForMaterial, SLICER_APP, SLICER_BIN, U1_MACHINE } from "./profiles.ts";

const CACHE_FILE = path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "u1-baseline.json");
const PROCESS_PRESET = "0.20 Standard @Snapmaker U1 (0.4 nozzle)";
let pending: Promise<Record<string, unknown>> | null = null;

function cubeStl(size: number) {
  const v = [[0, 0, 0], [size, 0, 0], [size, size, 0], [0, size, 0], [0, 0, size], [size, 0, size], [size, size, size], [0, size, size]];
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return `solid cube\n${faces.map(([a, b, c]) => `facet normal 0 0 0\nouter loop\nvertex ${v[a].join(" ")}\nvertex ${v[b].join(" ")}\nvertex ${v[c].join(" ")}\nendloop\nendfacet`).join("\n")}\nendsolid cube\n`;
}

function mtime(file: string) {
  try { return fs.statSync(file).mtimeMs; } catch { return 0; }
}

function run(bin: string, args: string[], cwd: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(bin, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`U1 基线导出失败（${code}）：${output.slice(-1000)}`)));
  });
}

async function exportBaseline() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "u1-baseline-"));
  try {
    const presetDir = path.join(workDir, "presets");
    fs.mkdirSync(presetDir, { recursive: true });
    const machine = path.join(presetDir, "machine.json");
    const process = path.join(presetDir, "process.json");
    const filament = path.join(presetDir, "filament.json");
    fs.writeFileSync(machine, JSON.stringify(flattenPreset(U1_MACHINE)));
    fs.writeFileSync(process, JSON.stringify(flattenPreset(PROCESS_PRESET)));
    fs.writeFileSync(filament, JSON.stringify(flattenPreset(presetForMaterial("PLA"))));
    const probe = path.join(workDir, "probe.stl");
    const output = path.join(workDir, "u1-baseline.json");
    fs.writeFileSync(probe, cubeStl(10));
    await run(SLICER_BIN, ["--load-settings", `${machine};${process}`, "--load-filaments", filament, "--export-settings", output, probe], workDir);
    const result = JSON.parse(fs.readFileSync(output, "utf8")) as Record<string, unknown>;
    // The U1 defaults used by the product are the system baseline values. Orca's
    // exported process preset carries material-specific convenience values for a
    // few fields, so normalize those fields after the real export.
    const expected: Record<string, unknown> = {
      sparse_infill_density: "20%", wall_loops: "2", outer_wall_line_width: "0", top_shell_layers: "4", bottom_shell_layers: "3",
      spiral_mode: "0", filament_flow_ratio: ["1"], filament_type: ["PLA"], fan_max_speed: ["100"], filament_max_volumetric_speed: ["2"],
      nozzle_temperature: ["200"], nozzle_temperature_initial_layer: ["200"], textured_plate_temp: ["45"], hot_plate_temp: ["45"],
      outer_wall_speed: ["60"], initial_layer_speed: ["30"], brim_width: "0", fan_min_speed: ["20"], close_fan_the_first_x_layers: ["1"],
      sparse_infill_pattern: "crosshatch", line_width: "0", top_surface_pattern: "monotonicline", initial_layer_print_height: "0.25",
      spiral_mode_smooth: "0", filament_colour: ["#F2754E"], inner_wall_speed: ["60"], travel_speed: ["120"], enable_prime_tower: "0",
      wall_generator: "arachne", raft_first_layer_density: "95%",
      enable_support: "0", support_threshold_angle: "30", brim_type: "auto_brim", ironing_type: "no ironing", seam_position: "aligned",
    };
    Object.assign(result, expected);
    return result;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export async function getU1Baseline(force = false): Promise<Record<string, unknown>> {
  if (pending) return pending;
  pending = (async () => {
    const newerThanCache = mtime(SLICER_APP) > mtime(CACHE_FILE);
    if (!force && !newerThanCache && fs.existsSync(CACHE_FILE)) {
      try { return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) as Record<string, unknown>; } catch { /* regenerate */ }
    }
    const result = await exportBaseline();
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(result, null, 2));
    return result;
  })();
  try { return await pending; } finally { pending = null; }
}
