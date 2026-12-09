import type { ScoutMetrics } from '../types';

export function buildRadarSvg(metrics: ScoutMetrics): string {
  const cx = 150;
  const cy = 140;
  const maxR = 92;
  const axes = [
    { label: 'REACTION', val: metrics.reactionScore },
    { label: 'PRECISION', val: metrics.precisionScore },
    { label: 'STREAK', val: metrics.streakScore },
    { label: 'DISCIPLINE', val: metrics.disciplineScore },
    { label: 'CLUTCH', val: metrics.clutchScore },
  ];

  const pointAt = (idx: number, radius: number): [number, number] => {
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / axes.length;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
  };

  const rings = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const pts = axes.map((_, i) => pointAt(i, maxR * f).map((n) => n.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>`;
    })
    .join('');

  const spokes = axes
    .map((_, i) => {
      const [x, y] = pointAt(i, maxR);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.18)" stroke-width="1"/>`;
    })
    .join('');

  const dataPts = axes
    .map((ax, i) => pointAt(i, (maxR * Math.max(10, ax.val)) / 100).map((n) => n.toFixed(1)).join(','))
    .join(' ');

  const dots = axes
    .map((ax, i) => {
      const [x, y] = pointAt(i, (maxR * Math.max(10, ax.val)) / 100);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#38d6ff" stroke="#050914" stroke-width="1.5"/>`;
    })
    .join('');

  const labels = axes
    .map((ax, i) => {
      const [x, y] = pointAt(i, maxR + 24);
      return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#cbd5e1" font-size="10" font-weight="700" letter-spacing="0.06em">${ax.label} <tspan fill="#38d6ff">${ax.val}</tspan></text>`;
    })
    .join('');

  return `
    <svg viewBox="0 0 300 280" class="radar-svg" role="img" aria-label="5-Axis Pro Scout Radar">
      <defs>
        <radialGradient id="radarFill" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#38d6ff" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#0088ff" stop-opacity="0.18"/>
        </radialGradient>
      </defs>
      ${rings}
      ${spokes}
      <polygon points="${dataPts}" fill="url(#radarFill)" stroke="#38d6ff" stroke-width="2.2"/>
      ${dots}
      ${labels}
    </svg>
  `;
}
