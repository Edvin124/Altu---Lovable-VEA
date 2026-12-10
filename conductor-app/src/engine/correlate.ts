// @ts-nocheck (strict TS mode; the logic is tested in engine/test/sim.test.ts)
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
