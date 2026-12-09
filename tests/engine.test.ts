import { describe, expect, it } from 'vitest';
import { LeaderboardStore } from '../src/booth/LeaderboardStore';
import {
  applyScoreWithCap,
  computeRankTier,
  computeScoutMetrics,
  DIFFICULTIES,
  getModeDurationMs,
  getStreakMultiplier,
  WEAPONS,
} from '../src/engine/ScoringSystem';
import { isInSkyDeckZone, sampleRampHeight } from '../src/fps/ArenaBuilder';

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

describe('3-Tier Difficulty Multipliers, Score Caps & Ground/Air Limits', () => {
  it('enforces exact multipliers (1.0x / 1.2x / 1.5x) and score caps (12k / 25k / unlimited)', () => {
    const r = DIFFICULTIES.rookie;
    const v = DIFFICULTIES.veteran;
    const n = DIFFICULTIES.nightmare;

    expect(r.scoreMult).toBe(1.0);
    expect(r.scoreCap).toBe(12_000);
    expect(r.maxGround).toBe(3);
    expect(r.maxAir).toBe(1);

    expect(v.scoreMult).toBe(1.2);
    expect(v.scoreCap).toBe(25_000);
    expect(v.maxGround).toBe(5);
    expect(v.maxAir).toBe(2);

    expect(n.scoreMult).toBe(1.5);
    expect(n.scoreCap).toBeNull();
    expect(n.maxGround).toBe(8);
    expect(n.maxAir).toBe(4);
    expect(n.enemyDamage).toBe(22);
    expect(n.killHealHp).toBe(0);
    expect(n.headshotHealHp).toBe(0);
    expect(n.shieldRegenPerSec).toBe(0);
    expect(n.shieldPickupHealsHp).toBe(false);
    expect(n.shieldDurationMs).toBe(8_000);

    // Score cap enforcement check
    expect(applyScoreWithCap(11_800, 900, r.scoreCap)).toBe(12_000);
    expect(applyScoreWithCap(24_500, 1_200, v.scoreCap)).toBe(25_000);
    expect(applyScoreWithCap(50_000, 4_500, n.scoreCap)).toBe(54_500);
  });

  it('interpolates sloped ramp heights smoothly across the 66m arena', () => {
    const ramps = [
      { minX: -2.4, maxX: 2.4, minZ: 1.0, maxZ: 9.5, axis: 'z' as const, yAtMin: 3.4, yAtMax: 0.0 },
    ];
    expect(sampleRampHeight(ramps, 0, 9.5)).toBeCloseTo(0.0, 2);
    expect(sampleRampHeight(ramps, 0, 5.25)).toBeCloseTo(1.7, 2);
    expect(sampleRampHeight(ramps, 0, 1.0)).toBeCloseTo(3.4, 2);
    expect(sampleRampHeight(ramps, 10, 5.0)).toBeNull();
  });

  it('detects the central Sky Deck high-ground 1.25x zone accurately', () => {
    expect(isInSkyDeckZone(0, 5.1, -3)).toBe(true);
    expect(isInSkyDeckZone(5.5, 4.5, 0.8)).toBe(true);
    expect(isInSkyDeckZone(0, 1.7, -3)).toBe(false); // ground floor under deck
    expect(isInSkyDeckZone(12, 5.1, -3)).toBe(false); // outside deck X
  });

  it('defines balanced weapons and streak multipliers', () => {
    expect(WEAPONS.vortex.automatic).toBe(true);
    expect(WEAPONS.operator.piercing).toBe(true);
    expect(WEAPONS.pulse12.pellets).toBe(8);
    expect(getModeDurationMs('ops90')).toBe(90_000);
    expect(getStreakMultiplier(15)).toBe(3.0);
  });
});

describe('LeaderboardStore Champion Alias & Idle Display', () => {
  it('allows champion stage-name signing and exposes single overall champion for idle display', () => {
    const store = new LeaderboardStore(new MemoryStorage());
    store.clearAll();
    expect(store.getOverallChampion()).toBeNull();

    const m = computeScoutMetrics({
      mode: 'ops90',
      score: 41_200,
      kills: 58,
      headshots: 40,
      shotsFired: 100,
      shotsHit: 75,
      maxStreak: 18,
      slideKills: 4,
      airKills: 3,
      bossDefeated: true,
      bossDamageDealt: 920,
      aces: 2,
      survived: true,
    });
    expect(computeRankTier('ops90', 41_200, true)).toBe('RADIANT SKY');

    store.recordMatch({
      id: 'champ_run',
      playerName: 'GUEST_01',
      mode: 'ops90',
      difficulty: 'nightmare',
      score: 41_200,
      scoreCapped: false,
      timestamp: Date.now(),
      metrics: m,
      isNewRecord: true,
      leaderboardRank: 1,
      survived: true,
    });

    // Player signs their stage alias after beating the record
    store.updateEntryName('champ_run', 'DJ_SKYLINE');
    const champ = store.getOverallChampion();
    expect(champ).toEqual({ playerName: 'DJ_SKYLINE', score: 41_200 });
    expect(store.exportCsv()).toContain('DJ_SKYLINE');
  });
});
