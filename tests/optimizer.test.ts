import { describe, expect, it } from 'vitest';
import {
  allocationDistanceL1,
  applyRollsToPlayer,
  createDefaultGlobalSettings,
  createDefaultPlayerInput,
  createRng,
  evaluate1v1Candidate,
  evaluateAgainstGauntlet,
  generateRandomAllocation,
  getMaxRollsForStat,
  LruCache,
  mutateAllocation,
  OPTIMIZER_STATS,
  totalRolls,
} from '../src/engine';

describe('Optimizer engine (Palier 3)', () => {
  it('generates and mutates 24-slot builds respecting max 12 per stat and disabled flags', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.useBlock = false;
    settings.useRegen = false;
    const rng = createRng(42);

    for (let i = 0; i < 40; i++) {
      const alloc = generateRandomAllocation(24, settings, rng, 12);
      expect(totalRolls(alloc)).toBe(24);
      expect(alloc.blockPct).toBe(0);
      expect(alloc.regenPct).toBe(0);
      for (const def of OPTIMIZER_STATS) {
        expect(alloc[def.key]).toBeLessThanOrEqual(getMaxRollsForStat(def.key, settings, 12));
      }

      const mutated = mutateAllocation(alloc, 2, settings, rng, 12);
      expect(totalRolls(mutated)).toBe(24);
      expect(mutated.blockPct).toBe(0);
      expect(mutated.regenPct).toBe(0);
      for (const def of OPTIMIZER_STATS) {
        expect(mutated[def.key]).toBeLessThanOrEqual(getMaxRollsForStat(def.key, settings, 12));
      }
      if (mutated.critDmgPct > 0) {
        expect(mutated.critChancePct).toBeGreaterThan(0);
      }
    }
  });

  it('evicts oldest entries and tracks hits in LruCache', () => {
    const cache = new LruCache<string, number>(10);
    for (let i = 0; i < 10; i++) cache.set(`k${i}`, i);
    expect(cache.size).toBe(10);
    expect(cache.get('k0')).toBe(0); // refresh k0
    cache.set('k10', 10); // should evict k1
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.get('k0')).toBe(0);
    expect(cache.hits).toBe(2);
    expect(cache.misses).toBe(1);
  });

  it('evaluates symmetric 1v1 mirror matchups with balanced winrate (no cooldown asymmetry)', () => {
    const settings = createDefaultGlobalSettings('arena');
    const base = createDefaultPlayerInput('cac');
    base.baseDmg = 2_000_000;
    base.hpBase = 10_000_000;
    base.critChancePct = 50;
    base.critDmgPct = 200;
    base.doubleChancePct = 50;
    base.attackSpeedPct = 80;
    base.skills = [{ id: 'highermorale', level: 50 }];

    const res = evaluate1v1Candidate(base, base, settings, 1000, 123);
    // In a deterministic simultaneous-tick mirror, p1 only has a slight first-mover edge on exact KO ticks
    expect(res.winRate).toBeGreaterThan(42);
    expect(res.winRate).toBeLessThan(65);
  });

  it('computes L1 distance and Gauntlet composite score accurately', () => {
    const settings = createDefaultGlobalSettings('arena');
    const rng = createRng(99);
    const a = generateRandomAllocation(24, settings, rng, 12);
    const b = mutateAllocation(a, 1, settings, rng, 12);
    expect(allocationDistanceL1(a, a)).toBe(0);
    expect(allocationDistanceL1(a, b)).toBeGreaterThanOrEqual(0);

    const base = createDefaultPlayerInput('dist');
    base.baseDmg = 1_000_000;
    base.hpBase = 20_000_000;
    const cand = applyRollsToPlayer(base, a, 'dist', 1, 'tira');
    const opp1 = applyRollsToPlayer(base, b, 'cac', 0.65, 'lora');
    const opp2 = applyRollsToPlayer(base, a, 'dist', 0.65, 'tira');

    const evalRes = evaluateAgainstGauntlet(cand, [opp1, opp2], settings, 50, 777);
    expect(evalRes.perOpponent).toHaveLength(2);
    expect(evalRes.score).toBeCloseTo(
      evalRes.avgWinRate * 0.5 + evalRes.minWinRate * 0.3 + evalRes.maxWinRate * 0.2,
      4
    );
  });

  it('preserves customFairy when fairyId is custom or omitted', () => {
    const settings = createDefaultGlobalSettings('arena');
    const rng = createRng(12);
    const rolls = generateRandomAllocation(24, settings, rng, 12);
    const base = createDefaultPlayerInput('dist');
    base.fairyId = 'custom';
    base.customFairy = {
      id: 'custom',
      name: 'SaisonTest',
      level: 20,
      description: 'Test',
      sourceStat: 'hpPct',
      stepSize: 5,
      bonusPerStep: 5,
      targetStat: 'lifeStealPct',
    };

    const preserved = applyRollsToPlayer(base, rolls, 'dist', 1, 'custom');
    expect(preserved.customFairy?.name).toBe('SaisonTest');

    const cleared = applyRollsToPlayer(base, rolls, 'dist', 1, 'lora');
    expect(cleared.customFairy).toBeNull();
    expect(cleared.fairyId).toBe('lora');
  });
});
