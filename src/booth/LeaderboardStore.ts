import type { GameMode, LeaderboardEntry, MatchSummary } from '../types';

const STORAGE_KEY = 'clutch_parry_leaderboard_v2';
const META_KEY = 'clutch_parry_booth_meta_v2';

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
      playerName: 'SKY_RONIN',
      mode: 'gauntlet90',
      score: 34_850,
      kills: 64,
      parries: 22,
      peakStyle: 'SSS',
      bossDefeated: true,
      rank: 'SKYLINE LEGEND',
      archetype: 'PARRY GRANDMASTER',
      timestamp: now - 1000 * 60 * 44,
      isDemoSeed: true,
    },
    {
      id: 'seed_2',
      playerName: 'C9_KAIRO',
      mode: 'gauntlet90',
      score: 29_120,
      kills: 55,
      parries: 18,
      peakStyle: 'SS',
      bossDefeated: true,
      rank: 'SKYLINE LEGEND',
      archetype: 'BOSS EXECUTIONER',
      timestamp: now - 1000 * 60 * 31,
      isDemoSeed: true,
    },
    {
      id: 'seed_3',
      playerName: 'JET_ZERO',
      mode: 'gauntlet90',
      score: 23_440,
      kills: 48,
      parries: 15,
      peakStyle: 'S',
      bossDefeated: false,
      rank: 'APEX BLADE',
      archetype: 'PENTAKILL SLAYER',
      timestamp: now - 1000 * 60 * 21,
      isDemoSeed: true,
    },
    {
      id: 'seed_4',
      playerName: 'APEX_NYX',
      mode: 'gauntlet90',
      score: 18_790,
      kills: 41,
      parries: 12,
      peakStyle: 'A',
      bossDefeated: false,
      rank: 'APEX BLADE',
      archetype: 'PHANTOM DUELIST',
      timestamp: now - 1000 * 60 * 14,
      isDemoSeed: true,
    },
    {
      id: 'seed_5',
      playerName: 'NOVA_ARC',
      mode: 'gauntlet90',
      score: 14_200,
      kills: 34,
      parries: 9,
      peakStyle: 'A',
      bossDefeated: false,
      rank: 'DIAMOND',
      archetype: 'SSS SHOWSTOPPER',
      timestamp: now - 1000 * 60 * 8,
      isDemoSeed: true,
    },
    {
      id: 'seed_6',
      playerName: 'RIDER_VEX',
      mode: 'blitz45',
      score: 17_600,
      kills: 35,
      parries: 13,
      peakStyle: 'SSS',
      bossDefeated: true,
      rank: 'SKYLINE LEGEND',
      archetype: 'PARRY GRANDMASTER',
      timestamp: now - 1000 * 60 * 18,
      isDemoSeed: true,
    },
    {
      id: 'seed_7',
      playerName: 'CLOUD_PULSE',
      mode: 'blitz45',
      score: 12_950,
      kills: 26,
      parries: 9,
      peakStyle: 'S',
      bossDefeated: false,
      rank: 'APEX BLADE',
      archetype: 'PENTAKILL SLAYER',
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
        .sort((a, b) => b.score - a.score || b.parries - a.parries);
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
    mostParries: number;
    bossSlays: number;
    totalMatchesToday: number;
  } {
    const all = this.getAllEntries();
    let mostParries = 0;
    let bossSlays = 0;
    for (const e of all) {
      if (e.parries > mostParries) mostParries = e.parries;
      if (e.bossDefeated) bossSlays += 1;
    }
    return {
      mostParries,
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
      score: summary.score,
      kills: summary.metrics.kills,
      parries: summary.metrics.parries,
      peakStyle: summary.metrics.peakStyle,
      bossDefeated: summary.metrics.bossDefeated,
      rank: summary.metrics.rank,
      archetype: summary.metrics.archetype,
      timestamp: summary.timestamp,
      isDemoSeed: false,
    };

    const all = this.getAllEntries();
    all.push(entry);
    all.sort((a, b) => b.score - a.score || b.parries - a.parries);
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
      'Kills',
      'Parries',
      'PeakStyle',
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
      String(e.score),
      String(e.kills),
      String(e.parries),
      e.peakStyle,
      e.bossDefeated ? 'YES' : 'NO',
      `"${e.rank}"`,
      `"${e.archetype}"`,
      new Date(e.timestamp).toISOString(),
      e.isDemoSeed ? 'DEMO_SEED' : 'LIVE_BOOTH',
    ]);
    return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
