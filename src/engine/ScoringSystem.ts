import type { GameMode, GamePhase, RankTier, ScoutMetrics, StyleGrade } from '../types';

export interface RawCombatStats {
  mode: GameMode;
  score: number;
  kills: number;
  parries: number;
  parryKills: number;
  clutchDodges: number;
  peakStylePoints: number;
  maxCombo: number;
  damageTaken: number;
  bossDefeated: boolean;
  bossDamageDealt: number;
  pentaKills: number;
  survived: boolean;
}

export function getModeDurationMs(mode: GameMode): number {
  return mode === 'gauntlet90' ? 90_000 : 45_000;
}

export function getPhaseAtProgress(mode: GameMode, elapsedMs: number): GamePhase {
  const total = getModeDurationMs(mode);
  const ratio = Math.max(0, Math.min(1, elapsedMs / total));
  if (ratio < 0.32) return 'WAVE 1 · BREACH';
  if (ratio < 0.65) return 'WAVE 2 · CROSSFIRE';
  return 'FINAL · OMEGA BOSS';
}

export function getStyleGrade(stylePoints: number): StyleGrade {
  if (stylePoints >= 92) return 'SSS';
  if (stylePoints >= 76) return 'SS';
  if (stylePoints >= 60) return 'S';
  if (stylePoints >= 44) return 'A';
  if (stylePoints >= 28) return 'B';
  if (stylePoints >= 14) return 'C';
  return 'D';
}

export function getStyleMultiplier(grade: StyleGrade): number {
  switch (grade) {
    case 'SSS':
      return 4.0;
    case 'SS':
      return 3.0;
    case 'S':
      return 2.5;
    case 'A':
      return 2.0;
    case 'B':
      return 1.5;
    case 'C':
      return 1.2;
    default:
      return 1.0;
  }
}

export function getStyleColor(grade: StyleGrade): string {
  switch (grade) {
    case 'SSS':
      return '#fbbf24';
    case 'SS':
      return '#f97316';
    case 'S':
      return '#ff3b5c';
    case 'A':
      return '#38d6ff';
    case 'B':
      return '#60a5fa';
    case 'C':
      return '#94a3b8';
    default:
      return '#64748b';
  }
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function computeRankTier(mode: GameMode, score: number, bossDefeated: boolean): RankTier {
  const norm = mode === 'blitz45' ? score * 1.85 : score;
  if (norm >= 28_000 || (bossDefeated && norm >= 22_000)) return 'SKYLINE LEGEND';
  if (norm >= 18_500) return 'APEX BLADE';
  if (norm >= 11_500) return 'DIAMOND';
  if (norm >= 6_000) return 'PLATINUM';
  return 'CONTENDER';
}

export function computeScoutMetrics(c: RawCombatStats): ScoutMetrics {
  const peakStyle = getStyleGrade(c.peakStylePoints);
  const parryTarget = c.mode === 'gauntlet90' ? 18 : 10;
  const killTarget = c.mode === 'gauntlet90' ? 58 : 30;

  const parryScore = clamp100((c.parries / parryTarget) * 75 + (c.parryKills / Math.max(1, parryTarget * 0.7)) * 25);
  const lethalityScore = clamp100((c.kills / killTarget) * 80 + Math.min(20, c.maxCombo * 0.8));
  const styleScore = clamp100(c.peakStylePoints);
  const evasionScore = clamp100(
    (c.survived ? 55 : 25) + Math.min(45, c.clutchDodges * 9) - c.damageTaken * 14
  );
  const clutchScore = clamp100(
    (c.bossDefeated ? 70 : Math.min(50, (c.bossDamageDealt / 180) * 50)) +
      Math.min(30, c.pentaKills * 15 + c.parryKills * 2)
  );

  const rank = computeRankTier(c.mode, c.score, c.bossDefeated);

  const dims = [
    { val: parryScore, name: 'PARRY GRANDMASTER' },
    { val: lethalityScore, name: 'PENTAKILL SLAYER' },
    { val: styleScore, name: 'SSS SHOWSTOPPER' },
    { val: evasionScore, name: 'PHANTOM DUELIST' },
    { val: clutchScore, name: 'BOSS EXECUTIONER' },
  ];
  dims.sort((a, b) => b.val - a.val);
  const archetype = c.kills < 3 ? 'ARENA INITIATE' : dims[0].name;

  return {
    parryScore,
    lethalityScore,
    styleScore,
    evasionScore,
    clutchScore,
    kills: c.kills,
    parries: c.parries,
    parryKills: c.parryKills,
    clutchDodges: c.clutchDodges,
    peakStyle,
    maxCombo: c.maxCombo,
    damageTaken: c.damageTaken,
    bossDefeated: c.bossDefeated,
    bossDamageDealt: Math.round(c.bossDamageDealt),
    pentaKills: c.pentaKills,
    rank,
    archetype,
  };
}
