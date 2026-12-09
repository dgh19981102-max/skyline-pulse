import * as THREE from 'three';
import type { WeaponId } from '../types';

/**
 * Procedural 3D First-Person Weapon Viewmodels attached directly to the FPS camera
 * with smooth recoil kick, weapon sway, walk bob, ADS centering, reload tilt, and 3D muzzle flash.
 */
export class WeaponViewModel {
  readonly root = new THREE.Group();
  private models: Record<WeaponId, THREE.Group>;
  private activeId: WeaponId = 'vortex';

  private muzzleFlash: THREE.Mesh;
  private muzzleLight: THREE.PointLight;
  private flashTimer = 0;

  private recoilZ = 0;
  private recoilPitch = 0;
  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;
  private adsBlend = 0;

  constructor(camera: THREE.PerspectiveCamera) {
    this.models = {
      vortex: this.buildVortexRifle(),
      operator: this.buildOperatorSniper(),
      pulse12: this.buildPulseShotgun(),
    };

    for (const id of ['vortex', 'operator', 'pulse12'] as WeaponId[]) {
      this.models[id].visible = id === this.activeId;
      this.root.add(this.models[id]);
    }

    // Muzzle flash star + dynamic point light
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.95,
    });
    this.muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), flashMat);
    this.muzzleFlash.position.set(0, 0.03, -0.78);
    this.muzzleFlash.visible = false;
    this.root.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(0x38d6ff, 0, 8);
    this.muzzleLight.position.set(0, 0.05, -0.8);
    this.root.add(this.muzzleLight);

    this.root.position.set(0.28, -0.24, -0.48);
    camera.add(this.root);
  }

  private buildVortexRifle(): THREE.Group {
    const g = new THREE.Group();
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x162032, metalness: 0.72, roughness: 0.28 });
    const silverMetal = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.25 });
    const neon = new THREE.MeshBasicMaterial({ color: 0x38d6ff });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.12, 0.56), darkMetal);
    g.add(body);

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.045, 0.42), silverMetal);
    shroud.position.set(0, 0.055, -0.04);
    g.add(shroud);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.34, 12), silverMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -0.44);
    g.add(barrel);

    // Side electric-blue energy rails
    for (const sx of [-0.052, 0.052]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.44), neon);
      rail.position.set(sx, 0.02, -0.06);
      g.add(rail);
    }

    // Holo optic frame
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.09), darkMetal);
    optic.position.set(0, 0.1, 0.04);
    g.add(optic);

    const opticDot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.005), neon);
    opticDot.position.set(0, 0.105, 0.01);
    g.add(opticDot);

    // Angled magazine
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.09), darkMetal);
    mag.position.set(0, -0.12, -0.05);
    mag.rotation.x = 0.24;
    g.add(mag);

    return g;
  }

  private buildOperatorSniper(): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.78, roughness: 0.24 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.22 });
    const goldNeon = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.68), bodyMat);
    g.add(chassis);

    // Long split railgun barrels
    for (const sy of [-0.018, 0.032]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.62), trimMat);
      rail.position.set(0, sy, -0.58);
      g.add(rail);
    }

    // Glowing gold core between rails
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.56), goldNeon);
    core.position.set(0, 0.007, -0.56);
    g.add(core);

    // High-power scope
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.028, 0.34, 14), bodyMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.11, -0.02);
    g.add(scope);

    return g;
  }

  private buildPulseShotgun(): THREE.Group {
    const g = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.3 });
    const cyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.48), dark);
    g.add(receiver);

    // Twin wide barrels
    for (const sx of [-0.03, 0.03]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.46, 12), dark);
      b.rotation.x = Math.PI / 2;
      b.position.set(sx, 0.02, -0.34);
      g.add(b);
    }

    // Glowing pump grip
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.055, 0.22), cyan);
    pump.position.set(0, -0.045, -0.26);
    g.add(pump);

    return g;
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
    (this.muzzleFlash.material as THREE.MeshBasicMaterial).color.setHex(flashColor);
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
    reloadProgress: number | null // 0..1 when reloading
  ): void {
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

    // Reload dip animation
    const reloadDip = reloadProgress !== null ? Math.sin(reloadProgress * Math.PI) : 0;

    // Base hip vs ADS positions
    const baseX = 0.27 * (1 - this.adsBlend);
    const baseY = -0.23 * (1 - this.adsBlend) + -0.155 * this.adsBlend;
    const baseZ = -0.47 * (1 - this.adsBlend) + -0.34 * this.adsBlend;

    this.root.position.set(
      baseX + this.swayX + bobX,
      baseY + this.swayY - bobY - reloadDip * 0.19,
      baseZ + this.recoilZ
    );

    this.root.rotation.set(
      this.recoilPitch - reloadDip * 0.55,
      this.swayX * 1.4,
      (isSliding ? -0.22 : 0) + reloadDip * 0.42
    );
  }
}
