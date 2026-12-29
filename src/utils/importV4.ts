import { SKILLS_DB } from '../data/generated';
import {
  createDefaultGlobalSettings,
  createDefaultPlayerInput,
  type CombatStyle,
  type GlobalCombatSettings,
  type PlayerInput,
  type SkillSlotConfig,
} from '../engine';
import type { PersistedAppStateV5 } from './presets';

const LEGACY_V4_SKILL_TIERS: Record<number, readonly string[]> = {
  1: ['arrows', 'meat', 'shout'],
  2: ['berserk', 'cannonbarrage', 'shuriken'],
  3: ['buff', 'rainofarrows', 'thorns'],
  4: ['bomb', 'meteorite', 'morale'],
  5: ['lightning', 'stampede', 'worm'],
  6: ['drone', 'highermorale', 'straferun'],
};

const LEGACY_LOCALSTORAGE_KEY = 'forge_master_v4';

export interface ImportV4Result {
  p1: PlayerInput;
  p2: PlayerInput;
  settings: GlobalCombatSettings;
  warnings: string[];
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

function clampAscension(value: unknown): 0 | 1 | 2 | 3 {
  const n = Math.round(toNumber(value, 0));
  if (n <= 0) return 0;
  if (n === 1) return 1;
  if (n === 2) return 2;
  return 3;
}

export function isV5Config(data: unknown): data is PersistedAppStateV5 {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    obj.version === 5 &&
    Boolean(obj.p1 && typeof obj.p1 === 'object') &&
    Boolean(obj.p2 && typeof obj.p2 === 'object')
  );
}

export function isV4Config(data: unknown): data is Record<string, unknown> {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.version === 5) return false;
  return (
    'modes' in obj ||
    'p1-base' in obj ||
    'p1-ccc' in obj ||
    'g-arena-size' in obj ||
    'p1-direct-dmg' in obj
  );
}

function parseLegacyPlayer(
  raw: Record<string, unknown>,
  prefix: 'p1' | 'p2',
  warnings: string[]
): PlayerInput {
  const modes = (raw.modes && typeof raw.modes === 'object'
    ? raw.modes
    : {}) as Record<string, Record<string, unknown> | undefined>;
  const modeEntry = modes[prefix];
  const rangeType: CombatStyle = modeEntry?.range === 'cac' ? 'cac' : 'dist';

  const base = createDefaultPlayerInput(rangeType);
  base.name = prefix === 'p1' ? 'Joueur 1 (V4)' : 'Joueur 2 (V4)';

  // Handle legacy V4 "direct" dmg / hp migration
  const dmgKey =
    modeEntry?.dmg === 'direct' && raw[`${prefix}-direct-dmg`] !== undefined
      ? `${prefix}-direct-dmg`
      : `${prefix}-base`;
  const dmgUnitKey =
    dmgKey === `${prefix}-direct-dmg`
      ? `${prefix}-direct-dmg-unit`
      : `${prefix}-base-unit`;

  const hpKey =
    modeEntry?.hp === 'direct' && raw[`${prefix}-direct-hp`] !== undefined
      ? `${prefix}-direct-hp`
      : `${prefix}-hp`;
  const hpUnitKey =
    hpKey === `${prefix}-direct-hp`
      ? `${prefix}-direct-hp-unit`
      : `${prefix}-hp-unit`;

  base.baseDmg = toNumber(raw[dmgKey], 0) * toNumber(raw[dmgUnitKey], 1);
  base.hpBase = toNumber(raw[hpKey], 0) * toNumber(raw[hpUnitKey], 1);

  const pdegat = toNumber(raw[`${prefix}-pdegat`], 0);
  base.damageMultiPct = 0;
  base.meleeDmgPct = rangeType === 'cac' ? pdegat : 0;
  base.rangedDmgPct = rangeType === 'dist' ? pdegat : 0;

  base.hpPct = toNumber(raw[`${prefix}-php`], 0);
  base.critChancePct = toNumber(raw[`${prefix}-ccc`], 0);
  base.critDmgPct = toNumber(raw[`${prefix}-dcc`], 0);
  base.blockPct = toNumber(raw[`${prefix}-block`], 0);
  base.lifeStealPct = toNumber(raw[`${prefix}-ls`], 0);
  base.doubleChancePct = toNumber(raw[`${prefix}-dc`], 0);
  base.attackSpeedPct = toNumber(raw[`${prefix}-pvit`], 0);
  base.regenPct = toNumber(raw[`${prefix}-regen`], 0);
  base.skillDmgPct = toNumber(raw[`${prefix}-sdmg`], 0);
  base.skillCdrPct = toNumber(raw[`${prefix}-scdr`], 0);
  base.ascensionLevel = clampAscension(raw[`${prefix}-ascension`]);

  // Skills mapping (default level 50 matches V4.0 legacy values)
  const explicitIds: SkillSlotConfig[] = [];
  let hasExplicitSkill = false;
  for (let i = 1; i <= 3; i++) {
    const rawId = raw[`${prefix}-skill${i}-id`];
    if (typeof rawId === 'string' && rawId.trim() !== '') {
      hasExplicitSkill = true;
      const key = rawId.trim().toLowerCase();
      if (key !== 'none' && SKILLS_DB[key]) {
        explicitIds.push({ id: key, level: 50 });
      }
    }
  }

  if (hasExplicitSkill) {
    base.skills = explicitIds;
  } else if (raw[`${prefix}-tier`] !== undefined) {
    const tier = Math.max(1, Math.min(6, Math.round(toNumber(raw[`${prefix}-tier`], 6))));
    const tierSkills = LEGACY_V4_SKILL_TIERS[tier] ?? LEGACY_V4_SKILL_TIERS[6];
    base.skills = tierSkills
      .filter((id) => Boolean(SKILLS_DB[id]))
      .map((id) => ({ id, level: 50 }));
  }

  if (base.skills.length > 0) {
    warnings.push(
      `${prefix.toUpperCase()} : ${base.skills.length} compétence(s) importée(s) au niveau 50 (équivalent V4.0).`
    );
  }

  if (pdegat > 0) {
    warnings.push(
      `${prefix.toUpperCase()} : "% Dégât Tot." (${pdegat}%) converti en Dégâts ${rangeType === 'cac' ? 'CAC' : 'DIST'} (layer GeneralCompounding).`
    );
  }

  return base;
}

export function importV4Config(raw: Record<string, unknown>): ImportV4Result {
  const warnings: string[] = [];
  const defaults = createDefaultGlobalSettings('arena');

  const settings: GlobalCombatSettings = {
    ...defaults,
    arenaSize: toNumber(raw['g-arena-size'], defaults.arenaSize),
    moveSpeed: toNumber(raw['g-move-speed'], defaults.moveSpeed),
    hpMult: toNumber(raw['g-hp-mult'], defaults.hpMult),
    matchTimerSeconds: 60, // Always V2 Arena default
    useSkills: toBool(raw['g-use-skills'], defaults.useSkills),
    useRegen: toBool(raw['g-use-regen'], defaults.useRegen),
    useBlock: toBool(raw['g-use-block'], defaults.useBlock),
    cacFixedInt: toNumber(raw['g-cac-fixed'], defaults.cacFixedInt),
    distFixedInt: toNumber(raw['g-dist-fixed'], defaults.distFixedInt),
    cacDoubleDelay: toNumber(raw['g-cac-double'], defaults.cacDoubleDelay),
    distDoubleDelay: toNumber(raw['g-dist-double'], defaults.distDoubleDelay),
    // Keep V2 weapon profiles & ranges (0.3 / 7.0) by default
    rangeCac: defaults.rangeCac,
    rangeDist: defaults.rangeDist,
  };

  if (
    raw['g-spell-atk'] !== undefined ||
    raw['g-spell-hp'] !== undefined ||
    raw['g-spell-start'] !== undefined
  ) {
    warnings.push(
      'Ancien « Sort Global » V4.0 détecté et ignoré (supprimé en V5.0 car doublon de HigherMorale).'
    );
  }

  if (raw['g-range-cac'] !== undefined || raw['g-range-dist'] !== undefined) {
    warnings.push(
      'Portées et timings d’armes alignés sur V2/ (0.3m CAC / 7.0m DIST, AttackDuration = 1.5s).'
    );
  }

  const p1 = parseLegacyPlayer(raw, 'p1', warnings);
  const p2 = parseLegacyPlayer(raw, 'p2', warnings);

  return { p1, p2, settings, warnings };
}

export function hasV4LocalStorage(): boolean {
  try {
    return Boolean(localStorage.getItem(LEGACY_LOCALSTORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadV4LocalStorage(): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(LEGACY_LOCALSTORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isV4Config(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
