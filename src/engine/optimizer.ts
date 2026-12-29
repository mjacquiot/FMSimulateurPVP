import { createRng } from './prng';
import { simulateBatch } from './simulator';
import { resolveFighter } from './stats';
import type {
  CombatStyle,
  GlobalCombatSettings,
  PlayerInput,
} from './types';

export type OptimizerStatKey =
  | 'attackSpeedPct'
  | 'doubleChancePct'
  | 'critDmgPct'
  | 'critChancePct'
  | 'blockPct'
  | 'lifeStealPct'
  | 'damageMultiPct'
  | 'styleDmgPct'
  | 'hpPct'
  | 'skillDmgPct'
  | 'skillCdrPct'
  | 'regenPct';

export interface OptimizerStatDef {
  readonly key: OptimizerStatKey;
  readonly shortLabel: string;
  readonly label: string;
  readonly maxRollCac: number;
  readonly maxRollDist: number;
  readonly color: string;
}

export const OPTIMIZER_STATS: readonly OptimizerStatDef[] = [
  { key: 'attackSpeedPct', shortLabel: 'Vit', label: "Vit. d'attaque", maxRollCac: 40, maxRollDist: 40, color: '#38bdf8' },
  { key: 'doubleChancePct', shortLabel: 'Dbl', label: 'Double chance', maxRollCac: 20, maxRollDist: 20, color: '#22d3ee' },
  { key: 'critDmgPct', shortLabel: 'DCC', label: 'Dégât CC', maxRollCac: 80, maxRollDist: 80, color: '#fbbf24' },
  { key: 'critChancePct', shortLabel: 'CC', label: 'Chance CC', maxRollCac: 12, maxRollDist: 12, color: '#f59e0b' },
  { key: 'blockPct', shortLabel: 'Blc', label: 'Chance Bloc', maxRollCac: 5, maxRollDist: 5, color: '#60a5fa' },
  { key: 'lifeStealPct', shortLabel: 'VdV', label: 'Vol de vie', maxRollCac: 20, maxRollDist: 20, color: '#34d399' },
  { key: 'damageMultiPct', shortLabel: 'DgtT', label: 'Dégât total', maxRollCac: 15, maxRollDist: 15, color: '#fb7185' },
  { key: 'styleDmgPct', shortLabel: 'DgtS', label: 'Dégât CAC/DIST', maxRollCac: 50, maxRollDist: 15, color: '#f43f5e' },
  { key: 'hpPct', shortLabel: 'PV', label: 'Santé %', maxRollCac: 15, maxRollDist: 15, color: '#10b981' },
  { key: 'skillDmgPct', shortLabel: 'SDmg', label: 'Dégât comp.', maxRollCac: 30, maxRollDist: 30, color: '#a855f7' },
  { key: 'skillCdrPct', shortLabel: 'SCDR', label: 'Réduc. CD', maxRollCac: 7, maxRollDist: 7, color: '#c084fc' },
  { key: 'regenPct', shortLabel: 'Reg', label: 'Regen PV', maxRollCac: 4, maxRollDist: 4, color: '#4ade80' },
];

export type RollAllocation = Record<OptimizerStatKey, number>;

export interface OptimizerCandidateResult {
  rolls: RollAllocation;
  style: CombatStyle;
  fairyId: string;
  winRate: number;
  ci95: number;
  sims: number;
}

export interface GauntletEntry {
  style: CombatStyle;
  rolls: RollAllocation;
  fairyId: string;
  winRate: number;
}

export interface PolyEvalResult {
  rolls: RollAllocation;
  style: CombatStyle;
  fairyId: string;
  avgWinRate: number;
  minWinRate: number;
  maxWinRate: number;
  score: number;
  perOpponent: number[];
}

export class LruCache<K, V> {
  private readonly maxEntries: number;
  private readonly map = new Map<K, V>();
  public hits = 0;
  public misses = 0;

  constructor(maxEntries = 5000) {
    this.maxEntries = Math.max(10, Math.floor(maxEntries));
  }

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) {
      this.misses++;
      return undefined;
    }
    this.hits++;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    this.map.set(key, value);
  }

  clear(): void {
    this.map.clear();
    this.hits = 0;
    this.misses = 0;
  }

  get size(): number {
    return this.map.size;
  }

  get hitRate(): number {
    const total = this.hits + this.misses;
    return total > 0 ? (this.hits / total) * 100 : 0;
  }
}

export function createEmptyAllocation(): RollAllocation {
  return {
    attackSpeedPct: 0,
    doubleChancePct: 0,
    critDmgPct: 0,
    critChancePct: 0,
    blockPct: 0,
    lifeStealPct: 0,
    damageMultiPct: 0,
    styleDmgPct: 0,
    hpPct: 0,
    skillDmgPct: 0,
    skillCdrPct: 0,
    regenPct: 0,
  };
}

export function totalRolls(rolls: RollAllocation): number {
  let sum = 0;
  for (const def of OPTIMIZER_STATS) {
    sum += rolls[def.key] ?? 0;
  }
  return sum;
}

export function getMaxRollsForStat(
  key: OptimizerStatKey,
  settings: GlobalCombatSettings,
  maxPerStat = 12,
  allowDoubleOvercap = false
): number {
  if (key === 'blockPct' && !settings.useBlock) return 0;
  if (key === 'regenPct' && !settings.useRegen) return 0;
  if ((key === 'skillDmgPct' || key === 'skillCdrPct') && !settings.useSkills) return 0;
  if (key === 'doubleChancePct' && !allowDoubleOvercap) return Math.min(5, maxPerStat);
  return maxPerStat;
}

export function getRollMaxValue(def: OptimizerStatDef, style: CombatStyle): number {
  return style === 'cac' ? def.maxRollCac : def.maxRollDist;
}

export function applyRollsToPlayer(
  base: PlayerInput,
  rolls: RollAllocation,
  style: CombatStyle,
  rollQuality = 1,
  fairyId?: string
): PlayerInput {
  const q = Math.max(0.01, Math.min(1, rollQuality));
  const val = (key: OptimizerStatKey): number => {
    const def = OPTIMIZER_STATS.find((d) => d.key === key)!;
    return Number(((rolls[key] ?? 0) * getRollMaxValue(def, style) * q).toFixed(4));
  };

  const styleVal = val('styleDmgPct');

  return {
    ...base,
    rangeType: style,
    weaponId: base.rangeType === style ? base.weaponId : null,
    attackSpeedPct: val('attackSpeedPct'),
    doubleChancePct: val('doubleChancePct'),
    critDmgPct: val('critDmgPct'),
    critChancePct: val('critChancePct'),
    blockPct: val('blockPct'),
    lifeStealPct: val('lifeStealPct'),
    damageMultiPct: val('damageMultiPct'),
    meleeDmgPct: style === 'cac' ? styleVal : 0,
    rangedDmgPct: style === 'dist' ? styleVal : 0,
    hpPct: val('hpPct'),
    skillDmgPct: val('skillDmgPct'),
    skillCdrPct: val('skillCdrPct'),
    regenPct: val('regenPct'),
    fairyId: fairyId ?? base.fairyId ?? 'none',
    customFairy:
      fairyId === undefined || fairyId === 'custom'
        ? base.customFairy
          ? { ...base.customFairy }
          : null
        : null,
    skills: base.skills.map((s) => ({ ...s })),
  };
}

export function generateRandomAllocation(
  totalSlots: number,
  settings: GlobalCombatSettings,
  rng: () => number,
  maxPerStat = 12
): RollAllocation {
  const rolls = createEmptyAllocation();
  const enabled = OPTIMIZER_STATS.map((s) => s.key).filter(
    (k) => getMaxRollsForStat(k, settings, maxPerStat) > 0
  );
  if (enabled.length === 0) return rolls;

  const focusCount = Math.min(enabled.length, 3 + Math.floor(rng() * 3));
  const focus: OptimizerStatKey[] = [];
  while (focus.length < focusCount) {
    const pick = enabled[Math.floor(rng() * enabled.length)];
    if (!focus.includes(pick)) focus.push(pick);
  }

  let remaining = Math.max(0, Math.floor(totalSlots));
  let guard = 0;
  while (remaining > 0 && guard < 2000) {
    guard++;
    let key =
      rng() < 0.85 && focus.length > 0
        ? focus[Math.floor(rng() * focus.length)]
        : enabled[Math.floor(rng() * enabled.length)];

    if (
      key === 'critDmgPct' &&
      rolls.critChancePct === 0 &&
      getMaxRollsForStat('critChancePct', settings, maxPerStat) > 0
    ) {
      key = 'critChancePct';
    }

    const cap = getMaxRollsForStat(key, settings, maxPerStat);
    if (rolls[key] < cap) {
      rolls[key]++;
      remaining--;
    }
  }
  return rolls;
}

export function mutateAllocation(
  source: RollAllocation,
  intensity: number,
  settings: GlobalCombatSettings,
  rng: () => number,
  maxPerStat = 12
): RollAllocation {
  const next: RollAllocation = { ...source };
  const keys = OPTIMIZER_STATS.map((s) => s.key);

  const steps = Math.max(1, Math.floor(intensity));
  for (let i = 0; i < steps; i++) {
    const removable = keys.filter((k) => next[k] > 0);
    if (removable.length === 0) break;
    const fromKey = removable[Math.floor(rng() * removable.length)];
    next[fromKey]--;

    const addable = keys.filter(
      (k) => k !== fromKey && next[k] < getMaxRollsForStat(k, settings, maxPerStat)
    );
    if (addable.length === 0) {
      next[fromKey]++;
      continue;
    }

    // Prefer reinforcing already invested stats slightly (realistic hill-climbing)
    const weights = addable.map((k) => 1 + next[k]);
    const totalW = weights.reduce((a, b) => a + b, 0);
    let r = rng() * totalW;
    let toKey = addable[0];
    for (let j = 0; j < addable.length; j++) {
      r -= weights[j];
      if (r <= 0) {
        toKey = addable[j];
        break;
      }
    }
    next[toKey]++;
  }

  // Keep critDmg meaningful: swap 1 point into critChance if missing
  if (
    next.critDmgPct > 0 &&
    next.critChancePct === 0 &&
    getMaxRollsForStat('critChancePct', settings, maxPerStat) > 0
  ) {
    next.critDmgPct--;
    next.critChancePct++;
  }

  return next;
}

export function allocationDistanceL1(a: RollAllocation, b: RollAllocation): number {
  let diff = 0;
  for (const def of OPTIMIZER_STATS) {
    diff += Math.abs((a[def.key] ?? 0) - (b[def.key] ?? 0));
  }
  return diff;
}

export function allocationKey(
  rolls: RollAllocation,
  style: CombatStyle,
  fairyId: string
): string {
  return `${style}|${fairyId}|${OPTIMIZER_STATS.map((d) => rolls[d.key] ?? 0).join(',')}`;
}

export function evaluate1v1Candidate(
  candidate: PlayerInput,
  opponent: PlayerInput,
  settings: GlobalCombatSettings,
  sims: number,
  seed = 123456
): { winRate: number; ci95: number; sims: number } {
  // Both fighters go through resolveFighter => symmetric initialSkillDelay (t+3s)
  const f1 = resolveFighter(candidate, settings);
  const f2 = resolveFighter(opponent, settings);
  const res = simulateBatch(f1, f2, settings, sims, seed);
  return { winRate: res.winRate1, ci95: res.ci95, sims: res.simulations };
}

export function evaluateAgainstGauntlet(
  candidate: PlayerInput,
  opponents: PlayerInput[],
  settings: GlobalCombatSettings,
  simsPerOpponent = 100,
  baseSeed = 987654
): {
  avgWinRate: number;
  minWinRate: number;
  maxWinRate: number;
  score: number;
  perOpponent: number[];
} {
  if (opponents.length === 0) {
    return { avgWinRate: 0, minWinRate: 0, maxWinRate: 0, score: 0, perOpponent: [] };
  }
  const f1 = resolveFighter(candidate, settings);
  const perOpponent: number[] = [];
  for (let i = 0; i < opponents.length; i++) {
    const f2 = resolveFighter(opponents[i], settings);
    const batch = simulateBatch(
      f1,
      f2,
      settings,
      simsPerOpponent,
      (baseSeed + i * 7919) >>> 0
    );
    perOpponent.push(batch.winRate1);
  }
  const avgWinRate = perOpponent.reduce((a, b) => a + b, 0) / perOpponent.length;
  const minWinRate = Math.min(...perOpponent);
  const maxWinRate = Math.max(...perOpponent);
  const score = avgWinRate * 0.5 + minWinRate * 0.3 + maxWinRate * 0.2;
  return { avgWinRate, minWinRate, maxWinRate, score, perOpponent };
}

export function createSeededRngForWave(waveSeed: number): () => number {
  return createRng(waveSeed >>> 0);
}
