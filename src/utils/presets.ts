import {
  createDefaultGlobalSettings,
  createDefaultPlayerInput,
  type GlobalCombatSettings,
  type PlayerInput,
} from '../engine';

export interface FighterPreset {
  id: string;
  name: string;
  tag?: string;
  builtIn?: boolean;
  player: PlayerInput;
  updatedAt: string;
}

export interface PersistedAppStateV5 {
  version: 5;
  settings: GlobalCombatSettings;
  p1: PlayerInput;
  p2: PlayerInput;
  simCount: number;
}

export interface ExportPayloadV5 extends PersistedAppStateV5 {
  exportedAt: string;
  userPresets: FighterPreset[];
}

export const STORAGE_KEY_STATE_V5 = 'forge_master_v5_state';
export const STORAGE_KEY_PRESETS_V5 = 'forge_master_v5_presets';

export const BUILT_IN_PRESETS: readonly FighterPreset[] = [
  {
    id: 'builtin-guerrier-mythic',
    name: 'Guerrier Mythic (Lora)',
    tag: 'CAC',
    builtIn: true,
    updatedAt: '2026-12-29',
    player: {
      ...createDefaultPlayerInput('cac'),
      name: 'Guerrier Mythic',
      baseDmg: 2_000_000,
      hpBase: 30_000_000,
      damageMultiPct: 30,
      meleeDmgPct: 100,
      hpPct: 90,
      critChancePct: 72,
      critDmgPct: 480,
      blockPct: 15,
      lifeStealPct: 60,
      doubleChancePct: 40,
      attackSpeedPct: 80,
      skillDmgPct: 60,
      skillCdrPct: 14,
      regenPct: 8,
      ascensionLevel: 2,
      fairyId: 'lora',
      skills: [
        { id: 'highermorale', level: 80 },
        { id: 'drone', level: 80 },
        { id: 'straferun', level: 80 },
      ],
    },
  },
  {
    id: 'builtin-ranger-mythic',
    name: 'Ranger Mythic (Tira)',
    tag: 'DIST',
    builtIn: true,
    updatedAt: '2026-12-29',
    player: {
      ...createDefaultPlayerInput('dist'),
      name: 'Ranger Mythic',
      weaponId: '10_5',
      baseDmg: 2_000_000,
      hpBase: 30_000_000,
      damageMultiPct: 30,
      rangedDmgPct: 45,
      hpPct: 75,
      critChancePct: 72,
      critDmgPct: 480,
      blockPct: 10,
      lifeStealPct: 40,
      doubleChancePct: 60,
      attackSpeedPct: 160,
      skillDmgPct: 60,
      skillCdrPct: 14,
      regenPct: 4,
      ascensionLevel: 2,
      fairyId: 'tira',
      skills: [
        { id: 'highermorale', level: 80 },
        { id: 'drone', level: 80 },
        { id: 'straferun', level: 80 },
      ],
    },
  },
  {
    id: 'builtin-tank-mira',
    name: 'Tank Sustain (Mira)',
    tag: 'CAC',
    builtIn: true,
    updatedAt: '2026-12-29',
    player: {
      ...createDefaultPlayerInput('cac'),
      name: 'Tank Sustain',
      baseDmg: 1_800_000,
      hpBase: 42_000_000,
      damageMultiPct: 15,
      meleeDmgPct: 50,
      hpPct: 105, // 21 paliers Mira -> +144.06% Vol de vie
      critChancePct: 60,
      critDmgPct: 320,
      blockPct: 35,
      lifeStealPct: 20,
      doubleChancePct: 40,
      attackSpeedPct: 80,
      skillDmgPct: 30,
      skillCdrPct: 14,
      regenPct: 16,
      ascensionLevel: 2,
      fairyId: 'mira',
      skills: [
        { id: 'highermorale', level: 80 },
        { id: 'infiniterenewal', level: 60 },
        { id: 'meat', level: 100 },
      ],
    },
  },
  {
    id: 'builtin-sort-mythic',
    name: 'Build Sort — Mythic (Burst / CDR)',
    tag: 'SORT',
    builtIn: true,
    updatedAt: '2026-12-29',
    player: {
      ...createDefaultPlayerInput('dist'),
      name: 'Sort Mythic',
      baseDmg: 2_000_000,
      hpBase: 30_000_000,
      damageMultiPct: 90, // 6 jets
      skillDmgPct: 360, // 12 jets
      skillCdrPct: 42, // 6 jets
      hpPct: 0,
      critChancePct: 0,
      critDmgPct: 0,
      blockPct: 0,
      lifeStealPct: 0,
      doubleChancePct: 0,
      attackSpeedPct: 0,
      regenPct: 0,
      ascensionLevel: 2,
      fairyId: 'mira',
      skills: [
        { id: 'highermorale', level: 80 },
        { id: 'drone', level: 80 },
        { id: 'straferun', level: 80 },
      ],
    },
  },
  {
    id: 'builtin-sort-eternal',
    name: 'Build Sort — Eternal (600T)',
    tag: 'SORT',
    builtIn: true,
    updatedAt: '2026-12-29',
    player: {
      ...createDefaultPlayerInput('dist'),
      name: 'Sort Eternal 600T',
      baseDmg: 6e14, // 600T
      hpBase: 9e15, // 9Qa
      damageMultiPct: 90, // 6 jets
      skillDmgPct: 360, // 12 jets
      skillCdrPct: 42, // 6 jets
      hpPct: 0,
      critChancePct: 0,
      critDmgPct: 0,
      blockPct: 0,
      lifeStealPct: 0,
      doubleChancePct: 0,
      attackSpeedPct: 0,
      regenPct: 0,
      ascensionLevel: 3,
      fairyId: 'mira',
      skills: [
        { id: 'deathstar', level: 100 },
        { id: 'giantforge', level: 100 },
        { id: 'infiniterenewal', level: 100 },
      ],
    },
  },
  {
    id: 'builtin-endgame-eternal',
    name: 'Endgame Eternal (600T)',
    tag: 'DIST',
    builtIn: true,
    updatedAt: '2026-12-29',
    player: {
      ...createDefaultPlayerInput('dist'),
      name: 'Eternal 600T',
      weaponId: '12_0',
      baseDmg: 6e14, // 600T
      hpBase: 9e15, // 9Qa
      damageMultiPct: 60,
      rangedDmgPct: 60,
      hpPct: 105,
      critChancePct: 84,
      critDmgPct: 640,
      blockPct: 25,
      lifeStealPct: 60,
      doubleChancePct: 80,
      attackSpeedPct: 160,
      skillDmgPct: 90,
      skillCdrPct: 21,
      regenPct: 8,
      ascensionLevel: 3,
      fairyId: 'tira',
      skills: [
        { id: 'deathstar', level: 100 },
        { id: 'giantforge', level: 100 },
        { id: 'infiniterenewal', level: 100 },
      ],
    },
  },
];

export function clonePlayer(p: PlayerInput): PlayerInput {
  return {
    ...p,
    skills: p.skills.map((s) => ({ ...s })),
    customFairy: p.customFairy ? { ...p.customFairy } : null,
  };
}

export function createDefaultAppState(): PersistedAppStateV5 {
  return {
    version: 5,
    settings: createDefaultGlobalSettings('arena'),
    p1: clonePlayer(BUILT_IN_PRESETS[0].player),
    p2: clonePlayer(BUILT_IN_PRESETS[1].player),
    simCount: 1000,
  };
}

function numOr(value: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function sanitizeSimCount(value: unknown): number {
  return Math.round(numOr(value, 1000, 100, 50_000));
}

export function sanitizeGlobalSettings(
  raw: unknown,
  fallbackMode: 'arena' | 'guild_war' | 'brawl' = 'arena'
): GlobalCombatSettings {
  const def = createDefaultGlobalSettings(fallbackMode);
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;
  const mode =
    obj.mode === 'guild_war' || obj.mode === 'brawl' || obj.mode === 'arena'
      ? obj.mode
      : def.mode;
  return {
    mode,
    arenaSize: numOr(obj.arenaSize, def.arenaSize, 0, 100),
    moveSpeed: numOr(obj.moveSpeed, def.moveSpeed, 0, 50),
    hpMult: numOr(obj.hpMult, def.hpMult, 0.1, 100),
    matchTimerSeconds: numOr(obj.matchTimerSeconds, def.matchTimerSeconds, 5, 600),
    useSkills: boolOr(obj.useSkills, def.useSkills),
    useRegen: boolOr(obj.useRegen, def.useRegen),
    useBlock: boolOr(obj.useBlock, def.useBlock),
    useProjectiles: boolOr(obj.useProjectiles, def.useProjectiles),
    useFairies: boolOr(obj.useFairies, def.useFairies),
    cacFixedInt: numOr(obj.cacFixedInt, def.cacFixedInt, 0, 5),
    distFixedInt: numOr(obj.distFixedInt, def.distFixedInt, 0, 5),
    cacDoubleDelay: numOr(obj.cacDoubleDelay, def.cacDoubleDelay, 0, 5),
    distDoubleDelay: numOr(obj.distDoubleDelay, def.distDoubleDelay, 0, 5),
    rangeCac: numOr(obj.rangeCac, def.rangeCac, 0, 20),
    rangeDist: numOr(obj.rangeDist, def.rangeDist, 0, 50),
    playerAttackRangeBonus: numOr(obj.playerAttackRangeBonus, def.playerAttackRangeBonus, 0, 20),
    initialSkillDelay: numOr(obj.initialSkillDelay, def.initialSkillDelay, 0, 30),
  };
}

export function sanitizePlayerInput(
  raw: unknown,
  fallbackStyle: 'cac' | 'dist' = 'cac'
): PlayerInput {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rangeType = obj.rangeType === 'cac' || obj.rangeType === 'dist' ? obj.rangeType : fallbackStyle;
  const def = createDefaultPlayerInput(rangeType);
  const rawAsc = Math.round(numOr(obj.ascensionLevel, 0, 0, 3)) as 0 | 1 | 2 | 3;

  const rawSkills = Array.isArray(obj.skills) ? obj.skills : [];
  const skills = rawSkills.slice(0, 3).map((entry) => {
    const s = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    return {
      id: typeof s.id === 'string' ? s.id.toLowerCase() : 'none',
      level: Math.round(numOr(s.level, 1, 1, 100)),
    };
  });

  const cf = obj.customFairy;
  const customFairy =
    cf && typeof cf === 'object' && typeof (cf as Record<string, unknown>).name === 'string'
      ? { ...(cf as NonNullable<PlayerInput['customFairy']>) }
      : null;

  return {
    name: typeof obj.name === 'string' ? obj.name.slice(0, 60) : def.name,
    rangeType,
    weaponId: typeof obj.weaponId === 'string' ? obj.weaponId : null,
    baseDmg: numOr(obj.baseDmg, def.baseDmg, 0, 1e24),
    hpBase: numOr(obj.hpBase, def.hpBase, 1, 1e24),
    hpIncludesPct: typeof obj.hpIncludesPct === 'boolean' ? obj.hpIncludesPct : undefined,
    damageMultiPct: numOr(obj.damageMultiPct, 0, 0, 10_000),
    meleeDmgPct: numOr(obj.meleeDmgPct, 0, 0, 10_000),
    rangedDmgPct: numOr(obj.rangedDmgPct, 0, 0, 10_000),
    hpPct: numOr(obj.hpPct, 0, 0, 10_000),
    critChancePct: numOr(obj.critChancePct, 0, 0, 500),
    critDmgPct: numOr(obj.critDmgPct, 0, 0, 10_000),
    blockPct: numOr(obj.blockPct, 0, 0, 500),
    lifeStealPct: numOr(obj.lifeStealPct, 0, 0, 5_000),
    doubleChancePct: numOr(obj.doubleChancePct, 0, 0, 500),
    attackSpeedPct: numOr(obj.attackSpeedPct, 0, -90, 5_000),
    skillDmgPct: numOr(obj.skillDmgPct, 0, 0, 10_000),
    skillDmgTechPct: numOr(obj.skillDmgTechPct, 0, 0, 10_000),
    skillCdrPct: numOr(obj.skillCdrPct, 0, 0, 95),
    regenPct: numOr(obj.regenPct, 0, 0, 500),
    ascensionLevel: rawAsc,
    skills,
    fairyId: typeof obj.fairyId === 'string' ? obj.fairyId : 'none',
    customFairy,
    windupOverride: typeof obj.windupOverride === 'number' && Number.isFinite(obj.windupOverride) ? obj.windupOverride : null,
    recoveryOverride: typeof obj.recoveryOverride === 'number' && Number.isFinite(obj.recoveryOverride) ? obj.recoveryOverride : null,
    rangeOverride: typeof obj.rangeOverride === 'number' && Number.isFinite(obj.rangeOverride) ? obj.rangeOverride : null,
    projectileSpeedOverride: typeof obj.projectileSpeedOverride === 'number' && Number.isFinite(obj.projectileSpeedOverride) ? obj.projectileSpeedOverride : null,
  };
}

export function loadAppState(): PersistedAppStateV5 {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STATE_V5);
    if (!raw) return createDefaultAppState();
    const parsed = JSON.parse(raw) as Partial<PersistedAppStateV5>;
    if (!parsed || parsed.version !== 5 || !parsed.p1 || !parsed.p2) {
      return createDefaultAppState();
    }
    return {
      version: 5,
      settings: sanitizeGlobalSettings(parsed.settings),
      p1: sanitizePlayerInput(parsed.p1, 'cac'),
      p2: sanitizePlayerInput(parsed.p2, 'dist'),
      simCount: sanitizeSimCount(parsed.simCount),
    };
  } catch {
    return createDefaultAppState();
  }
}

export function saveAppState(state: PersistedAppStateV5): void {
  try {
    localStorage.setItem(STORAGE_KEY_STATE_V5, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadUserPresets(): FighterPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESETS_V5);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FighterPreset =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && item.player)
    );
  } catch {
    return [];
  }
}

export function saveUserPresets(presets: FighterPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_PRESETS_V5, JSON.stringify(presets));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function buildV5ExportPayload(
  state: PersistedAppStateV5,
  userPresets: FighterPreset[]
): ExportPayloadV5 {
  return {
    ...state,
    exportedAt: new Date().toISOString(),
    userPresets,
  };
}
