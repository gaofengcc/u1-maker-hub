/**
 * 回归测试：真跑 src/lib/quietHours.ts 的编译产物，断言边界时刻与优先级。
 *
 * 为什么要编译：tsc 会把 `import type` 擦掉，所以 quietHours 的产物不依赖 store 的运行时，
 * 可以单独 node 执行。不要在这里重写一份算法 —— 抄一份再断言等于测自己。
 *
 * 用法（在仓库根目录）：
 *   ./node_modules/.bin/tsc --outDir /tmp/qbuild --module esnext --target es2022 \
 *     --moduleResolution bundler --noCheck --rewriteRelativeImportExtensions src/lib/quietHours.ts
 *   node scripts/verify-quiet-hours.mjs /tmp/qbuild
 */
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const outDir = process.argv[2] ?? "/tmp/qbuild";
const mod = await import(pathToFileURL(path.join(outDir, "quietHours.js")).href);
const { phaseAt, parseHhMm, inWindow } = mod;

const sleep = { enabled: true, start: "23:00", end: "07:00" };
const lowNoise = { enabled: true, start: "22:00", end: "23:00", speedPct: 60, cavityFanPct: 30 };
const cfg = { sleep, lowNoise };

const cases = [
  [22, 59, "lowNoise"],
  [23, 0, "sleep"],
  [23, 30, "sleep"],
  [0, 10, "sleep"],
  [6, 59, "sleep"],
  [7, 0, "normal"],
  [12, 0, "normal"],
  [21, 59, "normal"],
];

let bad = 0;
for (const [h, m, want] of cases) {
  const got = phaseAt(new Date(2026, 11, 1, h, m), cfg);
  if (got !== want) bad++;
  console.log(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}  期望 ${want.padEnd(8)} 实际 ${got.padEnd(8)} ${got === want ? "OK" : "FAIL"}`);
}

assert.equal(phaseAt(new Date(2026, 11, 1, 23, 30), {
  sleep: { ...sleep, enabled: false }, lowNoise: { ...lowNoise, enabled: false },
}), "normal", "两个窗口都关时必须是正常时段");
assert.equal(phaseAt(new Date(2026, 11, 1, 22, 45), {
  sleep: { enabled: true, start: "22:30", end: "23:30" }, lowNoise,
}), "sleep", "两个窗口重叠时休眠优先");
assert.equal(inWindow(new Date(2026, 11, 1, 12, 0), { enabled: true, start: "12:00", end: "12:00" }), false, "起止相同不生效");
assert.equal(inWindow(new Date(2026, 11, 1, 12, 0), { enabled: true, start: "09:00", end: "12:00" }), false, "右端点不含");
assert.equal(inWindow(new Date(2026, 11, 1, 11, 59), { enabled: true, start: "09:00", end: "12:00" }), true);
assert.equal(parseHhMm("25:99"), null);
assert.equal(parseHhMm("7:30"), null);
assert.equal(parseHhMm("07:30"), 450);

console.log(bad === 0 ? "\n8/8 时刻通过，优先级与边界断言通过" : `\n${bad} 个时刻不符`);
process.exit(bad === 0 ? 0 : 1);
