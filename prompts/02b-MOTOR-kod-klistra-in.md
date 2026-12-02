# MOTOR: klistra in i Lovable 2 (efter PROMPT 2)

Kopiera ALLT mellan linjerna nedan och skicka som en prompt i Lovable 2.

---

Replace the contents of src/engine/ with EXACTLY the files below (keep these file names, do not rewrite the logic). Add the npm dependency "fft.js" version 4.0.4. Then wire the /lab page to use these functions: openMic(), startRecorder(), createChirp(48000), emitChirp(), findArrivals(recorder.getLast(1500), chirp, ctx.sampleRate, 2) and twoWayDistanceM(). On each phone the earlier of the two arrivals is phone A's chirp and the later is phone B's chirp. So phone A reports aSelf = first, aOther = second; phone B reports aOther = first, aSelf = second. Create the AudioContext with { sampleRate: 48000 }. Show the confidence of both arrivals; if either is below 8, show "För svag signal – höj volymen eller flytta närmare" instead of a distance.

### src/engine/chirp.ts
```ts
// Ultraljudssvep (linjär chirp) med Hann-fönster.
// Varför chirp och inte ren ton: ett svep ger en skarp topp i korskorrelationen,
// så ankomsttiden kan bestämmas på delar av en millisekund även med eko och brus.
export const CHIRP_F0 = 17500;
export const CHIRP_F1 = 20000;
export const CHIRP_MS = 40;

export function createChirp(
  sampleRate: number,
  f0 = CHIRP_F0,
  f1 = CHIRP_F1,
  durationMs = CHIRP_MS,
): Float32Array {
  const n = Math.round((sampleRate * durationMs) / 1000);
  const out = new Float32Array(n);
  const T = n / sampleRate;
  const k = (f1 - f0) / T; // svephastighet Hz/s
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const phase = 2 * Math.PI * (f0 * t + 0.5 * k * t * t);
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    out[i] = Math.sin(phase) * hann;
  }
  return out;
}
```

### src/engine/correlate.ts
```ts
// Matchat filter: hittar var chirpen finns i en inspelning via korskorrelation i frekvensdomänen.
// FFT:n kommer från fft.js (öppen källkod) i stället för en egen implementation.
// @ts-ignore fft.js saknar typer
import FFT from "fft.js";

export type Arrival = { sample: number; timeMs: number; confidence: number };

function nextPow2(n: number) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** Korskorrelationens belopp för varje fördröjning 0..signal.length-1. */
export function crossCorrelate(signal: Float32Array, template: Float32Array): Float32Array {
  const size = nextPow2(signal.length + template.length);
  const fft = new FFT(size);
  const a = fft.createComplexArray();
  const b = fft.createComplexArray();
  const sIn = new Array(size).fill(0);
  const tIn = new Array(size).fill(0);
  for (let i = 0; i < signal.length; i++) sIn[i] = signal[i];
  for (let i = 0; i < template.length; i++) tIn[i] = template[i];
  fft.realTransform(a, sIn);
  fft.completeSpectrum(a);
  fft.realTransform(b, tIn);
  fft.completeSpectrum(b);
  // A * conj(B) ger korrelation (inte faltning)
  const prod = fft.createComplexArray();
  for (let i = 0; i < size; i++) {
    const ar = a[2 * i], ai = a[2 * i + 1], br = b[2 * i], bi = b[2 * i + 1];
    prod[2 * i] = ar * br + ai * bi;
    prod[2 * i + 1] = ai * br - ar * bi;
  }
  const res = fft.createComplexArray();
  fft.inverseTransform(res, prod);
  // Enveloppen: beloppet av korrelationen, utjämnat över en period av ~18 kHz-bärvågen
  const out = new Float32Array(signal.length);
  for (let i = 0; i < signal.length; i++) out[i] = Math.abs(res[2 * i]);
  const w = 3;
  const smooth = new Float32Array(out.length);
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    for (let j = Math.max(0, i - w); j <= Math.min(out.length - 1, i + w); j++) m = Math.max(m, out[j]);
    smooth[i] = m;
  }
  return smooth;
}

function median(arr: Float32Array) {
  const s = Array.from(arr).sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)] || 1e-12;
}

/**
 * Hittar upp till maxPeaks chirpankomster, sorterade i tidsordning.
 * Ankomsten = första punkten där enveloppen når 50 % av toppen (robust mot eko,
 * eftersom eko kommer efter direktljudet och kan vara starkare än det).
 */
export function findArrivals(
  recording: Float32Array,
  chirp: Float32Array,
  sampleRate: number,
  maxPeaks = 2,
  minSeparationMs = 100,
): Arrival[] {
  const env = crossCorrelate(recording, chirp);
  const med = median(env);
  const sep = Math.round((minSeparationMs / 1000) * sampleRate);
  const used = new Uint8Array(env.length);
  const peaks: Arrival[] = [];
  for (let p = 0; p < maxPeaks; p++) {
    let best = -1, bestV = 0;
    for (let i = 0; i < env.length; i++) if (!used[i] && env[i] > bestV) { bestV = env[i]; best = i; }
    if (best < 0) break;
    // Gå bakåt till första punkten över 50 % av toppen (direktljudets framkant)
    let onset = best;
    const lim = Math.max(0, best - Math.round(0.01 * sampleRate));
    for (let i = best; i >= lim; i--) if (env[i] >= 0.5 * bestV) onset = i;
    peaks.push({ sample: onset, timeMs: (onset / sampleRate) * 1000, confidence: bestV / med });
    for (let i = Math.max(0, best - sep); i < Math.min(env.length, best + sep); i++) used[i] = 1;
  }
  return peaks.sort((x, y) => x.sample - y.sample);
}
```

### src/engine/distance.ts
```ts
// Tvåvägsmätning (BeepBeep-metoden): klockfel och dolda fördröjningar tar ut varandra.
// A:s inspelning: eget svep vid aSelfA, B:s svep vid aOtherA.
// B:s inspelning: A:s svep vid aOtherB, eget svep vid aSelfB.
// (aOtherA - aSelfA) - (aSelfB - aOtherB) = 2d/c. Alla tider i ms, mätta i varje telefons egen inspelning.
export const SPEED_OF_SOUND = 343;

export function twoWayDistanceM(
  aSelfA: number, aOtherA: number,
  aSelfB: number, aOtherB: number,
  speedOfSound = SPEED_OF_SOUND,
): number {
  const twoWayMs = (aOtherA - aSelfA) - (aSelfB - aOtherB);
  return Math.max(0, ((twoWayMs / 1000) * speedOfSound) / 2);
}

/** Envägsfördröjning (för synk): när ett svep från en högtalare når mitten, i mittens klocka. */
export function alignDelaysMs(arrivalsMs: Record<string, number>): Record<string, number> {
  // Den som kommer fram sist får 0, alla andra väntar in den.
  const latest = Math.max(...Object.values(arrivalsMs));
  const out: Record<string, number> = {};
  for (const [id, t] of Object.entries(arrivalsMs)) out[id] = latest - t;
  return out;
}
```

### src/engine/audio.ts
```ts
// Webbläsardelen: spela svep och spela in mikrofonen i en ringbuffert via AudioWorklet.

export function emitChirp(ctx: AudioContext, chirp: Float32Array, when = 0, gain = 0.9) {
  const buf = ctx.createBuffer(1, chirp.length, ctx.sampleRate);
  buf.copyToChannel(chirp, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(ctx.destination);
  src.start(when);
  return src;
}

export async function openMic(): Promise<MediaStream> {
  // Filtren MÅSTE vara av, annars tar webbläsaren bort ultraljudet.
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
}

const WORKLET = `
class Ring extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage({ data: ch.slice(0), t: currentTime });
    return true;
  }
}
registerProcessor('ring-recorder', Ring);
`;

export type Recorder = {
  /** De senaste `ms` millisekunderna av mikrofonen. */
  getLast(ms: number): Float32Array;
  /** AudioContext-tiden (sekunder) för det sista samplet i bufferten. */
  lastSampleTime(): number;
  stop(): void;
};

export async function startRecorder(ctx: AudioContext, stream: MediaStream, seconds = 3): Promise<Recorder> {
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "ring-recorder");
  const size = Math.round(seconds * ctx.sampleRate);
  const ring = new Float32Array(size);
  let write = 0, filled = 0, lastT = 0;
  node.port.onmessage = (e) => {
    const d: Float32Array = e.data.data;
    for (let i = 0; i < d.length; i++) { ring[write] = d[i]; write = (write + 1) % size; }
    filled = Math.min(size, filled + d.length);
    lastT = e.data.t + d.length / ctx.sampleRate;
  };
  // Koppla via en tyst gain så att noden körs utan att mikrofonen hörs i högtalaren
  const mute = ctx.createGain();
  mute.gain.value = 0;
  src.connect(node).connect(mute).connect(ctx.destination);
  return {
    getLast(ms: number) {
      const n = Math.min(filled, Math.round((ms / 1000) * ctx.sampleRate));
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = ring[(write - n + i + size) % size];
      return out;
    },
    lastSampleTime: () => lastT,
    stop() { node.disconnect(); src.disconnect(); stream.getTracks().forEach((t) => t.stop()); },
  };
}
```

### src/engine/index.ts
```ts
export * from "./chirp";
export * from "./correlate";
export * from "./distance";
export * from "./audio";
```

