import type { GameMode, RankTier, ScoutMetrics, WeaponId, WeaponSpec } from '../types';

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  vortex: {
    id: 'vortex',
    slot: 1,
    name: 'VORTEX-9',
    tag: 'TACTICAL RIFLE',
    damage: 38,
    headshotMult: 2.8,
    fireRateMs: 115,
    magSize: 28,
    reloadMs: 1_150,
    pellets: 1,
    spreadRad: 0.008,
    adsSpreadRad: 0.0018,
    adsFov: 56,
    automatic: true,
    piercing: false,
    recoilKick: 0.032,
    tracerColor: 0x38d6ff,
  },
  operator: {
    id: 'operator',
    slot: 2,
    name: 'SKYLINE OP',
    tag: 'RAIL SNIPER',
    damage: 145,
    headshotMult: 2.5,
    fireRateMs: 760,
    magSize: 6,
    reloadMs: 1_450,
    pellets: 1,
    spreadRad: 0.018,
    adsSpreadRad: 0.0002,
    adsFov: 26,
    automatic: false,
    piercing: true,
    recoilKick: 0.11,
    tracerColor: 0xfde047,
  },
  pulse12: {
    id: 'pulse12',
    slot: 3,
    name: 'PULSE-12',
    tag: 'SHOCK SHOTGUN',
    damage: 24,
    headshotMult: 1.8,
    fireRateMs: 520,
    magSize: 8,
    reloadMs: 1_300,
    pellets: 8,
    spreadRad: 0.068,
    adsSpreadRad: 0.045,
    adsFov: 64,
    automatic: false,
    piercing: false,
    recoilKick: 0.085,
    tracerColor: 0x22d3ee,
  },
};

export interface RawFpsStats {
  mode: GameMode;
  score: number;
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  maxStreak: number;
  slideKills: number;
  airKills: number;
  bossDefeated: boolean;
  bossDamageDealt: number;
  aces: number;
  survived: boolean;
}

export function getModeDurationMs(mode: GameMode): number {
  return mode === 'ops90' ? 90_000 : 45_000;
}

export function getStreakMultiplier(streak: number): number {
  if (streak >= 15) return 3.0;
  if (streak >= 10) return 2.5;
  if (streak >= 5) return 1.8;
  if (streak >= 3) return 1.3;
  return 1.0;
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function computeRankTier(mode: GameMode, score: number, bossDefeated: boolean): RankTier {
  const norm = mode === 'blitz45' ? score * 1.85 : score;
  if (norm >= 22_000 || (bossDefeated && norm >= 16_000)) return 'RADIANT SKY';
  if (norm >= 14_500) return 'IMMORTAL';
  if (norm >= 9_000) return 'DIAMOND';
  if (norm >= 4_500) return 'PLATINUM';
  return 'CONTENDER';
}

export function computeScoutMetrics(c: RawFpsStats): ScoutMetrics {
  const accuracyPct =
    c.shotsFired > 0 ? Math.min(100, Math.round((c.shotsHit / c.shotsFired) * 100)) : 0;
  const headshotPct =
    c.kills > 0 ? Math.min(100, Math.round((c.headshots / c.kills) * 100)) : 0;

  const killTarget = c.mode === 'ops90' ? 42 : 22;
  const aimScore = clamp100(accuracyPct * 0.85 + Math.min(15, c.maxStreak));
  const headshotScore = clamp100(headshotPct * 1.15);
  const lethalityScore = clamp100((c.kills / killTarget) * 80 + Math.min(20, c.maxStreak * 1.4));
  const mobilityScore = clamp100(
    (c.survived ? 45 : 20) + Math.min(55, c.slideKills * 12 + c.airKills * 14)
  );
  const clutchScore = clamp100(
    (c.bossDefeated ? 65 : Math.min(45, (c.bossDamageDealt / 600) * 45)) +
      Math.min(35, c.aces * 18 + c.headshots * 1.5)
  );

  const rank = computeRankTier(c.mode, c.score, c.bossDefeated);

  const dims = [
    { val: headshotScore, name: 'HEADSHOT MACHINE' },
    { val: aimScore, name: 'SURGICAL OPERATOR' },
    { val: lethalityScore, name: 'ENTRY FRAGGER' },
    { val: mobilityScore, name: 'CYBER MOVEMENT PRO' },
    { val: clutchScore, name: 'CLUTCH SENTINEL' },
  ];
  dims.sort((a, b) => b.val - a.val);
  const archetype = c.kills < 2 ? 'RANGE RECRUIT' : dims[0].name;

  return {
    aimScore,
    headshotScore,
    lethalityScore,
    mobilityScore,
    clutchScore,
    kills: c.kills,
    headshots: c.headshots,
    headshotPct,
    shotsFired: c.shotsFired,
    shotsHit: c.shotsHit,
    accuracyPct,
    maxStreak: c.maxStreak,
    slideKills: c.slideKills,
    airKills: c.airKills,
    bossDefeated: c.bossDefeated,
    aces: c.aces,
    rank,
    archetype,
  };
}
