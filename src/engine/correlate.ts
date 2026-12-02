// @ts-nocheck (strikt TS-läge, logiken är testad i engine/test/sim.test.ts)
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
