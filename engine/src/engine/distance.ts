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
