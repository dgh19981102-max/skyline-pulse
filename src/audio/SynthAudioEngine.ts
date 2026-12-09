import type { GamePhase, TargetKind } from '../types';

/**
 * 100% Procedural Web Audio API synthesizer — zero external audio files,
 * zero copyright risk, instant offline playback with musical streak escalation.
 */
export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  muted = false;

  // Pentatonic scale frequencies (C5..E7) for escalating streak feedback
  private readonly pentatonic = [
    523.25, 587.33, 659.25, 783.99, 880.0,
    1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0,
  ];

  unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    slideToFreq?: number,
    delaySec = 0
  ): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideToFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playHit(streak: number, isCrit: boolean, targetKind: TargetKind): void {
    const idx = Math.min(this.pentatonic.length - 1, Math.max(0, (streak - 1) % this.pentatonic.length));
    const base = this.pentatonic[idx];
    this.tone(base, isCrit ? 0.14 : 0.09, 'triangle', isCrit ? 0.18 : 0.13, base * 1.06);
    if (isCrit) {
      // Crisp crystalline harmonic overtone
      this.tone(base * 1.5, 0.16, 'sine', 0.14, base * 2.0, 0.015);
    }
    if (targetKind === 'drone') {
      this.tone(base * 0.5, 0.08, 'sawtooth', 0.06, base * 0.75);
    }
  }

  playSyncComplete(streak: number): void {
    const idx = Math.min(this.pentatonic.length - 3, Math.max(0, streak % 7));
    this.tone(this.pentatonic[idx], 0.15, 'triangle', 0.16);
    this.tone(this.pentatonic[idx + 2], 0.22, 'sine', 0.18, undefined, 0.055);
  }

  playCoreShatter(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((f, i) => {
      this.tone(f, 0.35, i % 2 === 0 ? 'triangle' : 'sine', 0.14, f * 1.03, i * 0.035);
    });
  }

  playMiss(): void {
    this.tone(175, 0.09, 'sine', 0.08, 115);
  }

  playDecoy(): void {
    this.tone(160, 0.22, 'sawtooth', 0.16, 72);
    this.tone(120, 0.24, 'square', 0.09, 60, 0.04);
  }

  playCountdown(step: number): void {
    if (step > 0) {
      this.tone(440, 0.11, 'sine', 0.13);
    } else {
      // GO!
      this.tone(659.25, 0.12, 'triangle', 0.16);
      this.tone(880, 0.24, 'triangle', 0.18, undefined, 0.06);
    }
  }

  playPhase(phase: GamePhase): void {
    if (phase === 'OVERDRIVE') {
      this.tone(440, 0.16, 'triangle', 0.14, 880);
      this.tone(659.25, 0.22, 'sine', 0.14, 1318.5, 0.07);
    } else if (phase === 'CLUTCH') {
      // Dramatic heartbeat double pulse
      this.tone(110, 0.16, 'sine', 0.22, 65);
      this.tone(110, 0.18, 'sine', 0.22, 60, 0.17);
      this.tone(880, 0.28, 'triangle', 0.13, 1046.5, 0.05);
    }
  }

  playTick(): void {
    this.tone(980, 0.055, 'sine', 0.1);
  }

  playFinish(isNewRecord: boolean): void {
    if (isNewRecord) {
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      fanfare.forEach((f, i) => {
        this.tone(f, 0.34, 'triangle', 0.15, undefined, i * 0.07);
      });
    } else {
      this.tone(523.25, 0.18, 'triangle', 0.14);
      this.tone(659.25, 0.22, 'triangle', 0.14, undefined, 0.09);
      this.tone(783.99, 0.32, 'sine', 0.15, undefined, 0.18);
    }
  }
}
