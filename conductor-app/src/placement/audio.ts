import { beepInterval } from './logic';
export class PlacementAudio {
  private ctx: AudioContext | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private getError: (() => number) | null = null;
  get context() { return this.ctx; }
  async start(getError: () => number) {
    this.ctx ??= new AudioContext();
    await this.ctx.resume();
    this.getError = getError;
    this.tick();
  }
  private tone(frequency: number, duration = .06, offset = 0) {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    const when = ctx.currentTime + offset;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(.12, when + .005);
    gain.gain.linearRampToValueAtTime(0, when + duration);
    osc.connect(gain).connect(ctx.destination); osc.start(when); osc.stop(when + duration);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
  private tick = () => { if (!this.getError) return; this.tone(1200); this.timer = setTimeout(this.tick, beepInterval(this.getError())); };
  stop() { if (this.timer !== null) clearTimeout(this.timer); this.timer = null; this.getError = null; }
  ding() { this.stop(); this.tone(880, .14); this.tone(1320, .22, .16); }
  async close() { this.stop(); const ctx = this.ctx; this.ctx = null; if (ctx && ctx.state !== 'closed') await ctx.close(); }
}
