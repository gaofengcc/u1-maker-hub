import { cavityFanSpeed, getStatus, runGcode } from "./printer.ts";
import { phaseAt } from "./quietHours.ts";
import { readSettings } from "./store.ts";

// 只在低噪档首次需要调整风扇时保存原值，恢复后清空。
let cavityBaseline: number | null = null;
let lastWarningAt = 0;
const WARNING_INTERVAL_MS = 10 * 60_000;

function warnThrottled(error: unknown) {
  const now = Date.now();
  if (now - lastWarningAt < WARNING_INTERVAL_MS) return;
  lastWarningAt = now;
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[noiseProfile] ${message}`);
}

function boundedSetting(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** 每次 tick 按当前时段调整打印速度和腔体风扇，命令执行失败时静默结束本次 tick。 */
export async function applyNoiseProfile(now = new Date()): Promise<void> {
  try {
    const settings = readSettings();
    const phase = phaseAt(now, settings.quietHours);
    const status = await getStatus();
    const printing = status.state === "printing" || status.state === "paused";

    if (printing && phase === "lowNoise") {
      const lowNoise = settings.quietHours?.lowNoise;
      const speedPct = boundedSetting(lowNoise?.speedPct, 20, 100, 60);
      const cavityFanPct = boundedSetting(lowNoise?.cavityFanPct, 0, 100, 30);
      const targetSpeed = speedPct / 100;
      if (Math.abs(status.speedFactor - targetSpeed) > 0.01) await runGcode(`M220 S${speedPct}`);

      // 记录基线必须先于设定低噪档，且一次低噪时段只记录一次。
      if (cavityBaseline === null) {
        const current = await cavityFanSpeed();
        if (current === null) return;
        cavityBaseline = current;
      }
      await runGcode(`SET_FAN_SPEED FAN=cavity_fan SPEED=${cavityFanPct / 100}`);
      return;
    }

    if (printing) {
      if (Math.abs(status.speedFactor - 1) > 0.01) await runGcode("M220 S100");
      if (cavityBaseline !== null) {
        const baseline = cavityBaseline;
        await runGcode(`SET_FAN_SPEED FAN=cavity_fan SPEED=${baseline}`);
        cavityBaseline = null;
      }
      return;
    }

    // 空闲时只清除可能残留的速度倍率。
    // 腔体风扇交给固件（PRINT_END 会自己复位），这里直接丢弃基线：
    // 否则打印在低噪时段内结束时基线会留到下一轮，恢复时把风扇写回旧值导致空转。
    cavityBaseline = null;
    if (Math.abs(status.speedFactor - 1) > 0.01) await runGcode("M220 S100");
  } catch (error) {
    warnThrottled(error);
  }
}
