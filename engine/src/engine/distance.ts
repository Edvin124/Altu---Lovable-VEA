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
