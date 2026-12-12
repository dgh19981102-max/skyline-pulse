import { ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, Line, LineBasicMaterial, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, PCFSoftShadowMap, PerspectiveCamera, PMREMGenerator, Raycaster, RingGeometry, Scene, SphereGeometry, Vector2, Vector3, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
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
import { buildArena, isInSkyDeckZone, sampleRampHeight, type ArenaData, type GlassPane3D } from './ArenaBuilder';
import { buildBotModel, type BotKind, type BuiltBotModel } from './EnemyModelFactory';
import { preloadAllModels } from './ModelLibrary';
import { WeaponViewModel } from './WeaponViewModel';

interface Bot3D {
  id: string;
  kind: BotKind;
  model: BuiltBotModel;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  shieldHitFade: number;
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
  group: Group;
  coreMesh: Mesh;
  hitMesh: Mesh;
  baseY: number;
  lifeMs: number;
}

interface Barrel3D {
  id: string;
  spawnPos: Vector3;
  group: Group;
  hitMesh: Mesh;
  alive: boolean;
  respawnTimerMs: number;
}

interface BlastSphere3D {
  mesh: Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface EnemyOrb3D {
  mesh: Mesh;
  vel: Vector3;
  life: number;
}

interface Tracer3D {
  line: Line;
  life: number;
  maxLife: number;
}

interface Debris3D {
  mesh: Mesh;
  vel: Vector3;
  rot: Vector3;
  life: number;
}

interface GlassShard3D {
  mesh: Mesh;
  vel: Vector3;
  rot: Vector3;
  life: number;
}

interface ShellCasing3D {
  mesh: Mesh;
  vel: Vector3;
  rot: Vector3;
  life: number;
}

interface SmokePuff3D {
  mesh: Mesh;
  vel: Vector3;
  life: number;
  maxLife: number;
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
  readonly renderer: WebGLRenderer;
  readonly composer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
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
  pos = new Vector3(0, 1.7, 25);
  vel = new Vector3();
  yaw = 0;
  pitch = 0;
  private recoilOffsetPitch = 0;
  crosshairSpread = 0;
  eyeHeight = 1.7;
  grounded = true;
  slideTimerMs = 0;
  slideCooldownMs = 0;
  slideDir = new Vector3(0, 0, -1);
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

  // Bullet Time Ultimate & Cinematic Finisher Slow-Mo
  bulletTimeCharge = 40;
  bulletTimeLeftMs = 0;
  private cinematicSlowMs = 0;

  // Native Gamepad API support for booth controllers
  gamepadConnected = false;
  private prevGpButtons: boolean[] = [];
  private gpMoveX = 0;
  private gpMoveY = 0;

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
  private glassShards: GlassShard3D[] = [];
  private shells: ShellCasing3D[] = [];
  private smokePuffs: SmokePuff3D[] = [];
  private raycaster = new Raycaster();
  private keys = new Set<string>();
  private screenShake = 0;
  private hooks: FpsUiHooks;
  private topScoreProvider: () => number;

  private debrisGeo = new BoxGeometry(0.24, 0.24, 0.24);
  private glassShardGeo = (() => {
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new Float32BufferAttribute([0, 0.26, 0, -0.19, -0.14, 0.03, 0.22, -0.1, -0.02], 3)
    );
    g.computeVertexNormals();
    return g;
  })();
  private glassShardMat = new MeshStandardMaterial({
    color: 0xc2e9ff,
    emissive: 0x0e3a52,
    roughness: 0.08,
    metalness: 0.22,
    transparent: true,
    opacity: 0.74,
    side: DoubleSide,
  });
  private shellGeo = new CylinderGeometry(0.011, 0.011, 0.048, 8);
  private brassShellMat = new MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.92,
    roughness: 0.18,
  });
  private shotgunShellMat = new MeshStandardMaterial({
    color: 0xe11d48,
    metalness: 0.45,
    roughness: 0.35,
  });
  private smokeGeo = new SphereGeometry(0.055, 7, 7);
  private orbGeo = new SphereGeometry(0.22, 10, 10);
  private orbMat = new MeshBasicMaterial({ color: 0xff3b5c });
  /** Shared pooled materials by color hex — zero WebGL material leak during 12h booth runs */
  private sharedColorMats = new Map<number, MeshBasicMaterial>();

  private getPooledMat(colorHex: number): MeshBasicMaterial {
    let mat = this.sharedColorMats.get(colorHex);
    if (!mat) {
      mat = new MeshBasicMaterial({ color: colorHex });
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

    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;

    this.scene = new Scene();
    // Bake studio metallic reflection environment at controlled intensity (crisp specular without washing out walls!)
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.36;
    pmrem.dispose();

    // Preload all 7 Blender hard-surface GLB models immediately in parallel
    void preloadAllModels();

    this.camera = new PerspectiveCamera(78, 16 / 9, 0.08, 220);
    this.scene.add(this.camera);

    this.arena = buildArena(this.scene);
    this.viewModel = new WeaponViewModel(this.camera);
    this.initBarrels();

    // Post-processing: crisp selective UnrealBloomPass (high threshold = zero screen haze!)
    const initW = canvas.clientWidth || 1280;
    const initH = canvas.clientHeight || 720;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new Vector2(initW, initH), 0.24, 0.32, 0.98);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.resize(initW, initH);
    this.updateCameraTransform();
  }

  private initBarrels(): void {
    const bodyMat = new MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0x450a0a,
      metalness: 0.65,
      roughness: 0.35,
    });
    const bandMat = new MeshBasicMaterial({ color: 0xf97316 });

    for (const sp of this.arena.barrelSpawns) {
      const id = `barrel_${++this.idSeq}`;
      const group = new Group();
      group.position.copy(sp);

      const cyl = new Mesh(new CylinderGeometry(0.56, 0.56, 1.48, 14), bodyMat);
      cyl.position.y = 0.74;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      cyl.userData = { barrelId: id };
      const band1 = new Mesh(new CylinderGeometry(0.59, 0.59, 0.16, 14), bandMat);
      band1.position.y = 0.42;
      const band2 = new Mesh(new CylinderGeometry(0.59, 0.59, 0.16, 14), bandMat);
      band2.position.y = 1.08;
      const capGlow = new Mesh(new CylinderGeometry(0.32, 0.32, 0.08, 12), bandMat);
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

  private resetGlassPanes(): void {
    for (const gp of this.arena.glassPanes) {
      gp.broken = false;
      gp.mesh.visible = true;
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
    this.composer.setSize(rw, rh);
    this.bloomPass.setSize(rw, rh);
    this.camera.aspect = rw / rh;
    this.camera.updateProjectionMatrix();
  }

  private renderFrame(): void {
    try {
      this.composer.render();
    } catch {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private animateStadium(dtSec: number): void {
    const t = performance.now() * 0.001;
    const anim = this.arena.stadiumAnim;
    anim.jumbotron.rotation.y += dtSec * 0.24;
    anim.skyRing.rotation.y -= dtSec * 0.1;
    for (let i = 0; i < anim.searchlights.length; i++) {
      const s = anim.searchlights[i];
      const signX = s.position.x < 0 ? 1 : -1;
      const signZ = s.position.z < 0 ? 1 : -1;
      s.rotation.z = signX * (0.36 + Math.sin(t * 0.72 + i * 1.6) * 0.22);
      s.rotation.x = -signZ * (0.36 + Math.cos(t * 0.61 + i * 1.4) * 0.22);
    }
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
    const fwd = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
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

  triggerInspect(): void {
    if (this.state !== 'playing' || this.isAttractMode || this.adsHeld || this.reloadLeftMs > 0) return;
    this.viewModel.triggerInspect();
  }

  isOnSkyDeck(): boolean {
    return isInSkyDeckZone(this.pos.x, this.pos.y, this.pos.z);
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
    this.resetGlassPanes();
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
    this.cinematicSlowMs = 0;
    this.gpMoveX = 0;
    this.gpMoveY = 0;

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
    this.resetGlassPanes();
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
    for (const gs of this.glassShards) this.scene.remove(gs.mesh);
    this.glassShards = [];
    for (const sh of this.shells) this.scene.remove(sh.mesh);
    this.shells = [];
    for (const sm of this.smokePuffs) {
      this.scene.remove(sm.mesh);
      (sm.mesh.material as Material).dispose();
    }
    this.smokePuffs = [];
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

  private applyGentleAimAssist(baseDir: Vector3, maxAngleRad: number): Vector3 {
    if (maxAngleRad <= 0 || this.bots.length === 0) return baseDir;
    let bestDir: Vector3 | null = null;
    let bestAng = maxAngleRad;

    const headWorld = new Vector3();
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
    if (!(this.adsHeld && this.weaponId === 'operator')) {
      this.ejectShellAndSmoke(this.weaponId);
    }

    // Shootable objects: walls + shatterable glass + bots + explosive barrels + glowing power-ups
    const targets: Object3D[] = [...this.arena.worldMeshes];
    for (const gp of this.arena.glassPanes) if (!gp.broken) targets.push(gp.mesh);
    for (const b of this.bots) targets.push(...b.model.hitMeshes);
    for (const br of this.barrels) if (br.alive) targets.push(br.hitMesh);
    for (const pu of this.powerUps) targets.push(pu.hitMesh);

    const muzzleWorld = new Vector3(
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
      let dir = new Vector3(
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
          zone?: 'head' | 'body' | 'shield';
          barrelId?: string;
          powerUpId?: string;
          glassId?: string;
        };

        // 可击碎钢化玻璃护栏（击碎后子弹继续穿透命中后方目标！）
        if (ud.glassId) {
          const pane = this.arena.glassPanes.find((gp) => gp.id === ud.glassId && !gp.broken);
          if (pane) {
            this.shatterGlassPane(pane, h.point);
          }
          continue;
        }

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

        const bot = this.bots.find((b) => b.id === ud.botId);
        if (!bot) continue;

        // Boss 六边形 GLSL 能量护盾拦截层
        if (ud.zone === 'shield') {
          if (bot.shieldHp <= 0) continue;
          if (hitBotIds.has(ud.botId)) continue;
          hitBotIds.add(ud.botId);

          endPoint = h.point.clone();
          const dmg = Math.round(spec.damage);
          bot.shieldHp = Math.max(0, bot.shieldHp - dmg);
          bot.shieldHitFade = 1.0;
          totalDmg += dmg;
          this.bossDamageDealt += dmg;
          if (bot.model.shieldMat) {
            bot.model.shieldMat.uniforms.uHitPos.value.copy(endPoint);
            bot.model.shieldMat.uniforms.uHitStrength.value = 1.0;
            bot.model.shieldMat.uniforms.uIntegrity.value =
              bot.shieldHp / Math.max(1, bot.maxShieldHp);
          }

          anyHit = true;
          this.spawnImpactSparks(endPoint, 0xfbbf24, 8);

          if (bot.shieldHp <= 0) {
            if (bot.model.shieldMesh) bot.model.shieldMesh.visible = false;
            this.screenShake = Math.max(this.screenShake, 0.38);
            this.spawnBlastSphere(bot.model.group.position.clone(), 0xfbbf24, 6.8, 0.42);
            this.spawnShatterDebris(endPoint, 0xfbbf24, 18);
            this.hooks.onBanner?.(
              '⚡ BOSS HEX SHIELD SHATTERED!',
              'GOLDEN CORE EXPOSED — AIM FOR 2.5x CRIT!',
              'gold'
            );
            this.hooks.onKillFeed?.('⚡ APEX SENTINEL HEX SHIELD BROKEN', true);
            if (!this.isAttractMode) this.audio.playShieldBreak();
          } else if (!this.isAttractMode) {
            this.audio.playShieldHit();
          }
          break;
        }

        if (hitBotIds.has(ud.botId)) continue;
        hitBotIds.add(ud.botId);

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

    const center = barrel.spawnPos.clone().add(new Vector3(0, 0.9, 0));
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
    const group = new Group();
    group.position.set(sp.x, sp.y + 1.25, sp.z);

    // Tall semi-transparent beacon beam so player can spot power-ups across the 66m arena!
    const beam = new Mesh(
      new CylinderGeometry(0.18, 0.45, 7.5, 12, 1, true),
      new MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.22,
        side: DoubleSide,
      })
    );
    beam.position.y = 2.6;
    group.add(beam);

    // Glowing floor ring
    const ring = new Mesh(
      new RingGeometry(0.6, 1.05, 20),
      new MeshBasicMaterial({ color: colorHex, side: DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.2;
    group.add(ring);

    // Distinct 3D spinning crystal core
    const geo =
      kind === 'shield'
        ? new OctahedronGeometry(0.58, 0)
        : kind === 'emp'
          ? new IcosahedronGeometry(0.56, 0)
          : new BoxGeometry(0.7, 0.7, 0.7);
    const coreMesh = new Mesh(
      geo,
      new MeshBasicMaterial({ color: colorHex })
    );
    group.add(coreMesh);

    // Generous invisible hitbox for shooting power-ups from afar!
    const hitMesh = new Mesh(
      new SphereGeometry(0.95, 10, 10),
      new MeshBasicMaterial({ visible: false })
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

  private spawnBlastSphere(center: Vector3, colorHex: number, maxScale: number, maxLife: number): void {
    const mesh = new Mesh(
      new SphereGeometry(1, 20, 14),
      new MeshBasicMaterial({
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

    const deathPos = bot.model.group.position.clone().add(new Vector3(0, 1.1, 0));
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
    const onHighGround = this.isOnSkyDeck();
    const highGroundMult = onHighGround ? 1.25 : 1.0;
    const styleBonus = (isSliding ? 250 : 0) + (isAirborne ? 300 : 0);
    const pts = Math.round(
      (base * hsBonus * getStreakMultiplier(this.streak) + styleBonus) * diff.scoreMult * highGroundMult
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
      onHighGround ? '👑 SKY DECK 1.25x' : '',
      isAirborne ? 'AIRSHOT' : '',
      isSliding ? 'SLIDE' : '',
    ].filter(Boolean);
    this.hooks.onKillFeed?.(`${tagParts.join(' · ')} +${pts}`, isHeadshot || onHighGround);

    if (bot.kind === 'boss') {
      this.bossDefeated = true;
      this.cinematicSlowMs = 380;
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
      if (this.rapidKillCount === 5) {
        this.aces += 1;
        this.cinematicSlowMs = Math.max(this.cinematicSlowMs, 350);
      }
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
      this.camera.lookAt(0, 4.5, -2);
      this.viewModel.root.visible = false;
      this.animateStadium(rawSec);
      this.renderFrame();
      return;
    }

    if (this.state !== 'playing') {
      this.animateStadium(rawSec);
      this.updateDebris(rawSec);
      this.updateShellsAndSmoke(rawSec);
      this.renderFrame();
      return;
    }

    const diff = this.getDiffConfig();
    if (this.cinematicSlowMs > 0) this.cinematicSlowMs = Math.max(0, this.cinematicSlowMs - rawDt);
    const worldScale = this.cinematicSlowMs > 0 ? 0.22 : this.bulletTimeLeftMs > 0 ? 0.35 : 1.0;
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
    } else {
      this.pollGamepad(rawSec);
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

    this.animateStadium(rawSec);
    this.updatePowerUpsAndBarrels(rawDt, rawSec);
    this.updateBlastSpheres(rawSec);
    this.updateBots(worldDt, worldSec);
    this.updateEnemyOrbs(worldSec);
    this.updateTracers(rawSec);
    this.updateDebris(rawSec);
    this.updateShellsAndSmoke(rawSec);

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const curSpec = WEAPONS[this.weaponId];
    const ammoRatio = this.ammo[this.weaponId] / Math.max(1, curSpec.magSize);
    this.viewModel.update(
      rawSec,
      horizSpeed,
      this.grounded,
      this.slideTimerMs > 0,
      this.adsHeld,
      reloadProgress,
      ammoRatio,
      this.overclockLeftMs > 0,
      this.ammo[this.weaponId],
      curSpec.magSize,
      this.reloadLeftMs > 0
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
    this.renderFrame();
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
        (bs.mesh.material as Material).dispose();
        continue;
      }
      const p = 1 - bs.life / bs.maxLife;
      bs.mesh.scale.setScalar(1 + p * bs.maxScale);
      (bs.mesh.material as MeshBasicMaterial).opacity = (1 - p) * 0.55;
      next.push(bs);
    }
    this.blastSpheres = next;
  }

  private updatePlayerMovement(dtSec: number, dtMs: number): void {
    const forward = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    if (this.slideTimerMs > 0) {
      this.slideTimerMs = Math.max(0, this.slideTimerMs - dtMs);
      this.vel.x = this.slideDir.x * 16.0;
      this.vel.z = this.slideDir.z * 16.0;
      this.eyeHeight += (0.95 - this.eyeHeight) * Math.min(1, dtSec * 16);
    } else {
      const move = new Vector3();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);
      if (Math.abs(this.gpMoveY) > 0.01) move.addScaledVector(forward, -this.gpMoveY);
      if (Math.abs(this.gpMoveX) > 0.01) move.addScaledVector(right, this.gpMoveX);

      const maxSpd = this.adsHeld ? 6.0 : 10.2;
      if (move.lengthSq() > 0) {
        if (move.lengthSq() > 1) move.normalize();
        move.multiplyScalar(maxSpd);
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

  private pollGamepad(dtSec: number): void {
    const pads = navigator.getGamepads?.();
    const gp = pads ? Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected)) : undefined;
    if (!gp) {
      this.gamepadConnected = false;
      this.gpMoveX = 0;
      this.gpMoveY = 0;
      return;
    }
    this.gamepadConnected = true;

    const deadzone = (v: number, dz = 0.16): number => (Math.abs(v) < dz ? 0 : v);
    this.gpMoveX = deadzone(gp.axes[0] ?? 0);
    this.gpMoveY = deadzone(gp.axes[1] ?? 0);

    const lookX = deadzone(gp.axes[2] ?? 0);
    const lookY = deadzone(gp.axes[3] ?? 0);
    if (lookX !== 0 || lookY !== 0) {
      const rate = (this.adsHeld ? 1.55 : 2.65) * this.mouseSensitivity;
      this.yaw -= lookX * rate * dtSec;
      this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - lookY * rate * dtSec));
    }

    const pressed = (idx: number): boolean => Boolean(gp.buttons[idx]?.pressed);
    const justPressed = (idx: number): boolean => pressed(idx) && !this.prevGpButtons[idx];

    const rt = (gp.buttons[7]?.value ?? 0) > 0.3 || pressed(7);
    const lt = (gp.buttons[6]?.value ?? 0) > 0.3 || pressed(6);
    if (rt && !this.prevGpButtons[7]) this.fireOnce();
    this.triggerHeld = rt || this.triggerHeld;
    if (!rt && this.prevGpButtons[7]) this.triggerHeld = false;
    if (lt) this.adsHeld = true;
    else if (this.prevGpButtons[6]) this.adsHeld = false;

    if (justPressed(0) && this.grounded) {
      this.vel.y = 8.9;
      this.grounded = false;
    }
    if (justPressed(2)) this.triggerReload();
    if (justPressed(3)) this.cycleWeapon(1);
    if (justPressed(4) || justPressed(1)) this.triggerSlide();
    if (justPressed(5)) this.triggerBulletTime();
    if (justPressed(8) || justPressed(12)) this.triggerInspect();

    this.prevGpButtons = gp.buttons.map((b, i) =>
      i === 6 || i === 7 ? b.value > 0.3 || b.pressed : b.pressed
    );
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
      this.spawnBot('boss', new Vector3(0, 6.2, -14));
      this.hooks.onBanner?.(
        '⚠ APEX SENTINEL DEPLOYED',
        'SHATTER ITS HEX ENERGY SHIELD TO EXPOSE 2.5x CORE!',
        'danger'
      );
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

  private pickFarSpawnPoint(): Vector3 {
    const candidates = this.arena.spawnPoints.filter((sp) => sp.distanceTo(this.pos) > 14);
    const list = candidates.length > 0 ? candidates : this.arena.spawnPoints;
    const sp = list[Math.floor(Math.random() * list.length)].clone();
    const lim = this.arena.halfSize - 3;
    sp.x = Math.max(-lim, Math.min(lim, sp.x + (Math.random() - 0.5) * 3.5));
    sp.z = Math.max(-lim, Math.min(lim, sp.z + (Math.random() - 0.5) * 3.5));
    return sp;
  }

  private spawnBot(kind: BotKind, pos: Vector3): void {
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

    const maxShieldHp = kind === 'boss' ? Math.round(hp * 0.45) : 0;
    this.scene.add(model.group);
    this.bots.push({
      id,
      kind,
      model,
      hp,
      maxHp: hp,
      shieldHp: maxShieldHp,
      maxShieldHp,
      shieldHitFade: 0,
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

      if (b.model.shieldMat && b.shieldHp > 0) {
        b.model.shieldMat.uniforms.uTime.value = this.elapsedMs * 0.001;
        b.shieldHitFade = Math.max(0, b.shieldHitFade - dtSec * 3.6);
        b.model.shieldMat.uniforms.uHitStrength.value = b.shieldHitFade;
        b.model.shieldMat.uniforms.uIntegrity.value = b.shieldHp / Math.max(1, b.maxShieldHp);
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
      const toPlayer = new Vector3(pPos.x - grp.position.x, 0, pPos.z - grp.position.z);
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
            const d = aim.clone().applyAxisAngle(new Vector3(0, 1, 0), k * 0.12);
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

      const side = new Vector3(-toPlayer.z * b.strafeDir, 0, toPlayer.x * b.strafeDir);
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
        const origin = grp.position.clone().add(new Vector3(0, b.kind === 'drone' ? 0 : 1.38, 0));
        const aim = pPos.clone().sub(origin).normalize();
        this.spawnEnemyOrb(origin, aim.multiplyScalar(diff.enemyOrbSpeed));
      }
    }
  }

  private spawnEnemyOrb(origin: Vector3, vel: Vector3): void {
    const mesh = new Mesh(this.orbGeo, this.orbMat);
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

  private spawnTracer(start: Vector3, end: Vector3, colorHex: number, maxLife: number): void {
    const geo = new BufferGeometry().setFromPoints([start, end]);
    const mat = new LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
    const line = new Line(geo, mat);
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
        (t.line.material as Material).dispose();
        continue;
      }
      (t.line.material as LineBasicMaterial).opacity = t.life / t.maxLife;
      next.push(t);
    }
    this.tracers = next;
  }

  private spawnImpactSparks(point: Vector3, colorHex: number, count: number): void {
    const mat = this.getPooledMat(colorHex);
    for (let i = 0; i < count; i++) {
      const m = new Mesh(this.debrisGeo, mat);
      m.scale.setScalar(0.35);
      m.position.copy(point);
      this.scene.add(m);
      this.debris.push({
        mesh: m,
        vel: new Vector3((Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9),
        rot: new Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        life: 0.35 + Math.random() * 0.25,
      });
    }
  }

  private spawnShatterDebris(origin: Vector3, colorHex: number, count: number): void {
    const mat = this.getPooledMat(colorHex);
    for (let i = 0; i < count; i++) {
      const m = new Mesh(this.debrisGeo, mat);
      m.scale.setScalar(0.65 + Math.random() * 0.8);
      m.position.copy(origin);
      this.scene.add(m);
      this.debris.push({
        mesh: m,
        vel: new Vector3(
          (Math.random() - 0.5) * 14,
          4 + Math.random() * 9,
          (Math.random() - 0.5) * 14
        ),
        rot: new Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12),
        life: 0.75 + Math.random() * 0.55,
      });
    }
    if (this.debris.length > 180) {
      const drop = this.debris.splice(0, this.debris.length - 180);
      for (const d of drop) this.scene.remove(d.mesh);
    }
  }

  private ejectShellAndSmoke(weapon: WeaponId): void {
    // Eject spinning 3D brass/crimson shell casing out the right ejection port
    const portPos = new Vector3(this.adsHeld ? 0.09 : 0.34, this.adsHeld ? -0.14 : -0.19, -0.45).applyMatrix4(
      this.camera.matrixWorld
    );
    const rightVec = new Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const upVec = new Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const backVec = new Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion);

    const shellMesh = new Mesh(
      this.shellGeo,
      weapon === 'pulse12' ? this.shotgunShellMat : this.brassShellMat
    );
    shellMesh.position.copy(portPos);
    shellMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    if (weapon === 'pulse12') shellMesh.scale.set(1.4, 1.25, 1.4);
    else if (weapon === 'operator') shellMesh.scale.set(1.2, 1.55, 1.2);
    this.scene.add(shellMesh);

    const vel = this.vel
      .clone()
      .multiplyScalar(0.45)
      .addScaledVector(rightVec, 2.6 + Math.random() * 1.1)
      .addScaledVector(upVec, 1.6 + Math.random() * 0.8)
      .addScaledVector(backVec, 0.35 + Math.random() * 0.4);

    this.shells.push({
      mesh: shellMesh,
      vel,
      rot: new Vector3(14 + Math.random() * 12, 12 + Math.random() * 12, 16 + Math.random() * 14),
      life: 1.8,
    });
    if (this.shells.length > 28) {
      const old = this.shells.shift()!;
      this.scene.remove(old.mesh);
    }

    // Subtle rising translucent muzzle smoke puff
    const muzzlePos = new Vector3(this.adsHeld ? 0 : 0.25, this.adsHeld ? -0.08 : -0.17, -0.82).applyMatrix4(
      this.camera.matrixWorld
    );
    const smokeMat = new MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const puff = new Mesh(this.smokeGeo, smokeMat);
    puff.position.copy(muzzlePos);
    this.scene.add(puff);
    this.smokePuffs.push({
      mesh: puff,
      vel: new Vector3((Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4),
      life: 0.34,
      maxLife: 0.34,
    });
  }

  private updateShellsAndSmoke(dtSec: number): void {
    const nextShells: ShellCasing3D[] = [];
    for (const s of this.shells) {
      s.life -= dtSec;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        continue;
      }
      s.vel.y -= 18 * dtSec;
      s.mesh.position.addScaledVector(s.vel, dtSec);
      if (s.mesh.position.y < 0.04) {
        s.mesh.position.y = 0.04;
        s.vel.y *= -0.42;
        s.vel.x *= 0.72;
        s.vel.z *= 0.72;
        s.rot.multiplyScalar(0.6);
      }
      s.mesh.rotation.x += s.rot.x * dtSec;
      s.mesh.rotation.y += s.rot.y * dtSec;
      s.mesh.rotation.z += s.rot.z * dtSec;
      nextShells.push(s);
    }
    this.shells = nextShells;

    const nextSmoke: SmokePuff3D[] = [];
    for (const sm of this.smokePuffs) {
      sm.life -= dtSec;
      if (sm.life <= 0) {
        this.scene.remove(sm.mesh);
        (sm.mesh.material as Material).dispose();
        continue;
      }
      sm.mesh.position.addScaledVector(sm.vel, dtSec);
      const p = 1 - sm.life / sm.maxLife;
      sm.mesh.scale.setScalar(1 + p * 2.8);
      (sm.mesh.material as MeshBasicMaterial).opacity = (1 - p) * 0.22;
      nextSmoke.push(sm);
    }
    this.smokePuffs = nextSmoke;
  }

  private shatterGlassPane(pane: GlassPane3D, impactPoint: Vector3): void {
    pane.broken = true;
    pane.mesh.visible = false;
    if (!this.isAttractMode) this.audio.playGlassShatter();

    for (let i = 0; i < 18; i++) {
      const m = new Mesh(this.glassShardGeo, this.glassShardMat);
      m.scale.set(
        0.55 + Math.random() * 0.95,
        0.55 + Math.random() * 0.95,
        0.55 + Math.random() * 0.95
      );
      m.position.set(
        pane.center.x + (Math.random() - 0.5) * 2.2,
        pane.center.y + (Math.random() - 0.5) * 0.9,
        pane.center.z + (Math.random() - 0.5) * 2.2
      );
      m.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      this.scene.add(m);

      const push = m.position.clone().sub(impactPoint).normalize();
      this.glassShards.push({
        mesh: m,
        vel: new Vector3(
          push.x * (2.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3.5,
          1.4 + Math.random() * 3.8,
          push.z * (2.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3.5
        ),
        rot: new Vector3(
          (Math.random() - 0.5) * 16,
          (Math.random() - 0.5) * 16,
          (Math.random() - 0.5) * 16
        ),
        life: 1.45 + Math.random() * 0.85,
      });
    }

    if (this.glassShards.length > 90) {
      const drop = this.glassShards.splice(0, this.glassShards.length - 90);
      for (const gs of drop) this.scene.remove(gs.mesh);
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

    const nextShards: GlassShard3D[] = [];
    for (const gs of this.glassShards) {
      gs.life -= dtSec;
      if (gs.life <= 0) {
        this.scene.remove(gs.mesh);
        continue;
      }
      gs.vel.y -= 19.5 * dtSec;
      gs.mesh.position.addScaledVector(gs.vel, dtSec);
      if (gs.mesh.position.y < 0.08) {
        gs.mesh.position.y = 0.08;
        gs.vel.y *= -0.35;
        gs.vel.x *= 0.68;
        gs.vel.z *= 0.68;
        gs.rot.multiplyScalar(0.65);
      }
      gs.mesh.rotation.x += gs.rot.x * dtSec;
      gs.mesh.rotation.y += gs.rot.y * dtSec;
      gs.mesh.rotation.z += gs.rot.z * dtSec;
      nextShards.push(gs);
    }
    this.glassShards = nextShards;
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

    const headWorld = new Vector3();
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
      onHighGround: this.isOnSkyDeck(),
      gamepadConnected: this.gamepadConnected,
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

  dispose(): void {
    this.clearKeys();
    this.clearWorldEntities();
    try {
      this.composer.dispose();
      this.bloomPass.dispose();
      this.renderer.dispose();
    } catch {
      // Safe teardown on tab unload
    }
  }
}
