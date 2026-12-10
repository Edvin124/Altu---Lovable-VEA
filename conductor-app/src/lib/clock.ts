// Shared clock for every device: the server's time, measured NTP-style (see below).
// Used by the center, the speakers and the streaming computer, so everyone means the same thing by "now".
import type { openParty } from "@/lib/party";

type Channel = ReturnType<typeof openParty>;

export type SyncClientT = {
  /** Shared time (seconds) -> local performance.now() time (seconds). */
  getLocalTime: (sync: number) => number;
  /** Local performance.now() time (seconds) -> shared time (seconds). */
  getSyncTime: (local: number) => number;
};

export type Clock = {
  /** Kept so callers do not have to change. Does nothing any more. */
  attach: () => void;
  /** Starts syncing. Resolves when the first burst of samples is done. */
  start: () => Promise<SyncClientT>;
  stop: () => void;
  get: () => SyncClientT | null;
};

// Why the server and not the center phone: the center used to be the clock server over the realtime channel.
// Every sample took a round trip through the channel (about 100 ms), and everything died if the center locked its screen.
// Now every device asks the server directly, NTP-style: send at t0, get the server's time, receive at t1.
// The error is at most half the round trip, so we keep the shortest round trip out of several tries.
const BURST = 8;
const REFRESH_MS = 15000;

type Sample = { rtt: number; offset: number; at: number };

export function createClock(_ch: Channel, _phoneId: string, onPrecisionMs?: (ms: number) => void): Clock {
  let best: Sample | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;
  const api: SyncClientT = {
    getSyncTime: (local) => (local * 1000 + (best?.offset ?? 0)) / 1000,
    getLocalTime: (sync) => (sync * 1000 - (best?.offset ?? 0)) / 1000,
  };

  async function sample(): Promise<Sample | null> {
    const { serverNow } = await import("@/lib/time.functions");
    const t0 = performance.now();
    const { t } = await serverNow();
    const t1 = performance.now();
    const rtt = t1 - t0;
    if (rtt > 800) return null; // cold start or bad network: do not trust it
    return { rtt, offset: t - (t0 + t1) / 2, at: t1 };
  }

  async function burst() {
    for (let i = 0; i < BURST && !stopped; i++) {
      try {
        const s = await sample();
        // Only switch to a clearly sharper sample. Every switch moves the clock a few ms, which would
        // ruin the acoustic sync. Slow drift is caught by the re-sync every 30 seconds.
        if (s && (!best || s.rtt < best.rtt - 2)) best = s;
      } catch { /* the network hiccuped, try the next one */ }
    }
    if (best) onPrecisionMs?.(best.rtt / 2);
  }

  return {
    attach() {},
    async start() {
      stopped = false;
      await burst();
      timer = setInterval(() => void burst(), REFRESH_MS);
      return api;
    },
    stop() { stopped = true; if (timer) clearInterval(timer); },
    get: () => (best ? api : null),
  };
}

/** performance.now() milliseconds -> AudioContext seconds, using the audio hardware's own timestamp. */
// Sync without sound: getOutputTimestamp says which sample is coming OUT OF THE SPEAKER at a given time,
// so the phone's own output latency is subtracted automatically. If it is missing (older browsers),
// we subtract outputLatency ourselves. That way phones with different output latency still play in step.
function outLatency(ctx: AudioContext) {
  const c = ctx as AudioContext & { outputLatency?: number };
  return c.outputLatency || c.baseLatency || 0;
}

export function perfToCtx(ctx: AudioContext, perfMs: number) {
  const ts = ctx.getOutputTimestamp?.() ?? {};
  if (ts.contextTime === undefined || ts.performanceTime === undefined || ts.performanceTime === 0) {
    return ctx.currentTime + (perfMs - performance.now()) / 1000 - outLatency(ctx);
  }
  return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
}

/** AudioContext seconds -> performance.now() milliseconds. */
export function ctxToPerf(ctx: AudioContext, ctxSec: number) {
  const ts = ctx.getOutputTimestamp?.() ?? {};
  if (ts.contextTime === undefined || ts.performanceTime === undefined || ts.performanceTime === 0) {
    return performance.now() - (ctx.currentTime - ctxSec - outLatency(ctx)) * 1000;
  }
  return ts.performanceTime + (ctxSec - ts.contextTime) * 1000;
}
