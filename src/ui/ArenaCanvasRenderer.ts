import type { GameEngine } from '../engine/GameEngine';
import type { TargetEntity } from '../types';

export class ArenaCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private pointerX = 0.5;
  private pointerY = 0.5;
  private pointerActive = false;
  private clickPulse = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to acquire 2D canvas context');
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  getAspectRatio(): number {
    return this.width / Math.max(1, this.height);
  }

  setPointer(nx: number, ny: number, active: boolean): void {
    this.pointerX = nx;
    this.pointerY = ny;
    this.pointerActive = active;
  }

  triggerClickPulse(): void {
    this.clickPulse = 1;
  }

  render(engine: GameEngine, nowMs: number): void {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    this.clickPulse = Math.max(0, this.clickPulse - 0.08);

    ctx.save();

    // Screen shake transform
    if (engine.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * engine.screenShake;
      const sy = (Math.random() - 0.5) * engine.screenShake;
      ctx.translate(sx, sy);
    }

    // 1. Cyber Esports Arena background
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.42, H * 0.08, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    const isClutch = engine.state === 'playing' && engine.getPhase() === 'CLUTCH';
    const isOverdrive = engine.state === 'playing' && engine.getMultiplier() >= 2;
    bg.addColorStop(0, isClutch ? '#161128' : isOverdrive ? '#08203e' : '#08172e');
    bg.addColorStop(1, '#030712');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle moving perspective grid
    const gridSpacing = 54;
    const drift = (nowMs * (isOverdrive ? 0.045 : 0.018)) % gridSpacing;
    ctx.strokeStyle = isClutch
      ? 'rgba(251, 191, 36, 0.07)'
      : isOverdrive
        ? 'rgba(0, 174, 255, 0.11)'
        : 'rgba(0, 174, 255, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = drift; x < W; x += gridSpacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = drift; y < H; y += gridSpacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    // Arena boundary reticle frame
    const padX = W * 0.06;
    const padY = H * 0.12;
    ctx.strokeStyle = isClutch
      ? 'rgba(251, 191, 36, 0.25)'
      : 'rgba(56, 214, 255, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX, padY, W - padX * 2, H - padY * 1.6);

    // Corner brackets
    const bLen = 22;
    ctx.strokeStyle = isClutch ? '#fbbf24' : '#00aeff';
    ctx.lineWidth = 2.5;
    this.drawBrackets(ctx, padX, padY, W - padX * 2, H - padY * 1.6, bLen);

    // 2. Sync Duo electrical tethers between paired targets
    this.drawSyncTethers(ctx, engine.targets, W, H, nowMs);

    // 3. Draw all active targets
    for (const t of engine.targets) {
      this.drawTarget(ctx, t, engine.elapsedMs, W, H, nowMs);
    }

    // 4. Draw explosion particles
    for (const p of engine.particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * W, p.y * H, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Floating combat score feedback
    for (const fb of engine.feedbacks) {
      const age = (engine.elapsedMs - fb.createdAt) / fb.duration;
      const alpha = Math.max(0, 1 - Math.pow(age, 1.8));
      const px = fb.x * W;
      const py = fb.y * H - age * 46;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = fb.isCrit ? '900 28px "Segoe UI", system-ui, sans-serif' : '800 21px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = fb.color;
      ctx.shadowColor = fb.color;
      ctx.shadowBlur = fb.isCrit ? 14 : 6;
      ctx.fillText(fb.label, px, py);
      if (fb.sublabel) {
        ctx.shadowBlur = 0;
        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(fb.sublabel, px, py + 17);
      }
      ctx.restore();
    }

    // 6. Countdown centerpiece (3 - 2 - 1)
    if (engine.state === 'countdown') {
      const beat = Math.max(1, Math.ceil(engine.countdownMs / 800));
      const frac = (engine.countdownMs % 800) / 800;
      const scale = 0.85 + frac * 0.45;
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(scale, scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 124px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#38d6ff';
      ctx.shadowColor = '#00aeff';
      ctx.shadowBlur = 32;
      ctx.fillText(String(beat), 0, 0);
      ctx.shadowBlur = 0;
      ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('LOCK ON TARGETS — AVOID RED FIREWALLS', 0, 82);
      ctx.restore();
    }

    // 7. Edge overdrive / danger screen flash
    if (engine.overdriveFlash > 0.02) {
      ctx.strokeStyle = `rgba(56, 214, 255, ${engine.overdriveFlash * 0.55})`;
      ctx.lineWidth = 18;
      ctx.strokeRect(0, 0, W, H);
    }
    if (engine.dangerFlash > 0.02) {
      ctx.fillStyle = `rgba(255, 59, 92, ${engine.dangerFlash * 0.22})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 8. Custom tactical crosshair (player or attract bot)
    if (engine.state === 'playing') {
      if (engine.isAttractMode) {
        const bot = engine.getBotCursor();
        this.drawCrosshair(ctx, bot.x * W, bot.y * H, '#fbbf24', true);
      } else if (this.pointerActive) {
        this.drawCrosshair(ctx, this.pointerX * W, this.pointerY * H, isClutch ? '#fbbf24' : '#38d6ff', false);
      }
    }

    ctx.restore();
  }

  private drawBrackets(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    len: number
  ): void {
    ctx.beginPath();
    // TL
    ctx.moveTo(x, y + len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + len, y);
    // TR
    ctx.moveTo(x + w - len, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + len);
    // BR
    ctx.moveTo(x + w, y + h - len);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w - len, y + h);
    // BL
    ctx.moveTo(x + len, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + h - len);
    ctx.stroke();
  }

  private drawSyncTethers(
    ctx: CanvasRenderingContext2D,
    targets: TargetEntity[],
    W: number,
    H: number,
    nowMs: number
  ): void {
    const groups = new Map<string, TargetEntity[]>();
    for (const t of targets) {
      if (t.kind === 'sync' && t.pairId) {
        const arr = groups.get(t.pairId) ?? [];
        arr.push(t);
        groups.set(t.pairId, arr);
      }
    }
    for (const pair of groups.values()) {
      if (pair.length === 2) {
        const [a, b] = pair;
        ctx.save();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.lineDashOffset = -(nowMs * 0.04);
        ctx.beginPath();
        ctx.moveTo(a.x * W, a.y * H);
        ctx.lineTo(b.x * W, b.y * H);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawTarget(
    ctx: CanvasRenderingContext2D,
    t: TargetEntity,
    elapsedMs: number,
    W: number,
    H: number,
    nowMs: number
  ): void {
    const cx = t.x * W;
    const cy = t.y * H;
    const r = t.radius * H;
    const progress = Math.max(0, Math.min(1, (elapsedMs - t.spawnedAt) / t.ttl));
    const remain = 1 - progress;
    const popIn = Math.min(1, (elapsedMs - t.spawnedAt) / 110);
    const drawR = r * (0.4 + 0.6 * popIn);

    ctx.save();
    ctx.translate(cx, cy);

    if (t.kind === 'decoy') {
      // Red diamond firewall hazard — unmistakable DO NOT CLICK
      const rot = Math.sin(nowMs * 0.008 + t.wobblePhase) * 0.14;
      ctx.rotate(Math.PI / 4 + rot);
      const s = drawR * 1.45;
      ctx.fillStyle = 'rgba(255, 59, 92, 0.22)';
      ctx.strokeStyle = '#ff3b5c';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ff3b5c';
      ctx.shadowBlur = 16;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.rotate(-(Math.PI / 4 + rot));
      // Bold X icon
      const xr = drawR * 0.42;
      ctx.strokeStyle = '#ffe4e6';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-xr, -xr);
      ctx.lineTo(xr, xr);
      ctx.moveTo(xr, -xr);
      ctx.lineTo(-xr, xr);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (t.kind === 'core') {
      // Golden Skyline Core (3-hit boss orb in Clutch Finale)
      const spin = nowMs * 0.0025;
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 24;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = spin + (i * Math.PI) / 3;
        const px = Math.cos(a) * drawR * 1.12;
        const py = Math.sin(a) * drawR * 1.12;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // HP segments around core
      for (let seg = 0; seg < t.maxHp; seg++) {
        const startA = -Math.PI / 2 + (seg * Math.PI * 2) / t.maxHp + 0.14;
        const endA = -Math.PI / 2 + ((seg + 1) * Math.PI * 2) / t.maxHp - 0.14;
        ctx.beginPath();
        ctx.arc(0, 0, drawR * 1.35, startA, endA);
        ctx.strokeStyle = seg < t.hp ? '#fbbf24' : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      // Inner crit bullseye
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, drawR * 0.36, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#050914';
      ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`x${t.hp}`, 0, 1);
      ctx.restore();
      return;
    }

    // Standard Pulse / Moving Drone / Sync Duo
    const mainColor =
      t.kind === 'sync' ? '#22d3ee' : t.kind === 'drone' ? '#38bdf8' : '#00aeff';
    const glowColor = t.kind === 'sync' ? '#67e8f9' : '#38d6ff';

    // Outer shrinking timer ring
    ctx.beginPath();
    ctx.arc(0, 0, drawR * (1 + remain * 0.42), 0, Math.PI * 2);
    ctx.strokeStyle = `${mainColor}55`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Main circular glow body
    const grad = ctx.createRadialGradient(0, 0, drawR * 0.1, 0, 0, drawR);
    grad.addColorStop(0, '#e0f7ff');
    grad.addColorStop(0.38, `${mainColor}cc`);
    grad.addColorStop(1, `${mainColor}18`);

    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, drawR, 0, Math.PI * 2);
    ctx.fill();

    // Remaining lifetime arc
    ctx.beginPath();
    ctx.arc(0, 0, drawR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remain);
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Drone orbiting wings
    if (t.kind === 'drone') {
      const spin = nowMs * 0.005 + t.wobblePhase;
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = spin + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, drawR * 1.16, a, a + 0.55);
        ctx.stroke();
      }
    }

    // Inner critical bullseye ring
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, drawR * 0.42, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, drawR * 0.16, 0, Math.PI * 2);
    ctx.fill();

    if (t.kind === 'sync') {
      ctx.fillStyle = '#ecfeff';
      ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SYNC', 0, drawR + 14);
    }

    ctx.restore();
  }

  private drawCrosshair(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    isBot: boolean
  ): void {
    const gap = 7 + this.clickPulse * 8;
    const arm = 10;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;

    ctx.beginPath();
    ctx.moveTo(x - gap - arm, y);
    ctx.lineTo(x - gap, y);
    ctx.moveTo(x + gap, y);
    ctx.lineTo(x + gap + arm, y);
    ctx.moveTo(x, y - gap - arm);
    ctx.lineTo(x, y - gap);
    ctx.moveTo(x, y + gap);
    ctx.lineTo(x, y + gap + arm);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 2.3, 0, Math.PI * 2);
    ctx.fill();

    if (isBot) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('AI DEMO', x + 16, y - 12);
    }
    ctx.restore();
  }
}
