import type { WeaponId } from './types';

export class CityAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('lossol_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('lossol_muted', this.muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      const sr = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, sr * 1.2, sr);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      // Engine synth bed (modulated only while driving)
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 210;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(lp);
      lp.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public updateEngine(driving: boolean, speedNorm: number, nitro: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const t = this.ctx.currentTime;
    if (!driving) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.12);
      return;
    }
    const freq = 58 + speedNorm * 135 + (nitro ? 34 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.065 + speedNorm * 0.065, t, 0.1);
  }

  public playShot(weapon: WeaponId, atten = 1): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const vol = Math.max(0, Math.min(1, atten));
    if (vol < 0.04) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();

    if (weapon === 'shotgun') {
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1600, t);
      filt.frequency.exponentialRampToValueAtTime(220, t + 0.2);
      g.gain.setValueAtTime(0.85 * vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.18);
      og.gain.setValueAtTime(0.55 * vol, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    } else if (weapon === 'sniper') {
      filt.type = 'bandpass';
      filt.frequency.value = 1300;
      g.gain.setValueAtTime(0.95 * vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.frequency.setValueAtTime(175, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + 0.25);
      og.gain.setValueAtTime(0.65 * vol, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    } else if (weapon === 'smg') {
      filt.type = 'bandpass';
      filt.frequency.value = 2500;
      g.gain.setValueAtTime(0.4 * vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.frequency.setValueAtTime(200, t);
      osc.frequency.exponentialRampToValueAtTime(75, t + 0.05);
      og.gain.setValueAtTime(0.2 * vol, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    } else {
      filt.type = 'bandpass';
      filt.frequency.value = 1850;
      g.gain.setValueAtTime(0.58 * vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      og.gain.setValueAtTime(0.32 * vol, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    }

    src.connect(filt).connect(g).connect(this.masterGain);
    osc.connect(og).connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.4);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  public playHit(headshot: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = headshot ? 'sine' : 'triangle';
    o.frequency.setValueAtTime(headshot ? 1480 : 880, t);
    o.frequency.exponentialRampToValueAtTime(headshot ? 2050 : 480, t + 0.065);
    g.gain.setValueAtTime(headshot ? 0.32 : 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g).connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.09);
  }

  public playMissionChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      const st = t + i * 0.07;
      o.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.18, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.32);
      o.connect(g).connect(this.masterGain!);
      o.start(st);
      o.stop(st + 0.35);
    });
  }

  public playCarDoor(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(g).connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.12);
  }

  public playHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [340, 428].forEach((f) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const lp = this.ctx!.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      o.connect(lp).connect(g).connect(this.masterGain!);
      o.start(t);
      o.stop(t + 0.35);
    });
  }

  public playReload(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [0, 0.24].forEach((off, i) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(i === 0 ? 380 : 620, t + off);
      o.frequency.exponentialRampToValueAtTime(i === 0 ? 220 : 880, t + off + 0.045);
      g.gain.setValueAtTime(0.1, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.06);
      o.connect(g).connect(this.masterGain!);
      o.start(t + off);
      o.stop(t + off + 0.065);
    });
  }

  public playImpact(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    s.connect(lp).connect(g).connect(this.masterGain);
    s.start(t);
    s.stop(t + 0.2);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
