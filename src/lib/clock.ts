// Gemensam klocka: mitten kör SyncServer (@ircam/sync), alla andra kör SyncClient.
// Används av högtalare och av datorn som strömmar, så att alla menar samma sak med "nu".
import type { openParty } from "@/lib/party";

type Channel = ReturnType<typeof openParty>;

export type SyncClientT = {
  start: (send: unknown, receive: unknown, report: unknown) => void;
  stop: () => void;
  getLocalTime: (sync?: number) => number;
  getSyncTime: (local?: number) => number;
};

export type Clock = {
  /** Anropa FÖRE ch.subscribe(), så att pong-lyssnaren finns från start. */
  attach: () => void;
  /** Anropa när kanalen är SUBSCRIBED. */
  start: () => Promise<SyncClientT>;
  stop: () => void;
  get: () => SyncClientT | null;
};

export function createClock(ch: Channel, phoneId: string, onPrecisionMs?: (ms: number) => void): Clock {
  let sync: SyncClientT | null = null;
  let pongCb: ((id: number, a: number, b: number, c: number) => void) | null = null;
  return {
    attach() {
      ch.on("broadcast", { event: "pong" }, ({ payload }) => {
        if (payload.phoneId !== phoneId || !pongCb) return;
        pongCb(payload.pingId, payload.t0, payload.serverPingTime, payload.serverPongTime);
      });
    },
    async start() {
      const mod = await import("@ircam/sync");
      const SyncClient = (mod as unknown as { SyncClient: new (f: () => number, o?: object) => SyncClientT }).SyncClient;
      sync = new SyncClient(() => performance.now() / 1000, { pingSeriesDelay: { min: 3, max: 6 }, pingSeriesPeriod: 0.15 });
      sync.start(
        (pingId: number, clientPingTime: number) => {
          ch.send({ type: "broadcast", event: "ping", payload: { phoneId, t0: clientPingTime, pingId } });
        },
        (cb: typeof pongCb) => { pongCb = cb; },
        (report: { travelDuration?: number; connection?: string }) => {
          if (report.connection === "online" && report.travelDuration !== undefined) onPrecisionMs?.(report.travelDuration * 500);
        },
      );
      return sync;
    },
    stop() { sync?.stop(); },
    get: () => sync,
  };
}

/** performance.now()-millisekunder -> AudioContext-sekunder, via ljudkortets egen tidsstämpel. */
export function perfToCtx(ctx: AudioContext, perfMs: number) {
  const ts = ctx.getOutputTimestamp();
  if (ts.contextTime === undefined || ts.performanceTime === undefined || ts.performanceTime === 0) {
    return ctx.currentTime + (perfMs - performance.now()) / 1000;
  }
  return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
}

/** AudioContext-sekunder -> performance.now()-millisekunder. */
export function ctxToPerf(ctx: AudioContext, ctxSec: number) {
  const ts = ctx.getOutputTimestamp();
  if (ts.contextTime === undefined || ts.performanceTime === undefined || ts.performanceTime === 0) {
    return performance.now() - (ctx.currentTime - ctxSec) * 1000;
  }
  return ts.performanceTime + (ctxSec - ts.contextTime) * 1000;
}
