import * as THREE from 'three';
import { SynthAudioEngine } from '../audio/SynthAudioEngine';
import {
  applyScoreWithCap,
  computeScoutMetrics,
  DIFFICULTIES,
  getModeDurationMs,
  getStreakMultiplier,
  WEAPONS,
} from '../engine/ScoringSystem';
import type {
  DifficultyConfig,
  DifficultyId,
  GameMode,
  LiveTelemetryPayload,
  MatchSummary,
  PowerUpKind,
  SessionState,
  WeaponId,
} from '../types';
import { buildArena, sampleRampHeight, type ArenaData } from './ArenaBuilder';
import { buildBotModel, type BotKind, type BuiltBotModel } from './EnemyModelFactory';
import { WeaponViewModel } from './WeaponViewModel';

interface Bot3D {
  id: string;
  kind: BotKind;
  model: BuiltBotModel;
  hp: number;
  maxHp: number;
  speed: number;
  fireCdMs: number;
  hitFlashMs: number;
  hoverY: number;
  strafeDir: number;
  strafeTimer: number;
  walkPhase: number;
}

interface PowerUp3D {
  id: string;
  kind: PowerUpKind;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  baseY: number;
  lifeMs: number;
}

interface Barrel3D {
  id: string;
  spawnPos: THREE.Vector3;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  alive: boolean;
  respawnTimerMs: number;
}

interface BlastSphere3D {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface EnemyOrb3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface Tracer3D {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface Debris3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  life: number;
}

export interface RadarBlip {
  /** Player-relative coordinates in meters (x = right, y = forward) */
  rx: number;
  ry: number;
  kind: 'ground' | 'air' | 'boss' | 'shield' | 'emp' | 'overclock' | 'barrel';
}

export interface FpsUiHooks {
  onHitMarker?: (headshot: boolean, kill: boolean, dmg: number) => void;
  onBanner?: (text: string, sub: string, tone: 'sky' | 'gold' | 'danger') => void;
  onKillFeed?: (text: string, headshot: boolean) => void;
  onDamageFlash?: (relAngleRad?: number) => void;
  onTelemetry?: (payload: LiveTelemetryPayload) => void;
  onMatchComplete?: (summary: MatchSummary) => void;
}

export class FpsGameEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly viewModel: WeaponViewModel;
  readonly arena: ArenaData;
  readonly audio: SynthAudioEngine;

  state: SessionState = 'lobby';
  isAttractMode = false;
  mode: GameMode = 'ops90';
  difficulty: DifficultyId = 'rookie';
  playerName = 'SKY_OP';
  mouseSensitivity = 1.0;

  // Player physics & smooth recoil recovery
  pos = new THREE.Vector3(0, 1.7, 25);
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  private recoilOffsetPitch = 0;
  crosshairSpread = 0;
  eyeHeight = 1.7;
  grounded = true;
  slideTimerMs = 0;
  slideCooldownMs = 0;
  slideDir = new THREE.Vector3(0, 0, -1);
  private speedPadSoundCdMs = 0;

  hp = 150;
  maxHp = 150;
  overShield = 0;
  maxOverShield = 75;
  overShieldTimerMs: number | null = null;
  overclockLeftMs = 0;
  invulnMs = 0;
  private lastDamageAtMs = -10_000;

  // Weapons
  weaponId: WeaponId = 'vortex';
  ammo: Record<WeaponId, number> = { vortex: 30, operator: 6, pulse12: 8 };
  fireCdMs = 0;
  reloadLeftMs = 0;
  reloadTotalMs = 0;
  triggerHeld = false;
  adsHeld = false;

  // Bullet Time Ultimate
  bulletTimeCharge = 40;
  bulletTimeLeftMs = 0;

  // Match stats
  elapsedMs = 0;
  score = 0;
  private scoreCapNotified = false;
  kills = 0;
  headshots = 0;
  shotsFired = 0;
  shotsHit = 0;
  streak = 0;
  maxStreak = 0;
  slideKills = 0;
  airKills = 0;
  bossSpawned = false;
  bossDefeated = false;
  bossDamageDealt = 0;
  aces = 0;

  private rapidKillCount = 0;
  private rapidKillTimerMs = 0;
  private nextSpawnAt = 300;
  private nextPowerUpAt = 6_500;
  private lastTelemetryAt = 0;
  private lastIntensityAt = 0;
  private intensityBucket = 0;
  private recentIntensity: number[] = [];
  private lastEvent?: { text: string; tone: 'sky' | 'gold' | 'danger'; at: number };
  private idSeq = 0;

  private bots: Bot3D[] = [];
  private powerUps: PowerUp3D[] = [];
  private barrels: Barrel3D[] = [];
  private blastSpheres: BlastSphere3D[] = [];
  private enemyOrbs: EnemyOrb3D[] = [];
  private tracers: Tracer3D[] = [];
  private debris: Debris3D[] = [];
  private raycaster = new THREE.Raycaster();
  private keys = new Set<string>();
  private screenShake = 0;
  private hooks: FpsUiHooks;
  private topScoreProvider: () => number;

  private debrisGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private orbGeo = new THREE.SphereGeometry(0.22, 10, 10);
  private orbMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
  /** Shared pooled materials by color hex — zero WebGL material leak during 12h booth runs */
  private sharedColorMats = new Map<number, THREE.MeshBasicMaterial>();

  private getPooledMat(colorHex: number): THREE.MeshBasicMaterial {
    let mat = this.sharedColorMats.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this.sharedColorMats.set(colorHex, mat);
    }
    return mat;
  }

  constructor(
    canvas: HTMLCanvasElement,
    audio: SynthAudioEngine,
    hooks: FpsUiHooks = {},
    topScoreProvider: () => number = () => 0
  ) {
    this.audio = audio;
    this.hooks = hooks;
    this.topScoreProvider = topScoreProvider;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(78, 16 / 9, 0.08, 220);
    this.scene.add(this.camera);

    this.arena = buildArena(this.scene);
    this.viewModel = new WeaponViewModel(this.camera);
    this.initBarrels();

    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    this.updateCameraTransform();
  }

  private initBarrels(): void {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0x450a0a,
      metalness: 0.65,
      roughness: 0.35,
    });
    const bandMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

    for (const sp of this.arena.barrelSpawns) {
      const id = `barrel_${++this.idSeq}`;
      const group = new THREE.Group();
      group.position.copy(sp);

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.48, 14), bodyMat);
      cyl.position.y = 0.74;
      cyl.userData = { barrelId: id };
      const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.59, 0.59, 0.16, 14), bandMat);
      band1.position.y = 0.42;
      const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.59, 0.59, 0.16, 14), bandMat);
      band2.position.y = 1.08;
      const capGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), bandMat);
      capGlow.position.y = 1.5;

      group.add(cyl, band1, band2, capGlow);
      this.scene.add(group);
      this.barrels.push({
        id,
        spawnPos: sp.clone(),
        group,
        hitMesh: cyl,
        alive: true,
        respawnTimerMs: 0,
      });
    }
  }

  private resetBarrels(): void {
    for (const b of this.barrels) {
      b.alive = true;
      b.respawnTimerMs = 0;
      b.group.visible = true;
    }
  }

  getDiffConfig(): DifficultyConfig {
    return DIFFICULTIES[this.difficulty];
  }

  getGroundCount(): number {
    return this.bots.filter((b) => b.kind === 'striker' || b.kind === 'heavy').length;
  }

  getAirCount(): number {
    return this.bots.filter((b) => b.kind === 'drone').length;
  }

  resize(w: number, h: number): void {
    const rw = Math.max(320, Math.round(w));
    const rh = Math.max(240, Math.round(h));
    this.renderer.setSize(rw, rh, false);
    this.camera.aspect = rw / rh;
    this.camera.updateProjectionMatrix();
  }

  setKey(code: string, down: boolean): void {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  clearKeys(): void {
    this.keys.clear();
    this.triggerHeld = false;
    this.adsHeld = false;
  }

  applyMouseLook(dx: number, dy: number): void {
    if (this.state !== 'playing' || this.isAttractMode) return;
    const base = this.adsHeld && this.weaponId === 'operator' ? 0.00085 : this.adsHeld ? 0.0013 : 0.0019;
    const sens = base * this.mouseSensitivity;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - dy * sens));
    this.viewModel.addMouseSway(dx, dy);
  }

  selectWeapon(id: WeaponId): void {
    if (this.weaponId === id) return;
    this.weaponId = id;
    this.reloadLeftMs = 0;
    this.reloadTotalMs = 0;
    this.fireCdMs = 140;
    this.viewModel.setWeapon(id);
    this.emitTelemetry(true);
  }

  cycleWeapon(dir: number): void {
    const order: WeaponId[] = ['vortex', 'operator', 'pulse12'];
    const idx = (order.indexOf(this.weaponId) + dir + order.length) % order.length;
    this.selectWeapon(order[idx]);
  }

  triggerReload(): void {
    if (this.state !== 'playing' || this.reloadLeftMs > 0) return;
    const spec = WEAPONS[this.weaponId];
    if (this.ammo[this.weaponId] >= spec.magSize) return;
    this.reloadTotalMs = spec.reloadMs;
    this.reloadLeftMs = spec.reloadMs;
    if (!this.isAttractMode) this.audio.playReload();
  }

  triggerSlide(): void {
    if (this.state !== 'playing' || !this.grounded || this.slideCooldownMs > 0 || this.slideTimerMs > 0) {
      return;
    }
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.slideDir.copy(fwd);
    this.slideTimerMs = 480;
    this.slideCooldownMs = 820;
    if (!this.isAttractMode) this.audio.playSlide();
  }

  triggerBulletTime(): void {
    if (this.state !== 'playing' || this.bulletTimeCharge < 100 || this.bulletTimeLeftMs > 0) return;
    this.bulletTimeCharge = 0;
    this.bulletTimeLeftMs = 4_200;
    this.hooks.onBanner?.('⚡ BULLET TIME ENGAGED', 'SLOW-MOTION HEADSHOT WINDOW (4.2s)', 'sky');
    this.lastEvent = { text: `${this.playerName} ACTIVATED BULLET TIME!`, tone: 'sky', at: Date.now() };
    if (!this.isAttractMode) this.audio.playBulletTime();
  }

  private addScore(delta: number): void {
    const cap = this.getDiffConfig().scoreCap;
    const prev = this.score;
    this.score = applyScoreWithCap(this.score, delta, cap);
    if (cap !== null && prev < cap && this.score >= cap && !this.scoreCapNotified) {
      this.scoreCapNotified = true;
      this.hooks.onBanner?.(
        `🏁 ${this.getDiffConfig().label} CAP REACHED (${cap.toLocaleString()})`,
        'PLAY NIGHTMARE FOR UNLIMITED SCORE & #1 CROWN!',
        'gold'
      );
    }
  }

  startMatch(
    playerName: string,
    mode: GameMode,
    difficulty: DifficultyId = 'rookie',
    attract = false
  ): void {
    this.clearWorldEntities();
    this.resetBarrels();
    this.playerName = playerName.trim().slice(0, 18) || 'SKY_OP';
    this.mode = mode;
    this.difficulty = difficulty;
    this.isAttractMode = attract;
    this.state = 'playing';

    const cfg = this.getDiffConfig();
    this.pos.set(0, 1.7, 25);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.recoilOffsetPitch = 0;
    this.crosshairSpread = 0;
    this.eyeHeight = 1.7;
    this.grounded = true;
    this.slideTimerMs = 0;
    this.slideCooldownMs = 0;

    this.hp = cfg.playerMaxHp;
    this.maxHp = cfg.playerMaxHp;
    this.overShield = 0;
    this.maxOverShield = Math.round(cfg.playerMaxHp * 0.5);
    this.overShieldTimerMs = null;
    this.overclockLeftMs = 0;
    this.invulnMs = 0;
    this.lastDamageAtMs = -10_000;

    this.weaponId = 'vortex';
    this.viewModel.setWeapon('vortex');
    this.ammo = {
      vortex: WEAPONS.vortex.magSize,
      operator: WEAPONS.operator.magSize,
      pulse12: WEAPONS.pulse12.magSize,
    };
    this.fireCdMs = 0;
    this.reloadLeftMs = 0;
    this.reloadTotalMs = 0;
    this.triggerHeld = false;
    this.adsHeld = false;

    this.bulletTimeCharge = 40;
    this.bulletTimeLeftMs = 0;

    this.elapsedMs = 0;
    this.score = 0;
    this.scoreCapNotified = false;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.slideKills = 0;
    this.airKills = 0;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.bossDamageDealt = 0;
    this.aces = 0;
    this.rapidKillCount = 0;
    this.rapidKillTimerMs = 0;
    this.nextSpawnAt = 300;
    this.nextPowerUpAt = 5_000;
    this.recentIntensity = [];
    this.intensityBucket = 0;
    this.lastEvent = undefined;

    this.spawnWave();
    // Spawn 1 starter random tactical power-up right away so player sees the glowing beam immediately!
    this.spawnRandomPowerUp();
    this.emitTelemetry(true);
  }

  returnToLobby(): void {
    this.isAttractMode = false;
    this.state = 'lobby';
    this.clearKeys();
    this.clearWorldEntities();
    this.resetBarrels();
    this.pos.set(0, 6.5, 26);
    this.yaw = 0;
    this.pitch = -0.18;
    this.recoilOffsetPitch = 0;
    this.emitTelemetry(true);
  }

  private clearWorldEntities(): void {
    for (const b of this.bots) this.scene.remove(b.model.group);
    this.bots = [];
    for (const pu of this.powerUps) this.scene.remove(pu.group);
    this.powerUps = [];
    for (const bs of this.blastSpheres) this.scene.remove(bs.mesh);
    this.blastSpheres = [];
    for (const o of this.enemyOrbs) this.scene.remove(o.mesh);
    this.enemyOrbs = [];
    for (const t of this.tracers) this.scene.remove(t.line);
    this.tracers = [];
    for (const d of this.debris) this.scene.remove(d.mesh);
    this.debris = [];
  }

  getTotalDurationMs(): number {
    return getModeDurationMs(this.mode);
  }

  getTimeRemainingMs(): number {
    return Math.max(0, this.getTotalDurationMs() - this.elapsedMs);
  }

  getWave(): number {
    const r = this.elapsedMs / this.getTotalDurationMs();
    if (r < 0.34) return 1;
    if (r < 0.66) return 2;
    return 3;
  }

  getActiveBoss(): Bot3D | undefined {
    return this.bots.find((b) => b.kind === 'boss');
  }

  private applyGentleAimAssist(baseDir: THREE.Vector3, maxAngleRad: number): THREE.Vector3 {
    if (maxAngleRad <= 0 || this.bots.length === 0) return baseDir;
    let bestDir: THREE.Vector3 | null = null;
    let bestAng = maxAngleRad;

    const headWorld = new THREE.Vector3();
    for (const b of this.bots) {
      b.model.headTarget.getWorldPosition(headWorld);
      const toHead = headWorld.clone().sub(this.camera.position).normalize();
      const ang = baseDir.angleTo(toHead);
      if (ang < bestAng) {
        bestAng = ang;
        bestDir = toHead;
      }
    }
    if (!bestDir) return baseDir;
    return baseDir.clone().lerp(bestDir, 0.68).normalize();
  }

  fireOnce(): void {
    if (this.state !== 'playing') return;
    if (this.fireCdMs > 0 || this.reloadLeftMs > 0) return;

    const spec = WEAPONS[this.weaponId];
    const isOverclocked = this.overclockLeftMs > 0;
    if (!isOverclocked && this.ammo[this.weaponId] <= 0) {
      if (!this.isAttractMode) this.audio.playEmpty();
      this.triggerReload();
      return;
    }

    const diff = this.getDiffConfig();
    if (!isOverclocked) {
      this.ammo[this.weaponId] -= 1;
    }
    this.fireCdMs = isOverclocked ? Math.round(spec.fireRateMs / 1.35) : spec.fireRateMs;
    this.shotsFired += 1;

    const kick = spec.recoilKick * (this.adsHeld ? 0.6 : 1.0);
    this.recoilOffsetPitch = Math.min(0.11, this.recoilOffsetPitch + kick);
    this.crosshairSpread = Math.min(1, this.crosshairSpread + (spec.id === 'pulse12' ? 0.75 : 0.35));
    this.screenShake = Math.max(this.screenShake, kick * 2.8);
    this.viewModel.triggerFire(kick, isOverclocked ? 0xfbbf24 : spec.tracerColor);
    if (!this.isAttractMode) this.audio.playShot(this.weaponId);

    // Shootable objects: walls + bots + explosive barrels + glowing power-ups (shoot to activate!)
    const targets: THREE.Object3D[] = [...this.arena.worldMeshes];
    for (const b of this.bots) targets.push(...b.model.hitMeshes);
    for (const br of this.barrels) if (br.alive) targets.push(br.hitMesh);
    for (const pu of this.powerUps) targets.push(pu.hitMesh);

    const muzzleWorld = new THREE.Vector3(
      this.adsHeld ? 0 : 0.22,
      this.adsHeld ? -0.06 : -0.17,
      -0.75
    ).applyMatrix4(this.camera.matrixWorld);

    const spread = this.adsHeld ? spec.adsSpreadRad : spec.spreadRad;
    let anyHit = false;
    let anyHeadshot = false;
    let anyKill = false;
    let totalDmg = 0;

    for (let p = 0; p < spec.pellets; p++) {
      let dir = new THREE.Vector3(
        (Math.random() - 0.5) * spread * 2,
        (Math.random() - 0.5) * spread * 2,
        -1
      )
        .normalize()
        .applyQuaternion(this.camera.quaternion);

      if (spec.pellets === 1 && !this.isAttractMode) {
        dir = this.applyGentleAimAssist(dir, diff.aimAssistRad);
      }

      this.raycaster.set(this.camera.position, dir);
      this.raycaster.far = 110;
      const hits = this.raycaster.intersectObjects(targets, false);

      let endPoint = this.camera.position.clone().addScaledVector(dir, 85);
      const hitBotIds = new Set<string>();

      for (const h of hits) {
        const ud = h.object.userData as {
          botId?: string;
          zone?: 'head' | 'body';
          barrelId?: string;
          powerUpId?: string;
        };

        // Shootable Explosive Cyber Barrel!
        if (ud.barrelId) {
          endPoint = h.point.clone();
          const barrel = this.barrels.find((br) => br.id === ud.barrelId && br.alive);
          if (barrel) {
            this.detonateBarrel(barrel);
            anyHit = true;
          }
          break;
        }

        // Shootable Remote Power-Up Activation!
        if (ud.powerUpId) {
          endPoint = h.point.clone();
          const pu = this.powerUps.find((x) => x.id === ud.powerUpId);
          if (pu) {
            this.collectPowerUp(pu);
            anyHit = true;
          }
          break;
        }

        if (!ud.botId) {
          endPoint = h.point.clone();
          this.spawnImpactSparks(endPoint, 0x7dd3fc, 4);
          break;
        }
        if (hitBotIds.has(ud.botId)) continue;
        hitBotIds.add(ud.botId);

        const bot = this.bots.find((b) => b.id === ud.botId);
        if (!bot) continue;

        endPoint = h.point.clone();
        const isHead = ud.zone === 'head';
        const dmg = Math.round(spec.damage * (isHead ? spec.headshotMult : 1));
        bot.hp -= dmg;
        bot.hitFlashMs = 110;
        totalDmg += dmg;
        if (bot.kind === 'boss') this.bossDamageDealt += dmg;

        bot.model.hpBarGroup.visible = bot.hp > 0 && bot.hp < bot.maxHp;
        bot.model.hpBarFill.scale.x = Math.max(0.01, bot.hp / bot.maxHp);

        anyHit = true;
        if (isHead) anyHeadshot = true;
        this.spawnImpactSparks(endPoint, isHead ? 0xfde047 : 0x38d6ff, isHead ? 10 : 5);

        if (bot.hp <= 0) {
          this.handleBotEliminated(bot, isHead);
          anyKill = true;
        }

        if (!spec.piercing) break;
      }

      this.spawnTracer(
        muzzleWorld,
        endPoint,
        isOverclocked ? 0xfbbf24 : spec.tracerColor,
        spec.id === 'operator' ? 0.24 : 0.1
      );
    }

    if (anyHit) {
      this.shotsHit += 1;
      this.hooks.onHitMarker?.(anyHeadshot, anyKill, totalDmg);
      if (!this.isAttractMode) this.audio.playHitMarker(anyHeadshot);
    }

    if (!isOverclocked && this.ammo[this.weaponId] === 0) {
      this.triggerReload();
    }
  }

  private detonateBarrel(barrel: Barrel3D): void {
    barrel.alive = false;
    barrel.group.visible = false;
    barrel.respawnTimerMs = 14_000;

    const center = barrel.spawnPos.clone().add(new THREE.Vector3(0, 0.9, 0));
    this.screenShake = Math.max(this.screenShake, 0.48);
    this.spawnBlastSphere(center, 0xf97316, 9.5, 0.36);
    this.spawnShatterDebris(center, 0xf97316, 22);
    if (!this.isAttractMode) this.audio.playBarrelBlast();

    // Damage all bots within 9.5m blast radius!
    const targets = [...this.bots];
    let blastKills = 0;
    for (const bot of targets) {
      const dist = bot.model.group.position.distanceTo(center);
      if (dist <= 9.5) {
        const dmg = bot.kind === 'boss' ? 180 : 220;
        bot.hp -= dmg;
        bot.hitFlashMs = 160;
        if (bot.kind === 'boss') this.bossDamageDealt += dmg;
        bot.model.hpBarGroup.visible = bot.hp > 0 && bot.hp < bot.maxHp;
        bot.model.hpBarFill.scale.x = Math.max(0.01, bot.hp / bot.maxHp);
        if (bot.hp <= 0) {
          this.handleBotEliminated(bot, false);
          blastKills += 1;
        }
      }
    }

    if (blastKills > 0) {
      const bonus = Math.round(200 * blastKills * this.getDiffConfig().scoreMult);
      this.addScore(bonus);
      this.hooks.onBanner?.('💥 BARREL BLAST!', `${blastKills} HOSTILES VAPORIZED (+${bonus})`, 'gold');
    } else {
      this.hooks.onKillFeed?.('💥 CYBER BARREL DETONATED', false);
    }
  }

  private spawnRandomPowerUp(): void {
    if (this.powerUps.length >= 2) return;
    const occupied = this.powerUps.map((p) => p.group.position);
    const freeSpots = this.arena.powerUpSpawns.filter((sp) =>
      occupied.every((o) => o.distanceTo(sp) > 3)
    );
    if (freeSpots.length === 0) return;

    const sp = freeSpots[Math.floor(Math.random() * freeSpots.length)].clone();
    const kinds: PowerUpKind[] = ['shield', 'emp', 'overclock'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const id = `pu_${++this.idSeq}`;

    const colorHex = kind === 'shield' ? 0x38d6ff : kind === 'emp' ? 0xc084fc : 0xfbbf24;
    const group = new THREE.Group();
    group.position.set(sp.x, sp.y + 1.25, sp.z);

    // Tall semi-transparent beacon beam so player can spot power-ups across the 66m arena!
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.45, 7.5, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
      })
    );
    beam.position.y = 2.6;
    group.add(beam);

    // Glowing floor ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.05, 20),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.2;
    group.add(ring);

    // Distinct 3D spinning crystal core
    const geo =
      kind === 'shield'
        ? new THREE.OctahedronGeometry(0.58, 0)
        : kind === 'emp'
          ? new THREE.IcosahedronGeometry(0.56, 0)
          : new THREE.BoxGeometry(0.7, 0.7, 0.7);
    const coreMesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    group.add(coreMesh);

    // Generous invisible hitbox for shooting power-ups from afar!
    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.userData = { powerUpId: id };
    group.add(hitMesh);

    this.scene.add(group);
    this.powerUps.push({
      id,
      kind,
      group,
      coreMesh,
      hitMesh,
      baseY: sp.y + 1.25,
      lifeMs: 18_000,
    });

    const pName = kind === 'shield' ? '🛡 SHIELD' : kind === 'emp' ? '💥 EMP NOVA' : '⚡ OVERCLOCK';
    const zone =
      sp.x < -12 ? 'WEST' : sp.x > 12 ? 'EAST' : sp.y > 2 ? 'SKY DECK' : sp.z < 0 ? 'NORTH' : 'SOUTH';
    this.hooks.onKillFeed?.(`🎁 ${pName} SPAWNED (${zone})`, kind !== 'shield');
  }

  private collectPowerUp(pu: PowerUp3D): void {
    const idx = this.powerUps.findIndex((x) => x.id === pu.id);
    if (idx === -1) return;
    this.powerUps.splice(idx, 1);
    const pos = pu.group.position.clone();
    this.scene.remove(pu.group);

    if (!this.isAttractMode) this.audio.playPowerUp(pu.kind);
    const diff = this.getDiffConfig();

    if (pu.kind === 'shield') {
      // Rookie & Veteran: +35% HP heal + persistent +50% Over-Shield.
      // Nightmare: STRICT ZERO HEAL — temporary 8s Over-Shield only!
      this.overShield = this.maxOverShield;
      this.overShieldTimerMs = diff.shieldDurationMs;
      if (diff.shieldPickupHealsHp) {
        const healAmt = Math.round(this.maxHp * 0.35);
        this.hp = Math.min(this.maxHp, this.hp + healAmt);
        this.hooks.onBanner?.(
          '🛡 AEGIS SHIELD ACTIVATED!',
          `+35% HP & +50% OVER-SHIELD (${this.overShield})`,
          'sky'
        );
      } else {
        const sec = ((diff.shieldDurationMs ?? 8000) / 1000).toFixed(0);
        this.hooks.onBanner?.(
          `🛡 TEMP SHIELD (+${this.overShield} · ${sec}s)`,
          'NIGHTMARE MODE: NO HP HEAL — ABSORBS INCOMING FIRE ONLY!',
          'sky'
        );
      }
      this.spawnShatterDebris(pos, 0x38d6ff, 14);
      this.hooks.onKillFeed?.(
        diff.shieldDurationMs ? `🛡 TEMP SHIELD (${diff.shieldDurationMs / 1000}s)` : '🛡 AEGIS SHIELD +50%',
        false
      );
    } else if (pu.kind === 'emp') {
      // Full-Screen EMP Clear! Vaporizes all regular bots + clears enemy orbs + chunks Boss!
      this.screenShake = 0.6;
      this.spawnBlastSphere(this.pos.clone(), 0x38d6ff, 44, 0.55);

      for (const o of this.enemyOrbs) this.scene.remove(o.mesh);
      this.enemyOrbs = [];

      const snapshot = [...this.bots];
      let cleared = 0;
      for (const bot of snapshot) {
        if (bot.kind === 'boss') {
          const dmg = 240;
          bot.hp -= dmg;
          bot.hitFlashMs = 220;
          this.bossDamageDealt += dmg;
          bot.model.hpBarGroup.visible = bot.hp > 0;
          bot.model.hpBarFill.scale.x = Math.max(0.01, bot.hp / bot.maxHp);
          if (bot.hp <= 0) {
            this.handleBotEliminated(bot, false);
            cleared += 1;
          }
        } else {
          this.handleBotEliminated(bot, false);
          cleared += 1;
        }
      }
      this.hooks.onBanner?.('💥 EMP NOVA SCREEN CLEAR!', `${cleared} HOSTILES & ALL PROJECTILES WIPED!`, 'gold');
      this.lastEvent = { text: `${this.playerName} TRIGGERED EMP SCREEN CLEAR!`, tone: 'gold', at: Date.now() };
    } else {
      // Overclock Core: 6s infinite ammo + 1.35x fire rate + 50% Bullet Time
      this.overclockLeftMs = 6_000;
      this.ammo[this.weaponId] = WEAPONS[this.weaponId].magSize;
      this.reloadLeftMs = 0;
      this.bulletTimeCharge = Math.min(100, this.bulletTimeCharge + 50);
      this.spawnShatterDebris(pos, 0xfbbf24, 16);
      this.hooks.onBanner?.('⚡ OVERCLOCK CORE!', '6s INFINITE AMMO · +35% FIRE RATE · +50% BULLET TIME', 'gold');
      this.hooks.onKillFeed?.('⚡ OVERCLOCK CORE ACTIVATED', true);
    }
  }

  private spawnBlastSphere(center: THREE.Vector3, colorHex: number, maxScale: number, maxLife: number): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.45,
        wireframe: true,
      })
    );
    mesh.position.copy(center);
    this.scene.add(mesh);
    this.blastSpheres.push({ mesh, life: maxLife, maxLife, maxScale });
  }

  private handleBotEliminated(bot: Bot3D, isHeadshot: boolean): void {
    const idx = this.bots.findIndex((b) => b.id === bot.id);
    if (idx === -1) return;
    this.bots.splice(idx, 1);

    const deathPos = bot.model.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
    this.scene.remove(bot.model.group);

    const diff = this.getDiffConfig();
    this.kills += 1;
    if (isHeadshot) this.headshots += 1;
    this.streak += 1;
    this.maxStreak = Math.max(this.maxStreak, this.streak);
    this.rapidKillCount += 1;
    this.rapidKillTimerMs = 3_400;
    this.intensityBucket += isHeadshot ? 26 : 16;

    const isSliding = this.slideTimerMs > 0;
    const isAirborne = !this.grounded && this.pos.y > 2.4;
    if (isSliding) this.slideKills += 1;
    if (isAirborne) this.airKills += 1;

    const base =
      bot.kind === 'boss' ? 4_500 : bot.kind === 'heavy' ? 420 : bot.kind === 'drone' ? 360 : 250;
    const hsBonus = isHeadshot ? 1.65 : 1.0;
    const styleBonus = (isSliding ? 250 : 0) + (isAirborne ? 300 : 0);
    const pts = Math.round(
      (base * hsBonus * getStreakMultiplier(this.streak) + styleBonus) * diff.scoreMult
    );
    this.addScore(pts);

    this.bulletTimeCharge = Math.min(100, this.bulletTimeCharge + (isHeadshot ? 17 : 10));
    const heal = isHeadshot ? diff.headshotHealHp : diff.killHealHp;
    if (heal > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + heal);
    }

    const shatterColor = bot.kind === 'boss' ? 0xfbbf24 : isHeadshot ? 0xfde047 : 0x38d6ff;
    this.spawnShatterDebris(deathPos, shatterColor, bot.kind === 'boss' ? 40 : 12);

    const tagParts = [
      bot.kind.toUpperCase(),
      isHeadshot ? 'HEADSHOT' : '',
      isAirborne ? 'AIRSHOT' : '',
      isSliding ? 'SLIDE' : '',
    ].filter(Boolean);
    this.hooks.onKillFeed?.(`${tagParts.join(' · ')} +${pts}`, isHeadshot);

    if (bot.kind === 'boss') {
      this.bossDefeated = true;
      this.screenShake = 0.55;
      this.hooks.onBanner?.('🏆 APEX SENTINEL ELIMINATED!', `+${pts.toLocaleString()} BOSS BONUS`, 'gold');
      this.lastEvent = { text: `${this.playerName} DESTROYED APEX SENTINEL!`, tone: 'gold', at: Date.now() };
      if (!this.isAttractMode) this.audio.playBossKill();
    } else if (!this.isAttractMode) {
      this.audio.playKill(this.streak, isHeadshot);
    }

    if (this.rapidKillCount === 3 || this.rapidKillCount === 4 || this.rapidKillCount === 5) {
      const label =
        this.rapidKillCount === 5 ? '🔥 ACE!! (5K)' : this.rapidKillCount === 4 ? 'QUADRA KILL!' : 'TRIPLE KILL!';
      if (this.rapidKillCount === 5) this.aces += 1;
      const bonus = Math.round(this.rapidKillCount * 220 * diff.scoreMult);
      this.addScore(bonus);
      this.hooks.onBanner?.(label, `+${bonus} MULTIKILL BONUS`, this.rapidKillCount >= 5 ? 'gold' : 'sky');
      this.lastEvent = { text: `${this.playerName} HIT ${label}`, tone: 'gold', at: Date.now() };
      if (!this.isAttractMode && this.rapidKillCount >= 5) this.audio.playAce();
    }
  }

  update(dtMs: number): void {
    const rawDt = Math.min(50, Math.max(0, dtMs));
    const rawSec = rawDt / 1000;

    if (this.state === 'lobby') {
      const t = performance.now() * 0.00022;
      this.camera.position.set(Math.cos(t) * 26, 10.5, Math.sin(t) * 26);
      this.camera.lookAt(0, 2.5, -2);
      this.viewModel.root.visible = false;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state !== 'playing') {
      this.updateDebris(rawSec);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const diff = this.getDiffConfig();
    const worldScale = this.bulletTimeLeftMs > 0 ? 0.35 : 1.0;
    if (this.bulletTimeLeftMs > 0) this.bulletTimeLeftMs = Math.max(0, this.bulletTimeLeftMs - rawDt);
    if (this.overclockLeftMs > 0) this.overclockLeftMs = Math.max(0, this.overclockLeftMs - rawDt);
    if (this.overShieldTimerMs !== null) {
      this.overShieldTimerMs = Math.max(0, this.overShieldTimerMs - rawDt);
      if (this.overShieldTimerMs === 0) {
        this.overShield = 0;
        this.overShieldTimerMs = null;
      }
    }

    const worldDt = rawDt * worldScale;
    const worldSec = worldDt / 1000;

    this.elapsedMs += rawDt;
    this.fireCdMs = Math.max(0, this.fireCdMs - rawDt);
    this.invulnMs = Math.max(0, this.invulnMs - rawDt);
    this.slideCooldownMs = Math.max(0, this.slideCooldownMs - rawDt);
    this.speedPadSoundCdMs = Math.max(0, this.speedPadSoundCdMs - rawDt);
    this.screenShake = Math.max(0, this.screenShake - rawSec * 2.8);

    this.recoilOffsetPitch *= Math.max(0, 1 - rawSec * 12);
    if (this.recoilOffsetPitch < 0.0005) this.recoilOffsetPitch = 0;
    this.crosshairSpread = Math.max(0, this.crosshairSpread - rawSec * 3.8);

    if (
      diff.shieldRegenPerSec > 0 &&
      this.hp < this.maxHp &&
      this.elapsedMs - this.lastDamageAtMs > 2_800
    ) {
      this.hp = Math.min(this.maxHp, this.hp + diff.shieldRegenPerSec * rawSec);
    }

    if (this.rapidKillTimerMs > 0) {
      this.rapidKillTimerMs -= rawDt;
      if (this.rapidKillTimerMs <= 0) this.rapidKillCount = 0;
    }

    let reloadProgress: number | null = null;
    if (this.reloadLeftMs > 0) {
      this.reloadLeftMs = Math.max(0, this.reloadLeftMs - rawDt);
      reloadProgress = 1 - this.reloadLeftMs / Math.max(1, this.reloadTotalMs);
      if (this.reloadLeftMs === 0) {
        this.ammo[this.weaponId] = WEAPONS[this.weaponId].magSize;
      }
    }

    if (this.isAttractMode) {
      this.stepAttractFpsAI(rawSec);
    }

    if (this.triggerHeld && WEAPONS[this.weaponId].automatic) {
      this.fireOnce();
    }

    this.updatePlayerMovement(rawSec, rawDt);

    const spec = WEAPONS[this.weaponId];
    const targetFov = this.adsHeld
      ? spec.adsFov
      : this.slideTimerMs > 0
        ? 92
        : this.overclockLeftMs > 0 || this.bulletTimeLeftMs > 0
          ? 85
          : 78;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, rawSec * 14);
      this.camera.updateProjectionMatrix();
    }

    if (this.elapsedMs >= this.nextSpawnAt) {
      this.spawnWave();
    }

    // Spawn random 3D power-ups periodically
    if (this.elapsedMs >= this.nextPowerUpAt) {
      this.spawnRandomPowerUp();
      this.nextPowerUpAt = this.elapsedMs + 11_500 + Math.random() * 3_500;
    }

    this.updatePowerUpsAndBarrels(rawDt, rawSec);
    this.updateBlastSpheres(rawSec);
    this.updateBots(worldDt, worldSec);
    this.updateEnemyOrbs(worldSec);
    this.updateTracers(rawSec);
    this.updateDebris(rawSec);

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.viewModel.update(
      rawSec,
      horizSpeed,
      this.grounded,
      this.slideTimerMs > 0,
      this.adsHeld,
      reloadProgress
    );

    this.updateCameraTransform();

    if (this.elapsedMs - this.lastIntensityAt >= 750) {
      this.lastIntensityAt = this.elapsedMs;
      this.recentIntensity.push(Math.min(100, 16 + this.intensityBucket));
      if (this.recentIntensity.length > 14) this.recentIntensity.shift();
      this.intensityBucket = Math.round(this.intensityBucket * 0.25);
    }

    if (this.elapsedMs >= this.getTotalDurationMs()) {
      if (this.isAttractMode) {
        this.startMatch('C9_PRO_AI', 'ops90', this.difficulty, true);
      } else {
        this.finishMatch(true);
      }
      return;
    }

    this.emitTelemetry(false);
    this.renderer.render(this.scene, this.camera);
  }

  private updatePowerUpsAndBarrels(dtMs: number, dtSec: number): void {
    // Animate & check proximity pickup for 3D power-ups
    const alivePu: PowerUp3D[] = [];
    for (const pu of this.powerUps) {
      pu.lifeMs -= dtMs;
      if (pu.lifeMs <= 0) {
        this.scene.remove(pu.group);
        continue;
      }
      pu.coreMesh.rotation.y += dtSec * 2.6;
      pu.coreMesh.rotation.x += dtSec * 1.4;
      pu.group.position.y = pu.baseY + Math.sin(this.elapsedMs * 0.004 + pu.baseY) * 0.28;

      if (!this.isAttractMode && pu.group.position.distanceTo(this.pos) < 2.2) {
        this.collectPowerUp(pu);
        continue;
      }
      alivePu.push(pu);
    }
    this.powerUps = alivePu;

    // Barrel respawn timer
    for (const b of this.barrels) {
      if (!b.alive) {
        b.respawnTimerMs -= dtMs;
        if (b.respawnTimerMs <= 0) {
          b.alive = true;
          b.group.visible = true;
        }
      }
    }
  }

  private updateBlastSpheres(dtSec: number): void {
    const next: BlastSphere3D[] = [];
    for (const bs of this.blastSpheres) {
      bs.life -= dtSec;
      if (bs.life <= 0) {
        this.scene.remove(bs.mesh);
        bs.mesh.geometry.dispose();
        (bs.mesh.material as THREE.Material).dispose();
        continue;
      }
      const p = 1 - bs.life / bs.maxLife;
      bs.mesh.scale.setScalar(1 + p * bs.maxScale);
      (bs.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.55;
      next.push(bs);
    }
    this.blastSpheres = next;
  }

  private updatePlayerMovement(dtSec: number, dtMs: number): void {
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    if (this.slideTimerMs > 0) {
      this.slideTimerMs = Math.max(0, this.slideTimerMs - dtMs);
      this.vel.x = this.slideDir.x * 16.0;
      this.vel.z = this.slideDir.z * 16.0;
      this.eyeHeight += (0.95 - this.eyeHeight) * Math.min(1, dtSec * 16);
    } else {
      const move = new THREE.Vector3();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);

      const maxSpd = this.adsHeld ? 6.0 : 10.2;
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(maxSpd);
        this.vel.x += (move.x - this.vel.x) * Math.min(1, dtSec * 15);
        this.vel.z += (move.z - this.vel.z) * Math.min(1, dtSec * 15);
      } else {
        this.vel.x *= Math.max(0, 1 - dtSec * 12);
        this.vel.z *= Math.max(0, 1 - dtSec * 12);
      }
      this.eyeHeight += (1.7 - this.eyeHeight) * Math.min(1, dtSec * 12);
    }

    if (this.keys.has('Space') && this.grounded) {
      this.vel.y = 8.9;
      this.grounded = false;
    }

    this.vel.y -= 22.5 * dtSec;

    const radius = 0.55;
    const footY = this.pos.y - this.eyeHeight;

    const nextX = this.pos.x + this.vel.x * dtSec;
    if (!this.collidesHorizontal(nextX, this.pos.z, footY, radius)) {
      this.pos.x = nextX;
    } else {
      this.vel.x = 0;
    }

    const nextZ = this.pos.z + this.vel.z * dtSec;
    if (!this.collidesHorizontal(this.pos.x, nextZ, footY, radius)) {
      this.pos.z = nextZ;
    } else {
      this.vel.z = 0;
    }

    const supportY = this.getSupportFloorY(this.pos.x, this.pos.z, footY, radius);
    this.pos.y += this.vel.y * dtSec;
    if (this.pos.y - this.eyeHeight <= supportY + 0.08 && this.vel.y <= 0.5) {
      this.pos.y = supportY + this.eyeHeight;
      this.vel.y = 0;
      this.grounded = true;
    } else if (this.pos.y - this.eyeHeight <= supportY) {
      this.pos.y = supportY + this.eyeHeight;
      this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // Jump Pads
    for (const pad of this.arena.jumpPads) {
      if (this.grounded && Math.hypot(this.pos.x - pad.x, this.pos.z - pad.z) < pad.radius) {
        this.vel.y = pad.boostY;
        this.grounded = false;
        if (!this.isAttractMode) this.audio.playJumpPad();
      }
    }

    // Speed Boost Strips
    if (this.grounded) {
      for (const sp of this.arena.speedPads) {
        if (
          this.pos.x >= sp.minX &&
          this.pos.x <= sp.maxX &&
          this.pos.z >= sp.minZ &&
          this.pos.z <= sp.maxZ
        ) {
          this.vel.x += sp.dirX * sp.boostSpeed * dtSec * 4;
          this.vel.z += sp.dirZ * sp.boostSpeed * dtSec * 4;
          if (!this.isAttractMode && this.speedPadSoundCdMs <= 0) {
            this.speedPadSoundCdMs = 900;
            this.audio.playBoostPad();
          }
        }
      }
    }
  }

  private collidesHorizontal(x: number, z: number, footY: number, r: number): boolean {
    const lim = this.arena.halfSize - 1.2;
    if (x < -lim || x > lim || z < -lim || z > lim) return true;
    const rampY = sampleRampHeight(this.arena.ramps, x, z);
    const effectiveFootY = rampY !== null ? Math.max(footY, rampY + 0.25) : footY;

    for (const c of this.arena.colliders) {
      if (effectiveFootY >= c.maxY - 0.35 || effectiveFootY + 1.8 <= c.minY) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  private getSupportFloorY(x: number, z: number, footY: number, r: number): number {
    let best = 0;
    const rampY = sampleRampHeight(this.arena.ramps, x, z);
    if (rampY !== null && rampY <= footY + 1.0) {
      best = Math.max(best, rampY);
    }
    for (const c of this.arena.colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        if (c.maxY <= footY + 0.9 && c.maxY > best) {
          best = c.maxY;
        }
      }
    }
    return best;
  }

  private updateCameraTransform(): void {
    const shakeX = this.screenShake > 0.01 ? (Math.random() - 0.5) * this.screenShake * 0.18 : 0;
    const shakeY = this.screenShake > 0.01 ? (Math.random() - 0.5) * this.screenShake * 0.18 : 0;
    this.camera.position.set(this.pos.x + shakeX, this.pos.y + shakeY, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = Math.max(-1.42, Math.min(1.42, this.pitch + this.recoilOffsetPitch));
    this.camera.rotation.z = this.slideTimerMs > 0 ? -0.055 : 0;
  }

  private spawnWave(): void {
    const diff = this.getDiffConfig();
    const wave = this.getWave();

    if (wave === 3 && !this.bossSpawned) {
      this.bossSpawned = true;
      this.spawnBot('boss', new THREE.Vector3(0, 6.2, -14));
      this.hooks.onBanner?.('⚠ APEX SENTINEL DEPLOYED', 'SHOOT THE PULSING GOLDEN CORE (2.5x CRIT)!', 'danger');
      this.lastEvent = { text: 'APEX SENTINEL 3D BOSS ENTERED!', tone: 'danger', at: Date.now() };
      if (!this.isAttractMode) this.audio.playBossSpawn();
    }

    const groundAlive = this.getGroundCount();
    const groundRoom = Math.max(0, diff.maxGround - groundAlive);
    const groundBatch = Math.min(groundRoom, this.difficulty === 'nightmare' ? 3 : 2);
    for (let i = 0; i < groundBatch; i++) {
      const sp = this.pickFarSpawnPoint();
      const spawnHeavy = wave >= 2 && Math.random() < diff.heavyRatio;
      this.spawnBot(spawnHeavy ? 'heavy' : 'striker', sp);
    }

    const airAlive = this.getAirCount();
    const airRoom = Math.max(0, diff.maxAir - airAlive);
    const airBatch = Math.min(airRoom, this.difficulty === 'nightmare' ? 2 : 1);
    for (let i = 0; i < airBatch; i++) {
      const sp = this.pickFarSpawnPoint();
      this.spawnBot('drone', sp);
    }

    this.nextSpawnAt = this.elapsedMs + diff.spawnIntervalMs;
  }

  private pickFarSpawnPoint(): THREE.Vector3 {
    const candidates = this.arena.spawnPoints.filter((sp) => sp.distanceTo(this.pos) > 14);
    const list = candidates.length > 0 ? candidates : this.arena.spawnPoints;
    const sp = list[Math.floor(Math.random() * list.length)].clone();
    const lim = this.arena.halfSize - 3;
    sp.x = Math.max(-lim, Math.min(lim, sp.x + (Math.random() - 0.5) * 3.5));
    sp.z = Math.max(-lim, Math.min(lim, sp.z + (Math.random() - 0.5) * 3.5));
    return sp;
  }

  private spawnBot(kind: BotKind, pos: THREE.Vector3): void {
    const diff = this.getDiffConfig();
    const id = `bot_${++this.idSeq}`;
    const model = buildBotModel(id, kind, diff.headHitboxScale);
    model.group.position.copy(pos);

    let hp = Math.round(90 * diff.enemyHpMult);
    let speed = 4.2 * diff.enemySpeedMult;
    let hoverY = 0;

    if (kind === 'boss') {
      const baseBoss = this.mode === 'ops90' ? 920 : 620;
      hp = Math.round(baseBoss * diff.bossHpMult);
      speed = 3.1 * diff.enemySpeedMult;
      hoverY = 6.2;
    } else if (kind === 'drone') {
      hp = Math.round(72 * diff.enemyHpMult);
      speed = 5.0 * diff.enemySpeedMult;
      hoverY = 5.0 + Math.random() * 2.5;
      model.group.position.y = hoverY;
    } else if (kind === 'heavy') {
      hp = Math.round(205 * diff.enemyHpMult);
      speed = 2.7 * diff.enemySpeedMult;
    }

    this.scene.add(model.group);
    this.bots.push({
      id,
      kind,
      model,
      hp,
      maxHp: hp,
      speed,
      fireCdMs: (1_300 + Math.random() * 900) * diff.enemyFireIntervalMult,
      hitFlashMs: 0,
      hoverY,
      strafeDir: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: 1.6 + Math.random() * 1.8,
      walkPhase: Math.random() * Math.PI * 2,
    });
  }

  private updateBots(dtMs: number, dtSec: number): void {
    const pPos = this.pos;
    const diff = this.getDiffConfig();
    const lim = this.arena.halfSize - 2.2;

    for (const b of this.bots) {
      if (b.hitFlashMs > 0) {
        b.hitFlashMs -= dtMs;
        const flashHex = b.hitFlashMs > 0 ? 0x55ccff : b.kind === 'boss' ? 0x3b0718 : 0x0a1628;
        for (const m of b.model.bodyMaterials) {
          m.emissive.setHex(flashHex);
        }
      }

      if (b.model.hpBarGroup.visible) {
        b.model.hpBarGroup.lookAt(this.camera.position);
      }

      const anim = b.model.animParts;
      if (anim.leftLeg && anim.rightLeg) {
        b.walkPhase += dtSec * (b.speed * 2.1);
        const swing = Math.sin(b.walkPhase) * 0.42;
        anim.leftLeg.rotation.x = swing;
        anim.rightLeg.rotation.x = -swing;
      }
      if (anim.rotors) {
        for (const rot of anim.rotors) rot.rotation.y += dtSec * 22;
      }
      if (anim.rings) {
        anim.rings[0].rotation.z += dtSec * 1.4;
        anim.rings[0].rotation.y += dtSec * 0.9;
        anim.rings[1].rotation.z -= dtSec * 1.8;
        anim.rings[1].rotation.x += dtSec * 1.1;
      }
      if (anim.pylons) anim.pylons.rotation.y += dtSec * 1.1;
      if (anim.core) anim.core.scale.setScalar(1 + Math.sin(this.elapsedMs * 0.008) * 0.14);

      const grp = b.model.group;
      const toPlayer = new THREE.Vector3(pPos.x - grp.position.x, 0, pPos.z - grp.position.z);
      const dist = Math.max(0.1, toPlayer.length());
      toPlayer.divideScalar(dist);

      grp.lookAt(pPos.x, b.kind === 'drone' || b.kind === 'boss' ? pPos.y : grp.position.y, pPos.z);

      if (b.kind === 'boss') {
        const t = this.elapsedMs * 0.00085 * diff.enemySpeedMult;
        grp.position.x += (Math.cos(t) * 14 - grp.position.x) * Math.min(1, dtSec * 1.8);
        grp.position.z += (-10 + Math.sin(t * 1.35) * 8 - grp.position.z) * Math.min(1, dtSec * 1.8);
        grp.position.y = b.hoverY + Math.sin(this.elapsedMs * 0.003) * 0.65;

        b.fireCdMs -= dtMs;
        if (b.fireCdMs <= 0) {
          b.fireCdMs = 1_650 * diff.enemyFireIntervalMult;
          const aim = pPos.clone().sub(grp.position).normalize();
          const count = diff.bossVolleyCount;
          const half = Math.floor(count / 2);
          for (let k = -half; k <= half; k++) {
            const d = aim.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), k * 0.12);
            this.spawnEnemyOrb(grp.position.clone(), d.multiplyScalar(diff.enemyOrbSpeed * 1.15));
          }
        }
        continue;
      }

      b.strafeTimer -= dtSec;
      if (b.strafeTimer <= 0) {
        b.strafeDir *= -1;
        b.strafeTimer = 1.5 + Math.random() * 1.8;
      }

      const side = new THREE.Vector3(-toPlayer.z * b.strafeDir, 0, toPlayer.x * b.strafeDir);
      const approach = dist > 14 ? 0.85 : dist < 7 ? -0.45 : 0.12;
      const move = toPlayer.multiplyScalar(approach).addScaledVector(side, 0.72).normalize();

      const nx = Math.max(-lim, Math.min(lim, grp.position.x + move.x * b.speed * dtSec));
      const nz = Math.max(-lim, Math.min(lim, grp.position.z + move.z * b.speed * dtSec));
      if (b.kind === 'drone' || !this.collidesHorizontal(nx, nz, grp.position.y, 0.65)) {
        grp.position.x = nx;
        grp.position.z = nz;
        if (b.kind !== 'drone') {
          const floorY = this.getSupportFloorY(nx, nz, grp.position.y, 0.65);
          grp.position.y += (floorY - grp.position.y) * Math.min(1, dtSec * 10);
        }
      }
      if (b.kind === 'drone') {
        grp.position.y = b.hoverY + Math.sin(this.elapsedMs * 0.0038 + grp.position.x) * 0.5;
      }

      b.fireCdMs -= dtMs;
      if (b.fireCdMs <= 0 && dist < 44) {
        b.fireCdMs = (b.kind === 'heavy' ? 1_750 : 2_200 + Math.random() * 800) * diff.enemyFireIntervalMult;
        const origin = grp.position.clone().add(new THREE.Vector3(0, b.kind === 'drone' ? 0 : 1.38, 0));
        const aim = pPos.clone().sub(origin).normalize();
        this.spawnEnemyOrb(origin, aim.multiplyScalar(diff.enemyOrbSpeed));
      }
    }
  }

  private spawnEnemyOrb(origin: THREE.Vector3, vel: THREE.Vector3): void {
    const mesh = new THREE.Mesh(this.orbGeo, this.orbMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.enemyOrbs.push({ mesh, vel, life: 4.0 });
  }

  private updateEnemyOrbs(dtSec: number): void {
    const alive: EnemyOrb3D[] = [];
    const dmg = this.getDiffConfig().enemyDamage;
    const lim = this.arena.halfSize;

    for (const o of this.enemyOrbs) {
      o.life -= dtSec;
      o.mesh.position.addScaledVector(o.vel, dtSec);

      if (
        o.life <= 0 ||
        Math.abs(o.mesh.position.x) > lim ||
        Math.abs(o.mesh.position.z) > lim ||
        o.mesh.position.y < 0.1
      ) {
        this.scene.remove(o.mesh);
        continue;
      }

      if (this.invulnMs <= 0 && o.mesh.position.distanceTo(this.pos) < 0.85) {
        // Compute directional angle from where this enemy shot came
        const fromDirX = -o.vel.x;
        const fromDirZ = -o.vel.z;
        const relAngle = this.computeRelativeAngle(fromDirX, fromDirZ);
        this.scene.remove(o.mesh);
        this.damagePlayer(dmg, relAngle);
        continue;
      }

      alive.push(o);
    }
    this.enemyOrbs = alive;
  }

  private computeRelativeAngle(dirX: number, dirZ: number): number {
    // Player forward = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw))
    const fwdDot = dirX * -Math.sin(this.yaw) + dirZ * -Math.cos(this.yaw);
    const rightDot = dirX * Math.cos(this.yaw) + dirZ * -Math.sin(this.yaw);
    return Math.atan2(rightDot, fwdDot); // 0 = front, +PI/2 = right, PI = behind
  }

  private damagePlayer(amount: number, relAngleRad?: number): void {
    if (this.isAttractMode) return;
    let remaining = amount;
    if (this.overShield > 0) {
      const absorbed = Math.min(this.overShield, remaining);
      this.overShield -= absorbed;
      remaining -= absorbed;
      if (this.overShield <= 0) this.overShieldTimerMs = null;
    }
    if (remaining > 0) {
      this.hp = Math.max(0, this.hp - remaining);
      this.streak = 0;
    }

    this.invulnMs = this.difficulty === 'rookie' ? 650 : 420;
    this.lastDamageAtMs = this.elapsedMs;
    this.screenShake = Math.max(this.screenShake, 0.28);
    this.hooks.onDamageFlash?.(relAngleRad);
    this.audio.playDamage();
    if (this.hp <= 0) {
      this.finishMatch(false);
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number, maxLife: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: maxLife, maxLife });
  }

  private updateTracers(dtSec: number): void {
    const next: Tracer3D[] = [];
    for (const t of this.tracers) {
      t.life -= dtSec;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        continue;
      }
      (t.line.material as THREE.LineBasicMaterial).opacity = t.life / t.maxLife;
      next.push(t);
    }
    this.tracers = next;
  }

  private spawnImpactSparks(point: THREE.Vector3, colorHex: number, count: number): void {
    const mat = this.getPooledMat(colorHex);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.debrisGeo, mat);
      m.scale.setScalar(0.35);
      m.position.copy(point);
      this.scene.add(m);
      this.debris.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9),
        rot: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        life: 0.35 + Math.random() * 0.25,
      });
    }
  }

  private spawnShatterDebris(origin: THREE.Vector3, colorHex: number, count: number): void {
    const mat = this.getPooledMat(colorHex);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.debrisGeo, mat);
      m.scale.setScalar(0.65 + Math.random() * 0.8);
      m.position.copy(origin);
      this.scene.add(m);
      this.debris.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          4 + Math.random() * 9,
          (Math.random() - 0.5) * 14
        ),
        rot: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12),
        life: 0.75 + Math.random() * 0.55,
      });
    }
    if (this.debris.length > 180) {
      const drop = this.debris.splice(0, this.debris.length - 180);
      for (const d of drop) this.scene.remove(d.mesh);
    }
  }

  private updateDebris(dtSec: number): void {
    const next: Debris3D[] = [];
    for (const d of this.debris) {
      d.life -= dtSec;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        continue;
      }
      d.vel.y -= 24 * dtSec;
      d.mesh.position.addScaledVector(d.vel, dtSec);
      if (d.mesh.position.y < 0.14) {
        d.mesh.position.y = 0.14;
        d.vel.y *= -0.45;
        d.vel.x *= 0.75;
        d.vel.z *= 0.75;
      }
      d.mesh.rotation.x += d.rot.x * dtSec;
      d.mesh.rotation.y += d.rot.y * dtSec;
      d.mesh.scale.multiplyScalar(Math.max(0.92, 1 - dtSec * 0.9));
      next.push(d);
    }
    this.debris = next;
  }

  private stepAttractFpsAI(dtSec: number): void {
    if (this.bulletTimeCharge >= 100) this.triggerBulletTime();

    const t = this.elapsedMs * 0.0005;
    const goalX = Math.cos(t) * 15;
    const goalZ = Math.sin(t) * 15;
    this.pos.x += (goalX - this.pos.x) * Math.min(1, dtSec * 1.4);
    this.pos.z += (goalZ - this.pos.z) * Math.min(1, dtSec * 1.4);

    if (this.bots.length === 0) return;
    let target = this.bots[0];
    let bestD = Infinity;
    for (const b of this.bots) {
      const d = b.model.group.position.distanceTo(this.pos);
      if (d < bestD) {
        bestD = d;
        target = b;
      }
    }

    const headWorld = new THREE.Vector3();
    target.model.headTarget.getWorldPosition(headWorld);
    const diff = headWorld.sub(this.camera.position);
    const targetYaw = Math.atan2(-diff.x, -diff.z);
    const horiz = Math.hypot(diff.x, diff.z);
    const targetPitch = Math.atan2(diff.y, Math.max(0.01, horiz));

    let dyaw = targetYaw - this.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;

    this.yaw += dyaw * Math.min(1, dtSec * 7.5);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dtSec * 7.5);

    if (Math.abs(dyaw) < 0.14 && Math.abs(targetPitch - this.pitch) < 0.14) {
      this.fireOnce();
    }
  }

  private finishMatch(survived: boolean): void {
    this.state = 'summary';
    this.clearKeys();
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    const diff = this.getDiffConfig();
    if (survived) this.addScore(Math.round(1_000 * diff.scoreMult));

    const metrics = computeScoutMetrics({
      mode: this.mode,
      score: this.score,
      kills: this.kills,
      headshots: this.headshots,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      maxStreak: this.maxStreak,
      slideKills: this.slideKills,
      airKills: this.airKills,
      bossDefeated: this.bossDefeated,
      bossDamageDealt: this.bossDamageDealt,
      aces: this.aces,
      survived,
    });

    const prevTop = this.topScoreProvider();
    const isNewRecord = this.score > prevTop && this.score > 0;
    const summary: MatchSummary = {
      id: `ops_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      playerName: this.playerName,
      mode: this.mode,
      difficulty: this.difficulty,
      score: this.score,
      scoreCapped: diff.scoreCap !== null && this.score >= diff.scoreCap,
      timestamp: Date.now(),
      metrics,
      isNewRecord,
      leaderboardRank: 1,
      survived,
    };

    this.emitTelemetry(true);
    this.hooks.onMatchComplete?.(summary);
  }

  getTelemetrySnapshot(): LiveTelemetryPayload {
    const boss = this.getActiveBoss();
    const spec = WEAPONS[this.weaponId];
    const diff = this.getDiffConfig();
    const accuracyPct =
      this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 100;
    const headshotPct =
      this.kills > 0 ? Math.min(100, Math.round((this.headshots / this.kills) * 100)) : 0;

    return {
      state: this.state,
      isAttractMode: this.isAttractMode,
      playerName: this.playerName,
      mode: this.mode,
      difficulty: this.difficulty,
      score: this.score,
      scoreCap: diff.scoreCap,
      timeRemainingMs: this.getTimeRemainingMs(),
      totalDurationMs: this.getTotalDurationMs(),
      wave: this.getWave(),
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      overShield: Math.round(this.overShield),
      maxOverShield: this.maxOverShield,
      overShieldTimerMs: this.overShieldTimerMs !== null ? Math.round(this.overShieldTimerMs) : null,
      overclockLeftMs: Math.round(this.overclockLeftMs),
      weaponName: spec.name,
      weaponId: this.weaponId,
      ammo: this.ammo[this.weaponId],
      maxAmmo: spec.magSize,
      reloading: this.reloadLeftMs > 0,
      adsActive: this.adsHeld,
      bulletTimeCharge: Math.round(this.bulletTimeCharge),
      bulletTimeActive: this.bulletTimeLeftMs > 0,
      kills: this.kills,
      headshots: this.headshots,
      headshotPct,
      accuracyPct,
      streak: this.streak,
      groundAlive: this.getGroundCount(),
      airAlive: this.getAirCount(),
      bossHpPct: boss ? Math.max(0, Math.round((boss.hp / boss.maxHp) * 100)) : null,
      recentIntensity: this.recentIntensity.slice(-14),
      lastEvent: this.lastEvent,
      updatedAt: Date.now(),
    };
  }

  /** Player-oriented tactical minimap radar blips (x = right, y = forward in meters) */
  getRadarSnapshot(): RadarBlip[] {
    const blips: RadarBlip[] = [];
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rxVec = Math.cos(this.yaw);
    const rzVec = -Math.sin(this.yaw);

    const project = (wx: number, wz: number): [number, number] => {
      const dx = wx - this.pos.x;
      const dz = wz - this.pos.z;
      return [dx * rxVec + dz * rzVec, dx * fx + dz * fz];
    };

    for (const b of this.bots) {
      const [rx, ry] = project(b.model.group.position.x, b.model.group.position.z);
      blips.push({
        rx,
        ry,
        kind: b.kind === 'boss' ? 'boss' : b.kind === 'drone' ? 'air' : 'ground',
      });
    }
    for (const pu of this.powerUps) {
      const [rx, ry] = project(pu.group.position.x, pu.group.position.z);
      blips.push({ rx, ry, kind: pu.kind });
    }
    for (const br of this.barrels) {
      if (!br.alive) continue;
      const [rx, ry] = project(br.spawnPos.x, br.spawnPos.z);
      blips.push({ rx, ry, kind: 'barrel' });
    }
    return blips;
  }

  private emitTelemetry(force: boolean): void {
    const now = Date.now();
    if (!force && now - this.lastTelemetryAt < 110) return;
    this.lastTelemetryAt = now;
    this.hooks.onTelemetry?.(this.getTelemetrySnapshot());
  }
}
