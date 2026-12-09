import * as THREE from 'three';
import { SynthAudioEngine } from '../audio/SynthAudioEngine';
import {
  computeScoutMetrics,
  getModeDurationMs,
  getStreakMultiplier,
  WEAPONS,
} from '../engine/ScoringSystem';
import type {
  GameMode,
  LiveTelemetryPayload,
  MatchSummary,
  SessionState,
  WeaponId,
} from '../types';
import { buildArena, type ArenaData } from './ArenaBuilder';
import { WeaponViewModel } from './WeaponViewModel';

type BotKind = 'striker' | 'heavy' | 'drone' | 'boss';

interface Bot3D {
  id: string;
  kind: BotKind;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  speed: number;
  fireCdMs: number;
  hitFlashMs: number;
  hoverY: number;
  strafeDir: number;
  strafeTimer: number;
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

export interface FpsUiHooks {
  onHitMarker?: (headshot: boolean, kill: boolean) => void;
  onBanner?: (text: string, sub: string, tone: 'sky' | 'gold' | 'danger') => void;
  onKillFeed?: (text: string, headshot: boolean) => void;
  onDamageFlash?: () => void;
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
  playerName = 'SKY_OP';

  // Player physics
  pos = new THREE.Vector3(0, 1.7, 17);
  vel = new THREE.Vector3();
  yaw = 0; // 0 looks toward -Z
  pitch = 0;
  eyeHeight = 1.7;
  grounded = true;
  slideTimerMs = 0;
  slideCooldownMs = 0;
  slideDir = new THREE.Vector3(0, 0, -1);

  hp = 100;
  maxHp = 100;
  invulnMs = 0;

  // Weapons
  weaponId: WeaponId = 'vortex';
  ammo: Record<WeaponId, number> = { vortex: 28, operator: 6, pulse12: 8 };
  fireCdMs = 0;
  reloadLeftMs = 0;
  reloadTotalMs = 0;
  triggerHeld = false;
  adsHeld = false;

  // Bullet Time Ultimate
  bulletTimeCharge = 35;
  bulletTimeLeftMs = 0;

  // Match timers & stats
  elapsedMs = 0;
  score = 0;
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
  private nextSpawnAt = 400;
  private lastTelemetryAt = 0;
  private lastIntensityAt = 0;
  private intensityBucket = 0;
  private recentIntensity: number[] = [];
  private lastEvent?: { text: string; tone: 'sky' | 'gold' | 'danger'; at: number };
  private idSeq = 0;

  // 3D dynamic pools
  private bots: Bot3D[] = [];
  private enemyOrbs: EnemyOrb3D[] = [];
  private tracers: Tracer3D[] = [];
  private debris: Debris3D[] = [];
  private raycaster = new THREE.Raycaster();
  private keys = new Set<string>();
  private screenShake = 0;
  private hooks: FpsUiHooks;
  private topScoreProvider: () => number;

  // Reusable shared geometries/materials for debris & orbs
  private debrisGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private orbGeo = new THREE.SphereGeometry(0.22, 10, 10);
  private orbMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });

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
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(78, 16 / 9, 0.08, 180);
    this.scene.add(this.camera);

    this.arena = buildArena(this.scene);
    this.viewModel = new WeaponViewModel(this.camera);

    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    this.updateCameraTransform();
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
    const sens = this.adsHeld && this.weaponId === 'operator' ? 0.00095 : this.adsHeld ? 0.0014 : 0.0021;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.38, Math.min(1.38, this.pitch - dy * sens));
    this.viewModel.addMouseSway(dx, dy);
  }

  selectWeapon(id: WeaponId): void {
    if (this.weaponId === id) return;
    this.weaponId = id;
    this.reloadLeftMs = 0;
    this.reloadTotalMs = 0;
    this.fireCdMs = 180;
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
    this.slideTimerMs = 460;
    this.slideCooldownMs = 900;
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

  startMatch(playerName: string, mode: GameMode, attract = false): void {
    this.clearWorldEntities();
    this.playerName = playerName.trim().toUpperCase().slice(0, 14) || 'SKY_OP';
    this.mode = mode;
    this.isAttractMode = attract;
    this.state = 'playing';

    this.pos.set(0, 1.7, 17);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.eyeHeight = 1.7;
    this.grounded = true;
    this.slideTimerMs = 0;
    this.slideCooldownMs = 0;

    this.hp = 100;
    this.maxHp = 100;
    this.invulnMs = 0;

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

    this.bulletTimeCharge = 35;
    this.bulletTimeLeftMs = 0;

    this.elapsedMs = 0;
    this.score = 0;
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
    this.recentIntensity = [];
    this.intensityBucket = 0;
    this.lastEvent = undefined;

    this.spawnWave();
    this.emitTelemetry(true);
  }

  returnToLobby(): void {
    this.isAttractMode = false;
    this.state = 'lobby';
    this.clearKeys();
    this.clearWorldEntities();
    this.pos.set(0, 4.2, 18);
    this.yaw = 0;
    this.pitch = -0.14;
    this.emitTelemetry(true);
  }

  private clearWorldEntities(): void {
    for (const b of this.bots) this.scene.remove(b.group);
    this.bots = [];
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

  fireOnce(): void {
    if (this.state !== 'playing') return;
    if (this.fireCdMs > 0 || this.reloadLeftMs > 0) return;

    const spec = WEAPONS[this.weaponId];
    if (this.ammo[this.weaponId] <= 0) {
      if (!this.isAttractMode) this.audio.playEmpty();
      this.triggerReload();
      return;
    }

    this.ammo[this.weaponId] -= 1;
    this.fireCdMs = spec.fireRateMs;
    this.shotsFired += 1;

    // Camera recoil & viewmodel muzzle flash
    this.pitch = Math.min(1.38, this.pitch + spec.recoilKick * (this.adsHeld ? 0.65 : 1.0));
    this.screenShake = Math.max(this.screenShake, spec.recoilKick * 3.8);
    this.viewModel.triggerFire(spec.recoilKick, spec.tracerColor);
    if (!this.isAttractMode) this.audio.playShot(this.weaponId);

    // Collect shootable meshes: all bot heads & bodies + arena walls for occlusion
    const targets: THREE.Object3D[] = [...this.arena.worldMeshes];
    for (const b of this.bots) {
      targets.push(b.headMesh, b.bodyMesh);
    }

    // Muzzle world origin for crisp 3D laser tracer
    const muzzleWorld = new THREE.Vector3(
      this.adsHeld ? 0 : 0.22,
      this.adsHeld ? -0.06 : -0.17,
      -0.75
    ).applyMatrix4(this.camera.matrixWorld);

    const spread = this.adsHeld ? spec.adsSpreadRad : spec.spreadRad;
    let anyHit = false;
    let anyHeadshot = false;
    let anyKill = false;

    for (let p = 0; p < spec.pellets; p++) {
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * spread * 2,
        (Math.random() - 0.5) * spread * 2,
        -1
      )
        .normalize()
        .applyQuaternion(this.camera.quaternion);

      this.raycaster.set(this.camera.position, dir);
      this.raycaster.far = 95;
      const hits = this.raycaster.intersectObjects(targets, false);

      let endPoint = this.camera.position.clone().addScaledVector(dir, 70);
      const hitBotIds = new Set<string>();

      for (const h of hits) {
        const ud = h.object.userData as { botId?: string; zone?: 'head' | 'body' };
        if (!ud.botId) {
          // Hit wall/cover — stops non-piercing shots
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
        if (bot.kind === 'boss') this.bossDamageDealt += dmg;

        anyHit = true;
        if (isHead) anyHeadshot = true;
        this.spawnImpactSparks(endPoint, isHead ? 0xfde047 : 0x38d6ff, isHead ? 10 : 5);

        if (bot.hp <= 0) {
          this.handleBotEliminated(bot, isHead);
          anyKill = true;
        }

        if (!spec.piercing) break;
      }

      this.spawnTracer(muzzleWorld, endPoint, spec.tracerColor, spec.id === 'operator' ? 0.24 : 0.1);
    }

    if (anyHit) {
      this.shotsHit += 1;
      this.hooks.onHitMarker?.(anyHeadshot, anyKill);
      if (!this.isAttractMode) this.audio.playHitMarker(anyHeadshot);
    }

    if (this.ammo[this.weaponId] === 0) {
      this.triggerReload();
    }
  }

  private handleBotEliminated(bot: Bot3D, isHeadshot: boolean): void {
    const idx = this.bots.findIndex((b) => b.id === bot.id);
    if (idx === -1) return;
    this.bots.splice(idx, 1);

    const deathPos = bot.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
    this.scene.remove(bot.group);

    this.kills += 1;
    if (isHeadshot) this.headshots += 1;
    this.streak += 1;
    this.maxStreak = Math.max(this.maxStreak, this.streak);
    this.rapidKillCount += 1;
    this.rapidKillTimerMs = 3_200;
    this.intensityBucket += isHeadshot ? 26 : 16;

    const isSliding = this.slideTimerMs > 0;
    const isAirborne = !this.grounded && this.pos.y > 2.4;
    if (isSliding) this.slideKills += 1;
    if (isAirborne) this.airKills += 1;

    const base =
      bot.kind === 'boss' ? 4_500 : bot.kind === 'heavy' ? 420 : bot.kind === 'drone' ? 360 : 250;
    const hsBonus = isHeadshot ? 1.65 : 1.0;
    const styleBonus = (isSliding ? 250 : 0) + (isAirborne ? 300 : 0);
    const pts = Math.round(base * hsBonus * getStreakMultiplier(this.streak)) + styleBonus;
    this.score += pts;

    // Charge Bullet Time & slightly heal shield on headshot!
    this.bulletTimeCharge = Math.min(100, this.bulletTimeCharge + (isHeadshot ? 16 : 9));
    if (isHeadshot && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 5);
    }

    // Voxel shatter 3D explosion!
    const shatterColor = bot.kind === 'boss' ? 0xfbbf24 : isHeadshot ? 0xfde047 : 0x38d6ff;
    this.spawnShatterDebris(deathPos, shatterColor, bot.kind === 'boss' ? 38 : 12);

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
    } else {
      if (!this.isAttractMode) this.audio.playKill(this.streak, isHeadshot);
    }

    if (this.rapidKillCount === 3 || this.rapidKillCount === 4 || this.rapidKillCount === 5) {
      const label =
        this.rapidKillCount === 5 ? '🔥 ACE!! (5K)' : this.rapidKillCount === 4 ? 'QUADRA KILL!' : 'TRIPLE KILL!';
      if (this.rapidKillCount === 5) this.aces += 1;
      const bonus = this.rapidKillCount * 220;
      this.score += bonus;
      this.hooks.onBanner?.(label, `+${bonus} MULTIKILL BONUS`, this.rapidKillCount >= 5 ? 'gold' : 'sky');
      this.lastEvent = { text: `${this.playerName} HIT ${label}`, tone: 'gold', at: Date.now() };
      if (!this.isAttractMode && this.rapidKillCount >= 5) this.audio.playAce();
    }
  }

  update(dtMs: number): void {
    const rawDt = Math.min(50, Math.max(0, dtMs));
    const rawSec = rawDt / 1000;

    if (this.state === 'lobby') {
      // Smooth orbital cinematic camera flyover of the 3D arena while in lobby!
      const t = performance.now() * 0.00025;
      this.camera.position.set(Math.cos(t) * 19, 8.2, Math.sin(t) * 19);
      this.camera.lookAt(0, 2.2, -2);
      this.viewModel.root.visible = false;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state !== 'playing') {
      this.updateDebris(rawSec);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Bullet time slows enemies & projectiles while keeping player crisp!
    const worldScale = this.bulletTimeLeftMs > 0 ? 0.35 : 1.0;
    if (this.bulletTimeLeftMs > 0) this.bulletTimeLeftMs = Math.max(0, this.bulletTimeLeftMs - rawDt);

    const worldDt = rawDt * worldScale;
    const worldSec = worldDt / 1000;

    this.elapsedMs += rawDt;
    this.fireCdMs = Math.max(0, this.fireCdMs - rawDt);
    this.invulnMs = Math.max(0, this.invulnMs - rawDt);
    this.slideCooldownMs = Math.max(0, this.slideCooldownMs - rawDt);
    this.screenShake = Math.max(0, this.screenShake - rawSec * 2.5);

    if (this.rapidKillTimerMs > 0) {
      this.rapidKillTimerMs -= rawDt;
      if (this.rapidKillTimerMs <= 0) this.rapidKillCount = 0;
    }

    // Reload progress
    let reloadProgress: number | null = null;
    if (this.reloadLeftMs > 0) {
      this.reloadLeftMs = Math.max(0, this.reloadLeftMs - rawDt);
      reloadProgress = 1 - this.reloadLeftMs / Math.max(1, this.reloadTotalMs);
      if (this.reloadLeftMs === 0) {
        this.ammo[this.weaponId] = WEAPONS[this.weaponId].magSize;
      }
    }

    // Attract Mode AI Pro FPS Autopilot
    if (this.isAttractMode) {
      this.stepAttractFpsAI(rawSec);
    }

    // Auto-fire if holding trigger on automatic weapon
    if (this.triggerHeld && WEAPONS[this.weaponId].automatic) {
      this.fireOnce();
    }

    // Player movement & 3D collision
    this.updatePlayerMovement(rawSec, rawDt);

    // Smooth FOV interpolation (ADS zoom vs Slide wide FOV vs Normal 78)
    const spec = WEAPONS[this.weaponId];
    const targetFov = this.adsHeld
      ? spec.adsFov
      : this.slideTimerMs > 0
        ? 92
        : this.bulletTimeLeftMs > 0
          ? 84
          : 78;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, rawSec * 14);
      this.camera.updateProjectionMatrix();
    }

    // Spawn waves & Boss
    if (this.elapsedMs >= this.nextSpawnAt) {
      this.spawnWave();
    }

    // Update 3D world entities
    this.updateBots(worldDt, worldSec);
    this.updateEnemyOrbs(worldSec);
    this.updateTracers(rawSec);
    this.updateDebris(rawSec);

    // Update 3D First-Person Weapon Viewmodel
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

    // Sample intensity bars for Stage TV
    if (this.elapsedMs - this.lastIntensityAt >= 750) {
      this.lastIntensityAt = this.elapsedMs;
      this.recentIntensity.push(Math.min(100, 16 + this.intensityBucket));
      if (this.recentIntensity.length > 14) this.recentIntensity.shift();
      this.intensityBucket = Math.round(this.intensityBucket * 0.25);
    }

    // End of match check
    if (this.elapsedMs >= this.getTotalDurationMs()) {
      if (this.isAttractMode) {
        this.startMatch('C9_PRO_AI', 'ops90', true);
      } else {
        this.finishMatch(true);
      }
      return;
    }

    this.emitTelemetry(false);
    this.renderer.render(this.scene, this.camera);
  }

  private updatePlayerMovement(dtSec: number, dtMs: number): void {
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    if (this.slideTimerMs > 0) {
      this.slideTimerMs = Math.max(0, this.slideTimerMs - dtMs);
      this.vel.x = this.slideDir.x * 15.2;
      this.vel.z = this.slideDir.z * 15.2;
      this.eyeHeight += (0.95 - this.eyeHeight) * Math.min(1, dtSec * 16);
    } else {
      const move = new THREE.Vector3();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);

      const maxSpd = this.adsHeld ? 5.6 : 9.4;
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(maxSpd);
        this.vel.x += (move.x - this.vel.x) * Math.min(1, dtSec * 14);
        this.vel.z += (move.z - this.vel.z) * Math.min(1, dtSec * 14);
      } else {
        this.vel.x *= Math.max(0, 1 - dtSec * 11);
        this.vel.z *= Math.max(0, 1 - dtSec * 11);
      }
      this.eyeHeight += (1.7 - this.eyeHeight) * Math.min(1, dtSec * 12);
    }

    // Jump
    if (this.keys.has('Space') && this.grounded) {
      this.vel.y = 8.4;
      this.grounded = false;
    }

    // Gravity
    this.vel.y -= 22.5 * dtSec;

    // Horizontal collision against arena walls & obstacles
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

    // Vertical floor & elevated platform landing
    const supportY = this.getSupportFloorY(this.pos.x, this.pos.z, footY, radius);
    this.pos.y += this.vel.y * dtSec;
    if (this.pos.y - this.eyeHeight <= supportY) {
      this.pos.y = supportY + this.eyeHeight;
      this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // Check glowing Jump Pads!
    for (const pad of this.arena.jumpPads) {
      if (this.grounded && Math.hypot(this.pos.x - pad.x, this.pos.z - pad.z) < pad.radius) {
        this.vel.y = pad.boostY;
        this.grounded = false;
        if (!this.isAttractMode) this.audio.playJumpPad();
      }
    }
  }

  private collidesHorizontal(x: number, z: number, footY: number, r: number): boolean {
    if (x < -22.8 || x > 22.8 || z < -22.8 || z > 22.8) return true;
    for (const c of this.arena.colliders) {
      // Allow stepping smoothly onto platforms up to 0.75m above feet, or walking on top
      if (footY >= c.maxY - 0.15 || footY + 1.8 <= c.minY) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  private getSupportFloorY(x: number, z: number, footY: number, r: number): number {
    let best = 0;
    for (const c of this.arena.colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        if (c.maxY <= footY + 0.85 && c.maxY > best) {
          best = c.maxY;
        }
      }
    }
    return best;
  }

  private updateCameraTransform(): void {
    const shakeX = this.screenShake > 0.01 ? (Math.random() - 0.5) * this.screenShake * 0.22 : 0;
    const shakeY = this.screenShake > 0.01 ? (Math.random() - 0.5) * this.screenShake * 0.22 : 0;
    this.camera.position.set(this.pos.x + shakeX, this.pos.y + shakeY, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = this.slideTimerMs > 0 ? -0.055 : 0;
  }

  private spawnWave(): void {
    const wave = this.getWave();
    const regularCount = this.bots.filter((b) => b.kind !== 'boss').length;

    if (wave === 3 && !this.bossSpawned) {
      this.bossSpawned = true;
      this.spawnBot('boss', new THREE.Vector3(0, 4.8, -11));
      this.hooks.onBanner?.('⚠ APEX SENTINEL DEPLOYED', 'AIM FOR THE GOLDEN CORE FOR 2.5x CRIT!', 'danger');
      this.lastEvent = { text: 'APEX SENTINEL 3D BOSS ENTERED!', tone: 'danger', at: Date.now() };
      if (!this.isAttractMode) this.audio.playBossSpawn();
    }

    const cap = wave === 1 ? 6 : wave === 2 ? 8 : 6;
    if (regularCount < cap) {
      const toSpawn = Math.min(3, cap - regularCount);
      for (let i = 0; i < toSpawn; i++) {
        const sp = this.arena.spawnPoints[Math.floor(Math.random() * this.arena.spawnPoints.length)].clone();
        sp.x += (Math.random() - 0.5) * 3;
        sp.z += (Math.random() - 0.5) * 3;
        const r = Math.random();
        const kind: BotKind =
          wave === 1
            ? r < 0.7 ? 'striker' : 'drone'
            : r < 0.45 ? 'striker' : r < 0.75 ? 'drone' : 'heavy';
        this.spawnBot(kind, sp);
      }
    }

    this.nextSpawnAt = this.elapsedMs + (wave === 1 ? 2_400 : 2_100);
  }

  private spawnBot(kind: BotKind, pos: THREE.Vector3): void {
    const id = `bot_${++this.idSeq}`;
    const group = new THREE.Group();
    group.position.copy(pos);

    let bodyMesh: THREE.Mesh;
    let headMesh: THREE.Mesh;
    let hp = 90;
    let speed = 4.3;
    let hoverY = 0;

    if (kind === 'boss') {
      hp = this.mode === 'ops90' ? 920 : 620;
      speed = 3.2;
      hoverY = 5.2;

      const shellMat = new THREE.MeshStandardMaterial({
        color: 0x1e1b2e,
        emissive: 0x3b0718,
        metalness: 0.75,
        roughness: 0.25,
      });
      bodyMesh = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), shellMat);
      bodyMesh.userData = { botId: id, zone: 'body' };
      group.add(bodyMesh);

      const coreMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
      headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.92, 16, 16), coreMat);
      headMesh.position.set(0, 0, 1.35);
      headMesh.userData = { botId: id, zone: 'head' };
      group.add(headMesh);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.85, 0.14, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0xff2e63 })
      );
      group.add(ring);
    } else if (kind === 'drone') {
      hp = 72;
      speed = 5.4;
      hoverY = 4.2 + Math.random() * 2.5;
      group.position.y = hoverY;

      bodyMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 0.55, 0.36, 12),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
      );
      bodyMesh.userData = { botId: id, zone: 'body' };
      group.add(bodyMesh);

      headMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0x38d6ff })
      );
      headMesh.position.set(0, 0.12, 0.45);
      headMesh.userData = { botId: id, zone: 'head' };
      group.add(headMesh);
    } else {
      const isHeavy = kind === 'heavy';
      hp = isHeavy ? 210 : 88;
      speed = isHeavy ? 2.8 : 4.5;
      const scale = isHeavy ? 1.28 : 1.0;

      const armorMat = new THREE.MeshStandardMaterial({
        color: isHeavy ? 0x3b173f : 0x1f2d45,
        emissive: isHeavy ? 0x240928 : 0x091426,
        metalness: 0.6,
        roughness: 0.35,
      });
      bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.88 * scale, 1.32 * scale, 0.54 * scale), armorMat);
      bodyMesh.position.y = 0.85 * scale;
      bodyMesh.userData = { botId: id, zone: 'body' };
      group.add(bodyMesh);

      // Glowing visor head — crisp readable headshot target!
      const headMat = new THREE.MeshBasicMaterial({ color: isHeavy ? 0xfbbf24 : 0xff3b5c });
      headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.35 * scale, 14, 14), headMat);
      headMesh.position.y = 1.78 * scale;
      headMesh.userData = { botId: id, zone: 'head' };
      group.add(headMesh);

      // Accent neon chest strip
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.65 * scale, 0.14 * scale, 0.58 * scale),
        new THREE.MeshBasicMaterial({ color: isHeavy ? 0xc084fc : 0xff4d6d })
      );
      strip.position.y = 1.05 * scale;
      group.add(strip);
    }

    this.scene.add(group);
    this.bots.push({
      id,
      kind,
      group,
      bodyMesh,
      headMesh,
      hp,
      maxHp: hp,
      speed,
      fireCdMs: 1_100 + Math.random() * 1_100,
      hitFlashMs: 0,
      hoverY,
      strafeDir: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: 1.5 + Math.random() * 2,
    });
  }

  private updateBots(dtMs: number, dtSec: number): void {
    const pPos = this.pos;

    for (const b of this.bots) {
      // Hit white flash feedback
      if (b.hitFlashMs > 0) {
        b.hitFlashMs -= dtMs;
        (b.bodyMesh.material as THREE.MeshStandardMaterial).emissive?.setHex(
          b.hitFlashMs > 0 ? 0x66ccff : b.kind === 'boss' ? 0x3b0718 : 0x091426
        );
      }

      const toPlayer = new THREE.Vector3(pPos.x - b.group.position.x, 0, pPos.z - b.group.position.z);
      const dist = Math.max(0.1, toPlayer.length());
      toPlayer.divideScalar(dist);

      // Face player smoothly
      b.group.lookAt(pPos.x, b.kind === 'drone' || b.kind === 'boss' ? pPos.y : b.group.position.y, pPos.z);

      if (b.kind === 'boss') {
        const t = this.elapsedMs * 0.0009;
        b.group.position.x += (Math.cos(t) * 11 - b.group.position.x) * Math.min(1, dtSec * 1.8);
        b.group.position.z += (-8 + Math.sin(t * 1.4) * 6 - b.group.position.z) * Math.min(1, dtSec * 1.8);
        b.group.position.y = b.hoverY + Math.sin(this.elapsedMs * 0.003) * 0.6;

        b.fireCdMs -= dtMs;
        if (b.fireCdMs <= 0) {
          b.fireCdMs = 1_550;
          const aim = pPos.clone().sub(b.group.position).normalize();
          for (const spread of [-0.14, 0, 0.14]) {
            const d = aim.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread);
            this.spawnEnemyOrb(b.group.position.clone(), d.multiplyScalar(17.5));
          }
        }
        continue;
      }

      b.strafeTimer -= dtSec;
      if (b.strafeTimer <= 0) {
        b.strafeDir *= -1;
        b.strafeTimer = 1.4 + Math.random() * 1.8;
      }

      const side = new THREE.Vector3(-toPlayer.z * b.strafeDir, 0, toPlayer.x * b.strafeDir);
      const approach = dist > 11 ? 0.85 : dist < 6 ? -0.5 : 0.15;
      const move = toPlayer.multiplyScalar(approach).addScaledVector(side, 0.72).normalize();

      const nx = Math.max(-21.5, Math.min(21.5, b.group.position.x + move.x * b.speed * dtSec));
      const nz = Math.max(-21.5, Math.min(21.5, b.group.position.z + move.z * b.speed * dtSec));
      if (b.kind === 'drone' || !this.collidesHorizontal(nx, nz, b.group.position.y, 0.6)) {
        b.group.position.x = nx;
        b.group.position.z = nz;
      }
      if (b.kind === 'drone') {
        b.group.position.y = b.hoverY + Math.sin(this.elapsedMs * 0.004 + b.group.position.x) * 0.55;
      }

      b.fireCdMs -= dtMs;
      if (b.fireCdMs <= 0 && dist < 34) {
        b.fireCdMs = b.kind === 'heavy' ? 1_650 : 2_100 + Math.random() * 800;
        const origin = b.group.position.clone().add(new THREE.Vector3(0, b.kind === 'drone' ? 0 : 1.4, 0));
        const aim = pPos.clone().sub(origin).normalize();
        this.spawnEnemyOrb(origin, aim.multiplyScalar(b.kind === 'heavy' ? 15.5 : 13.5));
      }
    }
  }

  private spawnEnemyOrb(origin: THREE.Vector3, vel: THREE.Vector3): void {
    const mesh = new THREE.Mesh(this.orbGeo, this.orbMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.enemyOrbs.push({ mesh, vel, life: 3.4 });
  }

  private updateEnemyOrbs(dtSec: number): void {
    const alive: EnemyOrb3D[] = [];
    for (const o of this.enemyOrbs) {
      o.life -= dtSec;
      o.mesh.position.addScaledVector(o.vel, dtSec);

      if (
        o.life <= 0 ||
        Math.abs(o.mesh.position.x) > 23.5 ||
        Math.abs(o.mesh.position.z) > 23.5 ||
        o.mesh.position.y < 0.1
      ) {
        this.scene.remove(o.mesh);
        continue;
      }

      // Hit player check
      if (this.invulnMs <= 0 && o.mesh.position.distanceTo(this.pos) < 0.88) {
        this.scene.remove(o.mesh);
        this.damagePlayer(12);
        continue;
      }

      alive.push(o);
    }
    this.enemyOrbs = alive;
  }

  private damagePlayer(amount: number): void {
    if (this.isAttractMode) return;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnMs = 450;
    this.streak = 0;
    this.screenShake = Math.max(this.screenShake, 0.35);
    this.hooks.onDamageFlash?.();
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
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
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
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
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

    // Smooth circular strafe in arena
    const t = this.elapsedMs * 0.00055;
    const goalX = Math.cos(t) * 12;
    const goalZ = Math.sin(t) * 12;
    this.pos.x += (goalX - this.pos.x) * Math.min(1, dtSec * 1.4);
    this.pos.z += (goalZ - this.pos.z) * Math.min(1, dtSec * 1.4);

    if (this.bots.length === 0) return;
    // Lock onto nearest bot's head smoothly & tap fire!
    let target = this.bots[0];
    let bestD = Infinity;
    for (const b of this.bots) {
      const d = b.group.position.distanceTo(this.pos);
      if (d < bestD) {
        bestD = d;
        target = b;
      }
    }

    const headWorld = new THREE.Vector3();
    target.headMesh.getWorldPosition(headWorld);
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
    if (survived) this.score += 1_000;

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
      score: this.score,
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
    const accuracyPct =
      this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 100;
    const headshotPct =
      this.kills > 0 ? Math.min(100, Math.round((this.headshots / this.kills) * 100)) : 0;

    return {
      state: this.state,
      isAttractMode: this.isAttractMode,
      playerName: this.playerName,
      mode: this.mode,
      score: this.score,
      timeRemainingMs: this.getTimeRemainingMs(),
      totalDurationMs: this.getTotalDurationMs(),
      wave: this.getWave(),
      hp: this.hp,
      maxHp: this.maxHp,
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
    this.hooks.onTelemetry?.(this.getTelemetrySnapshot());
  }
}
