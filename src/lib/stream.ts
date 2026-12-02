// "Spela vad som helst": en dator delar en webbläsarflik med ljud (Spotify Web Player, YouTube ...),
// klipper ljudet i bitar om 400 ms och sänder dem på kanalen. Varje bit bär den GEMENSAMMA klocktiden
// för sitt första sampel. Alla högtalare spelar biten vid exakt den tiden + en fast buffert + sin egen
// fördröjning från ultraljudsmätningen. Samma buffert för alla = synk, oavsett nätets fördröjning.
//
// Varför Supabase-kanalen och inte WebRTC: skol- och konferens-wifi blockerar ofta trafik mellan
// enheter (client isolation). Kanalen går via internet och fungerar ändå. 24 kHz mono 16 bit räcker
// för musik i en telefonhögtalare.
//
// Varför 2 s-bitar och 8 bitar per sampel: Supabase räknar varje utskick EN gång PER MOTTAGARE,
// och gratisnivån tål 100 meddelanden/s. Med 0,4 s-bitar (2,5/s) tog det slut vid ca 40 telefoner.
// 2 s-bitar = 0,5/s per telefon, alltså ca 200 telefoner, vilket också är taket för anslutningar.
// mu-law (samma kodning som telefoni) halverar storleken: 2 s = 48 KB, 64 KB som text, under 256 KB.

import { ctxToPerf, perfToCtx, type SyncClientT } from "@/lib/clock";

export const STREAM_RATE = 24000;
export const CHUNK_SAMPLES = 48000; // 2 s
/**
 * Fast buffert mellan inspelning och uppspelning. En bit skickas först när den är full (2 s),
 * sedan nätet. 3,2 s ger ca 1 s marginal för nätets variation.
 */
export const STREAM_LATENCY_S = 3.2;
/** Avvikelse innan uppspelningen hoppar till rätt plats (annars spelas bitarna kant i kant). */
const RESYNC_S = 0.01;

export type Chunk = { seq: number; t: number; sr: number; d: string };

// ---------- Kodning ----------
function toBase64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
// mu-law: logaritmisk 8-bitarskodning. Tysta partier får fin upplösning, starka grov,
// precis som örat. Felet är ca 1-2 % av nivån, och i en telefonhögtalare hörs det inte.
const MU = 255;
export function encode(f: Float32Array) {
  const out = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const x = Math.max(-1, Math.min(1, f[i]!));
    const y = Math.sign(x) * Math.log1p(MU * Math.abs(x)) / Math.log1p(MU);
    out[i] = Math.round((y + 1) * 127.5);
  }
  return toBase64(out);
}
export function decode(b64: string) {
  const bytes = fromBase64(b64);
  const f = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const y = bytes[i]! / 127.5 - 1;
    f[i] = Math.sign(y) * (Math.pow(1 + MU, Math.abs(y)) - 1) / MU;
  }
  return f;
}

// ---------- Sändare (datorn) ----------
const CAPTURE_WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${CHUNK_SAMPLES}); this.n = 0; this.t0 = 0; }
  process(inputs) {
    const inp = inputs[0];
    if (!inp || !inp[0]) return true;
    const L = inp[0], R = inp[1] || inp[0];
    for (let i = 0; i < L.length; i++) {
      if (this.n === 0) this.t0 = currentTime + i / sampleRate;
      this.buf[this.n++] = (L[i] + R[i]) * 0.5;
      if (this.n === this.buf.length) { this.port.postMessage({ data: this.buf.slice(0), t0: this.t0 }); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('stream-capture', Cap);
`;

export type Sender = { stop: () => void; level: () => number };

/**
 * Be användaren dela en flik med ljud och börja sända.
 * Chrome på dator: välj fliken och kryssa i "Dela även flikljud".
 */
export async function startSender(
  getSync: () => SyncClientT | null,
  send: (chunk: Chunk) => void,
  onEnded: () => void,
): Promise<Sender> {
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true } as MediaTrackConstraints,
  });
  const tracks = display.getAudioTracks();
  if (!tracks.length) {
    display.getTracks().forEach((t) => t.stop());
    throw new Error("NO_AUDIO");
  }
  display.getVideoTracks().forEach((t) => t.stop()); // bara ljudet behövs
  tracks[0]!.addEventListener("ended", onEnded);

  const ctx = new AudioContext({ sampleRate: STREAM_RATE });
  await ctx.resume();
  const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  const src = ctx.createMediaStreamSource(new MediaStream(tracks));
  const node = new AudioWorkletNode(ctx, "stream-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2 });
  const mute = ctx.createGain();
  mute.gain.value = 0;
  src.connect(node).connect(mute).connect(ctx.destination);

  let seq = 0;
  let lvl = 0;
  node.port.onmessage = (e) => {
    const sync = getSync();
    const data: Float32Array = e.data.data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 8) sum += data[i]! * data[i]!;
    lvl = Math.sqrt(sum / (data.length / 8));
    if (!sync) return; // ingen gemensam klocka än: sänd inget hellre än osynkat
    const t = sync.getSyncTime(ctxToPerf(ctx, e.data.t0) / 1000);
    send({ seq: seq++, t, sr: ctx.sampleRate, d: encode(data) });
  };

  return {
    level: () => lvl,
    stop() {
      node.port.onmessage = null;
      node.disconnect();
      src.disconnect();
      tracks.forEach((t) => t.stop());
      void ctx.close();
    },
  };
}

// ---------- Mottagare (högtalarna) ----------
export class StreamPlayer {
  private next = 0;
  private lastSeq = -2;
  muted = false;

  constructor(
    private ctx: AudioContext,
    private out: AudioNode,
    private getSync: () => SyncClientT | null,
    private getDelayMs: () => number,
  ) {}

  push(c: Chunk) {
    const sync = this.getSync();
    if (!sync || this.muted) return;
    const target = perfToCtx(this.ctx, sync.getLocalTime(c.t + STREAM_LATENCY_S) * 1000) + this.getDelayMs() / 1000;
    if (target < this.ctx.currentTime + 0.01) return; // för sent, hoppa över hellre än att spela fel
    const f = decode(c.d);
    const buf = this.ctx.createBuffer(1, f.length, c.sr);
    buf.copyToChannel(f, 0);
    // Spela kant i kant så länge vi ligger rätt. Hoppa bara om vi glidit iväg eller tappat en bit.
    if (c.seq !== this.lastSeq + 1 || Math.abs(this.next - target) > RESYNC_S) this.next = target;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.out);
    src.start(this.next);
    this.next += buf.duration;
    this.lastSeq = c.seq;
  }

  reset() { this.lastSeq = -2; this.next = 0; }
}
