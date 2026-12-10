// Ultrasonic sweep (linear chirp) with a Hann window.
// Why a chirp and not a pure tone: a sweep gives a sharp peak in the cross-correlation,
// so the arrival time can be found to a fraction of a millisecond, even with echo and noise.
// 19.5–21.5 kHz: above what most adults hear (about 17–19 kHz), below Nyquist even at 44.1 kHz (22 kHz).
// A longer sweep (60 ms) gives the same accuracy at a lower volume, so the speaker does not distort into audible sound.
export const CHIRP_F0 = 19500;
export const CHIRP_F1 = 21500;
export const CHIRP_MS = 60;
/** Playback volume of the sweep. Lower = quieter, with less distortion in the phone speaker. */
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
  const k = (f1 - f0) / T; // sweep rate in Hz/s
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const phase = 2 * Math.PI * (f0 * t + 0.5 * k * t * t);
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    out[i] = Math.sin(phase) * hann;
  }
  return out;
}
