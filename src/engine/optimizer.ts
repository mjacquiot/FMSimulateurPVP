import { SKILLS_DB } from '../data/generated';
import { createRng } from './prng';
import { simulateBatch } from './simulator';
import { resolveFighter } from './stats';
import type {
  CombatStyle,
  GlobalCombatSettings,
  PlayerInput,
  SkillSlotConfig,
} from './types';

export type OptimizerFocus = 'auto' | 'sort' | 'crit' | 'tank';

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
  const nextHpPct = val('hpPct');
  const rawHpBase = base.hpIncludesPct
    ? base.hpBase / (1 + Math.max(0, base.hpPct) / 100)
    : base.hpBase;
  const nextHpBase = base.hpIncludesPct
    ? Number((rawHpBase * (1 + nextHpPct / 100)).toPrecision(12))
    : base.hpBase;

  return {
    ...base,
    hpBase: nextHpBase,
    hpIncludesPct: base.hpIncludesPct,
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
    hpPct: nextHpPct,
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
  maxPerStat = 12,
  focus: OptimizerFocus = 'auto'
): RollAllocation {
  const rolls = createEmptyAllocation();
  const enabled = OPTIMIZER_STATS.map((s) => s.key).filter(
    (k) => getMaxRollsForStat(k, settings, maxPerStat) > 0
  );
  if (enabled.length === 0) return rolls;

  const isEnabled = (k: OptimizerStatKey) => enabled.includes(k);
  let focusStats: OptimizerStatKey[] = [];
  let focusBias = 0.85;

  if (focus === 'sort') {
    const core: OptimizerStatKey[] = ['skillDmgPct', 'skillCdrPct', 'damageMultiPct'];
    const sustain: OptimizerStatKey[] = ['hpPct', 'blockPct'];
    focusStats = [...core, ...sustain].filter(isEnabled);
    // Guarantee core sort stats are picked at least once when available
    if (totalSlots >= 3) {
      for (const k of core) {
        if (isEnabled(k) && rolls[k] < getMaxRollsForStat(k, settings, maxPerStat)) {
          rolls[k]++;
        }
      }
    }
    focusBias = 0.9;
  } else if (focus === 'crit') {
    focusStats = (
      ['critChancePct', 'critDmgPct', 'attackSpeedPct', 'doubleChancePct', 'lifeStealPct'] as OptimizerStatKey[]
    ).filter(isEnabled);
    focusBias = 0.88;
  } else if (focus === 'tank') {
    focusStats = (
      ['hpPct', 'lifeStealPct', 'blockPct', 'regenPct', 'styleDmgPct'] as OptimizerStatKey[]
    ).filter(isEnabled);
    focusBias = 0.88;
  } else {
    const focusCount = Math.min(enabled.length, 3 + Math.floor(rng() * 3));
    while (focusStats.length < focusCount) {
      const pick = enabled[Math.floor(rng() * enabled.length)];
      if (!focusStats.includes(pick)) focusStats.push(pick);
    }
  }

  let remaining = Math.max(0, Math.floor(totalSlots) - totalRolls(rolls));
  let guard = 0;
  while (remaining > 0 && guard < 2000) {
    guard++;
    let key =
      rng() < focusBias && focusStats.length > 0
        ? focusStats[Math.floor(rng() * focusStats.length)]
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

export function pickRandomSkillTrio(
  maxTier: number,
  level: number,
  rng: () => number
): SkillSlotConfig[] {
  const clampedTier = Math.max(1, Math.min(9, Math.floor(maxTier)));
  const clampedLevel = Math.max(1, Math.min(100, Math.round(level)));
  const pool = Object.values(SKILLS_DB).filter((s) => s.tier <= clampedTier);
  if (pool.length <= 3) {
    return pool.map((s) => ({ id: s.id, level: clampedLevel }));
  }

  const pickWeighted = (candidates: typeof pool): (typeof pool)[number] => {
    const weights = candidates.map((s) => s.tier * s.tier + 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  };

  const chosen: (typeof pool)[number][] = [];
  const used = new Set<string>();

  // Favor including at least 1 buff/DoT when available
  const buffOrDot = pool.filter((s) => s.kind !== 'instant');
  if (buffOrDot.length > 0 && rng() < 0.8) {
    const first = pickWeighted(buffOrDot);
    chosen.push(first);
    used.add(first.id);
  }

  let guard = 0;
  while (chosen.length < 3 && guard < 100) {
    guard++;
    const remaining = pool.filter((s) => !used.has(s.id));
    if (remaining.length === 0) break;
    const pick = pickWeighted(remaining);
    chosen.push(pick);
    used.add(pick.id);
  }

  return chosen.map((s) => ({ id: s.id, level: clampedLevel }));
}

export function buildQuickMetaOpponents(
  base: PlayerInput,
  rollQuality = 1.0,
  powerScale = 1.0
): PlayerInput[] {
  const makeRolls = (partial: Partial<RollAllocation>): RollAllocation => ({
    ...createEmptyAllocation(),
    ...partial,
  });

  const scale = Math.max(0.1, Number.isFinite(powerScale) ? powerScale : 1.0);
  const scaledBase: PlayerInput = {
    ...base,
    baseDmg: base.baseDmg * scale,
    hpBase: base.hpBase * scale,
    skills: base.skills.map((s) => ({ ...s })),
  };

  // All 8 archetypes keep base.skills (same equipped latest skills as J1)
  // so the comparison fairly isolates the 24 substat rolls, fairy, and style.
  const archetypes: Array<{
    name: string;
    style: CombatStyle;
    fairyId: string;
    rolls: RollAllocation;
  }> = [
    {
      name: 'CAC Crit (Lora)',
      style: 'cac',
      fairyId: 'lora',
      rolls: makeRolls({ critChancePct: 6, critDmgPct: 6, attackSpeedPct: 2, doubleChancePct: 2, lifeStealPct: 2, damageMultiPct: 2, hpPct: 4 }),
    },
    {
      name: 'CAC Tank (Mira)',
      style: 'cac',
      fairyId: 'mira',
      rolls: makeRolls({ hpPct: 8, blockPct: 6, lifeStealPct: 2, regenPct: 4, styleDmgPct: 2, damageMultiPct: 2 }),
    },
    {
      name: 'DIST Crit (Tira)',
      style: 'dist',
      fairyId: 'tira',
      rolls: makeRolls({ critChancePct: 6, critDmgPct: 6, attackSpeedPct: 4, doubleChancePct: 2, lifeStealPct: 2, damageMultiPct: 2, hpPct: 2 }),
    },
    {
      name: 'DIST Double (Tira)',
      style: 'dist',
      fairyId: 'tira',
      rolls: makeRolls({ doubleChancePct: 5, attackSpeedPct: 5, critChancePct: 4, critDmgPct: 4, hpPct: 4, lifeStealPct: 2 }),
    },
    {
      name: 'Sort Burst (Mira)',
      style: 'dist',
      fairyId: 'mira',
      rolls: makeRolls({ skillDmgPct: 12, skillCdrPct: 6, damageMultiPct: 6 }),
    },
    {
      name: 'Sort Sustain (Lora)',
      style: 'cac',
      fairyId: 'lora',
      rolls: makeRolls({ skillDmgPct: 8, skillCdrPct: 5, damageMultiPct: 3, hpPct: 5, blockPct: 3 }),
    },
    {
      name: 'Tank Bloc (Mira)',
      style: 'cac',
      fairyId: 'mira',
      rolls: makeRolls({ hpPct: 9, blockPct: 7, regenPct: 4, lifeStealPct: 4 }),
    },
    {
      name: 'Hybride Équilibré (Lora)',
      style: 'dist',
      fairyId: 'lora',
      rolls: makeRolls({ critChancePct: 4, critDmgPct: 3, attackSpeedPct: 3, doubleChancePct: 2, lifeStealPct: 2, hpPct: 4, skillDmgPct: 3, skillCdrPct: 3 }),
    },
  ];

  return archetypes.map((arch) => {
    const pl = applyRollsToPlayer(scaledBase, arch.rolls, arch.style, rollQuality, arch.fairyId);
    return {
      ...pl,
      name: arch.name,
      skills: base.skills.map((s) => ({ ...s })),
    };
  });
}

export interface MultiTierMetaBench {
  opponents: PlayerInput[];
  tier100Count: number; // 8 (indices 0..7)
  tier125Count: number; // 4 (indices 8..11)
  tier150Count: number; // 4 (indices 12..15)
}

export interface MultiTierScoreBreakdown {
  avg100: number;
  min100: number;
  avg125: number;
  avg150: number;
  globalScore: number;
}

const CORE_ARCHETYPE_INDICES = [0, 2, 4, 6] as const; // CAC Crit, DIST Crit, Sort Burst, Tank Bloc

export function buildMultiTierMetaOpponents(
  base: PlayerInput,
  rollQuality = 1.0
): MultiTierMetaBench {
  const tier100 = buildQuickMetaOpponents(base, rollQuality, 1.0);
  const full125 = buildQuickMetaOpponents(base, rollQuality, 1.25);
  const full150 = buildQuickMetaOpponents(base, rollQuality, 1.5);

  const tier125 = CORE_ARCHETYPE_INDICES.map((i) => ({
    ...full125[i],
    name: `${full125[i].name} 125%`,
  }));
  const tier150 = CORE_ARCHETYPE_INDICES.map((i) => ({
    ...full150[i],
    name: `${full150[i].name} 150%`,
  }));

  return {
    opponents: [...tier100, ...tier125, ...tier150],
    tier100Count: tier100.length,
    tier125Count: tier125.length,
    tier150Count: tier150.length,
  };
}

export function scoreMultiTierPerOpponent(
  perOpponent: readonly number[],
  bench: MultiTierMetaBench
): MultiTierScoreBreakdown {
  const s100 = perOpponent.slice(0, bench.tier100Count);
  const s125 = perOpponent.slice(bench.tier100Count, bench.tier100Count + bench.tier125Count);
  const s150 = perOpponent.slice(bench.tier100Count + bench.tier125Count);

  const mean = (arr: readonly number[]) =>
    arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

  const avg100 = mean(s100);
  const min100 = s100.length > 0 ? Math.min(...s100) : 0;
  const avg125 = mean(s125);
  const avg150 = mean(s150);

  const globalScore = avg100 * 0.35 + min100 * 0.1 + avg125 * 0.3 + avg150 * 0.25;
  return { avg100, min100, avg125, avg150, globalScore };
}

export const STRESS_TEST_TIERS = [1.0, 1.2, 1.4, 1.6, 1.8, 2.0] as const;

export function buildStressTestOpponents(
  base: PlayerInput,
  rollQuality = 1.0
): {
  tiers: readonly number[];
  perTierCount: number;
  opponents: PlayerInput[];
} {
  const opponents: PlayerInput[] = [];
  for (const scale of STRESS_TEST_TIERS) {
    const full = buildQuickMetaOpponents(base, rollQuality, scale);
    const pct = Math.round(scale * 100);
    for (const i of CORE_ARCHETYPE_INDICES) {
      opponents.push({
        ...full[i],
        name: `${full[i].name} ${pct}%`,
      });
    }
  }
  return {
    tiers: STRESS_TEST_TIERS,
    perTierCount: CORE_ARCHETYPE_INDICES.length,
    opponents,
  };
}

export function summarizeStressTest(
  perOpponent: readonly number[],
  perTierCount: number = CORE_ARCHETYPE_INDICES.length
): {
  tiers: Array<{ scalePct: number; winRate: number }>;
  maxBeatenScalePct: number;
} {
  const tiers: Array<{ scalePct: number; winRate: number }> = [];
  for (let t = 0; t < STRESS_TEST_TIERS.length; t++) {
    const slice = perOpponent.slice(t * perTierCount, (t + 1) * perTierCount);
    const winRate =
      slice.length > 0 ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
    tiers.push({
      scalePct: Math.round(STRESS_TEST_TIERS[t] * 100),
      winRate,
    });
  }

  let maxBeatenScalePct = 0;
  if (tiers.length > 0) {
    if (tiers[0].winRate < 50) {
      maxBeatenScalePct = Math.max(0, Math.round(tiers[0].scalePct * (tiers[0].winRate / 50)));
    } else {
      maxBeatenScalePct = tiers[0].scalePct;
      for (let i = 1; i < tiers.length; i++) {
        const prev = tiers[i - 1];
        const curr = tiers[i];
        if (curr.winRate >= 50) {
          maxBeatenScalePct = curr.scalePct;
        } else {
          const drop = prev.winRate - curr.winRate;
          const ratio = drop > 1e-6 ? (prev.winRate - 50) / drop : 0;
          maxBeatenScalePct = Math.round(prev.scalePct + (curr.scalePct - prev.scalePct) * ratio);
          break;
        }
      }
    }
  }

  return { tiers, maxBeatenScalePct };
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
