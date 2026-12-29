import {
  computeFairyBonus,
  FAIRY_PRESETS,
  type FairyBonusResult,
  type FairyStatKey,
} from '../data/fairies';
import {
  ASCENSION_MULTS,
  DEFAULT_WEAPON_PROFILES,
  ITEM_BALANCING,
  SKILLS_DB,
  WEAPONS_BY_ID,
} from '../data/generated';
import type {
  GlobalCombatSettings,
  PlayerInput,
  ResolvedFighter,
  ResolvedSkill,
  TheoreticalStats,
} from './types';

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function getLevelValue(curve: readonly number[], level: number): number {
  if (curve.length === 0) return 0;
  const idx = Math.max(0, Math.min(curve.length - 1, Math.round(level) - 1));
  return curve[idx] ?? 0;
}

export function resolveFighter(
  input: PlayerInput,
  settings: GlobalCombatSettings
): ResolvedFighter {
  const effectivePct: Record<FairyStatKey, number> = {
    damageMultiPct: input.damageMultiPct,
    meleeDmgPct: input.meleeDmgPct,
    rangedDmgPct: input.rangedDmgPct,
    hpPct: input.hpPct,
    critChancePct: input.critChancePct,
    critDmgPct: input.critDmgPct,
    blockPct: input.blockPct,
    lifeStealPct: input.lifeStealPct,
    doubleChancePct: input.doubleChancePct,
    attackSpeedPct: input.attackSpeedPct,
    skillDmgPct: input.skillDmgPct,
    skillCdrPct: input.skillCdrPct,
    regenPct: input.regenPct,
  };

  let fairyBonus: FairyBonusResult = {
    active: false,
    steps: 0,
    bonusPct: 0,
    targetStat: null,
  };

  if (settings.useFairies) {
    const fairy = input.customFairy ?? FAIRY_PRESETS[input.fairyId ?? 'none'];
    fairyBonus = computeFairyBonus(fairy, input, input.rangeType);
    if (fairyBonus.active && fairyBonus.targetStat) {
      effectivePct[fairyBonus.targetStat] += fairyBonus.bonusPct;
    }
  }

  // Damage layers (V2 SecondaryStatLibrary):
  // DamageMulti (Layer: None) * Melee/RangedDamageMulti (Layer: GeneralCompounding)
  const styleDmgPct =
    input.rangeType === 'cac' ? effectivePct.meleeDmgPct : effectivePct.rangedDmgPct;
  const combatBaseDmg =
    input.baseDmg *
    (1 + effectivePct.damageMultiPct / 100) *
    (1 + styleDmgPct / 100);

  // HP (global hpMult = 5 in PvP, validated on live game)
  // If hpBase comes from the in-game sheet where % PV is already applied, strip input.hpPct first
  // so % PV is never double-counted (and fairy bonus % PV can still stack cleanly if any).
  const rawHpBase = input.hpIncludesPct
    ? input.hpBase / (1 + Math.max(0, input.hpPct) / 100)
    : input.hpBase;
  const hpBeforeMult = rawHpBase * (1 + effectivePct.hpPct / 100);
  const maxHp = Math.max(1, hpBeforeMult * settings.hpMult);
  const regenPerSec = settings.useRegen
    ? hpBeforeMult * (effectivePct.regenPct / 100)
    : 0;

  const critChance = clamp01(effectivePct.critChancePct / 100);
  const critDmg = Math.max(0, effectivePct.critDmgPct / 100);
  const blockChance = settings.useBlock ? clamp01(effectivePct.blockPct / 100) : 0;
  const lifeSteal = Math.max(0, effectivePct.lifeStealPct / 100);
  const doubleChance = clamp01(effectivePct.doubleChancePct / 100);

  // Weapon timings & projectile speed
  const weapon = input.weaponId ? WEAPONS_BY_ID[input.weaponId] : undefined;
  const profile = DEFAULT_WEAPON_PROFILES[input.rangeType];
  const rawWindup = input.windupOverride ?? weapon?.windupTime ?? profile.windupTime;
  const rawRecovery = input.recoveryOverride ?? weapon?.recoveryTime ?? profile.recoveryTime;
  const fixedInt =
    input.rangeType === 'cac' ? settings.cacFixedInt : settings.distFixedInt;
  const doubleDelay =
    input.rangeType === 'cac' ? settings.cacDoubleDelay : settings.distDoubleDelay;

  const attackSpeedMult = Math.max(0.01, 1 + effectivePct.attackSpeedPct / 100);
  const windup = rawWindup / attackSpeedMult;
  const recovery = rawRecovery / attackSpeedMult;
  const tNorm = windup + recovery + fixedInt;
  const tExtraDouble = doubleDelay / attackSpeedMult;

  const baseRange =
    input.rangeOverride ??
    weapon?.attackRange ??
    (input.rangeType === 'cac' ? settings.rangeCac : settings.rangeDist);
  const range = Math.max(0, baseRange + settings.playerAttackRangeBonus);

  const projectileSpeed =
    input.rangeType === 'dist' && settings.useProjectiles
      ? Math.max(
          0.1,
          input.projectileSpeedOverride ??
            weapon?.projectileSpeed ??
            profile.projectileSpeed ??
            25
        )
      : Infinity;

  // Skills resolution
  const ascMult = ASCENSION_MULTS[input.ascensionLevel] ?? 1;
  const skills: ResolvedSkill[] = [];
  if (settings.useSkills) {
    for (const slot of input.skills) {
      if (!slot || !slot.id || slot.id === 'none') continue;
      const def = SKILLS_DB[slot.id.toLowerCase()];
      if (!def) continue;
      const lvl = Math.max(1, Math.min(100, Math.round(slot.level || 1)));
      const baseDmg = getLevelValue(def.damagePerLevel, lvl);
      const baseHp = getLevelValue(def.healthPerLevel, lvl);

      const techMult = 1 + (input.skillDmgTechPct ?? 0) / 100;
      // V2: DamageMulti (None) * SkillDamageMulti (GeneralCompounding) * TechTree/ClanTechTree
      const dmg =
        baseDmg *
        ascMult *
        (1 + effectivePct.damageMultiPct / 100) *
        (1 + effectivePct.skillDmgPct / 100) *
        techMult;
      const hp =
        baseHp *
        ascMult *
        (1 + effectivePct.hpPct / 100) *
        (1 + effectivePct.skillDmgPct / 100) *
        techMult;
      const cd = def.cooldown * Math.max(0.05, 1 - effectivePct.skillCdrPct / 100);

      skills.push({
        id: def.id,
        name: def.name,
        kind: def.kind,
        level: lvl,
        cd,
        duration: def.duration,
        dmg,
        hp,
      });
    }
  }

  return {
    name: input.name ?? (input.rangeType === 'cac' ? 'Guerrier' : 'Ranger'),
    rangeType: input.rangeType,
    weaponId: weapon?.id ?? null,
    combatBaseDmg,
    hpBeforeMult,
    maxHp,
    regenPerSec,
    critChance,
    critDmg,
    blockChance,
    lifeSteal,
    doubleChance,
    attackSpeedMult,
    windup,
    recovery,
    fixedInt,
    doubleDelay,
    tNorm,
    tExtraDouble,
    range,
    projectileSpeed,
    skills,
    fairyBonus,
    effectiveStatsPct: effectivePct,
  };
}

/**
 * Corrected theoretical stats:
 * - Never subtracts the attacker's own block chance from their DPS.
 * - Uses combatBaseDmg (includes DamageMulti, GeneralCompounding, and fairy bonuses).
 * - Optional opponentBlockChance applies the enemy's mitigation.
 */
export function computeTheoretics(
  fighter: ResolvedFighter,
  opponentBlockChance = 0
): TheoreticalStats {
  const avgHitsPerCycle = 1 + fighter.doubleChance;
  const avgCycleTime = fighter.tNorm + fighter.doubleChance * fighter.tExtraDouble;
  const attacksPerSec = avgCycleTime > 0 ? avgHitsPerCycle / avgCycleTime : 0;

  const baseCritMult = 1 + ITEM_BALANCING.playerBaseCritDamage; // 1.2
  const baseHitDmg = fighter.combatBaseDmg;
  const critHitDmg = baseHitDmg * (baseCritMult + fighter.critDmg);
  const avgHitDmg = baseHitDmg * (1 - fighter.critChance) + critHitDmg * fighter.critChance;
  const enemyPassMult = 1 - clamp01(opponentBlockChance);

  const dpsBase = baseHitDmg * attacksPerSec * (1 - fighter.critChance) * enemyPassMult;
  const dpsCrit = critHitDmg * attacksPerSec * fighter.critChance * enemyPassMult;
  const dpsTotal = dpsBase + dpsCrit;
  const lifestealPerSec = dpsTotal * fighter.lifeSteal;
  const regenPerSec = fighter.regenPerSec;

  return {
    attacksPerSec,
    baseHitDmg,
    critHitDmg,
    avgDmgPerCycle: avgHitDmg * avgHitsPerCycle * enemyPassMult,
    dpsBase,
    dpsCrit,
    dpsTotal,
    lifestealPerSec,
    regenPerSec,
    sustainPerSec: lifestealPerSec + regenPerSec,
  };
}
