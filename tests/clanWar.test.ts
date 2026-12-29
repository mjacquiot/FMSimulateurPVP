import { describe, expect, it } from 'vitest';
import {
  aggregateTournamentResults,
  buildRoundRobinPairs,
  computeGuildWarResetThreshold,
  createClanWarPlayerInput,
  createDefaultGlobalSettings,
  exportTournamentCsv,
  formatClanWarDiscord,
  optimizeClanWarSchedule,
  parseClanWarRoster,
  resolveFighter,
  simulateBrawlOnce,
} from '../src/engine';

describe('Tournament & Clan War engine (Palier 4)', () => {
  it('parses mixed CAC/DIST roster with extended T/Qa/Qi units', () => {
    const text = `
Alpha 600T CAC
Bravo 1.5Qa [DIST]
Charlie 250B
Delta 2.2Qi MELEE
`;
    const members = parseClanWarRoster(text, 'Allié', 'dist');
    expect(members).toHaveLength(4);
    expect(members[0].power).toBe(6e14);
    expect(members[0].rangeType).toBe('cac');
    expect(members[1].power).toBe(1.5e15);
    expect(members[1].rangeType).toBe('dist');
    expect(members[2].rangeType).toBe('dist');
    expect(members[3].power / 2.2e18).toBeCloseTo(1, 12);
    expect(members[3].rangeType).toBe('cac');
  });

  it('enforces GuildWarConfig reset threshold (5..45)', () => {
    expect(computeGuildWarResetThreshold(0)).toBe(0);
    expect(computeGuildWarResetThreshold(3)).toBe(3);
    expect(computeGuildWarResetThreshold(5)).toBe(5);
    expect(computeGuildWarResetThreshold(10)).toBe(9);
    expect(computeGuildWarResetThreshold(50)).toBe(45);
    expect(computeGuildWarResetThreshold(60)).toBe(45);
  });

  it('respects 5 tickets per ally and formats Discord output', () => {
    const allies = parseClanWarRoster('A1 500T CAC\nA2 400T DIST', 'A', 'dist');
    const enemies = parseClanWarRoster('E1 300T DIST\nE2 200T CAC', 'E', 'dist');
    const winRates = [
      [0.95, 0.99],
      [0.91, 0.96],
    ];

    const plan = optimizeClanWarSchedule(allies, enemies, winRates, { scenarios: 200, seed: 11 });
    expect(plan.totalAttacksUsed).toBeGreaterThan(0);
    expect(plan.totalIndivPoints).toBeGreaterThan(0);

    const usedPerAlly = new Map<number, number>();
    for (const c of plan.cycles) {
      for (const m of c.matches) {
        usedPerAlly.set(m.allyIdx, (usedPerAlly.get(m.allyIdx) ?? 0) + 1);
      }
    }
    for (const count of usedPerAlly.values()) {
      expect(count).toBeLessThanOrEqual(5);
    }

    const discord = formatClanWarDiscord(plan, 85.5, 1000, 100);
    expect(discord).toContain('CYCLE');
    expect(discord).toContain('[CAC]');
    expect(discord).toContain('pts');
  });

  it('runs deterministic Baston Générale and aggregates Round-Robin tournament', () => {
    const settings = createDefaultGlobalSettings('guild_war');
    const allies = parseClanWarRoster('A1 500T CAC\nA2 400T DIST', 'A', 'dist').map((m) =>
      resolveFighter(createClanWarPlayerInput(m, 0.65), settings)
    );
    const enemies = parseClanWarRoster('E1 100T DIST\nE2 100T CAC', 'E', 'dist').map((m) =>
      resolveFighter(createClanWarPlayerInput(m, 0.65), settings)
    );
    const r1 = simulateBrawlOnce(allies, enemies, settings, 123);
    const r2 = simulateBrawlOnce(allies, enemies, settings, 123);
    expect(r1).toBe(r2);
    expect(r1).toBe('ally');

    const entries = allies.map((f, i) => ({
      id: `p${i}`,
      name: f.name,
      player: createClanWarPlayerInput(
        { id: `p${i}`, name: f.name, power: 500, rangeType: f.rangeType, fairyId: 'none' },
        0.65
      ),
    }));
    const pairs = buildRoundRobinPairs(entries.length);
    expect(pairs).toHaveLength(1);
    const { standings, matrix } = aggregateTournamentResults(entries, [{ i: 0, j: 1, winRateI: 75 }]);
    expect(standings[0].avgWinRate).toBe(75);
    expect(matrix[0][1]).toBe(75);
    expect(matrix[1][0]).toBe(25);
    expect(exportTournamentCsv(entries, matrix)).toContain('75.0%');
  });
});
