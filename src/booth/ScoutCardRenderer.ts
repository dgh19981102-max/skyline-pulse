import type { MatchSummary } from '../types';

/**
 * Generates a crisp 1080x1350 downloadable PNG Combat Scout Card client-side offline.
 */
export function renderScoutCardDataUrl(summary: MatchSummary): string {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#040915');
  bg.addColorStop(0.5, '#091830');
  bg.addColorStop(1, '#030712');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(0, 174, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(56, 214, 255, 0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  ctx.fillStyle = '#38D6FF';
  ctx.font = '800 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('CLUTCH PARRY // 1v50 BOOTH COMBAT CARD', 84, 112);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  const modeLabel = summary.mode === 'gauntlet90' ? '90S BOSS GAUNTLET' : '45S BLITZ RUSH';
  ctx.fillText(
    `${modeLabel}  •  BOOTH RANK #${summary.leaderboardRank}  •  PEAK STYLE ${summary.metrics.peakStyle}`,
    84,
    152
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 72px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(summary.playerName, 84, 252);

  ctx.fillStyle = summary.metrics.bossDefeated ? '#fbbf24' : '#38d6ff';
  ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${summary.metrics.rank}  •  ${summary.metrics.archetype}`, 84, 304);

  // Score Box
  ctx.fillStyle = 'rgba(0, 174, 255, 0.1)';
  ctx.strokeStyle = 'rgba(0, 174, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.fillRect(84, 344, W - 168, 170);
  ctx.strokeRect(84, 344, W - 168, 170);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('FINAL COMBAT SCORE', 124, 398);

  ctx.fillStyle = summary.isNewRecord ? '#fbbf24' : '#ffffff';
  ctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(summary.score.toLocaleString(), 124, 486);

  if (summary.metrics.bossDefeated) {
    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('⚔ BOSS EXECUTED!', 630, 462);
  }

  // 5-Axis Radar
  const cx = W / 2;
  const cy = 770;
  const maxR = 190;
  const axes = [
    { label: 'PARRY', val: summary.metrics.parryScore },
    { label: 'LETHALITY', val: summary.metrics.lethalityScore },
    { label: 'STYLE', val: summary.metrics.styleScore },
    { label: 'EVASION', val: summary.metrics.evasionScore },
    { label: 'CLUTCH', val: summary.metrics.clutchScore },
  ];

  for (let ring = 1; ring <= 4; ring++) {
    const r = (maxR * ring) / 4;
    ctx.beginPath();
    axes.forEach((_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.beginPath();
  axes.forEach((ax, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const r = (maxR * Math.max(12, ax.val)) / 100;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 174, 255, 0.35)';
  ctx.fill();
  ctx.strokeStyle = '#38D6FF';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = 'center';
  axes.forEach((ax, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const lx = cx + Math.cos(a) * (maxR + 46);
    const ly = cy + Math.sin(a) * (maxR + 40);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${ax.label} ${ax.val}`, lx, ly + 8);
  });
  ctx.textAlign = 'left';

  const stats = [
    { k: 'KILLS', v: String(summary.metrics.kills) },
    { k: 'PARRIES', v: String(summary.metrics.parries) },
    { k: 'PEAK STYLE', v: summary.metrics.peakStyle },
    { k: 'MAX COMBO', v: `${summary.metrics.maxCombo}x` },
  ];
  const cardW = 212;
  const gap = 21;
  stats.forEach((s, i) => {
    const x = 84 + i * (cardW + gap);
    const y = 1045;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, cardW, 136);
    ctx.strokeRect(x, y, cardW, 136);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(s.k, x + 20, y + 44);

    ctx.fillStyle = '#38D6FF';
    ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(s.v, x + 20, y + 104);
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    `CLUTCH PARRY · CLOUD9 × JETBRAINS BOOTH ARENA • ${new Date(summary.timestamp).toLocaleString()}`,
    84,
    1265
  );

  return canvas.toDataURL('image/png');
}
