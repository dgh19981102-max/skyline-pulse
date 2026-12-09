import type {
  DifficultyConfig,
  DifficultyId,
  GameMode,
  RankTier,
  ScoutMetrics,
  WeaponId,
  WeaponSpec,
} from '../types';

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  rookie: {
    id: 'rookie',
    label: 'ROOKIE',
    tagline: 'Ground ≤3 · Air ≤1 · 1.0x (Cap 12k)',
    badgeColor: '#10b981',
    maxGround: 3,
    maxAir: 1,
    spawnIntervalMs: 2_350,
    enemyHpMult: 0.78,
    enemySpeedMult: 0.72,
    enemyFireIntervalMult: 1.55,
    enemyOrbSpeed: 9.5,
    enemyDamage: 5,
    heavyRatio: 0.14,
    bossHpMult: 0.68,
    bossVolleyCount: 1,
    playerMaxHp: 150,
    killHealHp: 8,
    headshotHealHp: 15,
    shieldRegenPerSec: 9,
    headHitboxScale: 1.34,
    aimAssistRad: 0.042,
    shieldDurationMs: null,
    shieldPickupHealsHp: true,
    scoreMult: 1.0,
    scoreCap: 12_000,
  },
  veteran: {
    id: 'veteran',
    label: 'VETERAN',
    tagline: 'Ground ≤5 · Air ≤2 · 1.2x (Cap 25k)',
    badgeColor: '#38d6ff',
    maxGround: 5,
    maxAir: 2,
    spawnIntervalMs: 1_900,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    enemyFireIntervalMult: 1.0,
    enemyOrbSpeed: 13.5,
    enemyDamage: 10,
    heavyRatio: 0.28,
    bossHpMult: 1.0,
    bossVolleyCount: 3,
    playerMaxHp: 100,
    killHealHp: 2,
    headshotHealHp: 6,
    shieldRegenPerSec: 3,
    headHitboxScale: 1.14,
    aimAssistRad: 0.016,
    shieldDurationMs: null,
    shieldPickupHealsHp: true,
    scoreMult: 1.2,
    scoreCap: 25_000,
  },
  nightmare: {
    id: 'nightmare',
    label: 'NIGHTMARE',
    tagline: 'Ground ≤8 · Air ≤4 · 1.5x UNLIMITED · NO HEAL',
    badgeColor: '#ff3b5c',
    maxGround: 8,
    maxAir: 4,
    spawnIntervalMs: 1_150,
    enemyHpMult: 1.38,
    enemySpeedMult: 1.42,
    enemyFireIntervalMult: 0.54,
    enemyOrbSpeed: 19.5,
    enemyDamage: 22, // 1.2x tuned (from 18 -> 22) for tense yet fair hardcore play
    heavyRatio: 0.46,
    bossHpMult: 1.55,
    bossVolleyCount: 5,
    playerMaxHp: 100,
    killHealHp: 0,
    headshotHealHp: 0, // Strictly zero healing on Nightmare
    shieldRegenPerSec: 0,
    headHitboxScale: 1.0,
    aimAssistRad: 0,
    shieldDurationMs: 8_000, // 8s temporary shield only!
    shieldPickupHealsHp: false,
    scoreMult: 1.5,
    scoreCap: null,
  },
};

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  vortex: {
    id: 'vortex',
    slot: 1,
    name: 'VORTEX-9',
    tag: 'TACTICAL RIFLE',
    damage: 40,
    headshotMult: 2.8,
    fireRateMs: 112,
    magSize: 30,
    reloadMs: 1_000,
    pellets: 1,
    spreadRad: 0.006,
    adsSpreadRad: 0.0012,
    adsFov: 56,
    automatic: true,
    piercing: false,
    recoilKick: 0.022,
    tracerColor: 0x38d6ff,
  },
  operator: {
    id: 'operator',
    slot: 2,
    name: 'SKYLINE OP',
    tag: 'RAIL SNIPER',
    damage: 155,
    headshotMult: 2.6,
    fireRateMs: 700,
    magSize: 6,
    reloadMs: 1_250,
    pellets: 1,
    spreadRad: 0.012,
    adsSpreadRad: 0.0001,
    adsFov: 26,
    automatic: false,
    piercing: true,
    recoilKick: 0.075,
    tracerColor: 0xfde047,
  },
  pulse12: {
    id: 'pulse12',
    slot: 3,
    name: 'PULSE-12',
    tag: 'SHOCK SHOTGUN',
    damage: 26,
    headshotMult: 1.85,
    fireRateMs: 480,
    magSize: 8,
    reloadMs: 1_150,
    pellets: 8,
    spreadRad: 0.058,
    adsSpreadRad: 0.038,
    adsFov: 64,
    automatic: false,
    piercing: false,
    recoilKick: 0.06,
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

export function applyScoreWithCap(current: number, delta: number, cap: number | null): number {
  const next = current + Math.max(0, Math.round(delta));
  if (cap === null) return next;
  return Math.min(cap, next);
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
  const norm = mode === 'blitz45' ? score * 1.8 : score;
  if (norm >= 26_000 || (bossDefeated && norm >= 20_000)) return 'RADIANT SKY';
  if (norm >= 16_000) return 'IMMORTAL';
  if (norm >= 10_000) return 'DIAMOND';
  if (norm >= 5_000) return 'PLATINUM';
  return 'CONTENDER';
}

export function computeScoutMetrics(c: RawFpsStats): ScoutMetrics {
  const accuracyPct =
    c.shotsFired > 0 ? Math.min(100, Math.round((c.shotsHit / c.shotsFired) * 100)) : 0;
  const headshotPct =
    c.kills > 0 ? Math.min(100, Math.round((c.headshots / c.kills) * 100)) : 0;

  const killTarget = c.mode === 'ops90' ? 40 : 20;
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
