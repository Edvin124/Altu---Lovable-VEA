// Gemensam klocka för alla enheter: serverns tid, mätt NTP-stil (se nedan).
// Används av mitten, högtalare och datorn som strömmar, så att alla menar samma sak med "nu".
import type { openParty } from "@/lib/party";

type Channel = ReturnType<typeof openParty>;

export type SyncClientT = {
  /** Gemensam tid (sekunder) -> lokal performance.now()-tid (sekunder). */
  getLocalTime: (sync: number) => number;
  /** Lokal performance.now()-tid (sekunder) -> gemensam tid (sekunder). */
  getSyncTime: (local: number) => number;
};

export type Clock = {
  /** Finns kvar för att anroparna inte ska behöva ändras. Gör inget längre. */
  attach: () => void;
  /** Startar synken. Löses när första mätserien är klar. */
  start: () => Promise<SyncClientT>;
  stop: () => void;
  get: () => SyncClientT | null;
};

// Varför servern och inte mitten-telefonen: förut var mitten klockserver via realtidskanalen.
// Varje mätning tog en rundtur via kanalen (ca 100 ms) och allt dog om mitten låste skärmen.
// Nu frågar varje enhet servern direkt, NTP-stil: skicka t0, få serverns tid, ta emot vid t1.
// Med kortast rundtur är felet högst halva rundturen, och vi väljer den bästa av flera försök.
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
    if (rtt > 800) return null; // kallstart eller dåligt nät: lita inte på den
    return { rtt, offset: t - (t0 + t1) / 2, at: t1 };
  }

  async function burst() {
    for (let i = 0; i < BURST && !stopped; i++) {
      try {
        const s = await sample();
        // Byt bara till en klart skarpare mätning. Varje byte flyttar klockan några ms, och det skulle
        // förstöra den akustiska synken. Långsam glidning fångas av omsynken var 30:e sekund.
        if (s && (!best || s.rtt < best.rtt - 2)) best = s;
      } catch { /* nätet hackade, nästa försök */ }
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

/** performance.now()-millisekunder -> AudioContext-sekunder, via ljudkortets egen tidsstämpel. */
// Synk utan ljud: getOutputTimestamp säger vilket sampel som hörs UR HÖGTALAREN vid en viss tid,
// så telefonens egen ljudfördröjning räknas bort automatiskt. Saknas den (äldre webbläsare)
// räknar vi bort outputLatency själva. Så hamnar telefoner med olika ljudfördröjning ändå i takt.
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

/** AudioContext-sekunder -> performance.now()-millisekunder. */
export function ctxToPerf(ctx: AudioContext, ctxSec: number) {
  const ts = ctx.getOutputTimestamp?.() ?? {};
  if (ts.contextTime === undefined || ts.performanceTime === undefined || ts.performanceTime === 0) {
    return performance.now() - (ctx.currentTime - ctxSec - outLatency(ctx)) * 1000;
  }
  return ts.performanceTime + (ctxSec - ts.contextTime) * 1000;
}
