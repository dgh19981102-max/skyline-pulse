import type { WeaponId } from '../types';

/**
 * 100% Procedural Web Audio API FPS Sound Engine:
 * Crisp tactical rifle shots, thunderous rail sniper cracks, punchy shotgun blasts,
 * iconic metallic headshot DINK, mechanical reloads, jump pad boosts, and Ace chimes.
 */
export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  muted = false;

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
    if (this.muted) this.suspend();
    return this.muted;
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  dispose(): void {
    if (this.ctx) {
      const c = this.ctx;
      this.ctx = null;
      void c.close().catch(() => {});
    }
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
      o.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(now);
    o.stop(now + dur + 0.02);
  }

  private noise(dur: number, peak: number, filterType: BiquadFilterType, freqHz: number, delay = 0): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.4);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freqHz, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
  }

  playShot(weapon: WeaponId): void {
    if (weapon === 'vortex') {
      // Crisp sci-fi Vandal/Phantom punch
      this.noise(0.075, 0.24, 'bandpass', 1750);
      this.osc(210, 0.07, 'sawtooth', 0.16, 58);
      this.osc(640, 0.045, 'triangle', 0.1, 180);
    } else if (weapon === 'operator') {
      // Massive heavy electromagnetic sniper crack + sub boom
      this.noise(0.26, 0.34, 'lowpass', 2400);
      this.osc(150, 0.3, 'sawtooth', 0.28, 34);
      this.osc(1350, 0.18, 'sine', 0.14, 240, 0.01);
    } else {
      // Heavy booming shotgun blast
      this.noise(0.19, 0.35, 'lowpass', 1500);
      this.osc(125, 0.22, 'sawtooth', 0.26, 38);
      this.noise(0.1, 0.18, 'highpass', 2400, 0.02);
    }
  }

  playHitMarker(headshot: boolean): void {
    if (headshot) {
      // Iconic crisp metallic headshot DINK!
      this.osc(1760, 0.12, 'triangle', 0.2, 2349);
      this.osc(2637, 0.15, 'sine', 0.16, 2093, 0.015);
    } else {
      this.osc(880, 0.045, 'triangle', 0.11, 520);
    }
  }

  playKill(streak: number, headshot: boolean): void {
    const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const f = notes[Math.min(notes.length - 1, Math.max(0, streak - 1))];
    this.osc(f, 0.18, 'triangle', 0.15, f * 1.04);
    if (headshot) {
      this.osc(f * 2, 0.24, 'sine', 0.13, f * 2.02, 0.03);
    }
  }

  playAce(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((f, i) => {
      this.osc(f, 0.36, 'triangle', 0.15, undefined, i * 0.065);
    });
  }

  playReload(): void {
    this.osc(420, 0.05, 'square', 0.06, 280);
    this.osc(580, 0.06, 'square', 0.07, 740, 0.42);
    this.osc(920, 0.05, 'triangle', 0.09, 1100, 0.85);
  }

  playEmpty(): void {
    this.osc(260, 0.035, 'square', 0.07, 190);
  }

  playSlide(): void {
    this.noise(0.24, 0.18, 'bandpass', 950);
    this.osc(180, 0.2, 'sine', 0.1, 80);
  }

  playJumpPad(): void {
    this.osc(240, 0.28, 'sine', 0.18, 920);
    this.osc(480, 0.24, 'triangle', 0.12, 1320, 0.04);
  }

  playBulletTime(): void {
    this.osc(440, 0.5, 'sine', 0.22, 95);
    this.osc(880, 0.35, 'triangle', 0.12, 220, 0.05);
  }

  playDamage(): void {
    this.osc(130, 0.22, 'sawtooth', 0.2, 46);
    this.noise(0.14, 0.18, 'lowpass', 600);
  }

  playBossSpawn(): void {
    this.osc(92, 0.65, 'sawtooth', 0.22, 44);
    this.osc(138, 0.55, 'triangle', 0.18, 66, 0.15);
  }

  playBossKill(): void {
    this.osc(100, 0.6, 'sine', 0.3, 30);
    this.noise(0.45, 0.26, 'lowpass', 1200);
    this.playAce();
  }

  playPowerUp(kind: 'shield' | 'emp' | 'overclock'): void {
    if (kind === 'shield') {
      this.osc(523.25, 0.16, 'sine', 0.16, 783.99);
      this.osc(783.99, 0.24, 'triangle', 0.14, 1046.5, 0.08);
    } else if (kind === 'emp') {
      this.osc(90, 0.55, 'sawtooth', 0.28, 30);
      this.osc(1200, 0.35, 'sine', 0.16, 180, 0.02);
      this.noise(0.42, 0.28, 'lowpass', 1800);
    } else {
      this.osc(440, 0.14, 'triangle', 0.16, 880);
      this.osc(659.25, 0.2, 'sawtooth', 0.11, 1318.5, 0.07);
    }
  }

  playBarrelBlast(): void {
    this.osc(115, 0.42, 'sawtooth', 0.28, 34);
    this.noise(0.36, 0.32, 'lowpass', 1400);
  }

  playBoostPad(): void {
    this.osc(320, 0.18, 'triangle', 0.15, 780);
  }

  /** 钢化玻璃护栏破碎音效（高频碎晶爆裂 + 玻璃碎片哗啦声） */
  playGlassShatter(): void {
    this.noise(0.16, 0.24, 'highpass', 3400);
    this.osc(2400, 0.06, 'sine', 0.12, 920);
    this.osc(3700, 0.09, 'triangle', 0.1, 1450);
    this.noise(0.12, 0.14, 'highpass', 4800, 0.045);
    this.osc(3100, 0.05, 'sine', 0.07, 1700, 0.045);
  }

  /** Boss 六边形能量护盾受击折射音效 */
  playShieldHit(): void {
    this.osc(720, 0.08, 'sine', 0.15, 1340);
    this.osc(360, 0.09, 'triangle', 0.1, 520);
    this.noise(0.05, 0.08, 'bandpass', 2800);
  }

  /** Boss 六边形能量护盾击破过载音效 */
  playShieldBreak(): void {
    this.noise(0.32, 0.28, 'bandpass', 1600);
    this.osc(980, 0.26, 'sawtooth', 0.18, 140);
    this.osc(1480, 0.18, 'sine', 0.16, 420);
    this.osc(220, 0.3, 'triangle', 0.2, 65, 0.06);
  }
}
