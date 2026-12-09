import { describe, expect, it } from 'vitest';
import { LeaderboardStore } from '../src/booth/LeaderboardStore';
import { GameEngine } from '../src/engine/GameEngine';
import {
  computeRankTier,
  computeScoutMetrics,
  getPhaseAtProgress,
  getStyleGrade,
  getStyleMultiplier,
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

describe('Combat Style & ScoringSystem', () => {
  it('scales DMC-style grades from D up to SSS with 4x multiplier', () => {
    expect(getStyleGrade(0)).toBe('D');
    expect(getStyleGrade(45)).toBe('A');
    expect(getStyleGrade(65)).toBe('S');
    expect(getStyleGrade(95)).toBe('SSS');
    expect(getStyleMultiplier('SSS')).toBe(4.0);
  });

  it('transitions waves cleanly into OMEGA BOSS phase', () => {
    expect(getPhaseAtProgress('gauntlet90', 10_000)).toBe('WAVE 1 · BREACH');
    expect(getPhaseAtProgress('gauntlet90', 40_000)).toBe('WAVE 2 · CROSSFIRE');
    expect(getPhaseAtProgress('gauntlet90', 65_000)).toBe('FINAL · OMEGA BOSS');
  });

  it('computes 5-axis Combat Scout metrics and SKYLINE LEGEND rank', () => {
    const m = computeScoutMetrics({
      mode: 'gauntlet90',
      score: 32_000,
      kills: 60,
      parries: 20,
      parryKills: 15,
      clutchDodges: 5,
      peakStylePoints: 96,
      maxCombo: 28,
      damageTaken: 1,
      bossDefeated: true,
      bossDamageDealt: 100,
      pentaKills: 2,
      survived: true,
    });
    expect(m.rank).toBe('SKYLINE LEGEND');
    expect(m.peakStyle).toBe('SSS');
    expect(m.parryScore).toBeGreaterThanOrEqual(90);
    expect(computeRankTier('blitz45', 16_000, true)).toBe('SKYLINE LEGEND');
  });
});

describe('GameEngine 1v50 Parry & Boss Combat', () => {
  it('deflects enemy projectiles on slash, triggers hitstop, and resets dash cooldown', () => {
    const engine = new GameEngine();
    engine.startMatch('RONIN_TEST', 'blitz45', false);
    for (let i = 0; i < 60; i++) engine.update(50);
    expect(engine.state).toBe('playing');

    // Put dash on cooldown and spawn an enemy orb right in front of player
    engine.player.dashCooldownMs = 700;
    const px = engine.player.x;
    const py = engine.player.y;
    engine.projectiles.push({
      id: 'test_orb',
      x: px + 65,
      y: py,
      vx: -300,
      vy: 0,
      radius: 10,
      friendly: false,
      parried: false,
      piercing: false,
      damage: 1,
      lifeMs: 0,
      maxLifeMs: 3000,
      color: '#ff6b35',
      hitIds: [],
    });

    engine.setPointer(px + 120, py, true);
    engine.triggerSlash();

    expect(engine.parries).toBe(1);
    expect(engine.hitstopMs).toBeGreaterThan(0);
    expect(engine.player.dashCooldownMs).toBe(0);
    expect(engine.projectiles[0].friendly).toBe(true);
    expect(engine.projectiles[0].piercing).toBe(true);
  });

  it('grants clutch dodge bonus when dashing near incoming enemy bullets', () => {
    const engine = new GameEngine();
    engine.startMatch('DODGE_TEST', 'blitz45', false);
    for (let i = 0; i < 60; i++) engine.update(50);

    const px = engine.player.x;
    const py = engine.player.y;
    engine.projectiles.push({
      id: 'near_orb',
      x: px + 50,
      y: py,
      vx: -250,
      vy: 0,
      radius: 10,
      friendly: false,
      parried: false,
      piercing: false,
      damage: 1,
      lifeMs: 0,
      maxLifeMs: 3000,
      color: '#ff6b35',
      hitIds: [],
    });

    engine.setPointer(px, py - 200, true);
    engine.triggerDash();

    expect(engine.clutchDodges).toBe(1);
    expect(engine.player.invulnMs).toBeGreaterThan(0);
  });

  it('spawns OMEGA WARDEN boss in final phase and completes match cleanly', () => {
    let finished = false;
    const engine = new GameEngine({
      onMatchComplete: () => {
        finished = true;
      },
    });
    engine.startMatch('BOSS_TEST', 'blitz45', false);
    for (let i = 0; i < 60; i++) engine.update(50);

    // Keep player invulnerable to simulate full 45s survival to boss spawn & finish
    let sawBoss = false;
    for (let i = 0; i < 950; i++) {
      engine.player.invulnMs = 500;
      engine.update(50);
      if (engine.getActiveBoss()) sawBoss = true;
    }

    expect(sawBoss).toBe(true);
    expect(engine.state).toBe('summary');
    expect(finished).toBe(true);
  });
});

describe('LeaderboardStore offline persistence', () => {
  it('persists combat scores, tracks boss slays, and exports valid CSV', () => {
    const store = new LeaderboardStore(new MemoryStorage());
    store.clearAll();
    const m = computeScoutMetrics({
      mode: 'gauntlet90',
      score: 26_400,
      kills: 51,
      parries: 17,
      parryKills: 12,
      clutchDodges: 4,
      peakStylePoints: 88,
      maxCombo: 24,
      damageTaken: 1,
      bossDefeated: true,
      bossDamageDealt: 96,
      pentaKills: 1,
      survived: true,
    });
    const res = store.recordMatch({
      id: 'combat_1',
      playerName: 'C9_RONIN',
      mode: 'gauntlet90',
      score: 26_400,
      timestamp: Date.now(),
      metrics: m,
      isNewRecord: true,
      leaderboardRank: 1,
      survived: true,
    });

    expect(res.rank).toBe(1);
    expect(store.getBoothHighlights().bossSlays).toBe(1);
    const csv = store.exportCsv();
    expect(csv).toContain('C9_RONIN');
    expect(csv).toContain('YES');
  });
});
