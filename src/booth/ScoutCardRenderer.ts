import type { MatchSummary } from '../types';

/**
 * Generates a crisp 1080x1350 downloadable PNG Esports Pro Scout Card
 * entirely client-side offline for booth fans to keep & share.
 */
export function renderScoutCardDataUrl(summary: MatchSummary): string {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Background deep cyber gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#040915');
  bg.addColorStop(0.55, '#07162d');
  bg.addColorStop(1, '#030712');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Grid lines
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

  // Top glow
  const glow = ctx.createRadialGradient(W / 2, 160, 20, W / 2, 160, 520);
  glow.addColorStop(0, 'rgba(0, 174, 255, 0.28)');
  glow.addColorStop(1, 'rgba(0, 174, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 680);

  // Outer neon frame
  ctx.strokeStyle = 'rgba(56, 214, 255, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // Header brand
  ctx.fillStyle = '#38D6FF';
  ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('SKYLINE PULSE // BOOTH PRO SCOUT CARD', 84, 112);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
  const modeLabel = summary.mode === 'blitz60' ? '60S BOOTH BLITZ' : '30S PRO SPRINT';
  ctx.fillText(`${modeLabel}  •  BOOTH RANK #${summary.leaderboardRank}`, 84, 152);

  // Player name & archetype
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 72px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(summary.playerName, 84, 255);

  // Tier pill
  const tierColor =
    summary.metrics.rank === 'SKYLINE PRO'
      ? '#fbbf24'
      : summary.metrics.rank === 'APEX'
        ? '#38d6ff'
        : '#60a5fa';
  ctx.fillStyle = tierColor;
  ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${summary.metrics.rank}  •  ${summary.metrics.archetype}`, 84, 308);

  // Big score box
  ctx.fillStyle = 'rgba(0, 174, 255, 0.1)';
  ctx.strokeStyle = 'rgba(0, 174, 255, 0.4)';
  ctx.lineWidth = 2;
  ctx.fillRect(84, 348, W - 168, 170);
  ctx.strokeRect(84, 348, W - 168, 170);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', 124, 404);

  ctx.fillStyle = summary.isNewRecord ? '#fbbf24' : '#ffffff';
  ctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(summary.score.toLocaleString(), 124, 490);

  if (summary.isNewRecord) {
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('★ NEW BOOTH RECORD!', 620, 466);
  }

  // 5-Axis Radar Chart in middle
  const cx = W / 2;
  const cy = 770;
  const maxR = 190;
  const axes = [
    { label: 'REACTION', val: summary.metrics.reactionScore },
    { label: 'PRECISION', val: summary.metrics.precisionScore },
    { label: 'STREAK', val: summary.metrics.streakScore },
    { label: 'DISCIPLINE', val: summary.metrics.disciplineScore },
    { label: 'CLUTCH', val: summary.metrics.clutchScore },
  ];

  // Concentric pentagons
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

  // Data polygon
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
  ctx.fillStyle = 'rgba(0, 174, 255, 0.34)';
  ctx.fill();
  ctx.strokeStyle = '#38D6FF';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Axis labels
  ctx.textAlign = 'center';
  axes.forEach((ax, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const lx = cx + Math.cos(a) * (maxR + 46);
    const ly = cy + Math.sin(a) * (maxR + 40);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${ax.label} ${ax.val}`, lx, ly + 8);
  });
  ctx.textAlign = 'left';

  // Bottom 4 telemetry stat cards
  const stats = [
    { k: 'AVG REACTION', v: summary.metrics.avgReactionMs > 0 ? `${summary.metrics.avgReactionMs} ms` : '—' },
    { k: 'ACCURACY', v: `${summary.metrics.accuracyPct}%` },
    { k: 'MAX STREAK', v: `${summary.metrics.maxStreak}x` },
    { k: 'CRIT RATE', v: `${summary.metrics.critRatePct}%` },
  ];
  const cardW = 212;
  const gap = 21;
  stats.forEach((s, i) => {
    const x = 84 + i * (cardW + gap);
    const y = 1045;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, cardW, 136);
    ctx.strokeRect(x, y, cardW, 136);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(s.k, x + 20, y + 44);

    ctx.fillStyle = '#38D6FF';
    ctx.font = '900 42px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(s.v, x + 20, y + 104);
  });

  // Footer stamp
  ctx.fillStyle = '#64748b';
  ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    `SKY'S THE LIMIT BOOTH ARENA • ${new Date(summary.timestamp).toLocaleString()}`,
    84,
    1265
  );

  return canvas.toDataURL('image/png');
}
