// Avståndsmätning mellan mitten och EN högtalare (BeepBeep, tvåvägs).
//
// Varför tvåvägs: telefonernas klockor och ljudfördröjningar är okända. Båda spelar in
// hela tiden och båda piper en gång. Varje telefon mäter tiden mellan sitt eget pip och
// det andras pip i SIN egen inspelning. Klockfel och dolda fördröjningar tar då ut
// varandra, och kvar blir bara ljudets färdtid fram och tillbaka.
//
// Protokoll på kanalen party:<KOD> (mitten äger kön, så två mätningar aldrig krockar):
//   högtalare -> measure_req    { phoneId }                 "mät mig" (placeringsläget)
//   mitten    -> measure_go     { phoneId, n }              startar en mätning
//                högtalaren piper GO+0,2 s, mitten piper GO+0,9 s
//   högtalare -> measure_report { phoneId, n, aSelfMs, aOtherMs } | { phoneId, n, fail }
//   mitten    -> distance       { phoneId, n, distanceM }   | { phoneId, n, fail }

import { createChirp, findArrivals, startRecorder, emitChirp, twoWayDistanceM, type Recorder } from "@/engine";

export const SPEAKER_CHIRP_S = 0.2;
export const CENTER_CHIRP_S = 0.9;
/** Hur länge efter GO vi läser bufferten, och hur mycket vi läser. */
export const READ_AFTER_MS = 1500;
export const WINDOW_MS = 1700;
export const MIN_CONFIDENCE = 8;

export type Arrivals = { aSelfMs: number; aOtherMs: number };

export type Ear = {
  ctx: AudioContext;
  rec: Recorder;
  chirp: Float32Array;
};

/** Öppnar mikrofonen utan webbläsarens filter och startar ringbufferten. Kräver knapptryck. */
export async function openEar(ctx: AudioContext, stream: MediaStream): Promise<Ear> {
  const rec = await startRecorder(ctx, stream, 3);
  return { ctx, rec, chirp: createChirp(ctx.sampleRate) };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Piper efter `chirpAfterS` sekunder och läser sedan bufferten.
 * `selfFirst`: högtalaren piper först (dess eget pip är den tidiga ankomsten),
 * mitten piper sist (dess eget pip är den sena ankomsten).
 */
export async function chirpAndListen(ear: Ear, chirpAfterS: number, selfFirst: boolean): Promise<Arrivals | null> {
  emitChirp(ear.ctx, ear.chirp, ear.ctx.currentTime + chirpAfterS);
  await wait(READ_AFTER_MS);
  const rec = ear.rec.getLast(WINDOW_MS);
  const arr = findArrivals(rec, ear.chirp, ear.ctx.sampleRate, 2, 100);
  if (arr.length < 2 || arr.some((a) => a.confidence < MIN_CONFIDENCE)) return null;
  const early = arr[0]!, late = arr[1]!; // sorterade i tidsordning
  return selfFirst
    ? { aSelfMs: early.timeMs, aOtherMs: late.timeMs }
    : { aSelfMs: late.timeMs, aOtherMs: early.timeMs };
}

/** Kalibrering i cm (telefonens eget avstånd högtalare–mikrofon gör mätningen lite kort). */
export function calibrationM(): number {
  if (typeof localStorage === "undefined") return 0;
  return Number(localStorage.getItem("conductor-cal-cm") ?? 0) / 100;
}

/** A = högtalaren (piper först), B = mitten (piper sist). */
export function distanceFrom(speaker: Arrivals, center: Arrivals): number {
  return twoWayDistanceM(speaker.aSelfMs, speaker.aOtherMs, center.aSelfMs, center.aOtherMs) + calibrationM();
}

/** Fördröjning per högtalare så att ljudet når mitten samtidigt: den som står längst bort får 0. */
export function delaysFromDistances(dist: Record<string, number>, c = 343): Record<string, number> {
  const max = Math.max(0, ...Object.values(dist));
  const out: Record<string, number> = {};
  for (const [id, d] of Object.entries(dist)) out[id] = Math.round(((max - d) / c) * 1000 * 10) / 10;
  return out;
}

/** Högtalarsidan: svarar på measure_go riktat till den här telefonen. */
export async function answerGo(
  ear: Ear,
  send: (event: string, payload: Record<string, unknown>) => void,
  phoneId: string,
  n: number,
) {
  const a = await chirpAndListen(ear, SPEAKER_CHIRP_S, true);
  send("measure_report", a ? { phoneId, n, ...a } : { phoneId, n, fail: true });
}
