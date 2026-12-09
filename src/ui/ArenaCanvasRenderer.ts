import { ARENA_H, ARENA_W, type GameEngine } from '../engine/GameEngine';
import { getStyleColor } from '../engine/ScoringSystem';
import type { EnemyEntity } from '../types';

export class ArenaCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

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

    // Uniform scale keeping entire 1280x720 arena visible & centered
    this.scale = Math.min(w / ARENA_W, h / ARENA_H);
    this.offsetX = (w - ARENA_W * this.scale) * 0.5;
    this.offsetY = (h - ARENA_H * this.scale) * 0.5;
  }

  clientToArena(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    return {
      x: Math.max(0, Math.min(ARENA_W, (lx - this.offsetX) / this.scale)),
      y: Math.max(0, Math.min(ARENA_H, (ly - this.offsetY) / this.scale)),
    };
  }

  render(engine: GameEngine, nowMs: number): void {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    ctx.save();

    // Full canvas outer backdrop
    ctx.fillStyle = '#020611';
    ctx.fillRect(0, 0, W, H);

    // Apply screen shake + arena transform
    let sx = 0;
    let sy = 0;
    if (engine.screenShake > 0.2) {
      sx = (Math.random() - 0.5) * engine.screenShake;
      sy = (Math.random() - 0.5) * engine.screenShake;
    }
    ctx.translate(this.offsetX + sx, this.offsetY + sy);
    ctx.scale(this.scale, this.scale);

    // Clip to logical 1280x720 arena
    ctx.beginPath();
    ctx.rect(0, 0, ARENA_W, ARENA_H);
    ctx.clip();

    const boss = engine.getActiveBoss();
    const isOverdrive = engine.player.overdriveActiveMs > 0;

    // 1. Arena Floor Gradient & Neon Hex Grid
    const bg = ctx.createRadialGradient(
      engine.player.x,
      engine.player.y,
      40,
      ARENA_W * 0.5,
      ARENA_H * 0.5,
      860
    );
    bg.addColorStop(0, isOverdrive ? '#0d2b54' : boss ? '#1d0d26' : '#091d3a');
    bg.addColorStop(1, '#040915');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Kinetic grid
    const grid = 64;
    const drift = (nowMs * (isOverdrive ? 0.06 : 0.02)) % grid;
    ctx.strokeStyle = boss
      ? 'rgba(255, 59, 92, 0.09)'
      : isOverdrive
        ? 'rgba(56, 214, 255, 0.14)'
        : 'rgba(0, 174, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = drift; x < ARENA_W; x += grid) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_H);
    }
    for (let y = drift; y < ARENA_H; y += grid) {
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA_W, y);
    }
    ctx.stroke();

    // Arena glowing border frame
    ctx.strokeStyle = boss ? 'rgba(255, 59, 92, 0.45)' : 'rgba(56, 214, 255, 0.3)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, ARENA_W - 20, ARENA_H - 20);

    // 2. Shockwave rings
    for (const r of engine.rings) {
      const t = Math.min(1, (engine.elapsedMs - r.createdAt) / r.duration);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, 18 + r.maxRadius * (1 - Math.pow(1 - t, 2.2)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Sniper laser sightlines (readability telegraph for PARRY!)
    for (const e of engine.enemies) {
      if (e.kind === 'sniper' && e.isAiming) {
        const urgent = e.aimTimerMs <= 340;
        const flicker = urgent && Math.floor(nowMs / 40) % 2 === 0;
        ctx.save();
        ctx.strokeStyle = flicker ? '#ffffff' : urgent ? '#fde047' : 'rgba(255, 46, 99, 0.65)';
        ctx.lineWidth = urgent ? 3.5 : 1.8;
        if (!urgent) ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.aimAngle) * 1500, e.y + Math.sin(e.aimAngle) * 1500);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Player afterimage trails
    for (const tr of engine.player.trail) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, tr.alpha * 0.55);
      ctx.fillStyle = tr.color;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Enemies
    for (const e of engine.enemies) {
      this.drawEnemy(ctx, e, nowMs);
    }

    // 6. Projectiles (enemy orange-red orbs vs player parried piercing cyan/gold rail bolts!)
    for (const pr of engine.projectiles) {
      ctx.save();
      if (pr.friendly && pr.parried) {
        // High-speed electric tail
        const spd = Math.max(1, Math.hypot(pr.vx, pr.vy));
        const tx = pr.x - (pr.vx / spd) * 76;
        const ty = pr.y - (pr.vy / spd) * 76;
        const grad = ctx.createLinearGradient(tx, ty, pr.x, pr.y);
        grad.addColorStop(0, 'rgba(56, 214, 255, 0)');
        grad.addColorStop(1, pr.color);
        ctx.strokeStyle = grad;
        ctx.lineWidth = pr.radius * 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(pr.x, pr.y);
        ctx.stroke();
      }

      ctx.shadowColor = pr.color;
      ctx.shadowBlur = pr.friendly ? 22 : 14;
      ctx.fillStyle = pr.friendly ? '#ffffff' : pr.color;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
      ctx.fill();

      // White inner hot core on enemy orb so parry timing is super clear
      ctx.shadowBlur = 0;
      ctx.fillStyle = pr.friendly ? pr.color : '#fff1f2';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Player Cyber Blade Avatar
    if (engine.state !== 'lobby') {
      this.drawPlayer(ctx, engine, nowMs);
    }

    // 8. Crescent Slash & Parry Arc FX
    for (const sl of engine.slashes) {
      const t = Math.min(1, (engine.elapsedMs - sl.createdAt) / sl.duration);
      const alpha = Math.max(0, 1 - Math.pow(t, 1.5));
      ctx.save();
      ctx.translate(sl.x, sl.y);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sl.color;
      ctx.shadowColor = sl.color;
      ctx.shadowBlur = sl.isParryBurst ? 28 : 18;
      ctx.lineWidth = (sl.isParryBurst ? 22 : 14) * (1 - t * 0.55);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, sl.radius * (0.85 + t * 0.22), sl.angle - 1.15, sl.angle + 1.15);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, sl.radius * (0.88 + t * 0.2), sl.angle - 1.0, sl.angle + 1.0);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Particles
    for (const pt of engine.particles) {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.35 + 0.65 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 10. Floating Combat Callouts
    for (const co of engine.callouts) {
      const t = Math.min(1, (engine.elapsedMs - co.createdAt) / co.duration);
      const alpha = Math.max(0, 1 - Math.pow(t, 1.8));
      const py = co.y - t * 44;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = `900 ${Math.round(22 * co.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = co.color;
      ctx.shadowColor = co.color;
      ctx.shadowBlur = 12;
      ctx.fillText(co.label, co.x, py);
      if (co.sublabel) {
        ctx.shadowBlur = 0;
        ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(co.sublabel, co.x, py + 17);
      }
      ctx.restore();
    }

    // 11. In-Arena HUD Overlays (Boss HP bar, DMC Style Badge, Banner Alert, Bottom Ability Bar)
    if (engine.state === 'playing') {
      this.drawInArenaHud(ctx, engine, nowMs);
    }

    // 12. Countdown (3 - 2 - 1)
    if (engine.state === 'countdown') {
      const beat = Math.max(1, Math.ceil(engine.countdownMs / 700));
      const frac = (engine.countdownMs % 700) / 700;
      ctx.save();
      ctx.translate(ARENA_W / 2, ARENA_H / 2);
      const sc = 0.85 + frac * 0.4;
      ctx.scale(sc, sc);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 124px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#38d6ff';
      ctx.shadowColor = '#00aeff';
      ctx.shadowBlur = 34;
      ctx.fillText(String(beat), 0, 0);
      ctx.shadowBlur = 0;
      ctx.font = '800 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('LMB: SLASH & PARRY BULLETS  ·  RMB / SPACE: PHASE DASH', 0, 88);
      ctx.restore();
    }

    // 13. Full-Arena Juice Flashes
    if (engine.parryFlash > 0.02) {
      ctx.strokeStyle = `rgba(253, 224, 71, ${engine.parryFlash * 0.7})`;
      ctx.lineWidth = 22;
      ctx.strokeRect(0, 0, ARENA_W, ARENA_H);
    }
    if (engine.overdriveFlash > 0.02) {
      ctx.fillStyle = `rgba(56, 214, 255, ${engine.overdriveFlash * 0.16})`;
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    }
    if (engine.damageFlash > 0.02) {
      ctx.fillStyle = `rgba(255, 59, 92, ${engine.damageFlash * 0.28})`;
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    }

    // 14. Tactical Aim Cursor
    if (engine.state === 'playing') {
      this.drawReticle(ctx, engine.input.pointerX, engine.input.pointerY, engine.isAttractMode);
    }

    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, engine: GameEngine, nowMs: number): void {
    const p = engine.player;
    const blink = p.invulnMs > 0 && Math.floor(nowMs / 65) % 2 === 0;
    const isOverdrive = p.overdriveActiveMs > 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    if (blink) ctx.globalAlpha = 0.45;

    // Subtle parry reach guide ring
    ctx.strokeStyle = isOverdrive ? 'rgba(251, 191, 36, 0.25)' : 'rgba(56, 214, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Shield HP segments orbiting player
    for (let i = 0; i < p.maxHp; i++) {
      const a0 = -Math.PI / 2 + (i * Math.PI * 2) / p.maxHp + 0.16;
      const a1 = -Math.PI / 2 + ((i + 1) * Math.PI * 2) / p.maxHp - 0.16;
      ctx.beginPath();
      ctx.arc(0, 0, 29, a0, a1);
      ctx.strokeStyle = i < p.hp ? (p.hp === 1 ? '#ff3b5c' : '#38d6ff') : 'rgba(148,163,184,0.2)';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Oriented cyber striker silhouette
    ctx.rotate(p.angle);
    ctx.shadowColor = isOverdrive ? '#fbbf24' : '#00aeff';
    ctx.shadowBlur = 18;
    ctx.fillStyle = isOverdrive ? '#fef08a' : '#e0f7ff';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-14, -14);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-14, 14);
    ctx.closePath();
    ctx.fill();

    // Glowing Katana Energy Blade held at side
    ctx.strokeStyle = isOverdrive ? '#fbbf24' : '#38d6ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(4, 12);
    ctx.lineTo(32, 22);
    ctx.stroke();

    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyEntity, nowMs: number): void {
    const flash = e.hitFlashMs > 0;
    ctx.save();
    ctx.translate(e.x, e.y);

    if (e.kind === 'boss') {
      const spin = nowMs * 0.0018;
      ctx.shadowColor = '#ff2e63';
      ctx.shadowBlur = 32;

      // Outer rotating armor hexagon
      ctx.save();
      ctx.rotate(spin);
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(255, 46, 99, 0.25)';
      ctx.strokeStyle = flash ? '#ffffff' : '#ff2e63';
      ctx.lineWidth = 4;
      this.polygon(ctx, 6, e.radius * 1.12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Inner counter-rotating diamond core
      ctx.save();
      ctx.rotate(-spin * 1.5);
      ctx.fillStyle = flash ? '#fef08a' : '#fb7185';
      this.polygon(ctx, 4, e.radius * 0.56);
      ctx.fill();
      ctx.restore();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#050914';
      ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OMEGA', 0, 1);
      ctx.restore();
      return;
    }

    if (e.kind === 'runner') {
      const ang = Math.atan2(e.vy, e.vx);
      ctx.rotate(ang);
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 12;
      ctx.fillStyle = flash ? '#ffffff' : '#fb7185';
      ctx.beginPath();
      ctx.moveTo(e.radius * 1.2, 0);
      ctx.lineTo(-e.radius, -e.radius * 0.85);
      ctx.lineTo(-e.radius * 0.45, 0);
      ctx.lineTo(-e.radius, e.radius * 0.85);
      ctx.closePath();
      ctx.fill();
    } else if (e.kind === 'gunner') {
      ctx.rotate(nowMs * 0.002);
      ctx.shadowColor = '#fb923c';
      ctx.shadowBlur = 14;
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(251, 146, 60, 0.28)';
      ctx.strokeStyle = flash ? '#ffffff' : '#fb923c';
      ctx.lineWidth = 3;
      this.polygon(ctx, 6, e.radius);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffedd5';
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.38, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'sniper') {
      ctx.rotate(e.aimAngle);
      ctx.shadowColor = '#ff2e63';
      ctx.shadowBlur = 16;
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(255, 46, 99, 0.25)';
      ctx.strokeStyle = flash ? '#ffffff' : '#ff2e63';
      ctx.lineWidth = 3;
      this.polygon(ctx, 3, e.radius * 1.15);
      ctx.fill();
      ctx.stroke();
      // Long sniper barrel
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(e.radius * 1.6, 0);
      ctx.stroke();
    } else if (e.kind === 'charger') {
      ctx.rotate(e.aimAngle);
      ctx.shadowColor = '#a855f7';
      ctx.shadowBlur = 16;
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(168, 85, 247, 0.28)';
      ctx.strokeStyle = flash ? '#ffffff' : '#c084fc';
      ctx.lineWidth = 3.5;
      this.polygon(ctx, 4, e.radius * 1.1);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawInArenaHud(ctx: CanvasRenderingContext2D, engine: GameEngine, nowMs: number): void {
    // 1. DMC-style blazing Style Grade badge (top-right inside arena)
    const grade = engine.getStyleGrade();
    const gColor = getStyleColor(grade);
    const mult = engine.getStyleMultiplier();

    ctx.save();
    ctx.translate(ARENA_W - 110, 82);
    ctx.textAlign = 'center';
    ctx.font = '900 58px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = gColor;
    ctx.shadowColor = gColor;
    ctx.shadowBlur = grade === 'SSS' ? 28 : 16;
    ctx.fillText(grade, 0, 0);
    ctx.shadowBlur = 0;
    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`STYLE · ${mult.toFixed(1)}x PTS`, 0, 22);

    // Style meter bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(-62, 30, 124, 7);
    ctx.fillStyle = gColor;
    ctx.fillRect(-62, 30, (124 * engine.stylePoints) / 100, 7);

    if (engine.combo > 1) {
      ctx.font = '900 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#38d6ff';
      ctx.fillText(`${engine.combo} HIT COMBO`, 0, 56);
    }
    ctx.restore();

    // 2. Boss HP Bar (top-center)
    const boss = engine.getActiveBoss();
    if (boss) {
      const bw = 520;
      const bx = (ARENA_W - bw) / 2;
      const by = 22;
      const pct = Math.max(0, boss.hp / boss.maxHp);
      ctx.save();
      ctx.fillStyle = 'rgba(5, 11, 24, 0.86)';
      ctx.fillRect(bx - 6, by - 6, bw + 12, 34);
      ctx.strokeStyle = 'rgba(255, 46, 99, 0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx - 6, by - 6, bw + 12, 34);

      ctx.fillStyle = 'rgba(255, 46, 99, 0.18)';
      ctx.fillRect(bx, by + 12, bw, 11);
      ctx.fillStyle = '#ff2e63';
      ctx.fillRect(bx, by + 12, bw * pct, 11);

      ctx.fillStyle = '#ffe4e6';
      ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('⚠ OMEGA WARDEN · PARRY PROJECTILES FOR MASSIVE DAMAGE', bx, by + 7);
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(pct * 100)}%`, bx + bw, by + 7);
      ctx.restore();
    }

    // 3. Center Banner Alert (PENTA KILL / BOSS INBOUND / OVERDRIVE)
    if (engine.bannerAlert) {
      const toneColor =
        engine.bannerAlert.tone === 'gold'
          ? '#fbbf24'
          : engine.bannerAlert.tone === 'danger'
            ? '#ff3b5c'
            : '#38d6ff';
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = toneColor;
      ctx.shadowColor = toneColor;
      ctx.shadowBlur = 24;
      ctx.fillText(engine.bannerAlert.text, ARENA_W / 2, 128);
      if (engine.bannerAlert.sub) {
        ctx.shadowBlur = 0;
        ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(engine.bannerAlert.sub, ARENA_W / 2, 154);
      }
      ctx.restore();
    }

    // 4. Compact Bottom Ability Bar (Zero-Tutorial Live Prompts)
    const p = engine.player;
    const barY = ARENA_H - 34;
    ctx.save();
    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';

    const odReady = p.overdriveCharge >= 100;
    const odPulse = odReady && Math.floor(nowMs / 180) % 2 === 0;
    const dashReady = p.dashCooldownMs <= 0;

    ctx.fillStyle = 'rgba(5, 11, 24, 0.78)';
    ctx.fillRect(ARENA_W / 2 - 340, barY - 18, 680, 30);
    ctx.strokeStyle = odReady ? '#fbbf24' : 'rgba(56, 214, 255, 0.3)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ARENA_W / 2 - 340, barY - 18, 680, 30);

    ctx.fillStyle = '#38d6ff';
    ctx.fillText('[LMB] SLASH & PARRY', ARENA_W / 2 - 220, barY + 1);

    ctx.fillStyle = dashReady ? '#e2e8f0' : '#64748b';
    ctx.fillText(
      dashReady ? '[RMB / SPACE] PHASE DASH READY' : '[RMB] DASH RECHARGING',
      ARENA_W / 2,
      barY + 1
    );

    ctx.fillStyle = odReady ? (odPulse ? '#ffffff' : '#fbbf24') : '#94a3b8';
    ctx.fillText(
      odReady ? '⚡ [Q / E] OVERDRIVE READY!' : `[Q / E] OVERDRIVE ${Math.round(p.overdriveCharge)}%`,
      ARENA_W / 2 + 225,
      barY + 1
    );
    ctx.restore();
  }

  private drawReticle(ctx: CanvasRenderingContext2D, x: number, y: number, isBot: boolean): void {
    ctx.save();
    ctx.strokeStyle = isBot ? '#fbbf24' : '#38d6ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 16, y);
    ctx.lineTo(x - 6, y);
    ctx.moveTo(x + 6, y);
    ctx.lineTo(x + 16, y);
    ctx.moveTo(x, y - 16);
    ctx.lineTo(x, y - 6);
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x, y + 16);
    ctx.stroke();
    if (isBot) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('AI BLADE DEMO', x + 18, y - 10);
    }
    ctx.restore();
  }

  private polygon(ctx: CanvasRenderingContext2D, sides: number, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}
