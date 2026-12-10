// Effects that every phone runs at the same time. Nothing is sent per frame: each phone computes
// the same thing from the shared clock, so they stay in step without extra network traffic.
// That matters for scale: 100 phones cost as little as 2.
import type { SyncClientT } from "@/lib/clock";

/** How long one lap around the room takes when the sound spins. */
export const SPIN_PERIOD_S = 6;
/** The light wave in the light show goes one lap per four beats at 120 BPM. */
export const LIGHT_PERIOD_S = 2;

function syncNow(sync: SyncClientT | null) {
  return sync ? sync.getSyncTime(performance.now() / 1000) : performance.now() / 1000;
}

/** Where in the lap (0..1) the spinning sound is right now. 0 = 12 o'clock, clockwise. */
export function spinPhase(sync: SyncClientT | null) {
  return (syncNow(sync) / SPIN_PERIOD_S) % 1;
}

/** Where in the lap the light wave is right now. */
export function lightPhase(sync: SyncClientT | null) {
  return (syncNow(sync) / LIGHT_PERIOD_S) % 1;
}

/** How close (0..1) a point at `pos` (0..1 around the ring) is to the peak `phase`. Smooth bell shape. */
export function nearness(phase: number, pos: number, width = 0.16) {
  let d = Math.abs(phase - pos) % 1;
  if (d > 0.5) d = 1 - d;
  return Math.exp(-((d / width) ** 2));
}

/** Volume for the speaker at `pos` when the sound spins. Never fully silent, so the music carries. */
export function spinGain(phase: number, pos: number) {
  return 0.12 + 0.88 * nearness(phase, pos, 0.18);
}

/** The speaker's place on the ring (0..1) from its number and the total. Same order as the sound field draws. */
export function ringPos(n: number, total: number) {
  return ((n - 1) / Math.max(1, total)) % 1;
}
