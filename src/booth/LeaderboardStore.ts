import type { GameMode, LeaderboardEntry, MatchSummary } from '../types';

const STORAGE_KEY = 'skyline_ops_fps_leaderboard_v5';
const META_KEY = 'skyline_ops_fps_meta_v5';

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
      playerName: 'C9_TENZ_AI',
      mode: 'ops90',
      difficulty: 'nightmare',
      score: 32_450,
      kills: 54,
      headshotPct: 69,
      accuracyPct: 65,
      bossDefeated: true,
      rank: 'RADIANT SKY',
      archetype: 'HEADSHOT MACHINE',
      timestamp: now - 1000 * 60 * 40,
      isDemoSeed: true,
    },
    {
      id: 'seed_2',
      playerName: 'SKY_VORTEX',
      mode: 'ops90',
      difficulty: 'veteran',
      score: 23_800,
      kills: 42,
      headshotPct: 61,
      accuracyPct: 58,
      bossDefeated: true,
      rank: 'RADIANT SKY',
      archetype: 'SURGICAL OPERATOR',
      timestamp: now - 1000 * 60 * 28,
      isDemoSeed: true,
    },
    {
      id: 'seed_3',
      playerName: 'JET_SNIPER',
      mode: 'ops90',
      difficulty: 'veteran',
      score: 18_320,
      kills: 34,
      headshotPct: 56,
      accuracyPct: 53,
      bossDefeated: false,
      rank: 'IMMORTAL',
      archetype: 'ENTRY FRAGGER',
      timestamp: now - 1000 * 60 * 19,
      isDemoSeed: true,
    },
    {
      id: 'seed_4',
      playerName: 'NOVA_ROOKIE',
      mode: 'ops90',
      difficulty: 'rookie',
      score: 11_480,
      kills: 31,
      headshotPct: 64,
      accuracyPct: 61,
      bossDefeated: true,
      rank: 'DIAMOND',
      archetype: 'HEADSHOT MACHINE',
      timestamp: now - 1000 * 60 * 11,
      isDemoSeed: true,
    },
    {
      id: 'seed_5',
      playerName: 'RIDER_OPS',
      mode: 'blitz45',
      difficulty: 'nightmare',
      score: 19_400,
      kills: 28,
      headshotPct: 64,
      accuracyPct: 60,
      bossDefeated: true,
      rank: 'RADIANT SKY',
      archetype: 'HEADSHOT MACHINE',
      timestamp: now - 1000 * 60 * 15,
      isDemoSeed: true,
    },
    {
      id: 'seed_6',
      playerName: 'CLOUD_PULSE',
      mode: 'blitz45',
      difficulty: 'rookie',
      score: 9_650,
      kills: 20,
      headshotPct: 55,
      accuracyPct: 54,
      bossDefeated: true,
      rank: 'IMMORTAL',
      archetype: 'ENTRY FRAGGER',
      timestamp: now - 1000 * 60 * 6,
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
      this.saveMeta({ totalMatchesToday: 6, dayStamp: getTodayStamp() });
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
        if (parsed.dayStamp === getTodayStamp()) return parsed;
      }
    } catch {
      // Fallback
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
        .sort((a, b) => b.score - a.score || b.headshotPct - a.headshotPct);
    } catch {
      return [];
    }
  }

  getEntriesByMode(mode: GameMode): LeaderboardEntry[] {
    return this.getAllEntries().filter((e) => e.mode === mode);
  }

  /** Returns the single all-time booth champion (highest score + name) for idle display */
  getOverallChampion(): { playerName: string; score: number } | null {
    const all = this.getAllEntries();
    if (all.length === 0) return null;
    return { playerName: all[0].playerName, score: all[0].score };
  }

  getTopScore(mode: GameMode): number {
    const list = this.getEntriesByMode(mode);
    return list.length > 0 ? list[0].score : 0;
  }

  getTotalMatchesToday(): number {
    return this.loadMeta().totalMatchesToday;
  }

  getBoothHighlights(): {
    bestHsPct: number;
    bossSlays: number;
    totalMatchesToday: number;
  } {
    const all = this.getAllEntries();
    let bestHsPct = 0;
    let bossSlays = 0;
    for (const e of all) {
      if (e.headshotPct > bestHsPct) bestHsPct = e.headshotPct;
      if (e.bossDefeated) bossSlays += 1;
    }
    return {
      bestHsPct,
      bossSlays,
      totalMatchesToday: this.getTotalMatchesToday(),
    };
  }

  recordMatch(summary: MatchSummary): {
    entry: LeaderboardEntry;
    rank: number;
    entries: LeaderboardEntry[];
  } {
    const entry: LeaderboardEntry = {
      id: summary.id,
      playerName: summary.playerName,
      mode: summary.mode,
      difficulty: summary.difficulty,
      score: summary.score,
      kills: summary.metrics.kills,
      headshotPct: summary.metrics.headshotPct,
      accuracyPct: summary.metrics.accuracyPct,
      bossDefeated: summary.metrics.bossDefeated,
      rank: summary.metrics.rank,
      archetype: summary.metrics.archetype,
      timestamp: summary.timestamp,
      isDemoSeed: false,
    };

    const all = this.getAllEntries();
    all.push(entry);
    all.sort((a, b) => b.score - a.score || b.headshotPct - a.headshotPct);
    const trimmed = all.slice(0, 200);
    this.saveEntries(trimmed);

    const meta = this.loadMeta();
    meta.totalMatchesToday += 1;
    this.saveMeta(meta);

    const modeList = trimmed.filter((e) => e.mode === summary.mode);
    const rank = Math.max(1, modeList.findIndex((e) => e.id === entry.id) + 1);
    return { entry, rank, entries: trimmed };
  }

  /** Allows a player who just set a record / high score to sign their stage name onto the leaderboard */
  updateEntryName(entryId: string, newName: string): LeaderboardEntry[] {
    const cleaned = newName.trim().slice(0, 18);
    if (!cleaned) return this.getAllEntries();
    const all = this.getAllEntries();
    const target = all.find((e) => e.id === entryId);
    if (target) {
      target.playerName = cleaned;
      this.saveEntries(all);
    }
    return all;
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
      'Difficulty',
      'Score',
      'Kills',
      'HeadshotPct',
      'AccuracyPct',
      'BossSlain',
      'Tier',
      'Archetype',
      'TimestampISO',
      'Source',
    ];
    const rows = this.getAllEntries().map((e, idx) => [
      String(idx + 1),
      `"${e.playerName.replace(/"/g, '""')}"`,
      e.mode,
      e.difficulty.toUpperCase(),
      String(e.score),
      String(e.kills),
      String(e.headshotPct),
      String(e.accuracyPct),
      e.bossDefeated ? 'YES' : 'NO',
      `"${e.rank}"`,
      `"${e.archetype}"`,
      new Date(e.timestamp).toISOString(),
      e.isDemoSeed ? 'DEMO_SEED' : 'LIVE_BOOTH',
    ]);
    return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
