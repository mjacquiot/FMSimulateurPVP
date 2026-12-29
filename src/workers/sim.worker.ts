import {
  evaluate1v1Candidate,
  evaluateAgainstGauntlet,
  optimizeClanWarSchedule,
  resolveFighter,
  simulateBatch,
  simulateBrawlOnce,
  type ClanWarMember,
  type ClanWarPlan,
  type GlobalCombatSettings,
  type PlayerInput,
} from '../engine';

export type WorkerJobRequest =
  | {
      type: 'opt_1v1_batch';
      items: Array<{
        id: string;
        candidate: PlayerInput;
        opponent: PlayerInput;
        sims: number;
        seed: number;
      }>;
      settings: GlobalCombatSettings;
    }
  | {
      type: 'poly_batch';
      items: Array<{
        id: string;
        candidate: PlayerInput;
        seed: number;
      }>;
      opponents: PlayerInput[];
      settings: GlobalCombatSettings;
      simsPerOpponent: number;
    }
  | {
      type: 'tournament_chunk';
      players: PlayerInput[];
      pairs: Array<{ i: number; j: number }>;
      settings: GlobalCombatSettings;
      sims: number;
      seed: number;
    }
  | {
      type: 'clan_war_matrix_chunk';
      allies: PlayerInput[];
      enemies: PlayerInput[];
      pairs: Array<{ allyIdx: number; enemyIdx: number }>;
      settings: GlobalCombatSettings;
      sims: number;
      seed: number;
    }
  | {
      type: 'clan_war_brawl_chunk';
      allies: PlayerInput[];
      enemies: PlayerInput[];
      settings: GlobalCombatSettings;
      runs: number;
      seed: number;
    }
  | {
      type: 'clan_war_optimize';
      allies: ClanWarMember[];
      enemies: ClanWarMember[];
      winRates: number[][];
      scenarios: number;
      seed: number;
    };

export type WorkerJobResponse =
  | {
      type: 'opt_1v1_batch';
      results: Array<{ id: string; winRate: number; ci95: number; sims: number }>;
    }
  | {
      type: 'poly_batch';
      results: Array<{
        id: string;
        avgWinRate: number;
        minWinRate: number;
        maxWinRate: number;
        score: number;
        perOpponent: number[];
      }>;
    }
  | {
      type: 'tournament_chunk';
      results: Array<{ i: number; j: number; winRateI: number }>;
    }
  | {
      type: 'clan_war_matrix_chunk';
      results: Array<{ allyIdx: number; enemyIdx: number; winRate: number }>;
    }
  | {
      type: 'clan_war_brawl_chunk';
      allyWins: number;
      enemyWins: number;
      draws: number;
    }
  | {
      type: 'clan_war_optimize';
      plan: ClanWarPlan;
    };

export function executeWorkerJob(req: WorkerJobRequest): WorkerJobResponse {
  switch (req.type) {
    case 'opt_1v1_batch': {
      const results = req.items.map((item) => {
        const res = evaluate1v1Candidate(
          item.candidate,
          item.opponent,
          req.settings,
          item.sims,
          item.seed
        );
        return { id: item.id, ...res };
      });
      return { type: 'opt_1v1_batch', results };
    }

    case 'poly_batch': {
      const results = req.items.map((item) => {
        const res = evaluateAgainstGauntlet(
          item.candidate,
          req.opponents,
          req.settings,
          req.simsPerOpponent,
          item.seed
        );
        return { id: item.id, ...res };
      });
      return { type: 'poly_batch', results };
    }

    case 'tournament_chunk': {
      const resolved = req.players.map((p) => resolveFighter(p, req.settings));
      const results = req.pairs.map((pair, idx) => {
        const batch = simulateBatch(
          resolved[pair.i],
          resolved[pair.j],
          req.settings,
          req.sims,
          (req.seed + Math.imul(idx + pair.i * 97 + pair.j * 31, 2654435761)) >>> 0
        );
        return { i: pair.i, j: pair.j, winRateI: batch.winRate1 };
      });
      return { type: 'tournament_chunk', results };
    }

    case 'clan_war_matrix_chunk': {
      const resolvedAllies = req.allies.map((p) => resolveFighter(p, req.settings));
      const resolvedEnemies = req.enemies.map((p) => resolveFighter(p, req.settings));
      const results = req.pairs.map((pair, idx) => {
        const batch = simulateBatch(
          resolvedAllies[pair.allyIdx],
          resolvedEnemies[pair.enemyIdx],
          req.settings,
          req.sims,
          (req.seed + Math.imul(idx + pair.allyIdx * 131 + pair.enemyIdx * 17, 2654435761)) >>> 0
        );
        return {
          allyIdx: pair.allyIdx,
          enemyIdx: pair.enemyIdx,
          winRate: batch.winRate1 / 100,
        };
      });
      return { type: 'clan_war_matrix_chunk', results };
    }

    case 'clan_war_brawl_chunk': {
      const resolvedAllies = req.allies.map((p) => resolveFighter(p, req.settings));
      const resolvedEnemies = req.enemies.map((p) => resolveFighter(p, req.settings));
      let allyWins = 0;
      let enemyWins = 0;
      let draws = 0;
      for (let r = 0; r < req.runs; r++) {
        const winner = simulateBrawlOnce(
          resolvedAllies,
          resolvedEnemies,
          req.settings,
          (req.seed + Math.imul(r, 1597334677)) >>> 0
        );
        if (winner === 'ally') allyWins++;
        else if (winner === 'enemy') enemyWins++;
        else draws++;
      }
      return { type: 'clan_war_brawl_chunk', allyWins, enemyWins, draws };
    }

    case 'clan_war_optimize': {
      const plan = optimizeClanWarSchedule(req.allies, req.enemies, req.winRates, {
        scenarios: req.scenarios,
        seed: req.seed,
      });
      return { type: 'clan_war_optimize', plan };
    }
  }
}

// Worker message listener (only active inside a Web Worker context)
const isWorkerContext =
  typeof self !== 'undefined' &&
  typeof (self as { document?: unknown }).document === 'undefined' &&
  typeof (self as { postMessage?: unknown }).postMessage === 'function';

if (isWorkerContext) {
  self.onmessage = (
    event: MessageEvent<{ jobId: number; payload: WorkerJobRequest }>
  ) => {
    const { jobId, payload } = event.data;
    try {
      const result = executeWorkerJob(payload);
      self.postMessage({ jobId, ok: true, result });
    } catch (error) {
      self.postMessage({
        jobId,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}
