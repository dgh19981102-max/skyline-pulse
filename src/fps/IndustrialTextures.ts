import { CanvasTexture, LinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

/** Deterministic fast PRNG for crisp weathered concrete & metal grain */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ConcreteTextureSet {
  map: CanvasTexture;
  bumpMap: CanvasTexture;
  roughnessMap: CanvasTexture;
}

/**
 * Generates weathered brutalist architectural concrete PBR maps (Albedo + Bump + Roughness)
 * with cast panel seams, recessed tie-rod bolt holes, subtle edge AO grime, and fine noise grain.
 */
export function makeConcretePbrSet(
  baseRgb: [number, number, number],
  seed = 1337,
  repeatX = 4,
  repeatY = 2
): ConcreteTextureSet {
  const S = 512;
  const rng = mulberry32(seed);

  const albedoC = document.createElement('canvas');
  albedoC.width = S;
  albedoC.height = S;
  const aCtx = albedoC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = S;
  bumpC.height = S;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = S;
  roughC.height = S;
  const rCtx = roughC.getContext('2d')!;

  const aImg = aCtx.createImageData(S, S);
  const bImg = bCtx.createImageData(S, S);
  const rImg = rCtx.createImageData(S, S);

  // Fine mineral concrete grain + mottled weathering patches
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const idx = (y * S + x) * 4;
      const patch =
        Math.sin(x * 0.025 + seed) * Math.cos(y * 0.022) * 9 +
        Math.sin((x + y) * 0.05) * 4;
      const grain = (rng() - 0.5) * 20;
      const delta = patch + grain;

      aImg.data[idx] = Math.max(0, Math.min(255, baseRgb[0] + delta));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, baseRgb[1] + delta));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, baseRgb[2] + delta * 1.05));
      aImg.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 128 + grain * 2.8 + patch * 1.2));
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;

      const rv = Math.max(150, Math.min(248, 212 - patch * 1.6 + grain * 1.2));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle vertical grime streaks near panel seams
  for (let i = 0; i < 26; i++) {
    const gx = rng() * S;
    const gw = 10 + rng() * 34;
    const grad = aCtx.createLinearGradient(0, 0, 0, S * (0.4 + rng() * 0.6));
    grad.addColorStop(0, 'rgba(8, 10, 14, 0.22)');
    grad.addColorStop(1, 'rgba(8, 10, 14, 0.0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(gx, 0, gw, S);
  }

  // Architectural concrete panel joints & tie-rod bolt recesses
  const drawSeams = (ctx: CanvasRenderingContext2D, dark: string, light: string) => {
    ctx.strokeStyle = dark;
    ctx.lineWidth = 4;
    for (const p of [0, 256]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, S);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(S, p);
      ctx.stroke();
    }
    ctx.strokeStyle = light;
    ctx.lineWidth = 1.5;
    for (const p of [3, 259]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, S);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(S, p);
      ctx.stroke();
    }
    // Cast tie-rod holes in each quadrant
    ctx.fillStyle = dark;
    for (const bx of [44, 212, 300, 468]) {
      for (const by of [44, 212, 300, 468]) {
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  drawSeams(aCtx, 'rgba(10, 13, 18, 0.68)', 'rgba(215, 224, 236, 0.14)');
  drawSeams(bCtx, 'rgb(28, 28, 28)', 'rgb(215, 215, 215)');

  const configure = (c: HTMLCanvasElement, isColor: boolean): CanvasTexture => {
    const tex = new CanvasTexture(c);
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (isColor) tex.colorSpace = SRGBColorSpace;
    return tex;
  };

  return {
    map: configure(albedoC, true),
    bumpMap: configure(bumpC, false),
    roughnessMap: configure(roughC, false),
  };
}

/** Bold stenciled concrete sector wall graphic (e.g. "07", "R / 09", "CLOUD9 // OBSIDIAN") */
export function makeSectorStencilTexture(bigCode: string, subLine: string, accentHex = '#f59e0b'): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(bigCode.length * 91 + 7);

  ctx.fillStyle = '#3c424c';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle concrete grain
  for (let i = 0; i < 4200; i++) {
    const x = rng() * 512;
    const y = rng() * 256;
    const v = 45 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 7},0.45)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Dark horizontal expansion joint
  ctx.fillStyle = 'rgba(10, 12, 16, 0.55)';
  ctx.fillRect(0, 186, 512, 4);

  // Accent bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(36, 36, 12, 124);

  // Stenciled giant sector number
  ctx.fillStyle = 'rgba(20, 24, 30, 0.82)';
  ctx.font = '900 112px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(bigCode, 64, 142);

  // Industrial subtext & micro barcode
  ctx.fillStyle = 'rgba(22, 26, 33, 0.78)';
  ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subLine, 66, 174);

  // Crisp industrial barcode lines on right
  ctx.fillStyle = 'rgba(18, 22, 28, 0.72)';
  for (let bx = 368; bx < 476; bx += 7) {
    const w = ((bx * 13) % 4) + 1;
    ctx.fillRect(bx, 56, w, 64);
  }
  ctx.fillStyle = accentHex;
  ctx.fillRect(368, 130, 108, 6);

  // Subtle weathering scuffs over stencil
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = 'rgba(62, 68, 78, 0.38)';
    ctx.fillRect(rng() * 512, rng() * 256, 3 + rng() * 14, 2);
  }

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Crisp industrial yellow-black diagonal hazard warning stripes with subtle wear */
export function makeHazardStripeTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181c22';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#d98a12';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 24, 256);
    ctx.lineTo(i + 280, 0);
    ctx.lineTo(i + 256, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Scuff wear
  const rng = mulberry32(409);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(18,20,24,0.35)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 6, 2);
  }

  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Soft volumetric god-ray beam alpha texture (zero hard cylinder edges!) */
export function makeGodRayTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(255, 240, 214, 0.0)');
  grad.addColorStop(0.14, 'rgba(255, 240, 214, 0.65)');
  grad.addColorStop(0.55, 'rgba(186, 224, 255, 0.25)');
  grad.addColorStop(1.0, 'rgba(186, 224, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new CanvasTexture(c);
  tex.minFilter = LinearFilter;
  return tex;
}

/** Stenciled industrial weapon side-panel livery texture ("V / 09", "C9 // MK-IX", rivets) */
export function makeWeaponLiveryTexture(code: string, tag: string, accentHex: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dde3ec';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle satin polymer seam & screw bolts
  ctx.strokeStyle = 'rgba(24, 30, 40, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#2b3340';
  for (const [rx, ry] of [
    [28, 28],
    [484, 28],
    [28, 164],
    [484, 164],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Accent stripe
  ctx.fillStyle = accentHex;
  ctx.fillRect(28, 52, 12, 88);

  // Bold stenciled weapon model code
  ctx.fillStyle = '#141922';
  ctx.font = '900 56px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(code, 56, 106);

  ctx.fillStyle = '#334155';
  ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(tag, 58, 138);

  // Industrial barcode on right
  ctx.fillStyle = '#1e2530';
  for (let bx = 350; bx < 462; bx += 7) {
    ctx.fillRect(bx, 58, ((bx * 7) % 4) + 1, 56);
  }
  ctx.fillStyle = accentHex;
  ctx.fillRect(350, 124, 112, 8);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  return tex;
}

/**
 * Live Diegetic OLED Digital Ammo Counter Display mounted directly on the rear
 * of the 3D weapon receiver (visible during both hip-fire AND ADS!).
 */
export class DiegeticAmmoScreen {
  readonly canvas: HTMLCanvasElement;
  readonly texture: CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private lastKey = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 128;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.update(30, 30, 'MK-IX', 'AUTO', false, false);
  }

  update(
    ammo: number,
    maxAmmo: number,
    code: string,
    fireMode: string,
    reloading: boolean,
    overclocked: boolean
  ): void {
    const key = `${ammo}_${maxAmmo}_${code}_${reloading}_${overclocked}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, 256, 128);

    const ratio = maxAmmo > 0 ? ammo / maxAmmo : 0;
    const accent = overclocked
      ? '#fbbf24'
      : reloading
        ? '#f97316'
        : ratio <= 0.25
          ? '#ff3b5c'
          : '#38d6ff';

    // Crisp recessed screen bezel
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, 246, 118);

    // Big bold digital ammo digits on left
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 70px "Segoe UI", system-ui, monospace';
    ctx.textAlign = 'left';
    const numStr = overclocked ? '∞' : reloading ? '--' : String(ammo).padStart(2, '0');
    ctx.fillText(numStr, 18, 78);

    // Vertical divider
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.fillRect(132, 18, 2, 66);

    // Weapon designation & fire mode on right
    ctx.fillStyle = accent;
    ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(code, 144, 46);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '800 17px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(overclocked ? 'OVERCLK' : reloading ? 'RELOAD' : fireMode, 144, 72);

    // Segmented LED ammo bar along bottom
    const segs = 12;
    const filled = overclocked ? segs : Math.ceil(ratio * segs);
    const barW = 16;
    const gap = 3;
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i < filled ? accent : 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(16 + i * (barW + gap), 94, barW, 18);
    }

    this.texture.needsUpdate = true;
  }
}
