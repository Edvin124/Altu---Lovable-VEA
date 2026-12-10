import { describe, expect, it } from "vitest";
import { CHUNK_SAMPLES, decode, encode, StreamPlayer, STREAM_LATENCY_S } from "./stream";
import type { SyncClientT } from "./clock";

// Låtsas-AudioContext: räknar var bitarna schemaläggs.
function fakeCtx(now = 10) {
  const starts: number[] = [];
  const ctx = {
    currentTime: now,
    getOutputTimestamp: () => ({ contextTime: now, performanceTime: now * 1000 }),
    createBuffer: (_c: number, n: number, sr: number) => ({ duration: n / sr, copyToChannel() {} }),
    createBufferSource: () => ({ buffer: null, connect() {}, start: (t: number) => starts.push(t) }),
  };
  return { ctx: ctx as unknown as AudioContext, starts };
}
// Gemensam tid = lokal tid + 100 s
const sync: SyncClientT = { getSyncTime: (l) => l + 100, getLocalTime: (s) => s - 100 };

describe("stream", () => {
  it("en 2 s-bit ryms med marginal i Supabase gräns på 256 KB", () => {
    const d = encode(new Float32Array(CHUNK_SAMPLES).map((_, i) => Math.sin(i / 7) * 0.8));
    expect(d.length).toBeLessThan(256 * 1024 * 0.5);
  });

  it("kodar och avkodar ljud utan större fel", () => {
    const f = new Float32Array([0, 0.5, -0.5, 0.99, -1]);
    const back = decode(encode(f));
    // mu-law: felet är litet i förhållande till nivån (och exakt noll för tystnad)
    back.forEach((v, i) => expect(Math.abs(v - f[i]!)).toBeLessThan(0.03 * Math.abs(f[i]!) + 0.002));
  });

  it("spelar en bit vid klocktid + buffert + egen fördröjning", () => {
    const { ctx, starts } = fakeCtx(10);
    const p = new StreamPlayer(ctx, {} as AudioNode, () => sync, () => 20);
    p.push({ seq: 0, t: 110, sr: 24000, d: encode(new Float32Array(9600)) });
    expect(starts[0]).toBeCloseTo(10 + STREAM_LATENCY_S + 0.02, 6);
  });

  it("lägger bitarna kant i kant trots lite jitter i tidsstämplarna", () => {
    const { ctx, starts } = fakeCtx(10);
    const p = new StreamPlayer(ctx, {} as AudioNode, () => sync, () => 0);
    const d = encode(new Float32Array(9600));
    p.push({ seq: 0, t: 110, sr: 24000, d });
    p.push({ seq: 1, t: 110.4 + 0.005, sr: 24000, d }); // 5 ms jitter
    expect(starts[1]! - starts[0]!).toBeCloseTo(0.4, 9);
  });

  it("hoppar till rätt plats efter en tappad bit", () => {
    const { ctx, starts } = fakeCtx(10);
    const p = new StreamPlayer(ctx, {} as AudioNode, () => sync, () => 0);
    const d = encode(new Float32Array(9600));
    p.push({ seq: 0, t: 110, sr: 24000, d });
    p.push({ seq: 2, t: 110.8, sr: 24000, d });
    expect(starts[1]! - starts[0]!).toBeCloseTo(0.8, 6);
  });

  it("är tyst när den är pausad och spelar inte bitar som kommit för sent", () => {
    const { ctx, starts } = fakeCtx(10);
    const p = new StreamPlayer(ctx, {} as AudioNode, () => sync, () => 0);
    p.muted = true;
    p.push({ seq: 0, t: 110, sr: 24000, d: encode(new Float32Array(10)) });
    p.muted = false;
    p.push({ seq: 1, t: 100, sr: 24000, d: encode(new Float32Array(10)) }); // 10 s gammal
    expect(starts).toHaveLength(0);
  });
});
