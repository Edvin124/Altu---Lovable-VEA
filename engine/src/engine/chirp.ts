// Ultraljudssvep (linjär chirp) med Hann-fönster.
// Varför chirp och inte ren ton: ett svep ger en skarp topp i korskorrelationen,
// så ankomsttiden kan bestämmas på delar av en millisekund även med eko och brus.
// 19,5–21,5 kHz: över det de flesta vuxna hör (ca 17–19 kHz), under Nyquist även vid 44,1 kHz (22 kHz).
// Längre svep (60 ms) ger samma mätsäkerhet vid lägre volym, så högtalaren inte "spräcker" ner hörbart ljud.
export const CHIRP_F0 = 19500;
export const CHIRP_F1 = 21500;
export const CHIRP_MS = 60;
/** Uppspelningsvolym för mätsvepet. Lägre = tystare och mindre distorsion i telefonhögtalaren. */
export const CHIRP_GAIN = 0.5;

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
