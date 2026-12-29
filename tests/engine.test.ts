import { describe, expect, it } from 'vitest';
import { computeFairyBonus, FAIRY_PRESETS } from '../src/data/fairies';
import {
  AGES,
  ARENA_LEAGUES,
  ASCENSION_MULTS,
  DATA_VERSION,
  FAIRY_UPGRADE_COSTS,
  GUILD_TECH_COMBAT_NODES,
  GUILD_WAR_CONFIG,
  ITEM_TOTAL_COUNT,
  MOUNTS_DB,
  PETS_DB,
  PLAYER_TECH_COMBAT_NODES,
  PVP_CONFIG,
  RARITIES,
  SECONDARY_STATS,
  SETS_DB,
  SKILLS_DB,
  SKILL_PASSIVES,
  SKINS_CATALOG,
  WEAPONS,
} from '../src/data/generated';
import {
  computeKinematics,
  computeTheoretics,
  createDefaultGlobalSettings,
  createDefaultPlayerInput,
  formatNumber,
  parsePowerValue,
  resolveFighter,
  simulateBatch,
  simulateSingleCombat,
} from '../src/engine';

describe('V2 generated data integrity', () => {
  it('contains expected counts and version from 1vcian V2', () => {
    expect(DATA_VERSION).toBe('2026_12_21_11_23');
    expect(AGES).toHaveLength(13);
    expect(RARITIES).toHaveLength(9);
    expect(Object.keys(SKILLS_DB)).toHaveLength(27);
    expect(Object.keys(SKILL_PASSIVES)).toHaveLength(9);
    expect(WEAPONS).toHaveLength(78);
    expect(WEAPONS.every((w) => w.attackDuration === 1.5)).toBe(true);
    expect(Object.keys(SECONDARY_STATS)).toHaveLength(13);
    expect(SECONDARY_STATS.SkillCooldownMulti.max).toBe(0.07);
    expect(ASCENSION_MULTS).toEqual([1, 50, 2500, 125000]);
    expect(ARENA_LEAGUES).toHaveLength(8);
    expect(PVP_CONFIG.arenaTimerSeconds).toBe(60);
    expect(PVP_CONFIG.guildWarTimerSeconds).toBe(120);
    expect(PVP_CONFIG.defaultHpMultiplier).toBe(5);
    expect(GUILD_WAR_CONFIG.minMembersDefeatedForReset).toBe(5);
    expect(GUILD_WAR_CONFIG.maxMembersDefeatedForReset).toBe(45);
    expect(ITEM_TOTAL_COUNT).toBe(296);
    expect(PETS_DB).toHaveLength(34);
    expect(MOUNTS_DB).toHaveLength(21);
    expect(SKINS_CATALOG).toHaveLength(125);
    expect(SETS_DB).toHaveLength(33);
    expect(FAIRY_UPGRADE_COSTS).toHaveLength(19);
    expect(PLAYER_TECH_COMBAT_NODES).toHaveLength(15);
    expect(GUILD_TECH_COMBAT_NODES).toHaveLength(17);
  });
});

describe('Number formatting and parsing', () => {
  it('supports units up to T, Qa, Qi', () => {
    expect(parsePowerValue('600T')).toBe(6e14);
    expect(parsePowerValue('1.5Qa')).toBe(1.5e15);
    expect(parsePowerValue('2,25qi')).toBe(2.25e18);
    expect(formatNumber(6e14)).toBe('600T');
    expect(formatNumber(1.5e15)).toBe('1.5Qa');
    expect(formatNumber(2.25e18)).toBe('2.25Qi');
  });
});

describe('Fairies (Lv. 20, 24 slots, floored steps)', () => {
  it('computes Mira bonus by floored 5% HP steps', () => {
    const r105 = computeFairyBonus(FAIRY_PRESETS.mira, { hpPct: 105 }, 'cac');
    expect(r105.active).toBe(true);
    expect(r105.steps).toBe(21);
    expect(r105.bonusPct).toBeCloseTo(144.06, 2);

    const r104 = computeFairyBonus(FAIRY_PRESETS.mira, { hpPct: 104 }, 'cac');
    expect(r104.steps).toBe(20);
    expect(r104.bonusPct).toBeCloseTo(137.2, 2);
  });

  it('applies Tira only on ranged builds and feeds GeneralCompounding', () => {
    const cacBonus = computeFairyBonus(FAIRY_PRESETS.tira, { attackSpeedPct: 80 }, 'cac');
    expect(cacBonus.active).toBe(false);
    expect(cacBonus.bonusPct).toBe(0);

    const distBonus = computeFairyBonus(FAIRY_PRESETS.tira, { attackSpeedPct: 85 }, 'dist');
    expect(distBonus.active).toBe(true);
    expect(distBonus.steps).toBe(8);
    expect(distBonus.bonusPct).toBeCloseTo(35.6, 2);

    const settings = createDefaultGlobalSettings('arena');
    const p = createDefaultPlayerInput('dist');
    p.baseDmg = 1000;
    p.damageMultiPct = 20;
    p.attackSpeedPct = 80; // 8 steps * 4.45% = 35.6%
    p.fairyId = 'tira';
    const resolved = resolveFighter(p, settings);
    expect(resolved.combatBaseDmg).toBeCloseTo(1000 * 1.2 * 1.356, 3);
  });

  it('applies Lora double chance bonus and caps effective doubleChance at 100%', () => {
    const bonus = computeFairyBonus(FAIRY_PRESETS.lora, { lifeStealPct: 75 }, 'cac');
    expect(bonus.steps).toBe(7);
    expect(bonus.bonusPct).toBe(70);

    const settings = createDefaultGlobalSettings('arena');
    const p = createDefaultPlayerInput('cac');
    p.lifeStealPct = 80; // +80% double
    p.doubleChancePct = 40; // 40 + 80 = 120% -> capped at 1.0
    p.fairyId = 'lora';
    const resolved = resolveFighter(p, settings);
    expect(resolved.doubleChance).toBe(1);
  });
});

describe('Theoretical stats (bugs fixed)', () => {
  it('never reduces attacker DPS by their own block chance', () => {
    const settings = createDefaultGlobalSettings('arena');
    const base = createDefaultPlayerInput('cac');
    base.baseDmg = 1000;
    base.damageMultiPct = 50;
    base.meleeDmgPct = 100;
    base.blockPct = 0;

    const withBlock = { ...base, blockPct: 60 };
    const t0 = computeTheoretics(resolveFighter(base, settings));
    const t1 = computeTheoretics(resolveFighter(withBlock, settings));

    expect(t0.baseHitDmg).toBeCloseTo(1000 * 1.5 * 2.0, 3); // GeneralCompounding
    expect(t1.dpsTotal).toBeCloseTo(t0.dpsTotal, 6);

    const vsBlocker = computeTheoretics(resolveFighter(base, settings), 0.5);
    expect(vsBlocker.dpsTotal).toBeCloseTo(t0.dpsTotal * 0.5, 6);
  });
});

describe('DES combat simulator rules', () => {
  it('uses global x5 HP in both Arena and Guild War (no x2.6 melee scaling)', () => {
    const arenaSettings = createDefaultGlobalSettings('arena');
    const gwSettings = createDefaultGlobalSettings('guild_war');
    const melee = createDefaultPlayerInput('cac');
    melee.hpBase = 1000;

    expect(resolveFighter(melee, arenaSettings).maxHp).toBe(5000);
    expect(resolveFighter(melee, gwSettings).maxHp).toBe(5000);
    expect(arenaSettings.matchTimerSeconds).toBe(60);
    expect(gwSettings.matchTimerSeconds).toBe(120);
  });

  it('respects 60s arena timer and 120s guild war timer', () => {
    const p1 = createDefaultPlayerInput('cac');
    const p2 = createDefaultPlayerInput('cac');
    p1.baseDmg = 1;
    p2.baseDmg = 1;
    p1.hpBase = 1_000_000;
    p2.hpBase = 1_000_000;

    const arenaSettings = createDefaultGlobalSettings('arena');
    const arenaRes = simulateSingleCombat(
      resolveFighter(p1, arenaSettings),
      resolveFighter(p2, arenaSettings),
      arenaSettings,
      { seed: 7 }
    );
    expect(arenaRes.timedOut).toBe(true);
    expect(arenaRes.duration).toBe(60);

    const gwSettings = createDefaultGlobalSettings('guild_war');
    const gwRes = simulateSingleCombat(
      resolveFighter(p1, gwSettings),
      resolveFighter(p2, gwSettings),
      gwSettings,
      { seed: 7 }
    );
    expect(gwRes.timedOut).toBe(true);
    expect(gwRes.duration).toBe(120);
  });

  it('casts skills at t+3s and starts buff/Drone CD after duration expires', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.arenaSize = 0;
    const p1 = createDefaultPlayerInput('cac');
    p1.baseDmg = 1;
    p1.hpBase = 1e12;
    p1.skills = [
      { id: 'arrows', level: 1 }, // instant, cd=7 -> casts at 3, 10, 17, 24, 31, 38, 45, 52, 59
      { id: 'highermorale', level: 1 }, // buff_atk_hp, dur=8, cd=8 -> casts at 3, 19, 35, 51
      { id: 'drone', level: 1 }, // dot, dur=10, cd=8 -> casts at 3, 21, 39, 57
    ];

    const p2 = createDefaultPlayerInput('cac');
    p2.baseDmg = 0;
    p2.hpBase = 1e12;

    const res = simulateSingleCombat(
      resolveFighter(p1, settings),
      resolveFighter(p2, settings),
      settings,
      { seed: 1, recordEvents: true }
    );

    const castsOf = (id: string) =>
      (res.events ?? [])
        .filter((e) => e.actor === 'p1' && e.kind === 'skill_cast' && e.skillId === id)
        .map((e) => Number(e.t.toFixed(3)));

    expect(castsOf('arrows').slice(0, 3)).toEqual([3, 10, 17]);
    expect(castsOf('highermorale').slice(0, 3)).toEqual([3, 19, 35]);
    expect(castsOf('drone').slice(0, 3)).toEqual([3, 21, 39]);

    // Drone ticks 10 times per cast (4 casts in 60s: t=3,21,39 full 10 ticks; t=57 -> 4 ticks at 57,58,59,60)
    expect(res.p1.dotTicks).toBe(34);
  });

  it('buffs attacker ATK without dealing DoT damage to opponent', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.arenaSize = 0;
    settings.matchTimerSeconds = 10;

    const p1 = createDefaultPlayerInput('cac');
    p1.baseDmg = 100;
    p1.hpBase = 1e9;
    p1.skills = [{ id: 'berserk', level: 1 }]; // +1280 ATK buff for 10s, NO DoT

    const p2 = createDefaultPlayerInput('cac');
    p2.baseDmg = 0;
    p2.hpBase = 1e9;

    const res = simulateSingleCombat(
      resolveFighter(p1, settings),
      resolveFighter(p2, settings),
      settings,
      { seed: 42, recordEvents: true }
    );

    expect(res.p1.skillDmg).toBe(0);
    expect(res.p1.dotTicks).toBe(0);
    const buffedHit = (res.events ?? []).find(
      (e) => e.actor === 'p1' && e.kind === 'attack_hit' && e.t > 3.5
    );
    expect(buffedHit?.amount).toBeCloseTo(100 + 1280, 3);
  });

  it('skills cannot crit, do not trigger lifesteal, and can be blocked', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.arenaSize = 100; // prevent melee attacks so only skills hit
    settings.moveSpeed = 0;
    settings.matchTimerSeconds = 10;

    const p1 = createDefaultPlayerInput('cac');
    p1.baseDmg = 0;
    p1.hpBase = 1e8;
    p1.critChancePct = 100;
    p1.critDmgPct = 500;
    p1.lifeStealPct = 100;
    p1.skills = [{ id: 'deathstar', level: 1 }]; // 20B instant at t=3

    const p2NoBlock = createDefaultPlayerInput('cac');
    p2NoBlock.baseDmg = 0;
    p2NoBlock.hpBase = 1e12;
    p2NoBlock.blockPct = 0;

    const rNoBlock = simulateSingleCombat(
      resolveFighter(p1, settings),
      resolveFighter(p2NoBlock, settings),
      settings,
      { seed: 10 }
    );
    expect(rNoBlock.p1.skillDmg).toBe(20_000_000_000);
    expect(rNoBlock.p1.crits).toBe(0);
    expect(rNoBlock.p1.healingFromLifesteal).toBe(0);

    const p2FullBlock = { ...p2NoBlock, blockPct: 100 };
    const rBlocked = simulateSingleCombat(
      resolveFighter(p1, settings),
      resolveFighter(p2FullBlock, settings),
      settings,
      { seed: 10 }
    );
    expect(rBlocked.p1.skillDmg).toBe(0);
    expect(rBlocked.p1.skillHitsBlocked).toBeGreaterThan(0);
  });

  it('rolls block independently for each hit of a double attack', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.arenaSize = 0;
    settings.matchTimerSeconds = 120;
    settings.useSkills = false;

    const p1 = createDefaultPlayerInput('cac');
    p1.baseDmg = 100;
    p1.hpBase = 1e12;
    p1.doubleChancePct = 100;

    const p2 = createDefaultPlayerInput('cac');
    p2.baseDmg = 0;
    p2.hpBase = 1e12;
    p2.blockPct = 50;

    // Accumulate over multiple seeds to observe independent per-hit blocking
    let totalAttempts = 0;
    let totalBlocked = 0;
    const blockedCountsPerPair = new Set<number>();

    for (let s = 1; s <= 25; s++) {
      const res = simulateSingleCombat(
        resolveFighter(p1, settings),
        resolveFighter(p2, settings),
        settings,
        { seed: s, recordEvents: true }
      );
      totalAttempts += res.p1.hitsAttempted;
      totalBlocked += res.p1.hitsBlocked;

      const hitEvents = (res.events ?? []).filter(
        (e) =>
          e.actor === 'p1' &&
          (e.kind === 'attack_hit' || e.kind === 'attack_crit' || e.kind === 'attack_block')
      );
      for (let i = 0; i + 1 < hitEvents.length; i += 2) {
        const b0 = hitEvents[i].kind === 'attack_block' ? 1 : 0;
        const b1 = hitEvents[i + 1].kind === 'attack_block' ? 1 : 0;
        blockedCountsPerPair.add(b0 + b1);
      }
    }

    expect(blockedCountsPerPair.has(0)).toBe(true);
    expect(blockedCountsPerPair.has(1)).toBe(true);
    expect(blockedCountsPerPair.has(2)).toBe(true);
    const ratio = totalBlocked / totalAttempts;
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.55);
  });

  it('delays ranged hit impact by projectile flight time when enabled', () => {
    const p1 = createDefaultPlayerInput('dist');
    p1.baseDmg = 100;
    p1.hpBase = 1e9;
    p1.windupOverride = 0.5;
    p1.recoveryOverride = 1.0;
    p1.rangeOverride = 10;
    p1.projectileSpeedOverride = 20;

    const p2 = createDefaultPlayerInput('dist');
    p2.baseDmg = 0;
    p2.hpBase = 1e9;
    p2.rangeOverride = 10;

    const sOff = createDefaultGlobalSettings('arena');
    sOff.arenaSize = 10;
    sOff.useProjectiles = false;
    sOff.useSkills = false;

    const sOn = { ...sOff, useProjectiles: true };

    const rOff = simulateSingleCombat(
      resolveFighter(p1, sOff),
      resolveFighter(p2, sOff),
      sOff,
      { seed: 3, recordEvents: true }
    );
    const rOn = simulateSingleCombat(
      resolveFighter(p1, sOn),
      resolveFighter(p2, sOn),
      sOn,
      { seed: 3, recordEvents: true }
    );

    const hitOff = (rOff.events ?? []).find((e) => e.actor === 'p1' && e.kind === 'attack_hit')!;
    const hitOn = (rOn.events ?? []).find((e) => e.actor === 'p1' && e.kind === 'attack_hit')!;

    expect(hitOff.t).toBeCloseTo(0.5, 4);
    expect(hitOn.t).toBeCloseTo(0.5 + 10 / 20, 4);
    expect(hitOn.t).toBeGreaterThan(hitOff.t);
  });

  it('is strictly deterministic with the same seed', () => {
    const settings = createDefaultGlobalSettings('arena');
    const p1 = resolveFighter(
      { ...createDefaultPlayerInput('cac'), skills: [{ id: 'highermorale', level: 50 }] },
      settings
    );
    const p2 = resolveFighter(
      { ...createDefaultPlayerInput('dist'), skills: [{ id: 'drone', level: 50 }] },
      settings
    );

    const r1 = simulateSingleCombat(p1, p2, settings, { seed: 9999 });
    const r2 = simulateSingleCombat(p1, p2, settings, { seed: 9999 });
    expect(r1).toEqual(r2);
  });

  it('simulates 10,000 combats quickly (< 1500ms)', () => {
    const settings = createDefaultGlobalSettings('arena');
    const p1 = resolveFighter(
      {
        ...createDefaultPlayerInput('cac'),
        critChancePct: 60,
        critDmgPct: 300,
        doubleChancePct: 50,
        lifeStealPct: 20,
        skills: [{ id: 'highermorale', level: 80 }],
      },
      settings
    );
    const p2 = resolveFighter(
      {
        ...createDefaultPlayerInput('dist'),
        critChancePct: 50,
        critDmgPct: 250,
        blockPct: 15,
        attackSpeedPct: 60,
        skills: [{ id: 'drone', level: 80 }],
      },
      settings
    );

    const batch = simulateBatch(p1, p2, settings, 10_000, 1234);
    expect(batch.simulations).toBe(10_000);
    expect(batch.wins1 + batch.wins2 + batch.draws).toBe(10_000);
    expect(batch.elapsedMs).toBeLessThan(1500);
  });

  it('tracks kinematics positions consistently with distance across all phases', () => {
    const k = computeKinematics(20, 2, 0.3, 7.0);
    for (const t of [0, 1, 2, 3.25, 4, 5, 6.6, 10]) {
      const pos = k.getPositionsAt(t);
      expect(pos.x2 - pos.x1).toBeCloseTo(pos.distance, 6);
      expect(pos.distance).toBeCloseTo(k.getDistanceAt(t), 6);
      expect(pos.x1).toBeGreaterThanOrEqual(0);
      expect(pos.x2).toBeLessThanOrEqual(20);
    }
    // After t1 = (20 - 7) / 4 = 3.25s, ranged fighter (p2) stays put while melee (p1) closes in
    const atT1 = k.getPositionsAt(3.25);
    const atT2 = k.getPositionsAt(8);
    expect(atT2.x2).toBeCloseTo(atT1.x2, 6);
    expect(atT2.x1).toBeGreaterThan(atT1.x1);
    expect(atT2.distance).toBeCloseTo(0.3, 6);
  });

  it('exposes disjoint double hit damage, maxHp/launchTime on events, and batch averages', () => {
    const settings = createDefaultGlobalSettings('arena');
    const p1 = resolveFighter(
      {
        ...createDefaultPlayerInput('dist'),
        baseDmg: 1000,
        hpBase: 25_000,
        critChancePct: 50,
        critDmgPct: 200,
        doubleChancePct: 80,
        rangeOverride: 10,
        projectileSpeedOverride: 20,
        skills: [{ id: 'highermorale', level: 10 }],
      },
      settings
    );
    const p2 = resolveFighter(
      {
        ...createDefaultPlayerInput('cac'),
        baseDmg: 1000,
        hpBase: 25_000,
        skills: [{ id: 'drone', level: 10 }],
      },
      settings
    );

    const single = simulateSingleCombat(p1, p2, settings, { seed: 42, recordEvents: true });
    const primaryNormal = single.p1.normalDmg - single.p1.doubleNormalDmg;
    const primaryCrit = single.p1.critDmg - single.p1.doubleCritDmg;
    const doubleTotal = single.p1.doubleNormalDmg + single.p1.doubleCritDmg;
    expect(primaryNormal).toBeGreaterThanOrEqual(0);
    expect(primaryCrit).toBeGreaterThanOrEqual(0);
    expect(primaryNormal + primaryCrit + doubleTotal).toBeCloseTo(
      single.p1.normalDmg + single.p1.critDmg,
      4
    );

    const hitEvent = (single.events ?? []).find(
      (e) => e.actor === 'p1' && (e.kind === 'attack_hit' || e.kind === 'attack_crit' || e.kind === 'attack_block')
    );
    expect(hitEvent).toBeDefined();
    expect(hitEvent?.launchTime).toBeDefined();
    expect(hitEvent!.t).toBeGreaterThan(hitEvent!.launchTime!);
    expect(hitEvent?.p1MaxHp).toBeGreaterThan(0);
    expect(hitEvent?.p2MaxHp).toBeGreaterThan(0);

    const batch = simulateBatch(p1, p2, settings, 200, 123);
    expect(
      batch.p1Avg.primaryNormalDmg +
        batch.p1Avg.primaryCritDmg +
        batch.p1Avg.doubleDmg +
        batch.p1Avg.skillDmg
    ).toBeCloseTo(batch.p1Avg.totalDmg, 4);
    expect(batch.p1Avg.dps).toBeCloseTo(
      batch.p1Avg.totalDmg / Math.max(1e-9, batch.avgDuration),
      4
    );
    expect(batch.p2Avg.totalDmg).toBeGreaterThan(0);
  });

  it('supports initialHp override without lowering maxHp and records lifestealHeal', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.arenaSize = 0;
    settings.useSkills = false;
    settings.matchTimerSeconds = 10;

    const p1 = resolveFighter(
      {
        ...createDefaultPlayerInput('cac'),
        baseDmg: 10_000,
        hpBase: 100_000, // maxHp = 500_000
        lifeStealPct: 100,
      },
      settings
    );
    const p2 = resolveFighter(
      {
        ...createDefaultPlayerInput('cac'),
        baseDmg: 0,
        hpBase: 1_000_000,
      },
      settings
    );

    const res = simulateSingleCombat(p1, p2, settings, {
      seed: 1,
      recordEvents: true,
      initialHp1: 50_000,
    });

    // Survivor heals back ABOVE initialHp1 toward real maxHp (500_000)
    expect(res.p1.finalMaxHp).toBe(500_000);
    expect(res.p1.finalHp).toBeGreaterThan(50_000);
    const lsEvent = (res.events ?? []).find((e) => e.actor === 'p1' && (e.lifestealHeal ?? 0) > 0);
    expect(lsEvent).toBeDefined();
  });

  it('multiplies skillDmgTechPct separately on both skill DMG and skill HP buffs', () => {
    const settings = createDefaultGlobalSettings('arena');
    const base = createDefaultPlayerInput('cac');
    base.skills = [{ id: 'highermorale', level: 1 }]; // 8M dmg, 64M hp
    base.skillDmgPct = 50; // x1.5
    base.skillDmgTechPct = 100; // x2.0 separate layer
    const resolved = resolveFighter(base, settings);
    expect(resolved.skills[0].dmg).toBeCloseTo(8_000_000 * 1.5 * 2.0, 2);
    expect(resolved.skills[0].hp).toBeCloseTo(64_000_000 * 1.5 * 2.0, 2);
  });

  it('resolves simultaneous lethal skill casts as a draw and tags combat_end winner', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.arenaSize = 100;
    settings.moveSpeed = 0;
    const base = createDefaultPlayerInput('cac');
    base.baseDmg = 0;
    base.hpBase = 100; // maxHp = 500
    base.skills = [{ id: 'deathstar', level: 1 }]; // 20B instant at t=3
    const f = resolveFighter(base, settings);
    const res = simulateSingleCombat(f, f, settings, { seed: 42, recordEvents: true });
    expect(res.winner).toBe('draw');
    const endEv = (res.events ?? []).find((e) => e.kind === 'combat_end');
    expect(endEv?.winner).toBe('draw');
  });

  it('keeps mirror matchups strictly fair (alternating tie-breaking & simultaneous KOs)', () => {
    const settings = createDefaultGlobalSettings('arena');
    settings.arenaSize = 0;
    settings.useSkills = false;
    const f = resolveFighter(
      {
        ...createDefaultPlayerInput('cac'),
        baseDmg: 100,
        hpBase: 200, // maxHp = 1000
        critChancePct: 50,
        critDmgPct: 200,
      },
      settings
    );

    const batch = simulateBatch(f, f, settings, 1000, 42);
    expect(Math.abs(batch.winRate1 - batch.winRate2)).toBeLessThan(8);
  });

  it('prevents double-counting hpPct when hpIncludesPct is true and applies fairy % PV delta cleanly', () => {
    const settings = createDefaultGlobalSettings('arena');
    const base = createDefaultPlayerInput('cac');
    base.hpBase = 115e12;
    base.hpPct = 109;
    base.hpIncludesPct = true;
    base.fairyId = 'none';

    const resolved = resolveFighter(base, settings);
    expect(resolved.hpBeforeMult).toBeCloseTo(115e12, -2);
    expect(resolved.maxHp).toBeCloseTo(115e12 * settings.hpMult, -2);

    // Custom fairy adds +50% PV on top of the unboosted rawHpBase
    const withFairy = resolveFighter(
      {
        ...base,
        fairyId: 'custom',
        customFairy: {
          id: 'custom',
          name: 'HpTest',
          level: 20,
          description: 'Test',
          sourceStat: 'hpPct',
          stepSize: 10,
          bonusPerStep: 5, // floor(109/10) = 10 steps => +50%
          targetStat: 'hpPct',
        },
      },
      settings
    );
    const rawHp = 115e12 / 2.09;
    expect(withFairy.hpBeforeMult).toBeCloseTo(rawHp * (1 + (109 + 50) / 100), -2);
  });
});
