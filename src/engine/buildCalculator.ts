import {
  ASCENSION_MULTS,
  EQUIPMENT_SLOTS,
  GUILD_TECH_COMBAT_NODES,
  ITEM_BALANCING,
  ITEM_BASE_BY_AGE_SLOT,
  ITEM_SUBSTAT_UNLOCKS,
  MOUNTS_DB,
  MOUNT_UPGRADES,
  PETS_DB,
  PET_BALANCING,
  PET_SUBSTAT_UNLOCKS,
  PET_UPGRADES,
  PLAYER_TECH_COMBAT_NODES,
  RARITIES,
  SETS_DB,
  SKILL_PASSIVES,
  SKINS_CATALOG,
  SKIN_UPGRADES,
  type EquipmentSlot,
  type RarityKey,
} from '../data/generated';
import {
  createDefaultPlayerInput,
  type CombatStyle,
  type PlayerInput,
  type SkillSlotConfig,
} from './types';

export type SubstatKey =
  | 'damageMultiPct'
  | 'meleeDmgPct'
  | 'rangedDmgPct'
  | 'hpPct'
  | 'critChancePct'
  | 'critDmgPct'
  | 'blockPct'
  | 'lifeStealPct'
  | 'doubleChancePct'
  | 'attackSpeedPct'
  | 'skillDmgPct'
  | 'skillCdrPct'
  | 'regenPct';

export interface SubstatRollEntry {
  stat: SubstatKey;
  valuePct: number;
}

export interface EquipmentSlotConfig {
  age: number; // 0..12
  level: number; // 1..98
  ascension: 0 | 1 | 2 | 3;
  substats: SubstatRollEntry[];
}

export interface PetSlotConfig {
  petId: string; // '' if empty
  level: number; // 1..100
  ascension: 0 | 1 | 2 | 3;
  substats: SubstatRollEntry[];
}

export interface MountSlotConfig {
  mountId: string; // '' if empty
  level: number; // 1..100
  ascension: 0 | 1 | 2 | 3;
  substats: SubstatRollEntry[];
}

export interface SkillPassiveRarityConfig {
  ownedCount: number; // 0..3
  avgLevel: number; // 1..100
  ascension: 0 | 1 | 2 | 3;
}

export interface FullBuildConfig {
  style: CombatStyle;
  weaponId: string | null;
  fairyId: string;
  ascensionLevel: 0 | 1 | 2 | 3;
  skills: SkillSlotConfig[];
  equipment: Record<EquipmentSlot, EquipmentSlotConfig>;
  pets: PetSlotConfig[];
  mount: MountSlotConfig;
  skins: {
    totalSkinDmgPct: number;
    totalSkinHpPct: number;
    activeSetIds: string[];
  };
  skillPassives: Record<RarityKey, SkillPassiveRarityConfig>;
  playerTech: Record<string, number>;
  guildTech: Record<string, number>;
  applyClanWarTech: boolean;
}

export interface BuildBreakdown {
  baseDmgFromPlayer: number;
  baseHpFromPlayer: number;
  equipDmg: number;
  equipHp: number;
  petDmg: number;
  petHp: number;
  mountDmg: number;
  mountHp: number;
  mountColliderRadius: number;
  passiveDmg: number;
  passiveHp: number;
  clanWarFlatDmg: number;
  clanWarFlatHp: number;
  skinSetDmgMult: number;
  skinSetHpMult: number;
  totalBaseDmg: number;
  totalBaseHp: number;
  techSkillDamagePct: number;
  moveSpeedBonusPct: number;
  effectiveMoveSpeed: number;
  attackRangeBonus: number;
  substatTotals: Record<SubstatKey, number>;
  substatSlotCount: number;
  unlockedSlotCount: number;
}

const SLOT_TECH_MAP: Record<EquipmentSlot, { pKey: string; gKey: string; isDmg: boolean }> = {
  Weapon: { pKey: 'WeaponBonus', gKey: 'WeaponBonus', isDmg: true },
  Helmet: { pKey: 'HelmetBonus', gKey: 'HelmetBonus', isDmg: false },
  Armour: { pKey: 'BodyBonus', gKey: 'BodyBonus', isDmg: false },
  Gloves: { pKey: 'GloveBonus', gKey: 'GloveBonus', isDmg: true },
  Necklace: { pKey: 'NecklaceBonus', gKey: 'NecklaceBonus', isDmg: true },
  Ring: { pKey: 'RingBonus', gKey: 'RingBonus', isDmg: true },
  Shoes: { pKey: 'ShoeBonus', gKey: 'ShoeBonus', isDmg: false },
  Belt: { pKey: 'BeltBonus', gKey: 'BeltBonus', isDmg: false },
};

export function getEquipmentSubstatSlots(age: number): number {
  return ITEM_SUBSTAT_UNLOCKS[Math.max(0, Math.min(12, Math.floor(age)))] ?? 0;
}

export function getPetSubstatSlots(rarity: RarityKey | undefined): number {
  if (!rarity) return 0;
  return PET_SUBSTAT_UNLOCKS[rarity] ?? 1;
}

function getPlayerTechValue(key: string, level: number): number {
  const node = PLAYER_TECH_COMBAT_NODES.find((n) => n.key === key);
  if (!node) return 0;
  const idx = Math.max(0, Math.min(node.maxLevel, Math.round(level)));
  return node.cumulativeValues[idx] ?? 0;
}

function getGuildTechValue(key: string, level: number): number {
  const node = GUILD_TECH_COMBAT_NODES.find((n) => n.key === key);
  if (!node) return 0;
  const lv = Math.max(0, Math.min(node.maxLevel, Math.round(level)));
  return lv * node.valuePerLevel;
}

export function createDefaultFullBuild(): FullBuildConfig {
  const equipment = {} as Record<EquipmentSlot, EquipmentSlotConfig>;
  for (const slot of EQUIPMENT_SLOTS) {
    equipment[slot] = {
      age: 9,
      level: 50,
      ascension: 0,
      substats: [],
    };
  }

  const skillPassives = {} as Record<RarityKey, SkillPassiveRarityConfig>;
  for (const r of RARITIES) {
    skillPassives[r.key] = { ownedCount: 0, avgLevel: 50, ascension: 0 };
  }
  skillPassives.Mythic = { ownedCount: 3, avgLevel: 80, ascension: 1 };

  const playerTech: Record<string, number> = {};
  for (const n of PLAYER_TECH_COMBAT_NODES) playerTech[n.key] = 0;

  const guildTech: Record<string, number> = {};
  for (const n of GUILD_TECH_COMBAT_NODES) guildTech[n.key] = 0;

  return {
    style: 'dist',
    weaponId: null,
    fairyId: 'tira',
    ascensionLevel: 2,
    skills: [
      { id: 'highermorale', level: 80 },
      { id: 'drone', level: 80 },
      { id: 'straferun', level: 80 },
    ],
    equipment,
    pets: [
      { petId: 'Mythic_0', level: 50, ascension: 0, substats: [] },
      { petId: '', level: 1, ascension: 0, substats: [] },
      { petId: '', level: 1, ascension: 0, substats: [] },
    ],
    mount: { mountId: 'Mythic_0', level: 50, ascension: 0, substats: [] },
    skins: {
      totalSkinDmgPct: 0,
      totalSkinHpPct: 0,
      activeSetIds: [],
    },
    skillPassives,
    playerTech,
    guildTech,
    applyClanWarTech: false,
  };
}

export function computeFullBuild(config: FullBuildConfig): BuildBreakdown {
  const substatTotals: Record<SubstatKey, number> = {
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
  };

  let substatSlotCount = 0;
  let unlockedSlotCount = 0;

  const collectSubstats = (list: SubstatRollEntry[], unlocked: number) => {
    unlockedSlotCount += unlocked;
    const active = list.slice(0, unlocked);
    for (const s of active) {
      if (Number.isFinite(s.valuePct) && s.valuePct > 0) {
        substatTotals[s.stat] += s.valuePct;
        substatSlotCount++;
      }
    }
  };

  // 1. Equipment (8 slots)
  let equipDmg = 0;
  let equipHp = 0;
  for (const slot of EQUIPMENT_SLOTS) {
    const slotCfg = config.equipment[slot];
    const age = Math.max(0, Math.min(12, Math.floor(slotCfg.age)));
    const level = Math.max(1, Math.min(ITEM_BALANCING.itemBaseMaxLevel, Math.round(slotCfg.level)));
    const ascMult = ASCENSION_MULTS[slotCfg.ascension] ?? 1;
    const base = ITEM_BASE_BY_AGE_SLOT[`${age}_${slot}`] ?? { damage: 0, health: 0 };
    const lvlMult = Math.pow(ITEM_BALANCING.levelScalingBase, Math.max(0, level - 1));
    const techMap = SLOT_TECH_MAP[slot];
    const techMult =
      1 +
      getPlayerTechValue(techMap.pKey, config.playerTech[techMap.pKey] ?? 0) +
      getGuildTechValue(techMap.gKey, config.guildTech[techMap.gKey] ?? 0);

    let d = base.damage * lvlMult * ascMult * techMult;
    const h = base.health * lvlMult * ascMult * techMult;

    if (slot === 'Weapon' && config.style === 'cac') {
      d *= ITEM_BALANCING.playerMeleeDamageMultiplier; // 1.6
    }

    equipDmg += d;
    equipHp += h;
    collectSubstats(slotCfg.substats, getEquipmentSubstatSlots(age));
  }

  // 2. Pets (3 slots)
  const petDmgTech =
    1 +
    getPlayerTechValue('PetBonusDamage', config.playerTech.PetBonusDamage ?? 0) +
    getGuildTechValue('PetBonusDamage', config.guildTech.PetBonusDamage ?? 0);
  const petHpTech =
    1 +
    getPlayerTechValue('PetBonusHealth', config.playerTech.PetBonusHealth ?? 0) +
    getGuildTechValue('PetBonusHealth', config.guildTech.PetBonusHealth ?? 0);

  let petDmg = 0;
  let petHp = 0;
  for (const slot of config.pets.slice(0, 3)) {
    const def = PETS_DB.find((p) => p.id === slot.petId);
    if (!def) continue;
    const curve = PET_UPGRADES[def.rarity] ?? [];
    const idx = Math.max(0, Math.min(curve.length - 1, Math.round(slot.level) - 1));
    const [baseD, baseH] = curve[idx] ?? [0, 0];
    const bal = PET_BALANCING[def.type] ?? { damageMultiplier: 1, healthMultiplier: 1 };
    const ascMult = ASCENSION_MULTS[slot.ascension] ?? 1;

    petDmg += baseD * bal.damageMultiplier * ascMult * petDmgTech;
    petHp += baseH * bal.healthMultiplier * ascMult * petHpTech;
    collectSubstats(slot.substats, getPetSubstatSlots(def.rarity));
  }

  // 3. Mount (1 slot)
  const mountDmgTech =
    1 +
    getPlayerTechValue('MountDamage', config.playerTech.MountDamage ?? 0) +
    getGuildTechValue('MountDamage', config.guildTech.MountDamage ?? 0);
  const mountHpTech =
    1 +
    getPlayerTechValue('MountHealth', config.playerTech.MountHealth ?? 0) +
    getGuildTechValue('MountHealth', config.guildTech.MountHealth ?? 0);

  let mountDmg = 0;
  let mountHp = 0;
  let mountColliderRadius = 0.5;
  const mountDef = MOUNTS_DB.find((m) => m.id === config.mount.mountId);
  if (mountDef) {
    const curve = MOUNT_UPGRADES[mountDef.rarity] ?? [];
    const idx = Math.max(0, Math.min(curve.length - 1, Math.round(config.mount.level) - 1));
    const [baseD, baseH] = curve[idx] ?? [0, 0];
    const ascMult = ASCENSION_MULTS[config.mount.ascension] ?? 1;
    mountDmg = baseD * ascMult * mountDmgTech;
    mountHp = baseH * ascMult * mountHpTech;
    mountColliderRadius = mountDef.colliderRadius;
    collectSubstats(config.mount.substats, 2);
  }

  // 4. Skill Passives (9 rarities)
  const passiveDmgTech =
    1 + getPlayerTechValue('SkillPassiveDamage', config.playerTech.SkillPassiveDamage ?? 0);
  const passiveHpTech =
    1 + getPlayerTechValue('SkillPassiveHealth', config.playerTech.SkillPassiveHealth ?? 0);
  let passiveDmg = 0;
  let passiveHp = 0;

  for (const r of RARITIES) {
    const pCfg = config.skillPassives[r.key];
    if (!pCfg || pCfg.ownedCount <= 0) continue;
    const curve = SKILL_PASSIVES[r.key];
    if (!curve) continue;
    const idx = Math.max(
      0,
      Math.min(curve.damage.length - 1, Math.round(pCfg.avgLevel) - 1)
    );
    const ascMult = ASCENSION_MULTS[pCfg.ascension] ?? 1;
    passiveDmg += (curve.damage[idx] ?? 0) * pCfg.ownedCount * ascMult * passiveDmgTech;
    passiveHp += (curve.health[idx] ?? 0) * pCfg.ownedCount * ascMult * passiveHpTech;
  }

  // 5. Guild War flat tech bonuses (optional)
  const clanWarFlatDmg = config.applyClanWarTech
    ? getGuildTechValue('ClanWarDamage', config.guildTech.ClanWarDamage ?? 0)
    : 0;
  const clanWarFlatHp = config.applyClanWarTech
    ? getGuildTechValue('ClanWarHealth', config.guildTech.ClanWarHealth ?? 0)
    : 0;

  // 6. Skins & Sets layer (Skins)
  let setDmgPct = 0;
  let setHpPct = 0;
  for (const setId of config.skins.activeSetIds) {
    const s = SETS_DB.find((x) => x.id === setId);
    if (!s) continue;
    for (const tier of s.tiers) {
      setDmgPct += tier.dmgPct;
      setHpPct += tier.hpPct;
    }
  }
  const skinSetDmgMult = 1 + (config.skins.totalSkinDmgPct + setDmgPct) / 100;
  const skinSetHpMult = 1 + (config.skins.totalSkinHpPct + setHpPct) / 100;

  const baseDmgFromPlayer = ITEM_BALANCING.playerBaseDamage;
  const baseHpFromPlayer = ITEM_BALANCING.playerBaseHealth;

  const totalBaseDmg =
    (baseDmgFromPlayer + equipDmg + petDmg + mountDmg + passiveDmg + clanWarFlatDmg) *
    skinSetDmgMult;
  const totalBaseHp =
    (baseHpFromPlayer + equipHp + petHp + mountHp + passiveHp + clanWarFlatHp) *
    skinSetHpMult;

  const techSkillDamagePct =
    (getPlayerTechValue('SkillDamage', config.playerTech.SkillDamage ?? 0) +
      getGuildTechValue('SkillDamage', config.guildTech.SkillDamage ?? 0)) *
    100;

  const moveSpeedBonusPct =
    getGuildTechValue('PlayerMoveSpeed', config.guildTech.PlayerMoveSpeed ?? 0) * 100;
  const effectiveMoveSpeed = 2.85 * (1 + moveSpeedBonusPct / 100);
  const attackRangeBonus = getGuildTechValue(
    'PlayerAttackRange',
    config.guildTech.PlayerAttackRange ?? 0
  );

  return {
    baseDmgFromPlayer,
    baseHpFromPlayer,
    equipDmg,
    equipHp,
    petDmg,
    petHp,
    mountDmg,
    mountHp,
    mountColliderRadius,
    passiveDmg,
    passiveHp,
    clanWarFlatDmg,
    clanWarFlatHp,
    skinSetDmgMult,
    skinSetHpMult,
    totalBaseDmg,
    totalBaseHp,
    techSkillDamagePct,
    moveSpeedBonusPct,
    effectiveMoveSpeed,
    attackRangeBonus,
    substatTotals,
    substatSlotCount,
    unlockedSlotCount,
  };
}

export interface SkinInventoryEntry {
  stat: 'dmg' | 'hp';
  level: number; // 1..5
}

/**
 * Computes total skin DMG% and HP% respecting V2/SkinsLibrary.json MaxStatCount = 1:
 * each owned skin contributes to EITHER Damage OR Health, never both.
 */
export function computeSkinInventoryTotals(
  inventory: Record<string, SkinInventoryEntry>
): { totalSkinDmgPct: number; totalSkinHpPct: number } {
  let dmgPct = 0;
  let hpPct = 0;
  for (const s of SKINS_CATALOG) {
    const entry = inventory[s.id];
    if (!entry || entry.level <= 0) continue;
    const lvl = Math.max(1, Math.min(5, Math.round(entry.level)));
    const step = SKIN_UPGRADES[s.type]?.goodSkinStatIncreasePerLevel ?? 0.1;
    const mult = 1 + (lvl - 1) * step;
    if (entry.stat === 'dmg' && s.dmgMax > 0) {
      dmgPct += s.dmgMax * mult * 100;
    } else if (entry.stat === 'hp' && s.hpMax > 0) {
      hpPct += s.hpMax * mult * 100;
    }
  }
  return {
    totalSkinDmgPct: Number(dmgPct.toFixed(1)),
    totalSkinHpPct: Number(hpPct.toFixed(1)),
  };
}

export function buildToPlayerInput(
  config: FullBuildConfig,
  breakdown: BuildBreakdown,
  name = 'Build V2'
): PlayerInput {
  const base = createDefaultPlayerInput(config.style);
  return {
    ...base,
    name,
    weaponId: config.weaponId,
    fairyId: config.fairyId,
    ascensionLevel: config.ascensionLevel,
    skills: config.skills.map((s) => ({ ...s })),
    baseDmg: Number(breakdown.totalBaseDmg.toFixed(2)),
    hpBase: Number(breakdown.totalBaseHp.toFixed(2)),
    hpIncludesPct: false,
    ...breakdown.substatTotals,
    skillDmgPct: Number(breakdown.substatTotals.skillDmgPct.toFixed(2)),
    skillDmgTechPct: Number(breakdown.techSkillDamagePct.toFixed(2)),
  };
}
