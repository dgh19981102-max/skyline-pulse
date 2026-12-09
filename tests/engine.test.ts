import { describe, expect, it } from 'vitest';
import { LeaderboardStore } from '../src/booth/LeaderboardStore';
import {
  computeRankTier,
  computeScoutMetrics,
  DIFFICULTIES,
  getModeDurationMs,
  getStreakMultiplier,
  WEAPONS,
} from '../src/engine/ScoringSystem';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('SKYLINE OPS 3-Tier Difficulty & Independent Ground/Air Caps', () => {
  it('enforces separate escalating ground & air caps from Rookie to Nightmare', () => {
    const r = DIFFICULTIES.rookie;
    const v = DIFFICULTIES.veteran;
    const n = DIFFICULTIES.nightmare;

    expect(r.maxGround).toBe(3);
    expect(r.maxAir).toBe(1);
    expect(v.maxGround).toBe(5);
    expect(v.maxAir).toBe(2);
    expect(n.maxGround).toBe(8);
    expect(n.maxAir).toBe(4);

    // Rookie is genuinely approachable; Nightmare carries full hardcore challenge & 2.0x score
    expect(r.playerMaxHp).toBeGreaterThan(n.playerMaxHp);
    expect(r.aimAssistRad).toBeGreaterThan(0);
    expect(r.headHitboxScale).toBeGreaterThan(1.2);
    expect(r.shieldRegenPerSec).toBeGreaterThan(0);

    expect(n.aimAssistRad).toBe(0);
    expect(n.shieldRegenPerSec).toBe(0);
    expect(n.enemyDamage).toBeGreaterThan(r.enemyDamage * 3);
    expect(n.scoreMult).toBe(2.0);
  });

  it('defines three distinct balanced 3D weapons (rifle, piercing rail sniper, 8-pellet shotgun)', () => {
    expect(WEAPONS.vortex.automatic).toBe(true);
    expect(WEAPONS.operator.piercing).toBe(true);
    expect(WEAPONS.operator.adsFov).toBeLessThan(35);
    expect(WEAPONS.pulse12.pellets).toBe(8);
  });

  it('scales mode durations and streak multipliers accurately', () => {
    expect(getModeDurationMs('ops90')).toBe(90_000);
    expect(getModeDurationMs('blitz45')).toBe(45_000);
    expect(getStreakMultiplier(0)).toBe(1.0);
    expect(getStreakMultiplier(5)).toBe(1.8);
    expect(getStreakMultiplier(15)).toBe(3.0);
  });

  it('computes 5-axis FPS Combat Scout metrics and RADIANT SKY rank', () => {
    const m = computeScoutMetrics({
      mode: 'ops90',
      score: 25_000,
      kills: 45,
      headshots: 32,
      shotsFired: 90,
      shotsHit: 68,
      maxStreak: 16,
      slideKills: 4,
      airKills: 3,
      bossDefeated: true,
      bossDamageDealt: 920,
      aces: 2,
      survived: true,
    });
    expect(m.rank).toBe('RADIANT SKY');
    expect(m.headshotPct).toBe(71);
    expect(m.accuracyPct).toBe(76);
    expect(computeRankTier('blitz45', 13_000, true)).toBe('RADIANT SKY');
  });
});

describe('LeaderboardStore offline 3D FPS persistence', () => {
  it('records FPS matches with difficulty tier and exports CSV offline', () => {
    const store = new LeaderboardStore(new MemoryStorage());
    store.clearAll();
    const m = computeScoutMetrics({
      mode: 'ops90',
      score: 21_500,
      kills: 38,
      headshots: 24,
      shotsFired: 80,
      shotsHit: 52,
      maxStreak: 11,
      slideKills: 2,
      airKills: 1,
      bossDefeated: true,
      bossDamageDealt: 920,
      aces: 1,
      survived: true,
    });
    const res = store.recordMatch({
      id: 'fps_1',
      playerName: 'C9_SNIPER',
      mode: 'ops90',
      difficulty: 'nightmare',
      score: 21_500,
      timestamp: Date.now(),
      metrics: m,
      isNewRecord: true,
      leaderboardRank: 1,
      survived: true,
    });

    expect(res.rank).toBe(1);
    expect(store.getBoothHighlights().bossSlays).toBe(1);
    const csv = store.exportCsv();
    expect(csv).toContain('C9_SNIPER');
    expect(csv).toContain('NIGHTMARE');
  });
});
