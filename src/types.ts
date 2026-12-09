export type GameMode = 'gauntlet90' | 'blitz45';

export type GamePhase = 'WAVE 1 · BREACH' | 'WAVE 2 · CROSSFIRE' | 'FINAL · OMEGA BOSS';

export type StyleGrade = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

export type SessionState = 'lobby' | 'countdown' | 'playing' | 'summary';

export type RankTier = 'SKYLINE LEGEND' | 'APEX BLADE' | 'DIAMOND' | 'PLATINUM' | 'CONTENDER';

export type EnemyKind = 'runner' | 'gunner' | 'sniper' | 'charger' | 'boss';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  invulnMs: number;
  slashCooldownMs: number;
  slashActiveMs: number;
  slashAngle: number;
  dashCooldownMs: number;
  dashActiveMs: number;
  dashDirX: number;
  dashDirY: number;
  overdriveCharge: number; // 0..100
  overdriveActiveMs: number;
  parryHealCounter: number;
  trail: Array<{ x: number; y: number; alpha: number; color: string }>;
}

export interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  fireTimerMs: number;
  /** Sniper laser aiming or charger windup */
  aimTimerMs: number;
  aimAngle: number;
  isAiming: boolean;
  hitFlashMs: number;
  bossPhase?: number;
  bossPatternIdx?: number;
}

export interface ProjectileEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  friendly: boolean;
  parried: boolean;
  piercing: boolean;
  damage: number;
  lifeMs: number;
  maxLifeMs: number;
  color: string;
  hitIds: string[];
}

export interface SlashArcEffect {
  x: number;
  y: number;
  angle: number;
  radius: number;
  createdAt: number;
  duration: number;
  color: string;
  isParryBurst: boolean;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  maxRadius: number;
  createdAt: number;
  duration: number;
  color: string;
  lineWidth: number;
}

export interface FloatingCallout {
  id: string;
  x: number;
  y: number;
  label: string;
  sublabel?: string;
  color: string;
  createdAt: number;
  duration: number;
  scale: number;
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
  parryScore: number;
  lethalityScore: number;
  styleScore: number;
  evasionScore: number;
  clutchScore: number;
  kills: number;
  parries: number;
  parryKills: number;
  clutchDodges: number;
  peakStyle: StyleGrade;
  maxCombo: number;
  damageTaken: number;
  bossDefeated: boolean;
  bossDamageDealt: number;
  pentaKills: number;
  rank: RankTier;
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
  survived: boolean;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  mode: GameMode;
  score: number;
  kills: number;
  parries: number;
  peakStyle: StyleGrade;
  bossDefeated: boolean;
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
  hp: number;
  maxHp: number;
  combo: number;
  styleGrade: StyleGrade;
  styleMultiplier: number;
  kills: number;
  parries: number;
  overdriveCharge: number;
  bossHpPct: number | null; // null if no boss active
  recentIntensity: number[]; // rolling action pulse bars for stage TV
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
