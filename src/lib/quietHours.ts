import type { QuietHours, QuietWindow } from "./store.ts";

// 便于客户端只依赖时段模块，同时复用设置存储中的唯一类型定义。
export type { QuietHours, QuietWindow } from "./store.ts";

export type Phase = "sleep" | "lowNoise" | "normal";

/** 把严格的本地 HH:MM 文本转换成当日分钟数；非法文本返回 null。 */
export function parseHhMm(value: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(value)) return null;
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** 判断本地时间是否落在一个启用的窗口中，窗口右端点不包含在内。 */
export function inWindow(now: Date, window?: QuietWindow): boolean {
  if (!window?.enabled) return false;
  const start = parseHhMm(window.start);
  const end = parseHhMm(window.end);
  if (start == null || end == null || start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  return start < end ? current >= start && current < end : current >= start || current < end;
}

/** 休眠窗口优先于低噪窗口，两个窗口都未命中时返回正常时段。 */
export function phaseAt(now: Date, config?: QuietHours): Phase {
  if (inWindow(now, config?.sleep)) return "sleep";
  if (inWindow(now, config?.lowNoise)) return "lowNoise";
  return "normal";
}

export function phaseLabel(phase: Phase): string {
  if (phase === "sleep") return "休眠时段";
  if (phase === "lowNoise") return "低噪时段";
  return "正常";
}
