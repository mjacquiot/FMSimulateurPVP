import type { FairyBonusResult, FairyConfig } from '../data/fairies';
import { DEFAULT_WEAPON_PROFILES, PVP_CONFIG, type SkillKind } from '../data/generated';

export type CombatStyle = 'cac' | 'dist';
export type CombatMode = 'arena' | 'guild_war' | 'brawl';

export interface SkillSlotConfig {
  id: string;
  level: number; // 1..100
}

export interface PlayerInput {
  name?: string;
  rangeType: CombatStyle;
  weaponId?: string | null;
  baseDmg: number;
  hpBase: number;
  /** When true, hpBase already includes the player's % PV bonus (in-game character sheet). */
  hpIncludesPct?: boolean;
  damageMultiPct: number;
  meleeDmgPct: number;
  rangedDmgPct: number;
  hpPct: number;
  critChancePct: number;
  critDmgPct: number;
  blockPct: number;
  lifeStealPct: number;
  doubleChancePct: number;
  attackSpeedPct: number;
  skillDmgPct: number;
  skillDmgTechPct?: number;
  skillCdrPct: number;
  regenPct: number;
  ascensionLevel: 0 | 1 | 2 | 3;
  skills: SkillSlotConfig[];
  fairyId?: string;
  customFairy?: FairyConfig | null;
  windupOverride?: number | null;
  recoveryOverride?: number | null;
  rangeOverride?: number | null;
  projectileSpeedOverride?: number | null;
}

export interface GlobalCombatSettings {
  mode: CombatMode;
  arenaSize: number;
  moveSpeed: number;
  hpMult: number;
  matchTimerSeconds: number;
  useSkills: boolean;
  useRegen: boolean;
  useBlock: boolean;
  useProjectiles: boolean;
  useFairies: boolean;
  cacFixedInt: number;
  distFixedInt: number;
  cacDoubleDelay: number;
  distDoubleDelay: number;
  rangeCac: number;
  rangeDist: number;
  playerAttackRangeBonus: number;
  initialSkillDelay: number;
}

export interface ResolvedSkill {
  id: string;
  name: string;
  kind: SkillKind;
  level: number;
  cd: number;
  duration: number;
  dmg: number;
  hp: number;
}

export interface ResolvedFighter {
  name: string;
  rangeType: CombatStyle;
  weaponId: string | null;
  combatBaseDmg: number;
  hpBeforeMult: number;
  maxHp: number;
  regenPerSec: number;
  critChance: number;
  critDmg: number;
  blockChance: number;
  lifeSteal: number;
  doubleChance: number;
  attackSpeedMult: number;
  windup: number;
  recovery: number;
  fixedInt: number;
  doubleDelay: number;
  tNorm: number;
  tExtraDouble: number;
  range: number;
  projectileSpeed: number; // Infinity when melee or projectiles disabled
  skills: ResolvedSkill[];
  fairyBonus: FairyBonusResult;
  effectiveStatsPct: {
    damageMultiPct: number;
    meleeDmgPct: number;
    rangedDmgPct: number;
    hpPct: number;
    critChancePct: number;
    critDmgPct: number;
    blockPct: number;
    lifeStealPct: number;
    doubleChancePct: number;
    attackSpeedPct: number;
    skillDmgPct: number;
    skillCdrPct: number;
    regenPct: number;
  };
}

export type CombatEventKind =
  | 'attack_hit'
  | 'attack_crit'
  | 'attack_block'
  | 'skill_cast'
  | 'skill_blocked'
  | 'skill_dot'
  | 'skill_buff_end'
  | 'regen'
  | 'combat_end';

export interface CombatEvent {
  t: number;
  actor: 'p1' | 'p2';
  kind: CombatEventKind;
  amount?: number;
  skillId?: string;
  isDoubleHit?: boolean;
  launchTime?: number;
  lifestealHeal?: number;
  winner?: 'p1' | 'p2' | 'draw';
  p1Hp: number;
  p2Hp: number;
  p1MaxHp?: number;
  p2MaxHp?: number;
}

export interface FighterBreakdown {
  attacksStarted: number;
  doubleProcs: number;
  hitsAttempted: number;
  hitsLanded: number;
  hitsBlocked: number;
  crits: number;
  normalDmg: number;
  critDmg: number;
  doubleNormalDmg: number;
  doubleCritDmg: number;
  skillDmg: number;
  skillCasts: number;
  skillHitsBlocked: number;
  dotTicks: number;
  healingFromLifesteal: number;
  healingFromRegen: number;
  finalHp: number;
  finalMaxHp: number;
}

export interface BatchFighterAverage {
  primaryNormalDmg: number;
  primaryCritDmg: number;
  doubleDmg: number;
  skillDmg: number;
  totalDmg: number;
  dps: number;
  lifestealHeal: number;
  regenHeal: number;
  hitsLanded: number;
  hitsBlocked: number;
  crits: number;
  doubleProcs: number;
  skillCasts: number;
  skillHitsBlocked: number;
}

export interface CombatResult {
  winner: 'p1' | 'p2' | 'draw';
  duration: number;
  timedOut: boolean;
  p1: FighterBreakdown;
  p2: FighterBreakdown;
  events?: CombatEvent[];
}

export interface BatchResult {
  simulations: number;
  wins1: number;
  wins2: number;
  draws: number;
  winRate1: number;
  winRate2: number;
  drawRate: number;
  ci95: number;
  avgDuration: number;
  minDuration: number;
  maxDuration: number;
  elapsedMs: number;
  p1Avg: BatchFighterAverage;
  p2Avg: BatchFighterAverage;
}

export interface TheoreticalStats {
  attacksPerSec: number;
  baseHitDmg: number;
  critHitDmg: number;
  avgDmgPerCycle: number;
  dpsBase: number;
  dpsCrit: number;
  dpsTotal: number;
  lifestealPerSec: number;
  regenPerSec: number;
  sustainPerSec: number;
}

export function createDefaultGlobalSettings(mode: CombatMode = 'arena'): GlobalCombatSettings {
  const timer =
    mode === 'guild_war'
      ? PVP_CONFIG.guildWarTimerSeconds
      : PVP_CONFIG.arenaTimerSeconds;

  return {
    mode,
    arenaSize: 20,
    moveSpeed: 2.85,
    hpMult: PVP_CONFIG.defaultHpMultiplier, // 5 (global)
    matchTimerSeconds: timer,
    useSkills: true,
    useRegen: true,
    useBlock: true,
    useProjectiles: true,
    useFairies: true,
    cacFixedInt: 0.2,
    distFixedInt: 0.2,
    cacDoubleDelay: 0.25,
    distDoubleDelay: 0.25,
    rangeCac: DEFAULT_WEAPON_PROFILES.cac.attackRange,
    rangeDist: DEFAULT_WEAPON_PROFILES.dist.attackRange,
    playerAttackRangeBonus: 0,
    initialSkillDelay: 3,
  };
}

export function createDefaultPlayerInput(rangeType: CombatStyle = 'dist'): PlayerInput {
  return {
    name: rangeType === 'cac' ? 'Guerrier' : 'Ranger',
    rangeType,
    weaponId: null,
    baseDmg: 1_000_000,
    hpBase: 15_000_000,
    damageMultiPct: 0,
    meleeDmgPct: 0,
    rangedDmgPct: 0,
    hpPct: 0,
    critChancePct: 0,
    critDmgPct: 0,
    blockPct: 0,
    lifeStealPct: 0,
    doubleChancePct: 0,
    attackSpeedPct: 0,
    skillDmgPct: 0,
    skillCdrPct: 0,
    regenPct: 0,
    ascensionLevel: 0,
    skills: [],
    fairyId: 'none',
    customFairy: null,
    windupOverride: null,
    recoveryOverride: null,
    rangeOverride: null,
    projectileSpeedOverride: null,
  };
}
