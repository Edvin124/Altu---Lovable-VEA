// "Play anything": a computer shares a browser tab with audio (Spotify Web Player, YouTube ...),
// cuts the audio into chunks and sends them on the channel. Each chunk carries the SHARED clock time
// of its first sample. Every speaker plays the chunk at exactly that time + a fixed buffer + its own
// delay from the ultrasound measurement. The same buffer for everyone = sync, whatever the network delay.
//
// Why the Supabase channel and not WebRTC: school and conference Wi-Fi often blocks traffic between
// devices (client isolation). The channel goes over the internet and works anyway. 24 kHz mono is enough
// for music in a phone speaker.
//
// Why 2 s chunks and 8 bits per sample: Supabase counts every broadcast ONCE PER RECIPIENT,
// and the free tier allows 100 messages/s. With 0.4 s chunks (2.5/s) it ran out at about 40 phones.
// 2 s chunks = 0.5/s per phone, so about 200 phones, which is also the connection limit.
// mu-law (the same encoding as telephony) halves the size: 2 s = 48 KB, 64 KB as text, under 256 KB.

import { ctxToPerf, perfToCtx, type SyncClientT } from "@/lib/clock";

export const STREAM_RATE = 24000;
export const CHUNK_SAMPLES = 48000; // 2 s
/**
 * Fixed buffer between capture and playback. A chunk is only sent when it is full (2 s),
 * then the network adds its delay. 3.2 s leaves about 1 s of margin for network jitter.
 */
export const STREAM_LATENCY_S = 3.2;
/** Drift allowed before playback jumps to the right position (otherwise chunks play back to back). */
const RESYNC_S = 0.01;

export type Chunk = { seq: number; t: number; sr: number; d: string };

// ---------- Encoding ----------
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
// mu-law: logarithmic 8-bit encoding. Quiet parts get fine resolution, loud parts coarse,
// just like the ear. The error is about 1-2% of the level, and inaudible in a phone speaker.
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

// ---------- Sender (the computer) ----------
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
 * Ask the user to share a tab with audio and start sending.
 * Chrome on desktop: pick the tab and tick "Also share tab audio".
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
  display.getVideoTracks().forEach((t) => t.stop()); // only the audio is needed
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
    if (!sync) return; // no shared clock yet: send nothing rather than send out of sync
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

// ---------- Receiver (the speakers) ----------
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
    if (target < this.ctx.currentTime + 0.01) return; // too late: skip it rather than play it at the wrong time
    const f = decode(c.d);
    const buf = this.ctx.createBuffer(1, f.length, c.sr);
    buf.copyToChannel(f, 0);
    // Play back to back while we are on time. Only jump if we have drifted or lost a chunk.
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
