import { describe, expect, it } from 'vitest';
import {
  buildToPlayerInput,
  computeFullBuild,
  computeSkinInventoryTotals,
  createDefaultFullBuild,
  getEquipmentSubstatSlots,
  getPetSubstatSlots,
} from '../src/engine';

describe('Full Build Calculator (Palier 5)', () => {
  it('enforces V2 substat unlock rules by item age and pet rarity', () => {
    expect(getEquipmentSubstatSlots(0)).toBe(0);
    expect(getEquipmentSubstatSlots(2)).toBe(0);
    expect(getEquipmentSubstatSlots(3)).toBe(1);
    expect(getEquipmentSubstatSlots(6)).toBe(1);
    expect(getEquipmentSubstatSlots(7)).toBe(2);
    expect(getEquipmentSubstatSlots(12)).toBe(2);

    expect(getPetSubstatSlots('Common')).toBe(1);
    expect(getPetSubstatSlots('Epic')).toBe(1);
    expect(getPetSubstatSlots('Legendary')).toBe(2);
    expect(getPetSubstatSlots('Eternal')).toBe(2);
  });

  it('applies melee weapon x1.6 multiplier, skins/sets layer, and guild tech bonuses', () => {
    const distBuild = createDefaultFullBuild();
    distBuild.style = 'dist';
    const distRes = computeFullBuild(distBuild);

    const cacBuild = createDefaultFullBuild();
    cacBuild.style = 'cac';
    const cacRes = computeFullBuild(cacBuild);

    expect(cacRes.equipDmg).toBeGreaterThan(distRes.equipDmg);
    expect(cacRes.totalBaseDmg).toBeGreaterThan(distRes.totalBaseDmg);

    // Enable set bonus + ClanWarDamage + PlayerAttackRange
    const boosted = createDefaultFullBuild();
    boosted.skins.totalSkinDmgPct = 50;
    boosted.skins.activeSetIds = ['SantaSet'];
    boosted.guildTech.PlayerAttackRange = 3;
    boosted.guildTech.PlayerMoveSpeed = 10;
    boosted.guildTech.ClanWarDamage = 50;
    boosted.applyClanWarTech = true;

    const boostedRes = computeFullBuild(boosted);
    expect(boostedRes.skinSetDmgMult).toBeGreaterThan(1.5);
    expect(boostedRes.attackRangeBonus).toBe(3);
    expect(boostedRes.effectiveMoveSpeed).toBeGreaterThan(2.85);
    expect(boostedRes.clanWarFlatDmg).toBe(50);

    const playerInput = buildToPlayerInput(boosted, boostedRes, 'Test Build');
    expect(playerInput.baseDmg).toBeCloseTo(boostedRes.totalBaseDmg, 1);
    expect(playerInput.hpBase).toBeCloseTo(boostedRes.totalBaseHp, 1);
    expect(playerInput.name).toBe('Test Build');

    // TechTree SkillDamage must be separated from GeneralCompounding skillDmgPct
    const techSkillBuild = createDefaultFullBuild();
    techSkillBuild.playerTech.SkillDamage = 30;
    techSkillBuild.guildTech.SkillDamage = 20;
    techSkillBuild.equipment.Weapon.age = 9;
    techSkillBuild.equipment.Weapon.substats = [
      { stat: 'skillDmgPct', valuePct: 30 },
    ];
    const techRes = computeFullBuild(techSkillBuild);
    const techPlayer = buildToPlayerInput(techSkillBuild, techRes, 'Tech Skill');
    expect(techPlayer.skillDmgPct).toBeCloseTo(30, 1);
    expect(techPlayer.skillDmgTechPct).toBeGreaterThan(0);
  });

  it('computes skin inventory totals with MaxStatCount = 1 (never both DMG and HP)', () => {
    const dmgTotals = computeSkinInventoryTotals({
      Weapon_0: { stat: 'dmg', level: 1 },
    });
    expect(dmgTotals.totalSkinDmgPct).toBeGreaterThan(0);
    expect(dmgTotals.totalSkinHpPct).toBe(0);

    const hpTotals = computeSkinInventoryTotals({
      Weapon_0: { stat: 'hp', level: 1 },
    });
    expect(hpTotals.totalSkinHpPct).toBeGreaterThan(0);
    expect(hpTotals.totalSkinDmgPct).toBe(0);
  });
});
