import { describe, expect, it } from 'vitest';
import { SKILLS_DB } from '../src/data/generated';
import {
  allocationDistanceL1,
  applyRollsToPlayer,
  buildMultiTierMetaOpponents,
  buildQuickMetaOpponents,
  buildStressTestOpponents,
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
  pickRandomSkillTrio,
  scoreMultiTierPerOpponent,
  summarizeStressTest,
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

  it('supports sort, crit, and tank focus allocations (V5.6 Deep Finder)', () => {
    const settings = createDefaultGlobalSettings('arena');
    const rng = createRng(2026);

    for (let i = 0; i < 20; i++) {
      const sortRolls = generateRandomAllocation(24, settings, rng, 12, 'sort');
      expect(totalRolls(sortRolls)).toBe(24);
      expect(sortRolls.skillDmgPct).toBeGreaterThanOrEqual(1);
      expect(sortRolls.skillCdrPct).toBeGreaterThanOrEqual(1);
      expect(sortRolls.damageMultiPct).toBeGreaterThanOrEqual(1);

      const critRolls = generateRandomAllocation(24, settings, rng, 12, 'crit');
      expect(totalRolls(critRolls)).toBe(24);

      const tankRolls = generateRandomAllocation(24, settings, rng, 12, 'tank');
      expect(totalRolls(tankRolls)).toBe(24);
    }
  });

  it('picks 3 distinct skills respecting maxTier and level', () => {
    const rng = createRng(777);
    for (let tier = 2; tier <= 9; tier++) {
      const trio = pickRandomSkillTrio(tier, 85, rng);
      expect(trio).toHaveLength(3);
      const ids = new Set(trio.map((s) => s.id));
      expect(ids.size).toBe(3);
      for (const slot of trio) {
        expect(slot.level).toBe(85);
        expect(SKILLS_DB[slot.id].tier).toBeLessThanOrEqual(tier);
      }
    }
  });

  it('rescales hpBase accurately when applyRollsToPlayer receives hpIncludesPct: true', () => {
    const settings = createDefaultGlobalSettings('arena');
    const rng = createRng(55);
    const rolls = generateRandomAllocation(24, settings, rng, 12);
    rolls.hpPct = 6; // +90% HP at quality 1.0

    const base = createDefaultPlayerInput('dist');
    base.hpBase = 200; // already includes +100% HP => rawHpBase = 100
    base.hpPct = 100;
    base.hpIncludesPct = true;

    const candidate = applyRollsToPlayer(base, rolls, 'dist', 1.0, 'mira');
    expect(candidate.hpIncludesPct).toBe(true);
    expect(candidate.hpPct).toBe(90);
    expect(candidate.hpBase).toBeCloseTo(190, 6);
  });

  it('builds 8 balanced meta archetypes at player power keeping equipped skills and supporting powerScale', () => {
    const base = createDefaultPlayerInput('dist');
    base.baseDmg = 5_000_000;
    base.hpBase = 75_000_000;
    base.skills = [
      { id: 'barrelroll', level: 5 },
      { id: 'ghostrush', level: 5 },
      { id: 'risingblades', level: 5 },
    ];
    const opponents = buildQuickMetaOpponents(base);
    expect(opponents).toHaveLength(8);
    expect(opponents.filter((o) => o.rangeType === 'cac').length).toBeGreaterThanOrEqual(3);
    expect(opponents.filter((o) => o.rangeType === 'dist').length).toBeGreaterThanOrEqual(3);
    expect(opponents.every((o) => o.baseDmg === 5_000_000 && o.hpBase === 75_000_000)).toBe(true);
    expect(
      opponents.every((o) => o.skills.map((s) => `${s.id}:${s.level}`).join(',') === 'barrelroll:5,ghostrush:5,risingblades:5')
    ).toBe(true);
    expect(opponents.some((o) => o.name?.includes('Sort'))).toBe(true);

    // Quality 1.0 means Sort Burst gets full +360% skillDmgPct (12 * 30%)
    const sortBurst = opponents.find((o) => o.name === 'Sort Burst (Mira)')!;
    expect(sortBurst.skillDmgPct).toBe(360);

    // powerScale scales both baseDmg and hpBase
    const scaled = buildQuickMetaOpponents(base, 1.0, 1.2);
    expect(scaled.every((o) => o.baseDmg === 6_000_000 && o.hpBase === 90_000_000)).toBe(true);
  });

  it('builds 16 multi-tier meta opponents (100% + 125% + 150%) and computes weighted score', () => {
    const base = createDefaultPlayerInput('dist');
    base.baseDmg = 10_000_000;
    base.hpBase = 100_000_000;
    base.skills = [
      { id: 'barrelroll', level: 5 },
      { id: 'ghostrush', level: 5 },
      { id: 'risingblades', level: 5 },
    ];

    const bench = buildMultiTierMetaOpponents(base, 1.0);
    expect(bench.tier100Count).toBe(8);
    expect(bench.tier125Count).toBe(4);
    expect(bench.tier150Count).toBe(4);
    expect(bench.opponents).toHaveLength(16);
    expect(bench.opponents[8].baseDmg).toBeCloseTo(12_500_000, 2);
    expect(bench.opponents[12].baseDmg).toBeCloseTo(15_000_000, 2);
    expect(
      bench.opponents.every(
        (o) =>
          o.skills.map((s) => `${s.id}:${s.level}`).join(',') ===
          'barrelroll:5,ghostrush:5,risingblades:5'
      )
    ).toBe(true);

    // 8 values at 100% (min=60, avg=80), 4 at 125% (avg=70), 4 at 150% (avg=40)
    const perOpp = [60, 100, 80, 80, 80, 80, 80, 80, 70, 70, 70, 70, 40, 40, 40, 40];
    const score = scoreMultiTierPerOpponent(perOpp, bench);
    expect(score.avg100).toBeCloseTo(80, 6);
    expect(score.min100).toBeCloseTo(60, 6);
    expect(score.avg125).toBeCloseTo(70, 6);
    expect(score.avg150).toBeCloseTo(40, 6);
    expect(score.globalScore).toBeCloseTo(80 * 0.35 + 60 * 0.1 + 70 * 0.3 + 40 * 0.25, 6);
  });

  it('builds 24 stress-test opponents (100%..200%) and interpolates maxBeatenScalePct', () => {
    const base = createDefaultPlayerInput('cac');
    base.baseDmg = 1_000_000;
    base.hpBase = 10_000_000;

    const stress = buildStressTestOpponents(base, 1.0);
    expect(stress.tiers).toEqual([1.0, 1.2, 1.4, 1.6, 1.8, 2.0]);
    expect(stress.perTierCount).toBe(4);
    expect(stress.opponents).toHaveLength(24);
    expect(stress.opponents[20].baseDmg).toBeCloseTo(2_000_000, 2);

    // 100%: 90, 120%: 70, 140%: 30 -> crosses 50% exactly halfway between 120% and 140% => 130%
    const perOpp = [
      90, 90, 90, 90,
      70, 70, 70, 70,
      30, 30, 30, 30,
      10, 10, 10, 10,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ];
    const summary = summarizeStressTest(perOpp, stress.perTierCount);
    expect(summary.tiers).toHaveLength(6);
    expect(summary.tiers[0].winRate).toBeCloseTo(90, 6);
    expect(summary.maxBeatenScalePct).toBe(130);

    // Always >= 50% even at 200% => 200%
    const dom = summarizeStressTest(Array(24).fill(65), 4);
    expect(dom.maxBeatenScalePct).toBe(200);

    // Below 50% even at 100% (25%) => interpolated < 100% (50%)
    const weak = summarizeStressTest(Array(24).fill(25), 4);
    expect(weak.maxBeatenScalePct).toBe(50);
  });
});
