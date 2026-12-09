import type {
  GameMode,
  GamePhase,
  HitFeedback,
  LiveTelemetryPayload,
  MatchSummary,
  Particle,
  SessionState,
  TargetEntity,
  TargetKind,
} from '../types';
import {
  computeScoutMetrics,
  computeTargetHitPoints,
  getModeDurationMs,
  getPhaseAtProgress,
  getStreakMultiplier,
} from './ScoringSystem';

export interface EngineCallbacks {
  onSound?: (
    event:
      | { kind: 'hit'; streak: number; isCrit: boolean; targetKind: TargetKind }
      | { kind: 'syncComplete'; streak: number }
      | { kind: 'coreShatter'; streak: number }
      | { kind: 'miss' }
      | { kind: 'decoy' }
      | { kind: 'countdown'; step: number }
      | { kind: 'phase'; phase: GamePhase }
      | { kind: 'tick' }
      | { kind: 'finish'; isNewRecord: boolean }
  ) => void;
  onTelemetry?: (payload: LiveTelemetryPayload) => void;
  onMatchComplete?: (summary: MatchSummary) => void;
}

export class GameEngine {
  state: SessionState = 'lobby';
  isAttractMode = false;
  mode: GameMode = 'blitz60';
  playerName = 'SKY_GUEST';

  // Timers
  elapsedMs = 0;
  countdownMs = 0;
  private lastCountdownSec = 4;
  private lastFinalTickSec = 6;
  private lastPhase: GamePhase = 'CALIBRATION';
  private lastTelemetryAt = 0;
  private nextSpawnAt = 0;
  private coreSpawnedInClutch = false;

  // Entities
  targets: TargetEntity[] = [];
  feedbacks: HitFeedback[] = [];
  particles: Particle[] = [];
  screenShake = 0;
  overdriveFlash = 0;
  dangerFlash = 0;

  // Score & stats
  score = 0;
  streak = 0;
  maxStreak = 0;
  shotsFired = 0;
  shotsHit = 0;
  critHits = 0;
  reactionSamplesMs: number[] = [];
  decoysHit = 0;
  decoysAvoided = 0;
  clutchPoints = 0;
  syncChainsCompleted = 0;
  coresShattered = 0;
  lastEvent?: { text: string; tone: 'sky' | 'gold' | 'danger'; at: number };

  // Sync pair tracking: pairId -> first hit timestamp
  private syncPairFirstHit = new Map<string, number>();
  private idCounter = 0;
  private attractBotNextClickAt = 0;
  private botCursorX = 0.5;
  private botCursorY = 0.5;

  private callbacks: EngineCallbacks;
  private currentTopScoreProvider: () => number;

  constructor(callbacks: EngineCallbacks = {}, currentTopScoreProvider: () => number = () => 0) {
    this.callbacks = callbacks;
    this.currentTopScoreProvider = currentTopScoreProvider;
  }

  getBotCursor(): { x: number; y: number } {
    return { x: this.botCursorX, y: this.botCursorY };
  }

  getTotalDurationMs(): number {
    return getModeDurationMs(this.mode);
  }

  getTimeRemainingMs(): number {
    return Math.max(0, this.getTotalDurationMs() - this.elapsedMs);
  }

  getPhase(): GamePhase {
    return getPhaseAtProgress(this.mode, this.elapsedMs);
  }

  getMultiplier(): number {
    return getStreakMultiplier(this.streak);
  }

  resetMatchState(): void {
    this.elapsedMs = 0;
    this.countdownMs = 0;
    this.lastCountdownSec = 4;
    this.lastFinalTickSec = 6;
    this.lastPhase = 'CALIBRATION';
    this.nextSpawnAt = 120;
    this.coreSpawnedInClutch = false;
    this.targets = [];
    this.feedbacks = [];
    this.particles = [];
    this.screenShake = 0;
    this.overdriveFlash = 0;
    this.dangerFlash = 0;
    this.score = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.critHits = 0;
    this.reactionSamplesMs = [];
    this.decoysHit = 0;
    this.decoysAvoided = 0;
    this.clutchPoints = 0;
    this.syncChainsCompleted = 0;
    this.coresShattered = 0;
    this.syncPairFirstHit.clear();
    this.lastEvent = undefined;
  }

  returnToLobby(): void {
    this.isAttractMode = false;
    this.state = 'lobby';
    this.resetMatchState();
    this.emitTelemetry(true);
  }

  startMatch(playerName: string, mode: GameMode, attract = false): void {
    this.resetMatchState();
    this.playerName = (playerName.trim().toUpperCase().slice(0, 14) || 'SKY_PLAYER');
    this.mode = mode;
    this.isAttractMode = attract;
    if (attract) {
      this.state = 'playing';
      this.attractBotNextClickAt = 240;
      this.spawnWave();
    } else {
      this.state = 'countdown';
      this.countdownMs = 2_400; // crisp 3-2-1 booth start (0.8s per beat)
      this.lastCountdownSec = 4;
    }
    this.emitTelemetry(true);
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}_${this.idCounter}`;
  }

  update(dtMs: number): void {
    const dt = Math.min(50, Math.max(0, dtMs));
    const dtSec = dt / 1000;

    // Update particles & flashes even in summary
    this.screenShake = Math.max(0, this.screenShake - dtSec * 36);
    this.overdriveFlash = Math.max(0, this.overdriveFlash - dtSec * 1.8);
    this.dangerFlash = Math.max(0, this.dangerFlash - dtSec * 2.5);
    this.updateParticles(dtSec);

    if (this.state === 'countdown') {
      this.countdownMs -= dt;
      const beat = Math.ceil(this.countdownMs / 800);
      if (beat < this.lastCountdownSec && beat >= 1) {
        this.lastCountdownSec = beat;
        this.callbacks.onSound?.({ kind: 'countdown', step: beat });
      }
      if (this.countdownMs <= 0) {
        this.state = 'playing';
        this.callbacks.onSound?.({ kind: 'countdown', step: 0 });
        this.spawnWave();
        this.emitTelemetry(true);
      }
      return;
    }

    if (this.state !== 'playing') {
      return;
    }

    this.elapsedMs += dt;
    const total = this.getTotalDurationMs();

    // Check phase transitions
    const phase = this.getPhase();
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      this.overdriveFlash = 0.85;
      this.callbacks.onSound?.({ kind: 'phase', phase });
      this.lastEvent = {
        text: phase === 'OVERDRIVE' ? 'PHASE 2 · OVERDRIVE ENGAGED' : 'PHASE 3 · CLUTCH FINALE!',
        tone: phase === 'CLUTCH' ? 'gold' : 'sky',
        at: Date.now(),
      };
    }

    // Final 5s countdown tick sound
    const remSec = Math.ceil(this.getTimeRemainingMs() / 1000);
    if (remSec <= 5 && remSec >= 1 && remSec < this.lastFinalTickSec && !this.isAttractMode) {
      this.lastFinalTickSec = remSec;
      this.callbacks.onSound?.({ kind: 'tick' });
    }

    // Move targets & expire old ones
    this.updateTargets(dtSec);

    // Cleanup old feedbacks
    this.feedbacks = this.feedbacks.filter((f) => this.elapsedMs - f.createdAt < f.duration);

    // Spawn new targets according to phase pacing
    if (this.elapsedMs >= this.nextSpawnAt) {
      this.spawnWave();
    }

    // Attract mode AI autopilot
    if (this.isAttractMode) {
      this.stepAttractBot(dtSec);
    }

    // Check match end
    if (this.elapsedMs >= total) {
      if (this.isAttractMode) {
        // Seamlessly loop attract showcase
        this.startMatch('C9_AUTOBOT', 'blitz60', true);
      } else {
        this.finishMatch();
      }
      return;
    }

    this.emitTelemetry(false);
  }

  private updateTargets(dtSec: number): void {
    const alive: TargetEntity[] = [];
    for (const t of this.targets) {
      const age = this.elapsedMs - t.spawnedAt;
      if (age >= t.ttl) {
        if (t.kind === 'decoy') {
          this.decoysAvoided += 1;
        } else if (t.kind !== 'core') {
          // Missed expiring valid target resets streak gently
          if (this.streak > 0) {
            this.streak = 0;
          }
        }
        continue;
      }

      if (t.kind === 'drone') {
        t.x += t.vx * dtSec;
        t.y += t.vy * dtSec + Math.sin(this.elapsedMs * 0.006 + t.wobblePhase) * 0.045 * dtSec;
        if (t.x < 0.1 || t.x > 0.9) t.vx *= -1;
        if (t.y < 0.16 || t.y > 0.86) t.vy *= -1;
        t.x = Math.max(0.09, Math.min(0.91, t.x));
        t.y = Math.max(0.15, Math.min(0.87, t.y));
      } else if (t.kind === 'core') {
        t.x += Math.cos(this.elapsedMs * 0.003) * 0.06 * dtSec;
        t.y += Math.sin(this.elapsedMs * 0.004) * 0.04 * dtSec;
      }

      alive.push(t);
    }
    this.targets = alive;
  }

  private findSafeSpot(minDist = 0.14): { x: number; y: number } {
    for (let attempt = 0; attempt < 24; attempt++) {
      const x = 0.13 + Math.random() * 0.74;
      const y = 0.19 + Math.random() * 0.66;
      const ok = this.targets.every((t) => Math.hypot(t.x - x, t.y - y) >= minDist);
      if (ok) return { x, y };
    }
    return { x: 0.2 + Math.random() * 0.6, y: 0.25 + Math.random() * 0.5 };
  }

  private spawnWave(): void {
    const phase = this.getPhase();
    const activeNonDecoy = this.targets.filter((t) => t.kind !== 'decoy').length;
    const maxTargets = phase === 'CALIBRATION' ? 3 : phase === 'OVERDRIVE' ? 4 : 5;

    // Guarantee at least one golden Skyline Core in Clutch Finale
    if (
      phase === 'CLUTCH' &&
      !this.coreSpawnedInClutch &&
      this.getTimeRemainingMs() < (this.mode === 'blitz60' ? 11_000 : 6_500)
    ) {
      this.coreSpawnedInClutch = true;
      const spot = this.findSafeSpot(0.18);
      this.targets.push({
        id: this.nextId('core'),
        kind: 'core',
        x: spot.x,
        y: spot.y,
        vx: 0,
        vy: 0,
        radius: 0.072,
        spawnedAt: this.elapsedMs,
        ttl: 4_800,
        hp: 3,
        maxHp: 3,
        wobblePhase: Math.random() * Math.PI * 2,
      });
      this.lastEvent = { text: 'SKYLINE CORE DEPLOYED · 3 HITS TO SHATTER!', tone: 'gold', at: Date.now() };
    }

    if (activeNonDecoy < maxTargets) {
      const roll = Math.random();
      if (phase === 'CALIBRATION') {
        this.spawnSingle('pulse', 2_350, 0.062);
      } else if (phase === 'OVERDRIVE') {
        if (roll < 0.28 && activeNonDecoy <= maxTargets - 2) {
          this.spawnSyncDuo(2_650);
        } else if (roll < 0.6) {
          this.spawnSingle('drone', 2_500, 0.056);
        } else {
          this.spawnSingle('pulse', 1_950, 0.056);
        }
        // Occasional red firewall decoy
        const activeDecoys = this.targets.filter((t) => t.kind === 'decoy').length;
        if (activeDecoys < 2 && Math.random() < 0.36) {
          this.spawnSingle('decoy', 2_300, 0.052);
        }
      } else {
        // CLUTCH FINALE: faster cadence, tighter targets
        if (roll < 0.32 && activeNonDecoy <= maxTargets - 2) {
          this.spawnSyncDuo(2_350);
        } else if (roll < 0.65) {
          this.spawnSingle('drone', 2_150, 0.052);
        } else {
          this.spawnSingle('pulse', 1_650, 0.052);
        }
        const activeDecoys = this.targets.filter((t) => t.kind === 'decoy').length;
        if (activeDecoys < 2 && Math.random() < 0.42) {
          this.spawnSingle('decoy', 2_000, 0.05);
        }
      }
    }

    const baseInterval =
      phase === 'CALIBRATION' ? 700 : phase === 'OVERDRIVE' ? 540 : 410;
    const speedUp = Math.min(120, this.streak * 4);
    this.nextSpawnAt = this.elapsedMs + Math.max(260, baseInterval - speedUp);
  }

  private spawnSingle(kind: TargetKind, ttl: number, radius: number): void {
    const spot = this.findSafeSpot(0.14);
    const angle = Math.random() * Math.PI * 2;
    const speed = kind === 'drone' ? 0.14 + Math.random() * 0.1 : 0;
    this.targets.push({
      id: this.nextId(kind),
      kind,
      x: spot.x,
      y: spot.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius,
      spawnedAt: this.elapsedMs,
      ttl,
      hp: 1,
      maxHp: 1,
      wobblePhase: Math.random() * Math.PI * 2,
    });
  }

  private spawnSyncDuo(ttl: number): void {
    const pairId = this.nextId('pair');
    const a = this.findSafeSpot(0.16);
    const offsetAngle = Math.random() * Math.PI * 2;
    const dist = 0.18 + Math.random() * 0.12;
    const bx = Math.max(0.13, Math.min(0.87, a.x + Math.cos(offsetAngle) * dist));
    const by = Math.max(0.19, Math.min(0.85, a.y + Math.sin(offsetAngle) * dist));

    for (const pt of [a, { x: bx, y: by }]) {
      this.targets.push({
        id: this.nextId('sync'),
        kind: 'sync',
        x: pt.x,
        y: pt.y,
        vx: 0,
        vy: 0,
        radius: 0.052,
        spawnedAt: this.elapsedMs,
        ttl,
        hp: 1,
        maxHp: 1,
        pairId,
        wobblePhase: 0,
      });
    }
  }

  /**
   * Handle pointer click in normalized arena coords [0..1] x [0..1]
   * aspectRatio = width / height so circular hit testing is geometrically exact.
   */
  handlePointerDown(nx: number, ny: number, aspectRatio: number): boolean {
    if (this.state !== 'playing') return false;

    this.shotsFired += 1;

    // Pick topmost matching target (preferring non-decoy if overlapped, closest center)
    let bestIdx = -1;
    let bestDistNorm = Infinity;

    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      const dx = (nx - t.x) * aspectRatio;
      const dy = ny - t.y;
      const dist = Math.hypot(dx, dy);
      // Slight generous hit forgiveness (1.12x) for responsive arcade feel
      if (dist <= t.radius * 1.12) {
        const scoreDist = t.kind === 'decoy' ? dist + 0.015 : dist;
        if (scoreDist < bestDistNorm) {
          bestDistNorm = scoreDist;
          bestIdx = i;
        }
      }
    }

    if (bestIdx === -1) {
      // Missed click
      this.streak = 0;
      this.spawnBurst(nx, ny, '#64748b', 6);
      this.feedbacks.push({
        id: this.nextId('fb'),
        x: nx,
        y: ny,
        label: 'MISS',
        color: '#94a3b8',
        createdAt: this.elapsedMs,
        duration: 420,
        isCrit: false,
      });
      if (!this.isAttractMode) {
        this.callbacks.onSound?.({ kind: 'miss' });
      }
      return false;
    }

    const target = this.targets[bestIdx];

    if (target.kind === 'decoy') {
      // Hit a red firewall hazard!
      this.targets.splice(bestIdx, 1);
      this.decoysHit += 1;
      this.streak = 0;
      this.score = Math.max(0, this.score - 200);
      this.dangerFlash = 0.9;
      this.screenShake = 11;
      this.spawnBurst(target.x, target.y, '#ff3b5c', 22);
      this.feedbacks.push({
        id: this.nextId('fb'),
        x: target.x,
        y: target.y,
        label: '-200',
        sublabel: 'FIREWALL HIT!',
        color: '#ff4d6d',
        createdAt: this.elapsedMs,
        duration: 750,
        isCrit: false,
      });
      this.lastEvent = { text: 'FIREWALL DECOY TRIPPED · STREAK BROKEN', tone: 'danger', at: Date.now() };
      if (!this.isAttractMode) {
        this.callbacks.onSound?.({ kind: 'decoy' });
      }
      return false;
    }

    // Valid target hit!
    const dx = (nx - target.x) * aspectRatio;
    const dy = ny - target.y;
    const dist = Math.hypot(dx, dy);
    const isCrit = dist <= target.radius * 0.46;
    const reactionMs = Math.max(90, Math.round(this.elapsedMs - target.spawnedAt));

    this.shotsHit += 1;
    if (isCrit) this.critHits += 1;
    this.reactionSamplesMs.push(reactionMs);
    this.streak += 1;
    if (this.streak > this.maxStreak) this.maxStreak = this.streak;

    let syncCompleted = false;
    let coreShattered = false;

    if (target.kind === 'sync' && target.pairId) {
      const prevAt = this.syncPairFirstHit.get(target.pairId);
      if (prevAt !== undefined && this.elapsedMs - prevAt <= 1_400) {
        syncCompleted = true;
        this.syncChainsCompleted += 1;
        this.syncPairFirstHit.delete(target.pairId);
      } else {
        this.syncPairFirstHit.set(target.pairId, this.elapsedMs);
      }
    }

    if (target.kind === 'core') {
      target.hp -= 1;
      if (target.hp <= 0) {
        coreShattered = true;
        this.coresShattered += 1;
        this.targets.splice(bestIdx, 1);
      } else {
        // Knock core slightly for kinetic feedback
        target.x = Math.max(0.16, Math.min(0.84, target.x + (Math.random() - 0.5) * 0.14));
        target.y = Math.max(0.22, Math.min(0.78, target.y + (Math.random() - 0.5) * 0.12));
      }
    } else {
      this.targets.splice(bestIdx, 1);
    }

    const phase = this.getPhase();
    const multiplier = this.getMultiplier();
    const { points, label, sublabel } = computeTargetHitPoints({
      kind: target.kind,
      isCrit,
      reactionMs,
      multiplier,
      phase,
      syncCompleted,
      coreShattered,
    });

    this.score += points;
    if (phase === 'CLUTCH') {
      this.clutchPoints += points;
    }

    // Visual juice
    const color = coreShattered
      ? '#fbbf24'
      : syncCompleted
        ? '#22d3ee'
        : isCrit
          ? '#fde047'
          : '#38bdf8';
    this.spawnBurst(target.x, target.y, color, coreShattered ? 36 : isCrit ? 18 : 11);
    this.screenShake = Math.max(this.screenShake, coreShattered ? 13 : isCrit ? 5 : 2.5);
    if (this.streak === 10 || this.streak === 20) {
      this.overdriveFlash = 0.65;
      this.lastEvent = {
        text: `${this.streak}x STREAK · ${this.getMultiplier()}x OVERDRIVE!`,
        tone: 'gold',
        at: Date.now(),
      };
    }

    this.feedbacks.push({
      id: this.nextId('fb'),
      x: target.x,
      y: target.y,
      label: `+${points}`,
      sublabel: sublabel || (isCrit ? `${label} · ${reactionMs}ms` : `${reactionMs}ms`),
      color,
      createdAt: this.elapsedMs,
      duration: coreShattered ? 950 : 620,
      isCrit: isCrit || syncCompleted || coreShattered,
    });

    if (!this.isAttractMode) {
      if (coreShattered) {
        this.callbacks.onSound?.({ kind: 'coreShatter', streak: this.streak });
      } else if (syncCompleted) {
        this.callbacks.onSound?.({ kind: 'syncComplete', streak: this.streak });
      } else {
        this.callbacks.onSound?.({
          kind: 'hit',
          streak: this.streak,
          isCrit,
          targetKind: target.kind,
        });
      }
    }

    // Keep arena brisk: if board cleared, immediately cue next target
    const remainingValid = this.targets.filter((t) => t.kind !== 'decoy').length;
    if (remainingValid === 0) {
      this.nextSpawnAt = Math.min(this.nextSpawnAt, this.elapsedMs + 90);
    }

    return true;
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.1 + Math.random() * 0.42;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 4,
        color,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.32,
      });
    }
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }
  }

  private updateParticles(dtSec: number): void {
    const next: Particle[] = [];
    for (const p of this.particles) {
      p.life += dtSec;
      if (p.life >= p.maxLife) continue;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vx *= 0.94;
      p.vy *= 0.94;
      next.push(p);
    }
    this.particles = next;
  }

  private stepAttractBot(dtSec: number): void {
    const valid = this.targets.filter((t) => t.kind !== 'decoy');
    if (valid.length === 0) return;
    // Target oldest non-decoy entity
    const aim = valid[0];
    const lerp = Math.min(1, dtSec * 12);
    this.botCursorX += (aim.x - this.botCursorX) * lerp;
    this.botCursorY += (aim.y - this.botCursorY) * lerp;

    if (this.elapsedMs >= this.attractBotNextClickAt) {
      const dist = Math.hypot(aim.x - this.botCursorX, aim.y - this.botCursorY);
      if (dist < 0.045) {
        const jitterX = (Math.random() - 0.5) * aim.radius * 0.55;
        const jitterY = (Math.random() - 0.5) * aim.radius * 0.55;
        this.handlePointerDown(aim.x + jitterX, aim.y + jitterY, 16 / 9);
        this.attractBotNextClickAt = this.elapsedMs + 220 + Math.random() * 190;
      }
    }
  }

  private finishMatch(): void {
    this.state = 'summary';
    const metrics = computeScoutMetrics({
      mode: this.mode,
      score: this.score,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      critHits: this.critHits,
      reactionSamplesMs: this.reactionSamplesMs,
      maxStreak: this.maxStreak,
      decoysHit: this.decoysHit,
      decoysAvoided: this.decoysAvoided,
      clutchPoints: this.clutchPoints,
      syncChainsCompleted: this.syncChainsCompleted,
      coresShattered: this.coresShattered,
    });

    const prevTop = this.currentTopScoreProvider();
    const isNewRecord = this.score > prevTop && this.score > 0;

    const summary: MatchSummary = {
      id: `match_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      playerName: this.playerName,
      mode: this.mode,
      score: this.score,
      timestamp: Date.now(),
      metrics,
      isNewRecord,
      leaderboardRank: 1,
    };

    this.callbacks.onSound?.({ kind: 'finish', isNewRecord });
    this.emitTelemetry(true);
    this.callbacks.onMatchComplete?.(summary);
  }

  getTelemetrySnapshot(): LiveTelemetryPayload {
    const avgReactionMs =
      this.reactionSamplesMs.length > 0
        ? Math.round(
            this.reactionSamplesMs.reduce((a, b) => a + b, 0) / this.reactionSamplesMs.length
          )
        : 0;
    const accuracyPct =
      this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 100;

    return {
      state: this.state,
      isAttractMode: this.isAttractMode,
      playerName: this.playerName,
      mode: this.mode,
      score: this.score,
      timeRemainingMs: this.getTimeRemainingMs(),
      totalDurationMs: this.getTotalDurationMs(),
      phase: this.getPhase(),
      streak: this.streak,
      multiplier: this.getMultiplier(),
      avgReactionMs,
      accuracyPct,
      recentHits: this.reactionSamplesMs.slice(-14),
      lastEvent: this.lastEvent,
      updatedAt: Date.now(),
    };
  }

  private emitTelemetry(force: boolean): void {
    const now = Date.now();
    if (!force && now - this.lastTelemetryAt < 100) return;
    this.lastTelemetryAt = now;
    this.callbacks.onTelemetry?.(this.getTelemetrySnapshot());
  }
}
