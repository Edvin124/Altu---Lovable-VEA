// Distance measurement between the center and ONE speaker (BeepBeep, two-way).
//
// Why two-way: the phones' clocks and audio latencies are unknown. Both record
// all the time and both chirp once. Each phone measures the time between its own chirp and
// the other's chirp in ITS OWN recording. Clock offsets and hidden latencies then cancel
// out, and only the sound's round-trip flight time is left.
//
// Protocol on the channel party:<CODE> (the center owns the queue, so two measurements never overlap):
//   speaker   -> measure_req    { phoneId }                 "measure me" (placement mode)
//   center    -> measure_go     { phoneId, n }              starts a measurement
//                the speaker chirps at GO+0.2 s, the center at GO+0.9 s
//   speaker   -> measure_report { phoneId, n, aSelfMs, aOtherMs } | { phoneId, n, fail }
//   center    -> distance       { phoneId, n, distanceM }   | { phoneId, n, fail }

import { createChirp, crossCorrelate, findArrivals, startRecorder, emitChirp, twoWayDistanceM, type Recorder } from "@/engine";
import { ctxToPerf, perfToCtx, type SyncClientT } from "@/lib/clock";

export const SPEAKER_CHIRP_S = 0.2;
export const CENTER_CHIRP_S = 0.9;
/** How long after GO we read the buffer, and how much we read. */
export const READ_AFTER_MS = 1500;
export const WINDOW_MS = 1700;
export const MIN_CONFIDENCE = 8;

export type Arrivals = { aSelfMs: number; aOtherMs: number };

export type Ear = {
  ctx: AudioContext;
  rec: Recorder;
  chirp: Float32Array;
};

/** Opens the microphone without the browser's filters and starts the ring buffer. Needs a tap. */
export async function openEar(ctx: AudioContext, stream: MediaStream): Promise<Ear> {
  const rec = await startRecorder(ctx, stream, 3);
  return { ctx, rec, chirp: createChirp(ctx.sampleRate) };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Chirps after `chirpAfterS` seconds and then reads the buffer.
 * `selfFirst`: the speaker chirps first (its own chirp is the early arrival),
 * the center chirps last (its own chirp is the late arrival).
 */
export async function chirpAndListen(ear: Ear, chirpAfterS: number, selfFirst: boolean): Promise<Arrivals | null> {
  emitChirp(ear.ctx, ear.chirp, ear.ctx.currentTime + chirpAfterS);
  await wait(READ_AFTER_MS);
  const rec = ear.rec.getLast(WINDOW_MS);
  const arr = findArrivals(rec, ear.chirp, ear.ctx.sampleRate, 2, 100);
  if (arr.length < 2 || arr.some((a) => a.confidence < MIN_CONFIDENCE)) return null;
  const early = arr[0]!, late = arr[1]!; // sorted by time
  return selfFirst
    ? { aSelfMs: early.timeMs, aOtherMs: late.timeMs }
    : { aSelfMs: late.timeMs, aOtherMs: early.timeMs };
}

/** Calibration in cm (the phone's own speaker-to-microphone distance makes readings slightly short). */
export function calibrationM(): number {
  if (typeof localStorage === "undefined") return 0;
  return Number(localStorage.getItem("conductor-cal-cm") ?? 0) / 100;
}

/** A = the speaker (chirps first), B = the center (chirps last). */
export function distanceFrom(speaker: Arrivals, center: Arrivals): number {
  return twoWayDistanceM(speaker.aSelfMs, speaker.aOtherMs, center.aSelfMs, center.aOtherMs) + calibrationM();
}

/** Delay per speaker so the sound reaches the center at the same time: the farthest one gets 0. */
export function delaysFromDistances(dist: Record<string, number>, c = 343): Record<string, number> {
  const max = Math.max(0, ...Object.values(dist));
  const out: Record<string, number> = {};
  for (const [id, d] of Object.entries(dist)) out[id] = Math.round(((max - d) / c) * 1000 * 10) / 10;
  return out;
}

/** Speaker side: answers a measure_go aimed at this phone. */
export async function answerGo(
  ear: Ear,
  send: (event: string, payload: Record<string, unknown>) => void,
  phoneId: string,
  n: number,
) {
  const a = await chirpAndListen(ear, SPEAKER_CHIRP_S, true);
  send("measure_report", a ? { phoneId, n, ...a } : { phoneId, n, fail: true });
}

// ===================================================================================
// Acoustic sync (like time-aligning a PA system)
//
// Distance alone is not enough: phones have different hidden delays between "play now" and
// the sound actually coming out (iPhone about 10 ms, some Android phones over 100 ms), and the clocks
// have residual error. So we measure what actually matters, at the listening position:
//   1. The center says: "chirp exactly at shared time T".
//   2. The speaker schedules the chirp through the SAME path as the music (shared clock -> audio hardware).
//   3. The center hears the chirp and converts its arrival to shared time. lag = arrival - T.
// lag contains clock error + hidden latency + flight time through the air, all at once.
// The one with the largest lag gets 0 extra delay, all others wait for it. The center's own
// microphone delay is the same for every speaker and cancels out.
// ===================================================================================

export const ALIGN_LEAD_S = 0.7;

/** Speaker side: chirp at shared time `at` (seconds), without the music's extra delay. */
/** What a speaker needs to chirp: the audio context and the sweep. No microphone. */
export type Voice = { ctx: AudioContext; chirp: Float32Array };

export function chirpAt(ear: Voice, sync: SyncClientT, at: number) {
  const when = perfToCtx(ear.ctx, sync.getLocalTime(at) * 1000);
  emitChirp(ear.ctx, ear.chirp, Math.max(ear.ctx.currentTime + 0.01, when));
}

/** Center side: listen for the chirp that should sound at `at`. Returns the lag in seconds, or null. */
export async function listenLag(ear: Ear, sync: SyncClientT, at: number): Promise<number | null> {
  const waitMs = sync.getLocalTime(at) * 1000 - performance.now() + 600;
  await wait(Math.max(0, waitMs));
  const rec = ear.rec.getLast(1400);
  const endCtx = ear.rec.lastSampleTime();
  const arr = findArrivals(rec, ear.chirp, ear.ctx.sampleRate, 1, 100);
  const a = arr[0];
  if (!a || a.confidence < MIN_CONFIDENCE) return null;
  const arrivalCtx = endCtx - (rec.length - a.sample) / ear.ctx.sampleRate;
  const arrivalSync = sync.getSyncTime(ctxToPerf(ear.ctx, arrivalCtx) / 1000);
  const lag = arrivalSync - at;
  return lag > -0.2 && lag < 0.6 ? lag : null; // sanity check
}

/** The last one heard gets 0, the others wait for it. Milliseconds, one decimal. */
export function delaysFromLags(lags: Record<string, number>): Record<string, number> {
  const max = Math.max(...Object.values(lags));
  const out: Record<string, number> = {};
  for (const [id, l] of Object.entries(lags)) out[id] = Math.round((max - l) * 10000) / 10;
  return out;
}

// ===================================================================================
// Ultrasonic room scan (sonar)
//
// The center chirps and listens for the echo. The direct sound comes first, then reflections from walls,
// ceiling and furniture. Time to an echo = 2 × distance / speed of sound. One microphone gives
// distance but not direction, so we get "the nearest wall" and "how big the room is".
// From that we choose how far from the center the speakers should stand, so nobody has to drag sliders.
// ===================================================================================

export type RoomScan = { nearestM: number; farthestM: number; targetM: number; echoes: number[] };

const C = 343;

/** Finds echoes in a recorded window. A pure function, so it can be tested. */
export function findEchoesM(rec: Float32Array, chirp: Float32Array, sampleRate: number): number[] {
  const env = crossCorrelate(rec, chirp);
  let d = 0;
  for (let i = 1; i < env.length; i++) if (env[i]! > env[d]!) d = i; // the direct sound = the strongest
  const peak = env[d]!;
  const minLag = Math.round(((2 * 0.5) / C) * sampleRate); // ignore anything closer than 0.5 m (the table)
  const maxLag = Math.round(((2 * 8) / C) * sampleRate); // farther than 8 m does not count
  const sep = Math.round(0.0015 * sampleRate);
  const out: number[] = [];
  for (let i = d + minLag; i < Math.min(env.length - 1, d + maxLag); i++) {
    if (env[i]! < peak * 0.12) continue;
    // Above the threshold: climb to the echo's peak (the envelope ripples on the slope) and record it.
    let j = i;
    for (let k = i; k < Math.min(env.length, i + sep); k++) if (env[k]! > env[j]!) j = k;
    out.push(((j - d) / sampleRate) * C / 2);
    i = j + sep;
  }
  return out;
}

/** Three chirps, take the median of the nearest echo so a random hit does not decide. */
export async function scanRoom(ear: Ear): Promise<RoomScan | null> {
  const nearest: number[] = [];
  const far: number[] = [];
  let all: number[] = [];
  for (let k = 0; k < 3; k++) {
    emitChirp(ear.ctx, ear.chirp, ear.ctx.currentTime + 0.1);
    await wait(450);
    const echoes = findEchoesM(ear.rec.getLast(420), ear.chirp, ear.ctx.sampleRate);
    if (echoes.length) { nearest.push(echoes[0]!); far.push(echoes[echoes.length - 1]!); all = echoes; }
    await wait(150);
  }
  if (!nearest.length) return null;
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
  const nearestM = med(nearest);
  const farthestM = med(far);
  // The speakers should stand inside the nearest wall, with a margin: 70%, but 0.8–3 m.
  const targetM = Math.round(Math.max(0.8, Math.min(3, nearestM * 0.7)) * 10) / 10;
  return { nearestM, farthestM, targetM, echoes: all };
}
