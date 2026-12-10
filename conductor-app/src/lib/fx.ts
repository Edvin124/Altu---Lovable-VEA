// Effekter som alla telefoner kör samtidigt. Inget skickas per bildruta: varje telefon räknar
// fram samma sak ur den gemensamma klockan, så de är i takt utan extra nätverkstrafik.
// Det spelar roll för skalan: 100 telefoner kostar lika lite som 2.
import type { SyncClientT } from "@/lib/clock";

/** Ett varv runt rummet tar så här lång tid när ljudet snurrar. */
export const SPIN_PERIOD_S = 6;
/** Ljusvågen i ljusshowen går ett varv på en takt i 120 BPM gånger fyra. */
export const LIGHT_PERIOD_S = 2;

function syncNow(sync: SyncClientT | null) {
  return sync ? sync.getSyncTime(performance.now() / 1000) : performance.now() / 1000;
}

/** Var i varvet (0..1) det snurrande ljudet är just nu. 0 = kl 12, medurs. */
export function spinPhase(sync: SyncClientT | null) {
  return (syncNow(sync) / SPIN_PERIOD_S) % 1;
}

/** Var i varvet ljusvågen är just nu. */
export function lightPhase(sync: SyncClientT | null) {
  return (syncNow(sync) / LIGHT_PERIOD_S) % 1;
}

/** Hur nära (0..1) en punkt på plats `pos` (0..1 runt ringen) är toppen `phase`. Mjuk klocka-form. */
export function nearness(phase: number, pos: number, width = 0.16) {
  let d = Math.abs(phase - pos) % 1;
  if (d > 0.5) d = 1 - d;
  return Math.exp(-((d / width) ** 2));
}

/** Volym för högtalare på plats `pos` när ljudet snurrar. Aldrig helt tyst, så musiken bär. */
export function spinGain(phase: number, pos: number) {
  return 0.12 + 0.88 * nearness(phase, pos, 0.18);
}

/** Högtalarens plats på ringen (0..1) utifrån nummer och antal. Samma ordning som ljudfältet ritar. */
export function ringPos(n: number, total: number) {
  return ((n - 1) / Math.max(1, total)) % 1;
}
