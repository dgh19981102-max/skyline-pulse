export type GameMode = 'ops90' | 'blitz45';

export type WeaponId = 'vortex' | 'operator' | 'pulse12';

export type SessionState = 'lobby' | 'playing' | 'summary';

export type RankTier = 'RADIANT SKY' | 'IMMORTAL' | 'DIAMOND' | 'PLATINUM' | 'CONTENDER';

export interface WeaponSpec {
  id: WeaponId;
  slot: 1 | 2 | 3;
  name: string;
  tag: string;
  damage: number;
  headshotMult: number;
  fireRateMs: number;
  magSize: number;
  reloadMs: number;
  pellets: number;
  spreadRad: number;
  adsSpreadRad: number;
  adsFov: number;
  automatic: boolean;
  piercing: boolean;
  recoilKick: number;
  tracerColor: number;
}

export interface ScoutMetrics {
  aimScore: number;
  headshotScore: number;
  lethalityScore: number;
  mobilityScore: number;
  clutchScore: number;
  kills: number;
  headshots: number;
  headshotPct: number;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  maxStreak: number;
  slideKills: number;
  airKills: number;
  bossDefeated: boolean;
  aces: number;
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
  headshotPct: number;
  accuracyPct: number;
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
  wave: number;
  hp: number;
  maxHp: number;
  weaponName: string;
  weaponId: WeaponId;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  adsActive: boolean;
  bulletTimeCharge: number; // 0..100
  bulletTimeActive: boolean;
  kills: number;
  headshots: number;
  headshotPct: number;
  accuracyPct: number;
  streak: number;
  bossHpPct: number | null;
  recentIntensity: number[];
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
