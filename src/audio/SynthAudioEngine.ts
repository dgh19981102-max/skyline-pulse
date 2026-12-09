/**
 * 100% Procedural Web Audio API Combat Synthesizer —
 * Metallic sword slashes, Sekiro-style resonant parry CLANGS, bass-heavy
 * multikill booms, sniper lock-on tension, dash whooshes, and boss explosions.
 * Zero external audio assets, zero copyright risks, 100% offline.
 */
export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  muted = false;

  private readonly scale = [
    440, 493.88, 554.37, 659.25, 739.99, 880, 987.77, 1108.73, 1318.51, 1479.98,
  ];

  unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private osc(
    freq: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    endFreq?: number,
    delay = 0
  ): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      o.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(now);
    o.stop(now + dur + 0.02);
  }

  private noise(dur: number, peak: number, highpassHz = 1200, delay = 0): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(highpassHz, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
  }

  playSlash(): void {
    this.noise(0.09, 0.14, 1800);
    this.osc(520, 0.08, 'triangle', 0.1, 180);
  }

  playParry(combo: number): void {
    // Crisp high-impact metallic CLANG + sub bass punch!
    const root = this.scale[Math.min(this.scale.length - 1, combo % this.scale.length)];
    this.osc(120, 0.18, 'sine', 0.28, 42);
    this.osc(root * 2, 0.24, 'triangle', 0.2, root * 2.45);
    this.osc(root * 3.17, 0.28, 'sine', 0.14, root * 2.9, 0.01);
    this.noise(0.07, 0.16, 3200);
  }

  playKill(combo: number): void {
    const f = this.scale[Math.min(this.scale.length - 1, combo % this.scale.length)];
    this.osc(f, 0.11, 'triangle', 0.13, f * 1.12);
    this.osc(150, 0.09, 'sine', 0.12, 60);
  }

  playMultiKill(count: number): void {
    const base = count >= 5 ? 659.25 : 523.25;
    const notes = count >= 5 ? [base, base * 1.25, base * 1.5, base * 2] : [base, base * 1.25, base * 1.5];
    notes.forEach((n, i) => {
      this.osc(n, 0.26, 'sawtooth', 0.1, n * 1.02, i * 0.055);
      this.osc(n * 0.5, 0.24, 'triangle', 0.12, undefined, i * 0.055);
    });
  }

  playDash(clutchDodge: boolean): void {
    this.noise(0.11, 0.16, 2200);
    this.osc(280, 0.12, 'sine', 0.14, 720);
    if (clutchDodge) {
      this.osc(987.77, 0.18, 'triangle', 0.16, 1479.98, 0.03);
    }
  }

  playOverdrive(): void {
    const chord = [261.63, 392.0, 523.25, 659.25, 1046.5];
    chord.forEach((f, i) => {
      this.osc(f, 0.45, 'sawtooth', 0.09, f * 1.08, i * 0.03);
    });
    this.osc(90, 0.4, 'sine', 0.3, 36);
  }

  playSniperLock(): void {
    this.osc(1240, 0.07, 'sine', 0.07, 1520);
  }

  playDamage(): void {
    this.osc(140, 0.26, 'sawtooth', 0.22, 48);
    this.noise(0.18, 0.2, 400);
  }

  playBossSpawn(): void {
    this.osc(95, 0.65, 'sawtooth', 0.2, 46);
    this.osc(142, 0.55, 'triangle', 0.18, 70, 0.12);
    this.osc(440, 0.2, 'square', 0.08, 220, 0.25);
  }

  playBossKill(): void {
    this.osc(110, 0.6, 'sine', 0.32, 32);
    this.noise(0.5, 0.26, 500);
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    fanfare.forEach((f, i) => {
      this.osc(f, 0.36, 'triangle', 0.15, undefined, 0.12 + i * 0.065);
    });
  }

  playCountdown(step: number): void {
    if (step > 0) {
      this.osc(440, 0.1, 'sine', 0.13);
    } else {
      this.osc(659.25, 0.12, 'triangle', 0.16);
      this.osc(880, 0.24, 'triangle', 0.18, undefined, 0.06);
    }
  }

  playFinish(victory: boolean): void {
    const seq = victory ? [523.25, 659.25, 783.99, 1046.5, 1567.98] : [392, 349.23, 329.63, 261.63];
    seq.forEach((f, i) => {
      this.osc(f, 0.3, 'triangle', 0.15, undefined, i * 0.08);
    });
  }
}
