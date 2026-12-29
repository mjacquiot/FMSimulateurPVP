export type FairyStatKey =
  | 'hpPct'
  | 'attackSpeedPct'
  | 'lifeStealPct'
  | 'critChancePct'
  | 'critDmgPct'
  | 'blockPct'
  | 'doubleChancePct'
  | 'damageMultiPct'
  | 'meleeDmgPct'
  | 'rangedDmgPct'
  | 'skillDmgPct'
  | 'skillCdrPct'
  | 'regenPct';

export interface FairyConfig {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly description: string;
  readonly sourceStat: FairyStatKey | null;
  readonly stepSize: number;
  readonly bonusPerStep: number;
  readonly targetStat: FairyStatKey | null;
  readonly onlyRanged?: boolean;
  readonly onlyMelee?: boolean;
}

export interface FairyBonusResult {
  readonly active: boolean;
  readonly steps: number;
  readonly bonusPct: number;
  readonly targetStat: FairyStatKey | null;
}

export const FAIRY_PRESETS: Record<string, FairyConfig> = {
  none: {
    id: 'none',
    name: 'Aucune fée',
    level: 20,
    description: 'Aucun bonus de fée appliqué.',
    sourceStat: null,
    stepSize: 0,
    bonusPerStep: 0,
    targetStat: null,
  },
  mira: {
    id: 'mira',
    name: 'Mira',
    level: 20,
    description: '+6.86% Vol de vie pour chaque +5% Santé (24 slots).',
    sourceStat: 'hpPct',
    stepSize: 5,
    bonusPerStep: 6.86,
    targetStat: 'lifeStealPct',
  },
  tira: {
    id: 'tira',
    name: 'Tira',
    level: 20,
    description: "+4.45% Dégâts à distance pour chaque +10% Vitesse d'attaque (24 slots).",
    sourceStat: 'attackSpeedPct',
    stepSize: 10,
    bonusPerStep: 4.45,
    targetStat: 'rangedDmgPct',
    onlyRanged: true,
  },
  lora: {
    id: 'lora',
    name: 'Lora',
    level: 20,
    description: '+10% Double chance pour chaque +10% Vol de vie (24 slots).',
    sourceStat: 'lifeStealPct',
    stepSize: 10,
    bonusPerStep: 10,
    targetStat: 'doubleChancePct',
  },
};

export function computeFairyBonus(
  fairy: FairyConfig | null | undefined,
  stats: Partial<Record<FairyStatKey, number>>,
  rangeType: 'cac' | 'dist'
): FairyBonusResult {
  if (!fairy || !fairy.sourceStat || !fairy.targetStat || fairy.stepSize <= 0) {
    return { active: false, steps: 0, bonusPct: 0, targetStat: null };
  }
  if (fairy.onlyRanged && rangeType !== 'dist') {
    return { active: false, steps: 0, bonusPct: 0, targetStat: fairy.targetStat };
  }
  if (fairy.onlyMelee && rangeType !== 'cac') {
    return { active: false, steps: 0, bonusPct: 0, targetStat: fairy.targetStat };
  }

  const rawSource = Math.max(0, Number(stats[fairy.sourceStat] ?? 0));
  const steps = Math.floor((rawSource + 1e-9) / fairy.stepSize);
  const bonusPct = Number((steps * fairy.bonusPerStep).toFixed(6));

  return {
    active: steps > 0 && bonusPct > 0,
    steps,
    bonusPct,
    targetStat: fairy.targetStat,
  };
}
