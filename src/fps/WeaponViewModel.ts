import { BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PerspectiveCamera, PointLight } from 'three';
import type { WeaponId } from '../types';
import { DiegeticAmmoScreen, makeWeaponLiveryTexture } from './IndustrialTextures';
import { cloneGlbModel, onModelsReady } from './ModelLibrary';

/**
 * Procedural 3D First-Person Weapon Viewmodels attached directly to the FPS camera
 * with smooth recoil kick, weapon sway, walk bob, ADS centering, reload tilt, and 3D muzzle flash.
 */
export class WeaponViewModel {
  readonly root = new Group();
  private models: Record<WeaponId, Group>;
  private ammoBars: Record<WeaponId, Mesh>;
  private activeId: WeaponId = 'vortex';

  /** 枪身后置实时 OLED 弹药数显屏（腰射与开镜均清晰可读） */
  private ammoScreen = new DiegeticAmmoScreen();
  private ammoScreenMat = new MeshBasicMaterial({
    map: this.ammoScreen.texture,
    side: DoubleSide,
  });

  private muzzleFlash: Mesh;
  private muzzleLight: PointLight;
  private flashTimer = 0;

  private recoilZ = 0;
  private recoilPitch = 0;
  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;
  private adsBlend = 0;
  private inspectTimer = 0;

  constructor(camera: PerspectiveCamera) {
    const v = this.buildVortexRifle();
    const o = this.buildOperatorSniper();
    const p = this.buildPulseShotgun();
    this.models = { vortex: v.group, operator: o.group, pulse12: p.group };
    this.ammoBars = { vortex: v.ammoBar, operator: o.ammoBar, pulse12: p.ammoBar };

    for (const id of ['vortex', 'operator', 'pulse12'] as WeaponId[]) {
      this.models[id].visible = id === this.activeId;
      this.root.add(this.models[id]);
    }

    // Muzzle flash star + dynamic point light
    const flashMat = new MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.95,
    });
    this.muzzleFlash = new Mesh(new OctahedronGeometry(0.085, 0), flashMat);
    this.muzzleFlash.position.set(0, 0.03, -0.78);
    this.muzzleFlash.visible = false;
    this.root.add(this.muzzleFlash);

    this.muzzleLight = new PointLight(0x38d6ff, 0, 8);
    this.muzzleLight.position.set(0, 0.05, -0.8);
    this.root.add(this.muzzleLight);

    this.root.position.set(0.28, -0.24, -0.48);
    camera.add(this.root);

    // Hot-swap to high-detail Blender hard-surface GLB weapon models once preloaded!
    onModelsReady(() => this.upgradeToGlbWeapons());
  }

  private upgradeToGlbWeapons(): void {
    const liverySpec: Record<WeaponId, [string, string, string]> = {
      vortex: ['MK-IX', 'VORTEX AUTO // C9', '#38d6ff'],
      operator: ['V / 09', 'EM RAIL SNIPER', '#f59e0b'],
      pulse12: ['P / 12', 'BREACHER 12G', '#f59e0b'],
    };

    for (const id of ['vortex', 'operator', 'pulse12'] as WeaponId[]) {
      const glb = cloneGlbModel(id, true);
      if (!glb) continue;
      let ammoBar: Mesh | null = null;
      const [code, tag, accent] = liverySpec[id];
      const decalMat = new MeshStandardMaterial({
        map: makeWeaponLiveryTexture(code, tag, accent),
        roughness: 0.34,
        metalness: 0.25,
        side: DoubleSide,
      });

      glb.traverse((obj) => {
        if (obj instanceof Mesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          if (obj.name === 'AmmoRail') {
            ammoBar = obj;
          } else if (obj.name === 'AmmoScreen') {
            obj.material = this.ammoScreenMat;
          } else if (obj.name === 'DecalLeft' || obj.name === 'DecalRight') {
            obj.material = decalMat;
          }
        }
      });
      glb.visible = id === this.activeId;
      this.root.remove(this.models[id]);
      this.models[id] = glb;
      if (ammoBar) this.ammoBars[id] = ammoBar;
      this.root.add(glb);
    }
  }

  private buildVortexRifle(): { group: Group; ammoBar: Mesh } {
    const g = new Group();
    const darkMetal = new MeshStandardMaterial({ color: 0x162032, metalness: 0.72, roughness: 0.28 });
    const silverMetal = new MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.25 });
    const neon = new MeshBasicMaterial({ color: 0x38d6ff });
    const ammoMat = new MeshBasicMaterial({ color: 0x38d6ff });

    const body = new Mesh(new BoxGeometry(0.095, 0.12, 0.56), darkMetal);
    g.add(body);

    const shroud = new Mesh(new BoxGeometry(0.105, 0.045, 0.42), silverMetal);
    shroud.position.set(0, 0.055, -0.04);
    g.add(shroud);

    const barrel = new Mesh(new CylinderGeometry(0.018, 0.02, 0.34, 12), silverMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -0.44);
    g.add(barrel);

    // Left visible side rail is the live diegetic ammo indicator bar!
    const ammoBar = new Mesh(new BoxGeometry(0.01, 0.022, 0.44), ammoMat);
    ammoBar.position.set(-0.053, 0.022, -0.06);
    g.add(ammoBar);
    const rightRail = new Mesh(new BoxGeometry(0.008, 0.016, 0.44), neon);
    rightRail.position.set(0.052, 0.02, -0.06);
    g.add(rightRail);

    const optic = new Mesh(new BoxGeometry(0.06, 0.055, 0.09), darkMetal);
    optic.position.set(0, 0.1, 0.04);
    g.add(optic);

    const opticDot = new Mesh(new BoxGeometry(0.014, 0.014, 0.005), neon);
    opticDot.position.set(0, 0.105, 0.01);
    g.add(opticDot);

    const mag = new Mesh(new BoxGeometry(0.055, 0.18, 0.09), darkMetal);
    mag.position.set(0, -0.12, -0.05);
    mag.rotation.x = 0.24;
    g.add(mag);

    return { group: g, ammoBar };
  }

  private buildOperatorSniper(): { group: Group; ammoBar: Mesh } {
    const g = new Group();
    const bodyMat = new MeshStandardMaterial({ color: 0x0f172a, metalness: 0.78, roughness: 0.24 });
    const trimMat = new MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.22 });
    const goldNeon = new MeshBasicMaterial({ color: 0xfbbf24 });

    const chassis = new Mesh(new BoxGeometry(0.09, 0.12, 0.68), bodyMat);
    g.add(chassis);

    for (const sy of [-0.018, 0.032]) {
      const rail = new Mesh(new BoxGeometry(0.036, 0.022, 0.62), trimMat);
      rail.position.set(0, sy, -0.58);
      g.add(rail);
    }

    const ammoBar = new Mesh(new BoxGeometry(0.02, 0.018, 0.56), goldNeon);
    ammoBar.position.set(0, 0.007, -0.56);
    g.add(ammoBar);

    const scope = new Mesh(new CylinderGeometry(0.034, 0.028, 0.34, 14), bodyMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.11, -0.02);
    g.add(scope);

    return { group: g, ammoBar };
  }

  private buildPulseShotgun(): { group: Group; ammoBar: Mesh } {
    const g = new Group();
    const dark = new MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.3 });
    const cyan = new MeshBasicMaterial({ color: 0x22d3ee });

    const receiver = new Mesh(new BoxGeometry(0.12, 0.13, 0.48), dark);
    g.add(receiver);

    for (const sx of [-0.03, 0.03]) {
      const b = new Mesh(new CylinderGeometry(0.024, 0.026, 0.46, 12), dark);
      b.rotation.x = Math.PI / 2;
      b.position.set(sx, 0.02, -0.34);
      g.add(b);
    }

    const ammoBar = new Mesh(new BoxGeometry(0.128, 0.055, 0.22), cyan);
    ammoBar.position.set(0, -0.045, -0.26);
    g.add(ammoBar);

    return { group: g, ammoBar };
  }

  triggerInspect(): void {
    this.inspectTimer = 1.25;
  }

  setWeapon(id: WeaponId): void {
    this.activeId = id;
    for (const key of ['vortex', 'operator', 'pulse12'] as WeaponId[]) {
      this.models[key].visible = key === id;
    }
    this.recoilZ = 0.09;
    this.recoilPitch = -0.14;
  }

  triggerFire(kick: number, flashColor: number): void {
    this.recoilZ = Math.min(0.18, this.recoilZ + kick * 2.2);
    this.recoilPitch = Math.min(0.32, this.recoilPitch + kick * 2.4);
    this.flashTimer = 0.055;
    (this.muzzleFlash.material as MeshBasicMaterial).color.setHex(flashColor);
    this.muzzleLight.color.setHex(flashColor);
    this.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.muzzleFlash.scale.setScalar(0.85 + Math.random() * 0.5);
  }

  addMouseSway(dx: number, dy: number): void {
    this.swayX = Math.max(-0.045, Math.min(0.045, this.swayX - dx * 0.00018));
    this.swayY = Math.max(-0.035, Math.min(0.035, this.swayY + dy * 0.00018));
  }

  update(
    dtSec: number,
    moveSpeed: number,
    isGrounded: boolean,
    isSliding: boolean,
    adsActive: boolean,
    reloadProgress: number | null,
    ammoRatio = 1,
    overclocked = false,
    ammo = 30,
    maxAmmo = 30,
    reloading = false
  ): void {
    // 实时刷新枪身后置 OLED 数字弹药屏
    const screenMeta: Record<WeaponId, [string, string]> = {
      vortex: ['MK-IX', 'AUTO'],
      operator: ['V / 09', 'RAIL'],
      pulse12: ['P / 12', '12G'],
    };
    const [wCode, wMode] = screenMeta[this.activeId];
    this.ammoScreen.update(ammo, maxAmmo, wCode, wMode, reloading, overclocked);

    // Live diegetic ammo energy bar color & scale on weapon side rail!
    const bar = this.ammoBars[this.activeId];
    if (bar) {
      const ratio = overclocked ? 1 : Math.max(0.06, Math.min(1, ammoRatio));
      bar.scale.z = ratio;
      const targetHex = overclocked
        ? 0xfbbf24
        : ammoRatio <= 0.25
          ? 0xff3b5c
          : ammoRatio <= 0.5
            ? 0xf59e0b
            : this.activeId === 'operator'
              ? 0xfbbf24
              : 0x38d6ff;
      const mat = bar.material as MeshBasicMaterial | MeshStandardMaterial;
      mat.color.setHex(targetHex);
      if ('emissive' in mat && mat.emissive) {
        mat.emissive.setHex(targetHex);
      }
    }

    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dtSec);
      if (adsActive || reloadProgress !== null) this.inspectTimer = 0;
    }
    // Muzzle flash timer
    if (this.flashTimer > 0) {
      this.flashTimer -= dtSec;
      this.muzzleFlash.visible = true;
      this.muzzleLight.intensity = 9;
    } else {
      this.muzzleFlash.visible = false;
      this.muzzleLight.intensity = 0;
    }

    // Hide viewmodel when fully zoomed in Sniper Scope
    const hideForScope = this.activeId === 'operator' && adsActive && this.adsBlend > 0.72;
    this.root.visible = !hideForScope;

    // Smooth ADS blend
    const targetAds = adsActive && reloadProgress === null ? 1 : 0;
    this.adsBlend += (targetAds - this.adsBlend) * Math.min(1, dtSec * 14);

    // Decay recoil & sway
    this.recoilZ += (0 - this.recoilZ) * Math.min(1, dtSec * 16);
    this.recoilPitch += (0 - this.recoilPitch) * Math.min(1, dtSec * 14);
    this.swayX += (0 - this.swayX) * Math.min(1, dtSec * 10);
    this.swayY += (0 - this.swayY) * Math.min(1, dtSec * 10);

    // Walk bob
    if (isGrounded && moveSpeed > 1.2) {
      this.bobPhase += dtSec * (isSliding ? 2 : 10.5);
    } else {
      this.bobPhase += dtSec * 1.8;
    }
    const bobAmt = (isGrounded && moveSpeed > 1.2 ? 0.011 : 0.0025) * (1 - this.adsBlend * 0.8);
    const bobX = Math.cos(this.bobPhase) * bobAmt;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmt;

    // Reload dip + F-key VALORANT-style weapon inspect flourish
    const reloadDip = reloadProgress !== null ? Math.sin(reloadProgress * Math.PI) : 0;
    const inspPhase = this.inspectTimer > 0 ? Math.sin((this.inspectTimer / 1.25) * Math.PI) : 0;

    // Base hip vs ADS positions (elevated cleanly above HUD weapon pills so OLED ammo screen is always 100% unobstructed!)
    const baseX = 0.225 * (1 - this.adsBlend) - inspPhase * 0.14;
    const baseY = -0.192 * (1 - this.adsBlend) + -0.135 * this.adsBlend + inspPhase * 0.06;
    const baseZ = -0.535 * (1 - this.adsBlend) + -0.34 * this.adsBlend;

    this.root.position.set(
      baseX + this.swayX + bobX,
      baseY + this.swayY - bobY - reloadDip * 0.19,
      baseZ + this.recoilZ
    );

    this.root.rotation.set(
      this.recoilPitch - reloadDip * 0.55 + inspPhase * 0.24,
      this.swayX * 1.4 + inspPhase * 0.72,
      (isSliding ? -0.22 : 0) + reloadDip * 0.42 - inspPhase * 0.48
    );
  }
}
