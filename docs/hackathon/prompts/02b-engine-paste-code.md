# ENGINE: paste into Lovable 2 (after prompt 2)

> Translated from Swedish; the UI labels in the original prompt were Swedish.

Copy EVERYTHING between the lines below and send it as one prompt in Lovable 2.

---

Replace the contents of src/engine/ with EXACTLY the files below (keep these file names, do not rewrite the logic). Add the npm dependency "fft.js" version 4.0.4. Then wire the /lab page to use these functions: openMic(), startRecorder(), createChirp(48000), emitChirp(), findArrivals(recorder.getLast(1500), chirp, ctx.sampleRate, 2) and twoWayDistanceM(). On each phone the earlier of the two arrivals is phone A's chirp and the later is phone B's chirp. So phone A reports aSelf = first, aOther = second; phone B reports aOther = first, aSelf = second. Create the AudioContext with { sampleRate: 48000 }. Show the confidence of both arrivals; if either is below 8, show "Signal too weak – turn up the volume or move closer" instead of a distance.

### src/engine/chirp.ts
```ts
// Ultrasonic sweep (linear chirp) with a Hann window.
// Why a chirp and not a pure tone: a sweep gives a sharp peak in the cross-correlation,
// so the arrival time can be found to a fraction of a millisecond, even with echo and noise.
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
  const k = (f1 - f0) / T; // sweep rate in Hz/s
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
// Matched filter: finds where the chirp is in a recording, by cross-correlation in the frequency domain.
// The FFT comes from fft.js (open source) instead of our own implementation.
// @ts-ignore fft.js has no types
import FFT from "fft.js";

export type Arrival = { sample: number; timeMs: number; confidence: number };

function nextPow2(n: number) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** Magnitude of the cross-correlation for every lag 0..signal.length-1. */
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
  // A * conj(B) gives correlation (not convolution)
  const prod = fft.createComplexArray();
  for (let i = 0; i < size; i++) {
    const ar = a[2 * i], ai = a[2 * i + 1], br = b[2 * i], bi = b[2 * i + 1];
    prod[2 * i] = ar * br + ai * bi;
    prod[2 * i + 1] = ai * br - ar * bi;
  }
  const res = fft.createComplexArray();
  fft.inverseTransform(res, prod);
  // The envelope: magnitude of the correlation, smoothed over one period of the ~18 kHz carrier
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
 * Finds up to maxPeaks chirp arrivals, sorted by time.
 * The arrival is the first point where the envelope reaches 50% of the peak (robust against echo,
 * because an echo comes after the direct sound and can be louder than it).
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
    // Walk back to the first point above 50% of the peak (the leading edge of the direct sound)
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
// Two-way ranging (the BeepBeep method): clock offsets and hidden latencies cancel out.
// A's recording: its own sweep at aSelfA, B's sweep at aOtherA.
// B's recording: A's sweep at aOtherB, its own sweep at aSelfB.
// (aOtherA - aSelfA) - (aSelfB - aOtherB) = 2d/c. All times in ms, measured in each phone's own recording.
export const SPEED_OF_SOUND = 343;

export function twoWayDistanceM(
  aSelfA: number, aOtherA: number,
  aSelfB: number, aOtherB: number,
  speedOfSound = SPEED_OF_SOUND,
): number {
  const twoWayMs = (aOtherA - aSelfA) - (aSelfB - aOtherB);
  return Math.max(0, ((twoWayMs / 1000) * speedOfSound) / 2);
}

/** One-way delays (for sync): when each speaker's sweep reaches the center, in the center's clock. */
export function alignDelaysMs(arrivalsMs: Record<string, number>): Record<string, number> {
  // The last to arrive gets 0, all others wait for it.
  const latest = Math.max(...Object.values(arrivalsMs));
  const out: Record<string, number> = {};
  for (const [id, t] of Object.entries(arrivalsMs)) out[id] = latest - t;
  return out;
}
```

### src/engine/audio.ts
```ts
// Browser side: play sweeps, and record the microphone into a ring buffer with an AudioWorklet.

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
  // The filters MUST be off, otherwise the browser removes the ultrasound.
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
  /** The last `ms` milliseconds of microphone input. */
  getLast(ms: number): Float32Array;
  /** AudioContext time (seconds) of the last sample in the buffer. */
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
  // Connect through a muted gain, so the node runs without the microphone playing through the speaker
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

