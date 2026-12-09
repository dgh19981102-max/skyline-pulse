export type GameMode = 'blitz60' | 'sprint30';

export type GamePhase = 'CALIBRATION' | 'OVERDRIVE' | 'CLUTCH';

export type TargetKind = 'pulse' | 'drone' | 'sync' | 'decoy' | 'core';

export type SessionState = 'lobby' | 'countdown' | 'playing' | 'summary';

export type RankTier = 'SKYLINE PRO' | 'APEX' | 'DIAMOND' | 'PLATINUM' | 'CONTENDER';

export interface TargetEntity {
  id: string;
  kind: TargetKind;
  /** Normalized arena coordinates [0..1] */
  x: number;
  y: number;
  /** Velocity in normalized units/sec */
  vx: number;
  vy: number;
  /** Visual radius in normalized height units */
  radius: number;
  /** Created timestamp in ms (game clock) */
  spawnedAt: number;
  /** Lifetime duration in ms */
  ttl: number;
  /** Remaining hits required (3 for golden core, 1 for others) */
  hp: number;
  maxHp: number;
  /** For sync duo targets: shared pair id */
  pairId?: string;
  /** Wave/phase metadata */
  wobblePhase: number;
}

export interface HitFeedback {
  id: string;
  x: number;
  y: number;
  label: string;
  sublabel?: string;
  color: string;
  createdAt: number;
  duration: number;
  isCrit: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface ScoutMetrics {
  /** 0..100 normalized radar scores */
  reactionScore: number;
  precisionScore: number;
  streakScore: number;
  disciplineScore: number;
  clutchScore: number;
  /** Raw telemetry values */
  avgReactionMs: number;
  fastestReactionMs: number;
  accuracyPct: number;
  critRatePct: number;
  maxStreak: number;
  decoysHit: number;
  decoysAvoided: number;
  clutchPoints: number;
  syncChainsCompleted: number;
  coresShattered: number;
  rank: RankTier;
  /** Headline scout archetype */
  archetype: string;
}

export interface MatchSummary {
  id: string;
  playerName: string;
  mode: GameMode;
  score: number;
  timestamp: number;
  metrics: ScoutMetrics;
  isNewRecord: boolean;
  leaderboardRank: number;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  mode: GameMode;
  score: number;
  avgReactionMs: number;
  accuracyPct: number;
  maxStreak: number;
  rank: RankTier;
  archetype: string;
  timestamp: number;
  isDemoSeed?: boolean;
}

export interface LiveTelemetryPayload {
  state: SessionState;
  isAttractMode: boolean;
  playerName: string;
  mode: GameMode;
  score: number;
  timeRemainingMs: number;
  totalDurationMs: number;
  phase: GamePhase;
  streak: number;
  multiplier: number;
  avgReactionMs: number;
  accuracyPct: number;
  recentHits: number[]; // rolling reaction ms for waveform
  lastEvent?: {
    text: string;
    tone: 'sky' | 'gold' | 'danger';
    at: number;
  };
  updatedAt: number;
}

export type BoothMessage =
  | { type: 'TELEMETRY'; payload: LiveTelemetryPayload }
  | { type: 'MATCH_COMPLETE'; payload: MatchSummary }
  | { type: 'LEADERBOARD_UPDATED'; payload: { entries: LeaderboardEntry[]; totalMatchesToday: number } }
  | { type: 'PING'; payload: { from: 'station' | 'stage'; at: number } }
  | { type: 'PONG'; payload: { from: 'station' | 'stage'; at: number } };
