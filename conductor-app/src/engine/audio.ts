// @ts-nocheck (strict TS mode; the logic is tested in engine/test/sim.test.ts)
// Browser side: play sweeps, and record the microphone into a ring buffer with an AudioWorklet.

export function emitChirp(ctx: AudioContext, chirp: Float32Array, when = 0, gain = 0.5) {
  const buf = ctx.createBuffer(1, chirp.length, ctx.sampleRate);
  buf.copyToChannel(chirp, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(ctx.destination);
  src.start(when);
  return src;
}

export async function openMic(): Promise<MediaStream> {
  // The filters MUST be off, otherwise the browser removes the ultrasound.
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
}

const WORKLET = `
class Ring extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage({ data: ch.slice(0), t: currentTime });
    return true;
  }
}
registerProcessor('ring-recorder', Ring);
`;

export type Recorder = {
  /** The last `ms` milliseconds of microphone input. */
  getLast(ms: number): Float32Array;
  /** AudioContext time (seconds) of the last sample in the buffer. */
  lastSampleTime(): number;
  stop(): void;
};

export async function startRecorder(ctx: AudioContext, stream: MediaStream, seconds = 3): Promise<Recorder> {
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "ring-recorder");
  const size = Math.round(seconds * ctx.sampleRate);
  const ring = new Float32Array(size);
  let write = 0, filled = 0, lastT = 0;
  node.port.onmessage = (e) => {
    const d: Float32Array = e.data.data;
    for (let i = 0; i < d.length; i++) { ring[write] = d[i]; write = (write + 1) % size; }
    filled = Math.min(size, filled + d.length);
    lastT = e.data.t + d.length / ctx.sampleRate;
  };
  // Connect through a muted gain, so the node runs without the microphone playing through the speaker
  const mute = ctx.createGain();
  mute.gain.value = 0;
  src.connect(node).connect(mute).connect(ctx.destination);
  return {
    getLast(ms: number) {
      const n = Math.min(filled, Math.round((ms / 1000) * ctx.sampleRate));
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = ring[(write - n + i + size) % size];
      return out;
    },
    lastSampleTime: () => lastT,
    stop() { node.disconnect(); src.disconnect(); stream.getTracks().forEach((t) => t.stop()); },
  };
}
