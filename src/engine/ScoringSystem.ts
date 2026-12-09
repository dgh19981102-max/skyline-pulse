import type { GameMode, GamePhase, RankTier, ScoutMetrics } from '../types';

export interface RawMatchCounters {
  mode: GameMode;
  score: number;
  shotsFired: number;
  shotsHit: number;
  critHits: number;
  reactionSamplesMs: number[];
  maxStreak: number;
  decoysHit: number;
  decoysAvoided: number;
  clutchPoints: number;
  syncChainsCompleted: number;
  coresShattered: number;
}

export function getModeDurationMs(mode: GameMode): number {
  return mode === 'blitz60' ? 60_000 : 30_000;
}

export function getPhaseAtProgress(mode: GameMode, elapsedMs: number): GamePhase {
  const total = getModeDurationMs(mode);
  const ratio = Math.max(0, Math.min(1, elapsedMs / total));
  if (ratio < 0.333) return 'CALIBRATION';
  if (ratio < 0.75) return 'OVERDRIVE';
  return 'CLUTCH';
}

export function getStreakMultiplier(streak: number): number {
  if (streak >= 20) return 3;
  if (streak >= 10) return 2;
  if (streak >= 5) return 1.5;
  return 1;
}

export function computeTargetHitPoints(params: {
  kind: 'pulse' | 'drone' | 'sync' | 'core';
  isCrit: boolean;
  reactionMs: number;
  multiplier: number;
  phase: GamePhase;
  syncCompleted?: boolean;
  coreShattered?: boolean;
}): { points: number; label: string; sublabel?: string } {
  const { kind, isCrit, reactionMs, multiplier, phase, syncCompleted, coreShattered } = params;
  const speedBonus = Math.max(0, Math.round((520 - Math.min(520, reactionMs)) * 0.25));
  const phaseBonus = phase === 'CLUTCH' ? 1.2 : 1.0;

  let base = 120;
  let label = isCrit ? 'CRIT!' : 'HIT';
  let sublabel: string | undefined;

  if (kind === 'pulse') {
    base = isCrit ? 260 : 130;
  } else if (kind === 'drone') {
    base = isCrit ? 340 : 210;
    label = isCrit ? 'APEX FLICK!' : 'TRACKED';
  } else if (kind === 'sync') {
    base = syncCompleted ? 420 : 160;
    label = syncCompleted ? 'SYNC CHAIN!' : 'LINKED';
    if (syncCompleted) sublabel = 'DUO BONUS';
  } else if (kind === 'core') {
    base = coreShattered ? 750 : 220;
    label = coreShattered ? 'CORE SHATTER!' : 'CORE CRACK';
    if (coreShattered) sublabel = 'SKYLINE BURST';
  }

  const total = Math.round((base + speedBonus) * multiplier * phaseBonus);
  return { points: total, label, sublabel };
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function computeRankTier(mode: GameMode, score: number): RankTier {
  const normalized = mode === 'sprint30' ? score * 1.95 : score;
  if (normalized >= 18_500) return 'SKYLINE PRO';
  if (normalized >= 13_500) return 'APEX';
  if (normalized >= 9_000) return 'DIAMOND';
  if (normalized >= 5_000) return 'PLATINUM';
  return 'CONTENDER';
}

export function computeScoutMetrics(c: RawMatchCounters): ScoutMetrics {
  const avgReactionMs =
    c.reactionSamplesMs.length > 0
      ? Math.round(c.reactionSamplesMs.reduce((a, b) => a + b, 0) / c.reactionSamplesMs.length)
      : 0;
  const fastestReactionMs =
    c.reactionSamplesMs.length > 0 ? Math.round(Math.min(...c.reactionSamplesMs)) : 0;

  const accuracyPct =
    c.shotsFired > 0 ? Math.min(100, Math.round((c.shotsHit / c.shotsFired) * 100)) : 0;
  const critRatePct =
    c.shotsHit > 0 ? Math.min(100, Math.round((c.critHits / c.shotsHit) * 100)) : 0;

  // Map reaction speed: <=220ms => 100, >=720ms => 20
  const reactionScore =
    avgReactionMs > 0 ? clamp100(100 - ((avgReactionMs - 220) / 500) * 80) : 0;

  // Precision blends accuracy (65%) + crit rate (35%)
  const precisionScore = clamp100(accuracyPct * 0.65 + critRatePct * 0.35);

  // Streak target depends on mode
  const streakTarget = c.mode === 'blitz60' ? 32 : 18;
  const streakScore = clamp100((c.maxStreak / streakTarget) * 100);

  // Discipline rewards avoiding red firewall decoys & keeping clean shots
  const totalDecoys = c.decoysHit + c.decoysAvoided;
  const decoyAvoidRatio = totalDecoys > 0 ? c.decoysAvoided / totalDecoys : 1;
  const disciplineScore = clamp100(decoyAvoidRatio * 80 + (accuracyPct / 100) * 20 - c.decoysHit * 10);

  // Clutch performance in final 25% of match
  const clutchTarget = c.mode === 'blitz60' ? 6_500 : 3_200;
  const clutchScore = clamp100((c.clutchPoints / clutchTarget) * 100);

  const rank = computeRankTier(c.mode, c.score);

  // Assign memorable esports scout archetype
  const dims = [
    { key: 'reaction', val: reactionScore, name: 'LIGHTNING DUELIST' },
    { key: 'precision', val: precisionScore, name: 'SURGICAL OPERATOR' },
    { key: 'streak', val: streakScore, name: 'OVERDRIVE ENGINE' },
    { key: 'discipline', val: disciplineScore, name: 'TACTICAL SENTINEL' },
    { key: 'clutch', val: clutchScore, name: 'ICE-COLD CLUTCHER' },
  ];
  dims.sort((a, b) => b.val - a.val);
  const archetype = c.shotsHit < 4 ? 'ROOKIE SCOUT' : dims[0].name;

  return {
    reactionScore,
    precisionScore,
    streakScore,
    disciplineScore,
    clutchScore,
    avgReactionMs,
    fastestReactionMs,
    accuracyPct,
    critRatePct,
    maxStreak: c.maxStreak,
    decoysHit: c.decoysHit,
    decoysAvoided: c.decoysAvoided,
    clutchPoints: c.clutchPoints,
    syncChainsCompleted: c.syncChainsCompleted,
    coresShattered: c.coresShattered,
    rank,
    archetype,
  };
}
