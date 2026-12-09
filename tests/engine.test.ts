import { describe, expect, it } from 'vitest';
import { LeaderboardStore } from '../src/booth/LeaderboardStore';
import { GameEngine } from '../src/engine/GameEngine';
import {
  computeRankTier,
  computeScoutMetrics,
  computeTargetHitPoints,
  getPhaseAtProgress,
  getStreakMultiplier,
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

describe('ScoringSystem', () => {
  it('progresses phases cleanly across 60s Blitz and 30s Sprint', () => {
    expect(getPhaseAtProgress('blitz60', 5_000)).toBe('CALIBRATION');
    expect(getPhaseAtProgress('blitz60', 30_000)).toBe('OVERDRIVE');
    expect(getPhaseAtProgress('blitz60', 50_000)).toBe('CLUTCH');
    expect(getPhaseAtProgress('sprint30', 25_000)).toBe('CLUTCH');
  });

  it('scales overdrive streak multipliers accurately', () => {
    expect(getStreakMultiplier(0)).toBe(1);
    expect(getStreakMultiplier(5)).toBe(1.5);
    expect(getStreakMultiplier(10)).toBe(2);
    expect(getStreakMultiplier(20)).toBe(3);
  });

  it('awards higher points for center crits, clutch phase, and faster reactions', () => {
    const slowBody = computeTargetHitPoints({
      kind: 'pulse',
      isCrit: false,
      reactionMs: 500,
      multiplier: 1,
      phase: 'CALIBRATION',
    });
    const fastCritClutch = computeTargetHitPoints({
      kind: 'pulse',
      isCrit: true,
      reactionMs: 180,
      multiplier: 3,
      phase: 'CLUTCH',
    });
    expect(fastCritClutch.points).toBeGreaterThan(slowBody.points * 5);
  });

  it('computes 5-axis Pro Scout metrics and top rank tiers', () => {
    const metrics = computeScoutMetrics({
      mode: 'blitz60',
      score: 19_200,
      shotsFired: 50,
      shotsHit: 48,
      critHits: 32,
      reactionSamplesMs: [210, 225, 240, 230],
      maxStreak: 30,
      decoysHit: 0,
      decoysAvoided: 6,
      clutchPoints: 6_800,
      syncChainsCompleted: 4,
      coresShattered: 1,
    });
    expect(metrics.rank).toBe('SKYLINE PRO');
    expect(metrics.reactionScore).toBeGreaterThanOrEqual(95);
    expect(metrics.disciplineScore).toBeGreaterThanOrEqual(95);
    expect(computeRankTier('sprint30', 10_000)).toBe('SKYLINE PRO');
  });
});

describe('GameEngine gameplay loop', () => {
  it('handles countdown, hits, decoy penalty, and clean match completion', () => {
    let completed = false;
    const engine = new GameEngine({
      onMatchComplete: () => {
        completed = true;
      },
    });

    engine.startMatch('TEST_PRO', 'sprint30', false);
    expect(engine.state).toBe('countdown');

    // Fast-forward countdown (2.4s)
    for (let i = 0; i < 60; i++) engine.update(50);
    expect(engine.state).toBe('playing');
    expect(engine.targets.length).toBeGreaterThan(0);

    // Hit the first non-decoy target squarely in center
    const t = engine.targets.find((e) => e.kind !== 'decoy')!;
    const hit = engine.handlePointerDown(t.x, t.y, 16 / 9);
    expect(hit).toBe(true);
    expect(engine.score).toBeGreaterThan(0);
    expect(engine.streak).toBe(1);

    // Inject a red decoy and verify hitting it penalizes score and breaks streak
    engine.targets.push({
      id: 'decoy_test',
      kind: 'decoy',
      x: 0.5,
      y: 0.5,
      vx: 0,
      vy: 0,
      radius: 0.06,
      spawnedAt: engine.elapsedMs,
      ttl: 2000,
      hp: 1,
      maxHp: 1,
      wobblePhase: 0,
    });
    const prevScore = engine.score;
    const decoyHit = engine.handlePointerDown(0.5, 0.5, 16 / 9);
    expect(decoyHit).toBe(false);
    expect(engine.streak).toBe(0);
    expect(engine.score).toBeLessThan(prevScore);

    // Finish remaining 30s match
    for (let i = 0; i < 650; i++) engine.update(50);
    expect(engine.state).toBe('summary');
    expect(completed).toBe(true);
  });
});

describe('LeaderboardStore offline persistence', () => {
  it('persists new records offline, sorts descending, and exports valid CSV', () => {
    const store = new LeaderboardStore(new MemoryStorage());
    store.clearAll();
    expect(store.getAllEntries()).toHaveLength(0);

    const m = computeScoutMetrics({
      mode: 'blitz60',
      score: 15_000,
      shotsFired: 40,
      shotsHit: 36,
      critHits: 20,
      reactionSamplesMs: [250, 270],
      maxStreak: 22,
      decoysHit: 0,
      decoysAvoided: 4,
      clutchPoints: 4_500,
      syncChainsCompleted: 3,
      coresShattered: 1,
    });

    const res = store.recordMatch({
      id: 'm1',
      playerName: 'C9_DEMO',
      mode: 'blitz60',
      score: 15_000,
      timestamp: Date.now(),
      metrics: m,
      isNewRecord: true,
      leaderboardRank: 1,
    });

    expect(res.rank).toBe(1);
    expect(store.getTopScore('blitz60')).toBe(15_000);
    expect(store.getTotalMatchesToday()).toBe(1);

    const csv = store.exportCsv();
    expect(csv).toContain('C9_DEMO');
    expect(csv).toContain('LIVE_BOOTH');
  });
});
