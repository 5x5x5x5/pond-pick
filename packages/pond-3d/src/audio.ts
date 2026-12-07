// Procedural WebAudio sound effects. AudioContext is created on the first user gesture.

export class PondAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  private lastClick = 0;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 0.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02);
  }

  private ready(): AudioContext | null {
    return this.ctx && this.master && !this.muted && this.ctx.state === 'running' ? this.ctx : null;
  }

  private tone(freq: number, to: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, gain: number, freq: number, q: number, delay = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.4, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master!);
    s.start(t);
    s.stop(t + dur);
  }

  click(speed: number): void {
    const ctx = this.ready();
    if (!ctx || speed < 0.6 || ctx.currentTime - this.lastClick < 0.04) return;
    this.lastClick = ctx.currentTime;
    const v = Math.min(0.25, speed * 0.04);
    const f = 2800 + Math.random() * 1600;
    this.tone(f, f * 0.98, 0.07, v, 'sine');
    this.tone(f * 2.7, f * 2.6, 0.03, v * 0.4, 'sine');
  }

  splash(): void {
    this.hiss(0.35, 0.35, 1800, 0.8);
    this.hiss(0.2, 0.2, 600, 1.2, 0.05);
  }

  gulp(): void {
    this.tone(320, 90, 0.18, 0.5, 'sine', 0.08);
    this.tone(180, 70, 0.12, 0.3, 'triangle', 0.22);
  }

  pop(): void {
    this.tone(200, 700, 0.12, 0.35, 'sine');
  }

  destroy(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
