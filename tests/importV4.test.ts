import { describe, expect, it } from 'vitest';
import { importV4Config, isV4Config, isV5Config } from '../src/utils/importV4';
import {
  sanitizeGlobalSettings,
  sanitizePlayerInput,
  sanitizeSimCount,
} from '../src/utils/presets';

describe('V4.0 legacy config detection & migration', () => {
  it('distinguishes V4 and V5 JSON payloads accurately', () => {
    expect(
      isV5Config({ version: 5, p1: {}, p2: {}, settings: {} })
    ).toBe(true);
    expect(
      isV4Config({ version: 5, p1: {}, p2: {}, settings: {} })
    ).toBe(false);

    expect(
      isV4Config({ modes: { p1: { range: 'cac' } }, 'p1-base': '2.5' })
    ).toBe(true);
    expect(
      isV5Config({ modes: { p1: { range: 'cac' } }, 'p1-base': '2.5' })
    ).toBe(false);
  });

  it('migrates standard V4.0 config with melee/ranged mapping, skills L50 and warnings', () => {
    const legacyPayload = {
      modes: {
        p1: { dmg: 'calc', hp: 'calc', range: 'cac' },
        p2: { dmg: 'calc', hp: 'calc', range: 'dist' },
      },
      'g-arena-size': '22',
      'g-move-speed': '3.0',
      'g-hp-mult': '5',
      'g-use-skills': true,
      'g-use-regen': false,
      'g-use-block': true,
      'g-spell-atk': '9.78',
      'g-spell-hp': '78.2',
      'g-range-cac': '2',
      'g-range-dist': '11.5',
      'p1-base': '4.5',
      'p1-base-unit': '1000000',
      'p1-hp': '50',
      'p1-hp-unit': '1000000',
      'p1-pdegat': '120',
      'p1-php': '90',
      'p1-ccc': '60',
      'p1-dcc': '400',
      'p1-block': '15',
      'p1-ls': '40',
      'p1-dc': '35',
      'p1-pvit': '80',
      'p1-regen': '8',
      'p1-sdmg': '30',
      'p1-scdr': '5',
      'p1-ascension': '2',
      'p1-skill1-id': 'highermorale',
      'p1-skill2-id': 'drone',
      'p1-skill3-id': 'straferun',
      'p2-base': '3',
      'p2-base-unit': '1000000000',
      'p2-hp': '12',
      'p2-hp-unit': '1000000000',
      'p2-pdegat': '45',
      'p2-tier': '4',
    };

    const res = importV4Config(legacyPayload);

    expect(res.settings.arenaSize).toBe(22);
    expect(res.settings.moveSpeed).toBe(3);
    expect(res.settings.hpMult).toBe(5);
    expect(res.settings.matchTimerSeconds).toBe(60);
    expect(res.settings.useRegen).toBe(false);
    // V2 ranges preserved
    expect(res.settings.rangeCac).toBe(0.3);
    expect(res.settings.rangeDist).toBe(7);

    // P1 CAC mapping
    expect(res.p1.rangeType).toBe('cac');
    expect(res.p1.baseDmg).toBe(4_500_000);
    expect(res.p1.hpBase).toBe(50_000_000);
    expect(res.p1.meleeDmgPct).toBe(120);
    expect(res.p1.rangedDmgPct).toBe(0);
    expect(res.p1.damageMultiPct).toBe(0);
    expect(res.p1.ascensionLevel).toBe(2);
    expect(res.p1.skills).toEqual([
      { id: 'highermorale', level: 50 },
      { id: 'drone', level: 50 },
      { id: 'straferun', level: 50 },
    ]);

    // P2 DIST mapping + tier fallback
    expect(res.p2.rangeType).toBe('dist');
    expect(res.p2.baseDmg).toBe(3_000_000_000);
    expect(res.p2.hpBase).toBe(12_000_000_000);
    expect(res.p2.rangedDmgPct).toBe(45);
    expect(res.p2.meleeDmgPct).toBe(0);
    expect(res.p2.skills).toEqual([
      { id: 'bomb', level: 50 },
      { id: 'meteorite', level: 50 },
      { id: 'morale', level: 50 },
    ]);

    // Warnings mention Sort Global and skills L50
    expect(res.warnings.some((w) => w.includes('Sort Global'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('niveau 50'))).toBe(true);
  });

  it('migrates legacy direct dmg/hp mode fields', () => {
    const res = importV4Config({
      modes: {
        p1: { dmg: 'direct', hp: 'direct', range: 'cac' },
      },
      'p1-direct-dmg': '12.5',
      'p1-direct-dmg-unit': '1000000000',
      'p1-direct-hp': '80',
      'p1-direct-hp-unit': '1000000000',
      'p1-ascension': '99', // should clamp to 3
    });

    expect(res.p1.baseDmg).toBe(12.5e9);
    expect(res.p1.hpBase).toBe(80e9);
    expect(res.p1.ascensionLevel).toBe(3);
  });

  it('sanitizes malformed or extreme V5 import payloads safely', () => {
    expect(sanitizeSimCount(10_000_000)).toBe(50_000);
    expect(sanitizeSimCount(-50)).toBe(100);
    expect(sanitizeSimCount(Number.NaN)).toBe(1000);

    const player = sanitizePlayerInput(
      { baseDmg: Number.NaN, hpBase: -10, skills: 'invalid', ascensionLevel: 99 },
      'dist'
    );
    expect(player.rangeType).toBe('dist');
    expect(player.baseDmg).toBeGreaterThanOrEqual(0);
    expect(player.hpBase).toBeGreaterThanOrEqual(1);
    expect(player.skills).toEqual([]);
    expect(player.ascensionLevel).toBe(3);

    const settings = sanitizeGlobalSettings({ matchTimerSeconds: 99999, hpMult: -5 });
    expect(settings.matchTimerSeconds).toBe(600);
    expect(settings.hpMult).toBe(0.1);
  });
});
