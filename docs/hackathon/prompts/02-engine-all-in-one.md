# ENGINE: all in one (for the person on Lovable account 2)

> Translated from Swedish; the UI labels in the original prompt were Swedish.

1. Turn on Lovable Cloud in the project.
2. Copy EVERYTHING below the line and send it as ONE prompt in Lovable.
3. Test through the published link on two phones, at max volume, with the speakers facing each other. Measure at 1 m and 2 m.
4. If it is off, send the raw numbers (aSelf, aOther, confidence) from both phones to Ali/Claude.

---

Build a measurement lab page at /lab for ultrasonic acoustic ranging between two phones in the browser. Plain, functional, but follow the design rules below. No landing page.

THE IDEA (two-way ranging, "BeepBeep" method)
- Two phones, A and B. Both record their microphone continuously.
- A plays a short ultrasonic chirp, then about 300 ms later B plays one.
- Each phone finds, in its OWN recording, the arrival time of its own chirp (aSelf) and of the other phone's chirp (aOther).
- Distance in meters = 343 / 2 * ((aOtherA - aSelfA) - (aSelfB - aOtherB)) / 1000, with times in ms. Clock offsets and device latencies cancel out, so no clock sync is needed.

PAGE
- Room code input + "Join" (Supabase Realtime broadcast channel "party:<CODE>", presence for the two phones; first to join is A, second is B).
- A "Start microphone" button: creates AudioContext at 48000 Hz, getUserMedia with echoCancellation:false, noiseSuppression:false, autoGainControl:false, and records into a rolling 2-second buffer using an AudioWorklet.
- A "Measure" button on A: A broadcasts chirp_request, plays its chirp; B plays its chirp 300 ms after receiving the request. After 1 s both analyse their buffers and broadcast chirp_report {phoneId, aSelfMs, aOtherMs}. Both screens show the computed distance huge (e.g. "1.42 m"), plus the raw numbers and a confidence value.
- A "Measure continuously" toggle that repeats every 700 ms and shows a live chart of the last 30 distances (simple SVG line, no chart library needed).
- Show the input level meter and any error on screen.

ENGINE
- Put all signal code in src/engine/: chirp generation (linear sweep 17500 → 20000 Hz, 40 ms, Hann window), recorder (AudioWorklet ring buffer), arrival detection (matched filter / cross-correlation via FFT using the npm package "fft.js", do not write your own FFT; return peak sample index and a confidence = peak / median), and twoWayDistanceM(). I will later replace these files with my own implementation that has the same function names:
  createChirp(sampleRate): Float32Array
  emitChirp(ctx, chirp, when): void
  startRecorder(ctx, stream): Recorder  (with getLast(ms): Float32Array and the context time of the last sample)
  findArrivals(recording, chirp, sampleRate, maxPeaks): {sample, timeMs, confidence}[]
  twoWayDistanceM(aSelfA, aOtherA, aSelfB, aOtherB): number

DESIGN: background #07070A, text #F2F2F2, accent #C6FF3D, warning #FF4D2E, fonts "Space Grotesk" and "JetBrains Mono", radius 0, no gradients/shadows/cards/emojis.

Done when: two phones 1 m apart show a distance between 0.8 and 1.2 m, and moving one phone to 2 m changes the reading accordingly.

CALIBRATION
- Add a number field "Calibration (cm)" (default 0, saved in localStorage) that is ADDED to the computed distance. Reason: inside each phone the speaker and the microphone are a few cm apart, which makes every reading a constant amount too short.

USE THIS EXACT ENGINE CODE
Create the files in src/engine/ with EXACTLY the content below. Do not rewrite or "improve" the logic, and keep the function names. Add the npm dependency "fft.js" version 4.0.4. Create the AudioContext with { sampleRate: 48000 }, but always use ctx.sampleRate in calculations (iOS may ignore 48000).
Wire /lab like this: openMic(), startRecorder(ctx, stream), createChirp(ctx.sampleRate), emitChirp(ctx, chirp), then after 1 s findArrivals(recorder.getLast(1500), chirp, ctx.sampleRate, 2), then twoWayDistanceM().
In every recording the EARLIER arrival is phone A's chirp and the LATER is phone B's chirp. So phone A reports aSelf = first, aOther = second; phone B reports aOther = first, aSelf = second.
If the confidence of either arrival is below 8, show "Signal too weak – turn up the volume or move closer" instead of a distance.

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

