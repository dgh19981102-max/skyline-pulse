import type { GameMode, LeaderboardEntry, MatchSummary } from '../types';

const STORAGE_KEY = 'skyline_pulse_leaderboard_v1';
const META_KEY = 'skyline_pulse_booth_meta_v1';

interface BoothMeta {
  totalMatchesToday: number;
  dayStamp: string;
}

function getTodayStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function createDemoSeedEntries(): LeaderboardEntry[] {
  const now = Date.now();
  return [
    {
      id: 'seed_1',
      playerName: 'SKY_VORTEX',
      mode: 'blitz60',
      score: 18940,
      avgReactionMs: 242,
      accuracyPct: 95,
      maxStreak: 31,
      rank: 'SKYLINE PRO',
      archetype: 'LIGHTNING DUELIST',
      timestamp: now - 1000 * 60 * 48,
      isDemoSeed: true,
    },
    {
      id: 'seed_2',
      playerName: 'C9_KAIRO',
      mode: 'blitz60',
      score: 16420,
      avgReactionMs: 268,
      accuracyPct: 92,
      maxStreak: 26,
      rank: 'APEX',
      archetype: 'ICE-COLD CLUTCHER',
      timestamp: now - 1000 * 60 * 35,
      isDemoSeed: true,
    },
    {
      id: 'seed_3',
      playerName: 'JET_PULSE',
      mode: 'blitz60',
      score: 14780,
      avgReactionMs: 284,
      accuracyPct: 91,
      maxStreak: 23,
      rank: 'APEX',
      archetype: 'SURGICAL OPERATOR',
      timestamp: now - 1000 * 60 * 27,
      isDemoSeed: true,
    },
    {
      id: 'seed_4',
      playerName: 'NOVA_FLICK',
      mode: 'blitz60',
      score: 12350,
      avgReactionMs: 305,
      accuracyPct: 88,
      maxStreak: 19,
      rank: 'DIAMOND',
      archetype: 'OVERDRIVE ENGINE',
      timestamp: now - 1000 * 60 * 19,
      isDemoSeed: true,
    },
    {
      id: 'seed_5',
      playerName: 'AZUR_SNIPE',
      mode: 'blitz60',
      score: 10120,
      avgReactionMs: 329,
      accuracyPct: 86,
      maxStreak: 16,
      rank: 'DIAMOND',
      archetype: 'TACTICAL SENTINEL',
      timestamp: now - 1000 * 60 * 11,
      isDemoSeed: true,
    },
    {
      id: 'seed_6',
      playerName: 'RIDER_ZERO',
      mode: 'sprint30',
      score: 9650,
      avgReactionMs: 251,
      accuracyPct: 94,
      maxStreak: 19,
      rank: 'SKYLINE PRO',
      archetype: 'LIGHTNING DUELIST',
      timestamp: now - 1000 * 60 * 22,
      isDemoSeed: true,
    },
    {
      id: 'seed_7',
      playerName: 'CLOUD_ECHO',
      mode: 'sprint30',
      score: 7820,
      avgReactionMs: 288,
      accuracyPct: 89,
      maxStreak: 14,
      rank: 'APEX',
      archetype: 'SURGICAL OPERATOR',
      timestamp: now - 1000 * 60 * 8,
      isDemoSeed: true,
    },
  ];
}

export class LeaderboardStore {
  private storage: Storage;

  constructor(storage?: Storage) {
    this.storage = storage ?? window.localStorage;
    this.ensureInitialized();
  }

  private ensureInitialized(): void {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (raw === null) {
      this.saveEntries(createDemoSeedEntries());
      this.saveMeta({ totalMatchesToday: 7, dayStamp: getTodayStamp() });
    }
  }

  private saveEntries(entries: LeaderboardEntry[]): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }

  private loadMeta(): BoothMeta {
    try {
      const raw = this.storage.getItem(META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BoothMeta;
        if (parsed.dayStamp === getTodayStamp()) {
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh day meta
    }
    return { totalMatchesToday: 0, dayStamp: getTodayStamp() };
  }

  private saveMeta(meta: BoothMeta): void {
    this.storage.setItem(META_KEY, JSON.stringify(meta));
  }

  getAllEntries(): LeaderboardEntry[] {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw) as LeaderboardEntry[];
      if (!Array.isArray(arr)) return [];
      return arr
        .filter((e) => typeof e.score === 'number' && typeof e.playerName === 'string')
        .sort((a, b) => b.score - a.score || a.avgReactionMs - b.avgReactionMs);
    } catch {
      return [];
    }
  }

  getEntriesByMode(mode: GameMode): LeaderboardEntry[] {
    return this.getAllEntries().filter((e) => e.mode === mode);
  }

  getTopScore(mode: GameMode): number {
    const list = this.getEntriesByMode(mode);
    return list.length > 0 ? list[0].score : 0;
  }

  getTotalMatchesToday(): number {
    return this.loadMeta().totalMatchesToday;
  }

  getBoothHighlights(): {
    fastestReactionMs: number;
    fastestPlayer: string;
    maxStreak: number;
    streakPlayer: string;
    totalMatchesToday: number;
  } {
    const all = this.getAllEntries();
    let fastestReactionMs = 0;
    let fastestPlayer = '—';
    let maxStreak = 0;
    let streakPlayer = '—';

    for (const e of all) {
      if (e.avgReactionMs > 0 && (fastestReactionMs === 0 || e.avgReactionMs < fastestReactionMs)) {
        fastestReactionMs = e.avgReactionMs;
        fastestPlayer = e.playerName;
      }
      if (e.maxStreak > maxStreak) {
        maxStreak = e.maxStreak;
        streakPlayer = e.playerName;
      }
    }

    return {
      fastestReactionMs,
      fastestPlayer,
      maxStreak,
      streakPlayer,
      totalMatchesToday: this.getTotalMatchesToday(),
    };
  }

  recordMatch(summary: MatchSummary): { entry: LeaderboardEntry; rank: number; entries: LeaderboardEntry[] } {
    const entry: LeaderboardEntry = {
      id: summary.id,
      playerName: summary.playerName,
      mode: summary.mode,
      score: summary.score,
      avgReactionMs: summary.metrics.avgReactionMs,
      accuracyPct: summary.metrics.accuracyPct,
      maxStreak: summary.metrics.maxStreak,
      rank: summary.metrics.rank,
      archetype: summary.metrics.archetype,
      timestamp: summary.timestamp,
      isDemoSeed: false,
    };

    const all = this.getAllEntries();
    all.push(entry);
    all.sort((a, b) => b.score - a.score || a.avgReactionMs - b.avgReactionMs);

    // Keep top 200 locally so booth runs all week without storage bloat
    const trimmed = all.slice(0, 200);
    this.saveEntries(trimmed);

    const meta = this.loadMeta();
    meta.totalMatchesToday += 1;
    this.saveMeta(meta);

    const modeList = trimmed.filter((e) => e.mode === summary.mode);
    const rank = Math.max(1, modeList.findIndex((e) => e.id === entry.id) + 1);
    return { entry, rank, entries: trimmed };
  }

  clearAll(): void {
    this.saveEntries([]);
    this.saveMeta({ totalMatchesToday: 0, dayStamp: getTodayStamp() });
  }

  resetToDemoSeed(): void {
    const seed = createDemoSeedEntries();
    this.saveEntries(seed);
    this.saveMeta({ totalMatchesToday: seed.length, dayStamp: getTodayStamp() });
  }

  exportCsv(): string {
    const header = [
      'Rank',
      'Player',
      'Mode',
      'Score',
      'AvgReactionMs',
      'AccuracyPct',
      'MaxStreak',
      'Tier',
      'Archetype',
      'TimestampISO',
      'Source',
    ];
    const rows = this.getAllEntries().map((e, idx) => [
      String(idx + 1),
      `"${e.playerName.replace(/"/g, '""')}"`,
      e.mode,
      String(e.score),
      String(e.avgReactionMs),
      String(e.accuracyPct),
      String(e.maxStreak),
      `"${e.rank}"`,
      `"${e.archetype}"`,
      new Date(e.timestamp).toISOString(),
      e.isDemoSeed ? 'DEMO_SEED' : 'LIVE_BOOTH',
    ]);
    return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
