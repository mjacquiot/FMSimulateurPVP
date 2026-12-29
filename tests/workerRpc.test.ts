import { describe, expect, it } from 'vitest';
import {
  createClanWarPlayerInput,
  createDefaultGlobalSettings,
  createDefaultPlayerInput,
  parseClanWarRoster,
} from '../src/engine';
import { executeWorkerJob } from '../src/workers/sim.worker';

describe('Web Worker RPC handlers (executeWorkerJob)', () => {
  const settings = createDefaultGlobalSettings('arena');
  const p1 = {
    ...createDefaultPlayerInput('cac'),
    baseDmg: 2_000_000,
    hpBase: 20_000_000,
    critChancePct: 50,
    critDmgPct: 200,
    skills: [{ id: 'highermorale', level: 50 }],
  };
  const p2 = {
    ...createDefaultPlayerInput('dist'),
    baseDmg: 2_000_000,
    hpBase: 20_000_000,
    critChancePct: 40,
    critDmgPct: 180,
    skills: [{ id: 'drone', level: 50 }],
  };

  it('handles opt_1v1_batch', () => {
    const res = executeWorkerJob({
      type: 'opt_1v1_batch',
      settings,
      items: [{ id: 'c1', candidate: p1, opponent: p2, sims: 100, seed: 42 }],
    });
    expect(res.type).toBe('opt_1v1_batch');
    if (res.type === 'opt_1v1_batch') {
      expect(res.results).toHaveLength(1);
      expect(res.results[0].id).toBe('c1');
      expect(res.results[0].sims).toBe(100);
      expect(res.results[0].winRate).toBeGreaterThanOrEqual(0);
      expect(res.results[0].winRate).toBeLessThanOrEqual(100);
    }
  });

  it('handles poly_batch', () => {
    const res = executeWorkerJob({
      type: 'poly_batch',
      settings,
      opponents: [p1, p2],
      simsPerOpponent: 50,
      items: [{ id: 'poly1', candidate: p1, seed: 7 }],
    });
    expect(res.type).toBe('poly_batch');
    if (res.type === 'poly_batch') {
      expect(res.results).toHaveLength(1);
      expect(res.results[0].perOpponent).toHaveLength(2);
      expect(res.results[0].score).toBeGreaterThanOrEqual(0);
    }
  });

  it('handles tournament_chunk', () => {
    const res = executeWorkerJob({
      type: 'tournament_chunk',
      players: [p1, p2],
      pairs: [{ i: 0, j: 1 }],
      settings,
      sims: 80,
      seed: 19,
    });
    expect(res.type).toBe('tournament_chunk');
    if (res.type === 'tournament_chunk') {
      expect(res.results).toHaveLength(1);
      expect(res.results[0].i).toBe(0);
      expect(res.results[0].j).toBe(1);
    }
  });

  it('handles clan_war_matrix_chunk, clan_war_brawl_chunk and clan_war_optimize', () => {
    const allies = parseClanWarRoster('A1 500T CAC\nA2 400T DIST', 'A', 'dist');
    const enemies = parseClanWarRoster('E1 300T DIST\nE2 200T CAC', 'E', 'dist');
    const allyInputs = allies.map((m) => createClanWarPlayerInput(m, 0.65));
    const enemyInputs = enemies.map((m) => createClanWarPlayerInput(m, 0.65));
    const gwSettings = createDefaultGlobalSettings('guild_war');

    const matrixRes = executeWorkerJob({
      type: 'clan_war_matrix_chunk',
      allies: allyInputs,
      enemies: enemyInputs,
      pairs: [
        { allyIdx: 0, enemyIdx: 0 },
        { allyIdx: 1, enemyIdx: 1 },
      ],
      settings: gwSettings,
      sims: 30,
      seed: 99,
    });
    expect(matrixRes.type).toBe('clan_war_matrix_chunk');
    if (matrixRes.type === 'clan_war_matrix_chunk') {
      expect(matrixRes.results).toHaveLength(2);
      expect(matrixRes.results[0].winRate).toBeGreaterThanOrEqual(0);
      expect(matrixRes.results[0].winRate).toBeLessThanOrEqual(1);
    }

    const brawlRes = executeWorkerJob({
      type: 'clan_war_brawl_chunk',
      allies: allyInputs,
      enemies: enemyInputs,
      settings: gwSettings,
      runs: 10,
      seed: 101,
    });
    expect(brawlRes.type).toBe('clan_war_brawl_chunk');
    if (brawlRes.type === 'clan_war_brawl_chunk') {
      expect(brawlRes.allyWins + brawlRes.enemyWins + brawlRes.draws).toBe(10);
    }

    const optRes = executeWorkerJob({
      type: 'clan_war_optimize',
      allies,
      enemies,
      winRates: [
        [0.95, 0.99],
        [0.9, 0.95],
      ],
      scenarios: 100,
      seed: 55,
    });
    expect(optRes.type).toBe('clan_war_optimize');
    if (optRes.type === 'clan_war_optimize') {
      expect(optRes.plan.totalIndivPoints).toBeGreaterThan(0);
      expect(optRes.plan.cycles.length).toBeGreaterThan(0);
    }
  });
});
