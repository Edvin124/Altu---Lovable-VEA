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

import { createChirp, crossCorrelate, findArrivals, startRecorder, emitChirp, twoWayDistanceM, type Recorder } from "@/engine";
import { ctxToPerf, perfToCtx, type SyncClientT } from "@/lib/clock";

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

// ===================================================================================
// Akustisk synk (som när man tidsjusterar ett PA-system)
//
// Avståndet ensamt räcker inte: telefoner har olika dold fördröjning mellan "spela nu" och
// att ljudet faktiskt kommer ut (iPhone ca 10 ms, vissa Android över 100 ms), och klockorna
// har kvarvarande fel. Därför mäter vi det som faktiskt spelar roll, vid lyssnarplatsen:
//   1. Mitten säger: "pip exakt vid gemensam tid T".
//   2. Högtalaren schemalägger pipet via SAMMA väg som musiken (gemensam klocka -> ljudkortet).
//   3. Mitten hör pipet och räknar ut ankomsten i gemensam tid. lag = ankomst - T.
// lag innehåller klockfel + dold fördröjning + gångtid i luften, allt på en gång.
// Den med störst lag får 0 extra fördröjning, alla andra väntar in den. Mittens egen
// mikrofonfördröjning är lika för alla högtalare och tar ut sig själv.
// ===================================================================================

export const ALIGN_LEAD_S = 0.7;

/** Högtalarsidan: pip vid gemensam tid `at` (sekunder), utan musikens extra fördröjning. */
/** Det högtalaren behöver för att pipa: ljudkortet och svepet. Ingen mikrofon. */
export type Voice = { ctx: AudioContext; chirp: Float32Array };

export function chirpAt(ear: Voice, sync: SyncClientT, at: number) {
  const when = perfToCtx(ear.ctx, sync.getLocalTime(at) * 1000);
  emitChirp(ear.ctx, ear.chirp, Math.max(ear.ctx.currentTime + 0.01, when));
}

/** Mittensidan: lyssna efter pipet som skulle låta vid `at`. Ger lag i sekunder, eller null. */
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
  return lag > -0.2 && lag < 0.6 ? lag : null; // rimlighetskoll
}

/** Den som hörs sist får 0, de andra väntar in den. Millisekunder, en decimal. */
export function delaysFromLags(lags: Record<string, number>): Record<string, number> {
  const max = Math.max(...Object.values(lags));
  const out: Record<string, number> = {};
  for (const [id, l] of Object.entries(lags)) out[id] = Math.round((max - l) * 10000) / 10;
  return out;
}

// ===================================================================================
// Rumsskanning med ultraljud (ekolod)
//
// Mitten piper och lyssnar på ekot. Direktljudet kommer först, sedan studsar från väggar,
// tak och möbler. Tiden till ett eko = 2 × avståndet / ljudets hastighet. En mikrofon ger
// avstånd men inte riktning, så vi får "närmaste väggen" och "hur stort rummet är".
// Av det väljer vi hur långt från mitten högtalarna ska stå, så ingen behöver dra i reglage.
// ===================================================================================

export type RoomScan = { nearestM: number; farthestM: number; targetM: number; echoes: number[] };

const C = 343;

/** Hitta ekon i ett inspelat fönster. Ren funktion, så den går att testa. */
export function findEchoesM(rec: Float32Array, chirp: Float32Array, sampleRate: number): number[] {
  const env = crossCorrelate(rec, chirp);
  let d = 0;
  for (let i = 1; i < env.length; i++) if (env[i]! > env[d]!) d = i; // direktljudet = starkast
  const peak = env[d]!;
  const minLag = Math.round(((2 * 0.5) / C) * sampleRate); // ignorera det som är närmare än 0,5 m (bordet)
  const maxLag = Math.round(((2 * 8) / C) * sampleRate); // längre än 8 m räknas inte
  const sep = Math.round(0.0015 * sampleRate);
  const out: number[] = [];
  for (let i = d + minLag; i < Math.min(env.length - 1, d + maxLag); i++) {
    if (env[i]! < peak * 0.12) continue;
    // Över tröskeln: klättra upp till ekots topp (enveloppen krusar på flanken), registrera den.
    let j = i;
    for (let k = i; k < Math.min(env.length, i + sep); k++) if (env[k]! > env[j]!) j = k;
    out.push(((j - d) / sampleRate) * C / 2);
    i = j + sep;
  }
  return out;
}

/** Tre pip, ta medianen av närmaste ekot så att en slumpträff inte styr. */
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
  // Högtalarna ska stå innanför närmaste väggen, med marginal: 70 %, men 0,8–3 m.
  const targetM = Math.round(Math.max(0.8, Math.min(3, nearestM * 0.7)) * 10) / 10;
  return { nearestM, farthestM, targetM, echoes: all };
}
