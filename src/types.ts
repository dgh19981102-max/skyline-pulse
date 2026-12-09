export type GameMode = 'ops90' | 'blitz45';

export type DifficultyId = 'rookie' | 'veteran' | 'nightmare';

export type WeaponId = 'vortex' | 'operator' | 'pulse12';

export type PowerUpKind = 'shield' | 'emp' | 'overclock';

export type SessionState = 'lobby' | 'playing' | 'summary';

export type RankTier = 'RADIANT SKY' | 'IMMORTAL' | 'DIAMOND' | 'PLATINUM' | 'CONTENDER';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  tagline: string;
  badgeColor: string;
  /** Independent concurrent cap for ground enemies (striker + heavy) */
  maxGround: number;
  /** Independent concurrent cap for airborne enemies (drone) */
  maxAir: number;
  spawnIntervalMs: number;
  enemyHpMult: number;
  enemySpeedMult: number;
  enemyFireIntervalMult: number;
  enemyOrbSpeed: number;
  enemyDamage: number;
  heavyRatio: number;
  bossHpMult: number;
  bossVolleyCount: number;
  playerMaxHp: number;
  killHealHp: number;
  headshotHealHp: number;
  shieldRegenPerSec: number;
  headHitboxScale: number;
  aimAssistRad: number;
  /** Duration in ms for temporary over-shield; null means persistent until broken */
  shieldDurationMs: number | null;
  /** Whether shield pickup also restores % HP */
  shieldPickupHealsHp: boolean;
  /** Exact score multiplier: 1.0x Rookie, 1.2x Veteran, 1.5x Nightmare */
  scoreMult: number;
  /** Score cap for non-Nightmare modes; null means UNLIMITED */
  scoreCap: number | null;
}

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
  difficulty: DifficultyId;
  score: number;
  scoreCapped: boolean;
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
  difficulty: DifficultyId;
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
  difficulty: DifficultyId;
  score: number;
  scoreCap: number | null;
  timeRemainingMs: number;
  totalDurationMs: number;
  wave: number;
  hp: number;
  maxHp: number;
  overShield: number;
  maxOverShield: number;
  /** Remaining ms when Over-Shield is temporary (Nightmare); null = persistent until broken */
  overShieldTimerMs: number | null;
  overclockLeftMs: number;
  weaponName: string;
  weaponId: WeaponId;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  adsActive: boolean;
  bulletTimeCharge: number;
  bulletTimeActive: boolean;
  kills: number;
  headshots: number;
  headshotPct: number;
  accuracyPct: number;
  streak: number;
  groundAlive: number;
  airAlive: number;
  bossHpPct: number | null;
  onHighGround: boolean;
  gamepadConnected: boolean;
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
