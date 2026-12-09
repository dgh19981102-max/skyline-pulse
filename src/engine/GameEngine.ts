import type {
  EnemyEntity,
  EnemyKind,
  FloatingCallout,
  GameMode,
  GamePhase,
  LiveTelemetryPayload,
  MatchSummary,
  Particle,
  PlayerState,
  ProjectileEntity,
  SessionState,
  ShockwaveRing,
  SlashArcEffect,
  StyleGrade,
} from '../types';
import {
  computeScoutMetrics,
  getModeDurationMs,
  getPhaseAtProgress,
  getStyleGrade,
  getStyleMultiplier,
} from './ScoringSystem';

export const ARENA_W = 1280;
export const ARENA_H = 720;

export interface EngineCallbacks {
  onSound?: (
    ev:
      | { kind: 'slash' }
      | { kind: 'parry'; combo: number }
      | { kind: 'kill'; combo: number }
      | { kind: 'multikill'; count: number }
      | { kind: 'dash'; clutch: boolean }
      | { kind: 'overdrive' }
      | { kind: 'sniperLock' }
      | { kind: 'damage' }
      | { kind: 'bossSpawn' }
      | { kind: 'bossKill' }
      | { kind: 'countdown'; step: number }
      | { kind: 'finish'; victory: boolean }
  ) => void;
  onTelemetry?: (payload: LiveTelemetryPayload) => void;
  onMatchComplete?: (summary: MatchSummary) => void;
}

export interface InputState {
  pointerX: number; // arena coords 0..ARENA_W
  pointerY: number; // arena coords 0..ARENA_H
  pointerActive: boolean;
  keys: Set<string>;
}

export class GameEngine {
  state: SessionState = 'lobby';
  isAttractMode = false;
  mode: GameMode = 'gauntlet90';
  playerName = 'SKY_BLADE';

  // Timers & Juice
  elapsedMs = 0;
  countdownMs = 0;
  hitstopMs = 0;
  slowMoMs = 0;
  screenShake = 0;
  parryFlash = 0;
  damageFlash = 0;
  overdriveFlash = 0;

  private lastCountdownSec = 4;
  private lastTelemetryAt = 0;
  private nextSpawnAt = 0;
  private bossSpawned = false;
  private bossDefeated = false;
  private idCounter = 0;

  // Player & World
  player: PlayerState = this.createFreshPlayer();
  enemies: EnemyEntity[] = [];
  projectiles: ProjectileEntity[] = [];
  slashes: SlashArcEffect[] = [];
  rings: ShockwaveRing[] = [];
  callouts: FloatingCallout[] = [];
  particles: Particle[] = [];

  // Score, Style & Multikill
  score = 0;
  combo = 0;
  maxCombo = 0;
  comboDecayTimerMs = 0;
  stylePoints = 0; // 0..100
  peakStylePoints = 0;
  kills = 0;
  parries = 0;
  parryKills = 0;
  clutchDodges = 0;
  damageTaken = 0;
  bossDamageDealt = 0;
  pentaKills = 0;

  private multiKillCount = 0;
  private multiKillWindowMs = 0;
  private recentIntensity: number[] = [];
  private intensityBucket = 0;
  private lastIntensitySampleAt = 0;

  bannerAlert?: { text: string; sub?: string; tone: 'sky' | 'gold' | 'danger'; expiresAt: number };
  lastEvent?: { text: string; tone: 'sky' | 'gold' | 'danger'; at: number };

  // Input
  input: InputState = {
    pointerX: ARENA_W * 0.5,
    pointerY: ARENA_H * 0.5,
    pointerActive: false,
    keys: new Set(),
  };

  private callbacks: EngineCallbacks;
  private currentTopScoreProvider: () => number;

  constructor(callbacks: EngineCallbacks = {}, currentTopScoreProvider: () => number = () => 0) {
    this.callbacks = callbacks;
    this.currentTopScoreProvider = currentTopScoreProvider;
  }

  private createFreshPlayer(): PlayerState {
    return {
      x: ARENA_W * 0.5,
      y: ARENA_H * 0.52,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: 4,
      maxHp: 4,
      invulnMs: 0,
      slashCooldownMs: 0,
      slashActiveMs: 0,
      slashAngle: 0,
      dashCooldownMs: 0,
      dashActiveMs: 0,
      dashDirX: 1,
      dashDirY: 0,
      overdriveCharge: 25,
      overdriveActiveMs: 0,
      parryHealCounter: 0,
      trail: [],
    };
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

  getStyleGrade(): StyleGrade {
    return getStyleGrade(this.stylePoints);
  }

  getStyleMultiplier(): number {
    return getStyleMultiplier(this.getStyleGrade());
  }

  getActiveBoss(): EnemyEntity | undefined {
    return this.enemies.find((e) => e.kind === 'boss');
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}_${this.idCounter}`;
  }

  resetMatchState(): void {
    this.elapsedMs = 0;
    this.countdownMs = 0;
    this.hitstopMs = 0;
    this.slowMoMs = 0;
    this.screenShake = 0;
    this.parryFlash = 0;
    this.damageFlash = 0;
    this.overdriveFlash = 0;
    this.lastCountdownSec = 4;
    this.nextSpawnAt = 250;
    this.bossSpawned = false;
    this.bossDefeated = false;

    this.player = this.createFreshPlayer();
    this.enemies = [];
    this.projectiles = [];
    this.slashes = [];
    this.rings = [];
    this.callouts = [];
    this.particles = [];

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboDecayTimerMs = 0;
    this.stylePoints = 0;
    this.peakStylePoints = 0;
    this.kills = 0;
    this.parries = 0;
    this.parryKills = 0;
    this.clutchDodges = 0;
    this.damageTaken = 0;
    this.bossDamageDealt = 0;
    this.pentaKills = 0;
    this.multiKillCount = 0;
    this.multiKillWindowMs = 0;
    this.recentIntensity = [];
    this.intensityBucket = 0;
    this.lastIntensitySampleAt = 0;
    this.bannerAlert = undefined;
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
    this.playerName = playerName.trim().toUpperCase().slice(0, 14) || 'SKY_BLADE';
    this.mode = mode;
    this.isAttractMode = attract;
    if (attract) {
      this.state = 'playing';
      this.spawnWave();
    } else {
      this.state = 'countdown';
      this.countdownMs = 2_100;
      this.lastCountdownSec = 4;
    }
    this.emitTelemetry(true);
  }

  setPointer(ax: number, ay: number, active: boolean): void {
    this.input.pointerX = Math.max(0, Math.min(ARENA_W, ax));
    this.input.pointerY = Math.max(0, Math.min(ARENA_H, ay));
    this.input.pointerActive = active;
  }

  setKey(code: string, down: boolean): void {
    if (down) this.input.keys.add(code);
    else this.input.keys.delete(code);
  }

  /** Primary Action (LMB): Wide Cyber Crescent Slash + Projectile/Laser Perfect Parry */
  triggerSlash(): void {
    if (this.state !== 'playing') return;
    if (this.player.slashCooldownMs > 0) return;

    const p = this.player;
    const angle = Math.atan2(this.input.pointerY - p.y, this.input.pointerX - p.x);
    p.angle = angle;
    p.slashAngle = angle;
    p.slashCooldownMs = 195;
    p.slashActiveMs = 125;

    const slashRadius = 112;
    let parriedAny = false;

    // 1. Check all enemy projectiles inside generous parry arc
    for (const proj of this.projectiles) {
      if (proj.friendly) continue;
      const dx = proj.x - p.x;
      const dy = proj.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= slashRadius + proj.radius + 18) {
        const diff = Math.abs(this.normalizeAngle(Math.atan2(dy, dx) - angle));
        if (diff <= 1.42 || dist <= 56) {
          this.executeParryOnProjectile(proj);
          parriedAny = true;
        }
      }
    }

    // 2. Check snipers right in final lock-on window (near-beam instant counter-parry!)
    for (const e of this.enemies) {
      if (e.kind === 'sniper' && e.isAiming && e.aimTimerMs <= 340) {
        // Check if player is on sniper's laser line
        const dLine = this.pointToRayDist(p.x, p.y, e.x, e.y, e.aimAngle);
        if (dLine < 48) {
          e.isAiming = false;
          e.fireTimerMs = 2_400;
          this.fireParriedRailBolt(p.x, p.y, e.x, e.y);
          parriedAny = true;
        }
      }
    }

    // 3. Melee cleave enemies inside arc
    const toKill: EnemyEntity[] = [];
    for (const e of this.enemies) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= slashRadius + e.radius) {
        const diff = Math.abs(this.normalizeAngle(Math.atan2(dy, dx) - angle));
        if (diff <= 1.28 || dist <= e.radius + 32) {
          const dmg = p.overdriveActiveMs > 0 ? 5 : 2;
          e.hp -= dmg;
          e.hitFlashMs = 120;
          if (e.kind === 'boss') this.bossDamageDealt += dmg;
          this.spawnBurst(e.x, e.y, '#38d6ff', 8);
          // Slight knockback on non-boss
          if (e.kind !== 'boss') {
            const kAng = Math.atan2(dy, dx);
            e.x = Math.max(36, Math.min(ARENA_W - 36, e.x + Math.cos(kAng) * 24));
            e.y = Math.max(36, Math.min(ARENA_H - 36, e.y + Math.sin(kAng) * 24));
          }
          if (e.hp <= 0) {
            toKill.push(e);
          }
        }
      }
    }

    for (const dead of toKill) {
      this.handleEnemyKilled(dead, false);
    }

    this.slashes.push({
      x: p.x,
      y: p.y,
      angle,
      radius: slashRadius,
      createdAt: this.elapsedMs,
      duration: parriedAny ? 220 : 155,
      color: parriedAny ? '#fde047' : '#38d6ff',
      isParryBurst: parriedAny,
    });

    if (parriedAny) {
      this.hitstopMs = Math.max(this.hitstopMs, 72);
      this.screenShake = Math.max(this.screenShake, 15);
      this.parryFlash = 0.85;
      p.dashCooldownMs = 0; // Instant dash reset on parry!
      p.invulnMs = Math.max(p.invulnMs, 260);
      this.rings.push({
        x: p.x,
        y: p.y,
        maxRadius: 185,
        createdAt: this.elapsedMs,
        duration: 280,
        color: '#fde047',
        lineWidth: 5,
      });
      if (!this.isAttractMode) {
        this.callbacks.onSound?.({ kind: 'parry', combo: this.combo });
      }
    } else if (!this.isAttractMode) {
      this.callbacks.onSound?.({ kind: 'slash' });
    }
  }

  private executeParryOnProjectile(proj: ProjectileEntity): void {
    const p = this.player;
    proj.friendly = true;
    proj.parried = true;
    proj.piercing = true;
    proj.damage = 8; // Obliterates regulars & chunks Boss hard!
    proj.radius = Math.max(proj.radius * 1.45, 11);
    proj.color = '#38d6ff';
    proj.lifeMs = 0;
    proj.maxLifeMs = 1_600;
    proj.hitIds = [];

    // Smart-lock aim toward nearest enemy in pointer hemisphere (or nearest overall)
    const target = this.findBestParryTarget(proj.x, proj.y, p.angle);
    const reflectAngle = target
      ? Math.atan2(target.y - proj.y, target.x - proj.x)
      : p.angle;
    const speed = 1120;
    proj.vx = Math.cos(reflectAngle) * speed;
    proj.vy = Math.sin(reflectAngle) * speed;

    this.onSuccessfulParry(proj.x, proj.y);
  }

  private fireParriedRailBolt(sx: number, sy: number, tx: number, ty: number): void {
    const ang = Math.atan2(ty - sy, tx - sx);
    const speed = 1350;
    this.projectiles.push({
      id: this.nextId('rail'),
      x: sx,
      y: sy,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      radius: 14,
      friendly: true,
      parried: true,
      piercing: true,
      damage: 14,
      lifeMs: 0,
      maxLifeMs: 1_500,
      color: '#fde047',
      hitIds: [],
    });
    this.onSuccessfulParry(sx, sy, 'RAIL COUNTER!');
  }

  private onSuccessfulParry(x: number, y: number, customLabel?: string): void {
    this.parries += 1;
    this.combo += 2;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboDecayTimerMs = 4_200;
    this.addStyle(18);
    this.player.overdriveCharge = Math.min(100, this.player.overdriveCharge + 16);
    this.intensityBucket += 25;

    // Heal 1 HP every 4 parries — rewards bold clutch play!
    this.player.parryHealCounter += 1;
    let healText: string | undefined;
    if (this.player.parryHealCounter >= 4) {
      this.player.parryHealCounter = 0;
      if (this.player.hp < this.player.maxHp) {
        this.player.hp += 1;
        healText = '+1 SHIELD RESTORED!';
      }
    }

    const pts = Math.round(450 * this.getStyleMultiplier());
    this.score += pts;
    this.spawnBurst(x, y, '#fde047', 20);
    this.callouts.push({
      id: this.nextId('co'),
      x,
      y: y - 24,
      label: customLabel || 'PERFECT PARRY!',
      sublabel: healText || `+${pts} · DASH RESET`,
      color: '#fde047',
      createdAt: this.elapsedMs,
      duration: 850,
      scale: 1.25,
    });
    this.lastEvent = {
      text: `${this.playerName} LANDED PERFECT PARRY! (${this.parries} TOTAL)`,
      tone: 'gold',
      at: Date.now(),
    };
  }

  /** Secondary Action (RMB / Space): Invulnerable Phase Dash with thunder trail & graze bonus */
  triggerDash(): void {
    if (this.state !== 'playing') return;
    const p = this.player;
    if (p.dashCooldownMs > 0 || p.dashActiveMs > 0) return;

    const dx = this.input.pointerX - p.x;
    const dy = this.input.pointerY - p.y;
    const len = Math.hypot(dx, dy);
    const dirX = len > 8 ? dx / len : Math.cos(p.angle);
    const dirY = len > 8 ? dy / len : Math.sin(p.angle);

    p.dashDirX = dirX;
    p.dashDirY = dirY;
    p.dashActiveMs = 150;
    p.dashCooldownMs = 820;
    p.invulnMs = Math.max(p.invulnMs, 260);

    // Check if player dodged dangerously close to enemy bullets or sniper beams (Clutch Dodge!)
    let clutch = false;
    for (const proj of this.projectiles) {
      if (!proj.friendly && Math.hypot(proj.x - p.x, proj.y - p.y) < 105) {
        clutch = true;
        break;
      }
    }
    if (!clutch) {
      for (const e of this.enemies) {
        if (e.kind === 'sniper' && e.isAiming && this.pointToRayDist(p.x, p.y, e.x, e.y, e.aimAngle) < 42) {
          clutch = true;
          break;
        }
      }
    }

    if (clutch) {
      this.clutchDodges += 1;
      const pts = Math.round(350 * this.getStyleMultiplier());
      this.score += pts;
      this.addStyle(11);
      this.player.overdriveCharge = Math.min(100, this.player.overdriveCharge + 10);
      this.callouts.push({
        id: this.nextId('co'),
        x: p.x,
        y: p.y - 24,
        label: 'CLUTCH DODGE!',
        sublabel: `+${pts}`,
        color: '#22d3ee',
        createdAt: this.elapsedMs,
        duration: 680,
        scale: 1.05,
      });
    }

    this.spawnBurst(p.x, p.y, '#38d6ff', 10);
    if (!this.isAttractMode) {
      this.callbacks.onSound?.({ kind: 'dash', clutch });
    }
  }

  /** Ultimate (Q / E / Middle Click): SKYLINE OVERDRIVE Chain Lightning Storm */
  triggerOverdrive(): void {
    if (this.state !== 'playing') return;
    const p = this.player;
    if (p.overdriveCharge < 100) return;

    p.overdriveCharge = 0;
    p.overdriveActiveMs = 2_800;
    p.invulnMs = Math.max(p.invulnMs, 1_400);
    this.overdriveFlash = 1.0;
    this.slowMoMs = 1_100;
    this.screenShake = 18;

    // Reflect every enemy bullet currently on screen at once!
    for (const proj of this.projectiles) {
      if (!proj.friendly) {
        this.executeParryOnProjectile(proj);
      }
    }

    // Strike all active enemies with thunder burst
    const dead: EnemyEntity[] = [];
    for (const e of this.enemies) {
      const dmg = e.kind === 'boss' ? 18 : 10;
      e.hp -= dmg;
      e.hitFlashMs = 180;
      if (e.kind === 'boss') this.bossDamageDealt += dmg;
      this.spawnBurst(e.x, e.y, '#38d6ff', 16);
      if (e.hp <= 0) dead.push(e);
    }
    for (const d of dead) this.handleEnemyKilled(d, true);

    this.rings.push({
      x: p.x,
      y: p.y,
      maxRadius: 560,
      createdAt: this.elapsedMs,
      duration: 520,
      color: '#38d6ff',
      lineWidth: 7,
    });
    this.bannerAlert = {
      text: '⚡ SKYLINE OVERDRIVE!',
      sub: 'ALL PROJECTILES REFLECTED · MAX VOLTAGE',
      tone: 'sky',
      expiresAt: this.elapsedMs + 1_600,
    };
    this.lastEvent = { text: `${this.playerName} UNLEASHED SKYLINE OVERDRIVE!`, tone: 'sky', at: Date.now() };
    if (!this.isAttractMode) {
      this.callbacks.onSound?.({ kind: 'overdrive' });
    }
  }

  update(dtMs: number): void {
    const rawDt = Math.min(50, Math.max(0, dtMs));

    // Visual decay runs even during hitstop
    this.screenShake = Math.max(0, this.screenShake - (rawDt / 1000) * 42);
    this.parryFlash = Math.max(0, this.parryFlash - (rawDt / 1000) * 3.2);
    this.damageFlash = Math.max(0, this.damageFlash - (rawDt / 1000) * 2.6);
    this.overdriveFlash = Math.max(0, this.overdriveFlash - (rawDt / 1000) * 1.6);

    if (this.state === 'countdown') {
      this.countdownMs -= rawDt;
      const beat = Math.ceil(this.countdownMs / 700);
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
      this.updateParticles(rawDt / 1000);
      return;
    }

    // Hitstop freeze frame for crunchy Sekiro-like parry impact!
    if (this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - rawDt);
      this.updateParticles((rawDt * 0.25) / 1000);
      return;
    }

    const timeScale = this.slowMoMs > 0 ? 0.45 : 1.0;
    if (this.slowMoMs > 0) this.slowMoMs = Math.max(0, this.slowMoMs - rawDt);

    const dt = rawDt * timeScale;
    const dtSec = dt / 1000;
    this.elapsedMs += rawDt; // Match timer runs on real clock

    // AI Blade Master autopilot during Booth Attract Mode
    if (this.isAttractMode) {
      this.stepAttractBladeAI();
    }

    // Update cooldowns & style decay
    const p = this.player;
    p.invulnMs = Math.max(0, p.invulnMs - dt);
    p.slashCooldownMs = Math.max(0, p.slashCooldownMs - dt);
    p.slashActiveMs = Math.max(0, p.slashActiveMs - dt);
    p.dashCooldownMs = Math.max(0, p.dashCooldownMs - dt);
    p.overdriveActiveMs = Math.max(0, p.overdriveActiveMs - dt);

    if (this.comboDecayTimerMs > 0) {
      this.comboDecayTimerMs -= dt;
      if (this.comboDecayTimerMs <= 0) this.combo = 0;
    }
    if (this.multiKillWindowMs > 0) {
      this.multiKillWindowMs -= dt;
      if (this.multiKillWindowMs <= 0) this.multiKillCount = 0;
    }
    this.stylePoints = Math.max(0, this.stylePoints - dtSec * 3.8);

    // Sample action intensity for Stage TV waveform every 700ms
    if (this.elapsedMs - this.lastIntensitySampleAt >= 700) {
      this.lastIntensitySampleAt = this.elapsedMs;
      this.recentIntensity.push(Math.min(100, 14 + this.intensityBucket));
      if (this.recentIntensity.length > 14) this.recentIntensity.shift();
      this.intensityBucket = Math.round(this.intensityBucket * 0.3);
    }

    // Move player
    this.updatePlayer(dt, dtSec);

    // Spawn enemies & Boss
    if (this.elapsedMs >= this.nextSpawnAt) {
      this.spawnWave();
    }

    // Update enemies, projectiles, FX
    this.updateEnemies(dt, dtSec);
    this.updateProjectiles(dt, dtSec);
    this.updateParticles(dtSec);

    this.slashes = this.slashes.filter((s) => this.elapsedMs - s.createdAt < s.duration);
    this.rings = this.rings.filter((r) => this.elapsedMs - r.createdAt < r.duration);
    this.callouts = this.callouts.filter((c) => this.elapsedMs - c.createdAt < c.duration);

    if (this.bannerAlert && this.elapsedMs >= this.bannerAlert.expiresAt) {
      this.bannerAlert = undefined;
    }

    // Check match end conditions
    if (this.elapsedMs >= this.getTotalDurationMs()) {
      if (this.isAttractMode) {
        this.startMatch('C9_BLADE_AI', 'gauntlet90', true);
      } else {
        this.finishMatch(true);
      }
      return;
    }

    this.emitTelemetry(false);
  }

  private updatePlayer(dt: number, dtSec: number): void {
    const p = this.player;

    if (p.dashActiveMs > 0) {
      p.dashActiveMs = Math.max(0, p.dashActiveMs - dt);
      const dashSpeed = 1280;
      p.x += p.dashDirX * dashSpeed * dtSec;
      p.y += p.dashDirY * dashSpeed * dtSec;
      p.trail.push({ x: p.x, y: p.y, alpha: 0.85, color: '#38d6ff' });

      // Dash-through thunder cleave on enemies!
      const dead: EnemyEntity[] = [];
      for (const e of this.enemies) {
        if (Math.hypot(e.x - p.x, e.y - p.y) <= e.radius + 34 && e.hitFlashMs <= 0) {
          e.hp -= 2;
          e.hitFlashMs = 180;
          if (e.kind === 'boss') this.bossDamageDealt += 2;
          this.spawnBurst(e.x, e.y, '#22d3ee', 10);
          if (e.hp <= 0) dead.push(e);
        }
      }
      for (const d of dead) this.handleEnemyKilled(d, false);
    } else {
      // Hybrid controls: WASD/Arrows if pressed, otherwise smooth mouse follow!
      let mx = 0;
      let my = 0;
      if (this.input.keys.has('KeyW') || this.input.keys.has('ArrowUp')) my -= 1;
      if (this.input.keys.has('KeyS') || this.input.keys.has('ArrowDown')) my += 1;
      if (this.input.keys.has('KeyA') || this.input.keys.has('ArrowLeft')) mx -= 1;
      if (this.input.keys.has('KeyD') || this.input.keys.has('ArrowRight')) mx += 1;

      const maxSpeed = p.overdriveActiveMs > 0 ? 520 : 410;
      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        p.vx = (mx / len) * maxSpeed;
        p.vy = (my / len) * maxSpeed;
      } else if (this.input.pointerActive || this.isAttractMode) {
        const dx = this.input.pointerX - p.x;
        const dy = this.input.pointerY - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 34) {
          const factor = Math.min(1, (dist - 34) / 140);
          p.vx = (dx / dist) * maxSpeed * factor;
          p.vy = (dy / dist) * maxSpeed * factor;
        } else {
          p.vx *= 0.72;
          p.vy *= 0.72;
        }
      } else {
        p.vx *= 0.75;
        p.vy *= 0.75;
      }

      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;

      if (Math.hypot(p.vx, p.vy) > 120) {
        p.trail.push({
          x: p.x,
          y: p.y,
          alpha: p.overdriveActiveMs > 0 ? 0.65 : 0.32,
          color: p.overdriveActiveMs > 0 ? '#fbbf24' : '#00aeff',
        });
      }
    }

    p.x = Math.max(32, Math.min(ARENA_W - 32, p.x));
    p.y = Math.max(36, Math.min(ARENA_H - 32, p.y));
    p.angle = Math.atan2(this.input.pointerY - p.y, this.input.pointerX - p.x);

    // Decay trail
    for (const t of p.trail) t.alpha -= dtSec * 3.6;
    p.trail = p.trail.filter((t) => t.alpha > 0.04).slice(-14);
  }

  private spawnWave(): void {
    const phase = this.getPhase();
    const nonBossCount = this.enemies.filter((e) => e.kind !== 'boss').length;

    // Spawn OMEGA WARDEN Boss in final phase!
    if (phase === 'FINAL · OMEGA BOSS' && !this.bossSpawned) {
      this.bossSpawned = true;
      const bossHp = this.mode === 'gauntlet90' ? 96 : 64;
      this.enemies.push({
        id: this.nextId('boss'),
        kind: 'boss',
        x: ARENA_W * 0.5,
        y: 120,
        vx: 0,
        vy: 0,
        radius: 50,
        hp: bossHp,
        maxHp: bossHp,
        fireTimerMs: 1_200,
        aimTimerMs: 0,
        aimAngle: Math.PI / 2,
        isAiming: false,
        hitFlashMs: 0,
        bossPhase: 1,
        bossPatternIdx: 0,
      });
      this.screenShake = 18;
      this.bannerAlert = {
        text: '⚠ BOSS INBOUND: OMEGA WARDEN',
        sub: 'PARRY ITS BARRAGE & RAIL BEAMS TO SHATTER IT!',
        tone: 'danger',
        expiresAt: this.elapsedMs + 2_600,
      };
      this.lastEvent = { text: 'OMEGA WARDEN ENTERED THE ARENA!', tone: 'danger', at: Date.now() };
      if (!this.isAttractMode) {
        this.callbacks.onSound?.({ kind: 'bossSpawn' });
      }
    }

    const cap = phase === 'WAVE 1 · BREACH' ? 9 : phase === 'WAVE 2 · CROSSFIRE' ? 13 : 9;
    if (nonBossCount < cap) {
      const batch = phase === 'WAVE 1 · BREACH' ? 3 : 4;
      for (let i = 0; i < batch; i++) {
        const roll = Math.random();
        let kind: EnemyKind = 'runner';
        if (phase === 'WAVE 1 · BREACH') {
          kind = roll < 0.55 ? 'runner' : 'gunner';
        } else if (phase === 'WAVE 2 · CROSSFIRE') {
          kind = roll < 0.36 ? 'runner' : roll < 0.64 ? 'gunner' : roll < 0.86 ? 'sniper' : 'charger';
        } else {
          kind = roll < 0.42 ? 'runner' : roll < 0.72 ? 'gunner' : 'sniper';
        }
        this.spawnEnemy(kind);
      }
    }

    this.nextSpawnAt =
      this.elapsedMs + (phase === 'WAVE 1 · BREACH' ? 2_200 : phase === 'WAVE 2 · CROSSFIRE' ? 2_100 : 2_800);
  }

  private spawnEnemy(kind: EnemyKind): void {
    // Spawn along arena perimeter away from player
    const edge = Math.floor(Math.random() * 4);
    let x = 40;
    let y = 40;
    if (edge === 0) {
      x = 50 + Math.random() * (ARENA_W - 100);
      y = 38;
    } else if (edge === 1) {
      x = ARENA_W - 38;
      y = 50 + Math.random() * (ARENA_H - 100);
    } else if (edge === 2) {
      x = 50 + Math.random() * (ARENA_W - 100);
      y = ARENA_H - 38;
    } else {
      x = 38;
      y = 50 + Math.random() * (ARENA_H - 100);
    }

    const cfg: Record<Exclude<EnemyKind, 'boss'>, { r: number; hp: number; fire: number }> = {
      runner: { r: 17, hp: 2, fire: 99_999 },
      gunner: { r: 21, hp: 3, fire: 1_150 + Math.random() * 700 },
      sniper: { r: 22, hp: 3, fire: 1_500 + Math.random() * 800 },
      charger: { r: 26, hp: 6, fire: 1_600 },
    };
    const c = cfg[kind as Exclude<EnemyKind, 'boss'>];
    this.enemies.push({
      id: this.nextId(kind),
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: c.r,
      hp: c.hp,
      maxHp: c.hp,
      fireTimerMs: c.fire,
      aimTimerMs: 0,
      aimAngle: Math.atan2(this.player.y - y, this.player.x - x),
      isAiming: false,
      hitFlashMs: 0,
    });
  }

  private updateEnemies(dt: number, dtSec: number): void {
    const p = this.player;
    for (const e of this.enemies) {
      e.hitFlashMs = Math.max(0, e.hitFlashMs - dt);
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);

      if (e.kind === 'runner') {
        const spd = 190;
        e.vx = (dx / dist) * spd;
        e.vy = (dy / dist) * spd;
        e.x += e.vx * dtSec;
        e.y += e.vy * dtSec;
      } else if (e.kind === 'gunner') {
        const ideal = 290;
        const move = dist > ideal ? 125 : dist < 190 ? -90 : 0;
        // Strafe smoothly
        e.vx = (dx / dist) * move - (dy / dist) * 65;
        e.vy = (dy / dist) * move + (dx / dist) * 65;
        e.x += e.vx * dtSec;
        e.y += e.vy * dtSec;

        e.fireTimerMs -= dt;
        if (e.fireTimerMs <= 0) {
          e.fireTimerMs = 1_850 + Math.random() * 550;
          this.spawnEnemyOrb(e.x, e.y, ang, 340, 10, '#ff6b35');
        }
      } else if (e.kind === 'sniper') {
        if (e.isAiming) {
          // Track slowly early, freeze aim in last 320ms so player can read & parry!
          if (e.aimTimerMs > 320) {
            e.aimAngle = ang;
          }
          e.aimTimerMs -= dt;
          if (e.aimTimerMs <= 0) {
            e.isAiming = false;
            e.fireTimerMs = 2_600;
            this.spawnEnemyOrb(e.x, e.y, e.aimAngle, 690, 9, '#ff2e63');
          }
        } else {
          if (dist < 320) {
            e.x -= (dx / dist) * 95 * dtSec;
            e.y -= (dy / dist) * 95 * dtSec;
          }
          e.fireTimerMs -= dt;
          if (e.fireTimerMs <= 0) {
            e.isAiming = true;
            e.aimTimerMs = 1_050;
            e.aimAngle = ang;
            if (!this.isAttractMode) this.callbacks.onSound?.({ kind: 'sniperLock' });
          }
        }
      } else if (e.kind === 'charger') {
        if (e.isAiming) {
          e.aimTimerMs -= dt;
          e.x += Math.cos(e.aimAngle) * 560 * dtSec;
          e.y += Math.sin(e.aimAngle) * 560 * dtSec;
          if (e.aimTimerMs <= 0) {
            e.isAiming = false;
            e.fireTimerMs = 1_750;
          }
        } else {
          e.x += (dx / dist) * 110 * dtSec;
          e.y += (dy / dist) * 110 * dtSec;
          e.fireTimerMs -= dt;
          if (e.fireTimerMs <= 0 && dist < 440) {
            e.isAiming = true;
            e.aimAngle = ang;
            e.aimTimerMs = 560;
          }
        }
      } else if (e.kind === 'boss') {
        // OMEGA WARDEN hovers menacingly and alternates bullet ring + triple fan + sniper volley
        const targetX = ARENA_W * 0.5 + Math.cos(this.elapsedMs * 0.0011) * 320;
        const targetY = 175 + Math.sin(this.elapsedMs * 0.0017) * 75;
        e.x += (targetX - e.x) * Math.min(1, dtSec * 2.4);
        e.y += (targetY - e.y) * Math.min(1, dtSec * 2.4);
        e.aimAngle = ang;

        e.fireTimerMs -= dt;
        if (e.fireTimerMs <= 0) {
          const pat = (e.bossPatternIdx ?? 0) % 3;
          e.bossPatternIdx = pat + 1;
          if (pat === 0) {
            // 7-orb fan aimed at player — super juicy to parry multiple in a row!
            for (let k = -3; k <= 3; k++) {
              this.spawnEnemyOrb(e.x, e.y, ang + k * 0.19, 345, 11, '#ff6b35');
            }
            e.fireTimerMs = 1_650;
          } else if (pat === 1) {
            // Spiral ring burst
            const spokes = 10;
            const offset = this.elapsedMs * 0.003;
            for (let k = 0; k < spokes; k++) {
              this.spawnEnemyOrb(e.x, e.y, offset + (k * Math.PI * 2) / spokes, 310, 10, '#fb7185');
            }
            e.fireTimerMs = 1_550;
          } else {
            // Fast triple sniper rail bolts!
            for (let k = -1; k <= 1; k++) {
              this.spawnEnemyOrb(e.x, e.y, ang + k * 0.14, 520, 10, '#ff2e63');
            }
            e.fireTimerMs = 1_450;
          }
        }
      }

      e.x = Math.max(30, Math.min(ARENA_W - 30, e.x));
      e.y = Math.max(34, Math.min(ARENA_H - 30, e.y));

      // Contact damage check with player
      if (p.invulnMs <= 0 && Math.hypot(e.x - p.x, e.y - p.y) < e.radius + 16) {
        this.damagePlayer();
      }
    }
  }

  private spawnEnemyOrb(
    x: number,
    y: number,
    angle: number,
    speed: number,
    radius: number,
    color: string
  ): void {
    this.projectiles.push({
      id: this.nextId('orb'),
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius,
      friendly: false,
      parried: false,
      piercing: false,
      damage: 1,
      lifeMs: 0,
      maxLifeMs: 4_200,
      color,
      hitIds: [],
    });
  }

  private updateProjectiles(dt: number, dtSec: number): void {
    const p = this.player;
    const alive: ProjectileEntity[] = [];

    for (const proj of this.projectiles) {
      proj.lifeMs += dt;
      proj.x += proj.vx * dtSec;
      proj.y += proj.vy * dtSec;

      if (
        proj.lifeMs >= proj.maxLifeMs ||
        proj.x < -40 ||
        proj.x > ARENA_W + 40 ||
        proj.y < -40 ||
        proj.y > ARENA_H + 40
      ) {
        continue;
      }

      if (proj.friendly) {
        let consumed = false;
        const dead: EnemyEntity[] = [];
        for (const e of this.enemies) {
          if (proj.hitIds.includes(e.id)) continue;
          if (Math.hypot(e.x - proj.x, e.y - proj.y) <= e.radius + proj.radius + 6) {
            proj.hitIds.push(e.id);
            e.hp -= proj.damage;
            e.hitFlashMs = 150;
            if (e.kind === 'boss') this.bossDamageDealt += proj.damage;
            this.spawnBurst(e.x, e.y, proj.color, 14);
            if (e.hp <= 0) dead.push(e);
            if (!proj.piercing) {
              consumed = true;
              break;
            }
          }
        }
        for (const d of dead) this.handleEnemyKilled(d, proj.parried);
        if (!consumed) alive.push(proj);
      } else {
        // Enemy projectile vs player
        if (p.invulnMs <= 0 && Math.hypot(proj.x - p.x, proj.y - p.y) <= proj.radius + 15) {
          this.damagePlayer();
          this.spawnBurst(proj.x, proj.y, '#ff3b5c', 12);
          continue;
        }
        alive.push(proj);
      }
    }

    this.projectiles = alive;
  }

  private handleEnemyKilled(enemy: EnemyEntity, byParry: boolean): void {
    const idx = this.enemies.findIndex((e) => e.id === enemy.id);
    if (idx === -1) return;
    this.enemies.splice(idx, 1);

    this.kills += 1;
    if (byParry) this.parryKills += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboDecayTimerMs = 4_000;
    this.intensityBucket += byParry ? 20 : 12;

    // Multikill chain tracker (2.6s window)
    this.multiKillCount += 1;
    this.multiKillWindowMs = 2_600;

    const basePts =
      enemy.kind === 'boss'
        ? 5_000
        : enemy.kind === 'charger'
          ? 420
          : enemy.kind === 'sniper'
            ? 360
            : enemy.kind === 'gunner'
              ? 280
              : 180;
    const parryBonus = byParry ? 1.75 : 1.0;
    const pts = Math.round(basePts * parryBonus * this.getStyleMultiplier());
    this.score += pts;

    this.addStyle(enemy.kind === 'boss' ? 40 : byParry ? 14 : 7);
    this.player.overdriveCharge = Math.min(100, this.player.overdriveCharge + (byParry ? 11 : 6));

    this.spawnBurst(enemy.x, enemy.y, enemy.kind === 'boss' ? '#fbbf24' : byParry ? '#fde047' : '#38d6ff', enemy.kind === 'boss' ? 60 : 16);

    if (enemy.kind === 'boss') {
      this.bossDefeated = true;
      this.hitstopMs = 175;
      this.slowMoMs = 950;
      this.screenShake = 24;
      this.rings.push({
        x: enemy.x,
        y: enemy.y,
        maxRadius: 480,
        createdAt: this.elapsedMs,
        duration: 600,
        color: '#fbbf24',
        lineWidth: 8,
      });
      this.bannerAlert = {
        text: '🏆 OMEGA WARDEN EXECUTED!',
        sub: `+${pts.toLocaleString()} BOSS KILL BONUS!`,
        tone: 'gold',
        expiresAt: this.elapsedMs + 2_600,
      };
      this.lastEvent = {
        text: `${this.playerName} EXECUTED OMEGA WARDEN (+${pts.toLocaleString()})!`,
        tone: 'gold',
        at: Date.now(),
      };
      if (!this.isAttractMode) this.callbacks.onSound?.({ kind: 'bossKill' });
    } else {
      this.hitstopMs = Math.max(this.hitstopMs, byParry ? 32 : 14);
      this.callouts.push({
        id: this.nextId('co'),
        x: enemy.x,
        y: enemy.y,
        label: `+${pts}`,
        sublabel: byParry ? 'PARRY KILL!' : undefined,
        color: byParry ? '#fde047' : '#38d6ff',
        createdAt: this.elapsedMs,
        duration: 580,
        scale: byParry ? 1.1 : 0.92,
      });
      if (!this.isAttractMode) this.callbacks.onSound?.({ kind: 'kill', combo: this.combo });
    }

    // Esports Multikill Announcements
    if (this.multiKillCount === 3 || this.multiKillCount === 4 || this.multiKillCount === 5) {
      const titles: Record<number, string> = {
        3: 'TRIPLE KILL!',
        4: 'QUADRA KILL!',
        5: '🔥 PENTA KILL!!',
      };
      if (this.multiKillCount === 5) this.pentaKills += 1;
      const bonus = this.multiKillCount * 250;
      this.score += bonus;
      this.bannerAlert = {
        text: titles[this.multiKillCount],
        sub: `+${bonus} MULTIKILL BONUS · ${this.getStyleGrade()} STYLE`,
        tone: this.multiKillCount >= 5 ? 'gold' : 'sky',
        expiresAt: this.elapsedMs + 1_500,
      };
      this.lastEvent = {
        text: `${this.playerName} SCORED A ${titles[this.multiKillCount]}`,
        tone: this.multiKillCount >= 5 ? 'gold' : 'sky',
        at: Date.now(),
      };
      if (!this.isAttractMode) this.callbacks.onSound?.({ kind: 'multikill', count: this.multiKillCount });
    }
  }

  private damagePlayer(): void {
    const p = this.player;
    p.hp -= 1;
    p.invulnMs = 1_250;
    this.damageTaken += 1;
    this.combo = 0;
    this.stylePoints = Math.max(0, this.stylePoints - 28);
    this.damageFlash = 1.0;
    this.screenShake = 16;
    this.spawnBurst(p.x, p.y, '#ff3b5c', 22);
    this.callouts.push({
      id: this.nextId('co'),
      x: p.x,
      y: p.y - 26,
      label: 'SHIELD HIT!',
      sublabel: p.hp === 1 ? '1 HP CLUTCH MODE!' : `${p.hp} HP LEFT`,
      color: '#ff3b5c',
      createdAt: this.elapsedMs,
      duration: 850,
      scale: 1.15,
    });
    if (!this.isAttractMode) this.callbacks.onSound?.({ kind: 'damage' });

    if (p.hp <= 0) {
      if (this.isAttractMode) {
        p.hp = p.maxHp;
      } else {
        this.finishMatch(false);
      }
    }
  }

  private addStyle(amount: number): void {
    this.stylePoints = Math.min(100, this.stylePoints + amount);
    if (this.stylePoints > this.peakStylePoints) {
      this.peakStylePoints = this.stylePoints;
    }
  }

  private findBestParryTarget(x: number, y: number, aimAngle: number): EnemyEntity | null {
    if (this.enemies.length === 0) return null;
    let best: EnemyEntity | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      const dist = Math.hypot(e.x - x, e.y - y);
      const angDiff = Math.abs(this.normalizeAngle(Math.atan2(e.y - y, e.x - x) - aimAngle));
      // Favor enemies near aim cone + prioritize snipers & boss
      const priority = e.kind === 'boss' ? 0.72 : e.kind === 'sniper' ? 0.78 : 1.0;
      const metric = dist * (0.55 + angDiff * 0.7) * priority;
      if (metric < bestScore) {
        bestScore = metric;
        best = e;
      }
    }
    return best;
  }

  private stepAttractBladeAI(): void {
    const p = this.player;
    // 1. Trigger Overdrive whenever full!
    if (p.overdriveCharge >= 100) {
      this.triggerOverdrive();
      return;
    }
    // 2. Look for incoming enemy bullet to parry!
    const nearBullet = this.projectiles.find(
      (pr) => !pr.friendly && Math.hypot(pr.x - p.x, pr.y - p.y) < 110
    );
    if (nearBullet) {
      this.setPointer(nearBullet.x, nearBullet.y, true);
      if (p.slashCooldownMs <= 0) this.triggerSlash();
      return;
    }

    // 3. Otherwise engage nearest enemy smoothly
    let nearest: EnemyEntity | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) {
        bestD = d;
        nearest = e;
      }
    }
    if (nearest) {
      this.setPointer(nearest.x, nearest.y, true);
      if (bestD < 105 && p.slashCooldownMs <= 0) {
        this.triggerSlash();
      } else if (bestD > 260 && p.dashCooldownMs <= 0 && Math.random() < 0.04) {
        this.triggerDash();
      }
    } else {
      this.setPointer(ARENA_W * 0.5, ARENA_H * 0.5, true);
    }
  }

  private finishMatch(survived: boolean): void {
    this.state = 'summary';
    if (survived) {
      this.score += 1_000;
    }

    const metrics = computeScoutMetrics({
      mode: this.mode,
      score: this.score,
      kills: this.kills,
      parries: this.parries,
      parryKills: this.parryKills,
      clutchDodges: this.clutchDodges,
      peakStylePoints: this.peakStylePoints,
      maxCombo: this.maxCombo,
      damageTaken: this.damageTaken,
      bossDefeated: this.bossDefeated,
      bossDamageDealt: this.bossDamageDealt,
      pentaKills: this.pentaKills,
      survived,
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
      survived,
    };

    this.callbacks.onSound?.({ kind: 'finish', victory: survived || this.bossDefeated });
    this.emitTelemetry(true);
    this.callbacks.onMatchComplete?.(summary);
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 340;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.2 + Math.random() * 4.5,
        color,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.34,
      });
    }
    if (this.particles.length > 320) {
      this.particles.splice(0, this.particles.length - 320);
    }
  }

  private updateParticles(dtSec: number): void {
    const next: Particle[] = [];
    for (const pt of this.particles) {
      pt.life += dtSec;
      if (pt.life >= pt.maxLife) continue;
      pt.x += pt.vx * dtSec;
      pt.y += pt.vy * dtSec;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      next.push(pt);
    }
    this.particles = next;
  }

  private normalizeAngle(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  private pointToRayDist(px: number, py: number, rx: number, ry: number, angle: number): number {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const t = (px - rx) * dx + (py - ry) * dy;
    if (t < 0) return Infinity;
    return Math.abs((px - rx) * dy - (py - ry) * dx);
  }

  getTelemetrySnapshot(): LiveTelemetryPayload {
    const boss = this.getActiveBoss();
    return {
      state: this.state,
      isAttractMode: this.isAttractMode,
      playerName: this.playerName,
      mode: this.mode,
      score: this.score,
      timeRemainingMs: this.getTimeRemainingMs(),
      totalDurationMs: this.getTotalDurationMs(),
      phase: this.getPhase(),
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      combo: this.combo,
      styleGrade: this.getStyleGrade(),
      styleMultiplier: this.getStyleMultiplier(),
      kills: this.kills,
      parries: this.parries,
      overdriveCharge: Math.round(this.player.overdriveCharge),
      bossHpPct: boss ? Math.max(0, Math.round((boss.hp / boss.maxHp) * 100)) : null,
      recentIntensity: this.recentIntensity.slice(-14),
      lastEvent: this.lastEvent,
      updatedAt: Date.now(),
    };
  }

  private emitTelemetry(force: boolean): void {
    const now = Date.now();
    if (!force && now - this.lastTelemetryAt < 110) return;
    this.lastTelemetryAt = now;
    this.callbacks.onTelemetry?.(this.getTelemetrySnapshot());
  }
}
