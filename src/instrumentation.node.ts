import net from "node:net";

/**
 * Node tries IPv6 and IPv4 addresses in turn and gives each connection attempt only 250 ms. The
 * production container has no IPv6 route, and on a slow home link the IPv4 handshake to MakerWorld
 * can take longer than that, so every attempt was cut off and fetch failed while curl worked.
 */
net.setDefaultAutoSelectFamilyAttemptTimeout(2500);

// 每 30 秒把打印机拨到当前时段的噪音档位；NOISE_PROFILE=0 可整体关闭。
const g = globalThis as { __u1NoiseTimer?: ReturnType<typeof setInterval> };
if (!g.__u1NoiseTimer && process.env.NOISE_PROFILE !== "0") {
  g.__u1NoiseTimer = setInterval(() => {
    void import("./lib/noiseProfile.ts").then((module) => module.applyNoiseProfile());
  }, 30_000);
  g.__u1NoiseTimer.unref?.();
}
