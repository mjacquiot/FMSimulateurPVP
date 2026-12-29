import { GUILD_WAR_CONFIG } from '../data/generated';
import { formatNumber, parsePowerValue } from './format';
import { createRng } from './prng';
import { simulateSingleCombat } from './simulator';
import { createDefaultPlayerInput, type CombatStyle, type GlobalCombatSettings, type PlayerInput, type ResolvedFighter } from './types';

export interface TournamentEntry {
  id: string;
  name: string;
  player: PlayerInput;
}

export interface TournamentPairResult {
  i: number;
  j: number;
  winRateI: number;
}

export interface TournamentStanding {
  rank: number;
  index: number;
  id: string;
  name: string;
  rangeType: CombatStyle;
  avgWinRate: number;
  wins: number;
  losses: number;
  draws: number;
  matches: number;
}

export interface ClanWarMember {
  id: string;
  name: string;
  power: number;
  rangeType: CombatStyle;
  fairyId: string;
}

export interface ClanWarMatch {
  allyIdx: number;
  allyName: string;
  allyClass: CombatStyle;
  allyPower: number;
  enemyIdx: number;
  enemyName: string;
  enemyClass: CombatStyle;
  enemyPower: number;
  winRate: number; // 0..1
  points: number;
}

export interface ClanWarCycle {
  cycleNum: number;
  matches: ClanWarMatch[];
  reset: boolean;
}

export interface ClanWarPlan {
  cycles: ClanWarCycle[];
  totalIndivPoints: number;
  totalAttacksUsed: number;
  totalWins: number;
  resetsCount: number;
  enemyEstimatedIndivPoints: number;
  resetThreshold: number;
}

export function buildRoundRobinPairs(count: number): Array<{ i: number; j: number }> {
  const pairs: Array<{ i: number; j: number }> = [];
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      pairs.push({ i, j });
    }
  }
  return pairs;
}

export function aggregateTournamentResults(
  entries: TournamentEntry[],
  pairResults: TournamentPairResult[]
): { standings: TournamentStanding[]; matrix: number[][] } {
  const n = entries.length;
  const matrix: number[][] = Array.from({ length: n }, () => Array(n).fill(50));
  const scores = Array(n).fill(0);
  const wins = Array(n).fill(0);
  const losses = Array(n).fill(0);
  const draws = Array(n).fill(0);
  const matches = Array(n).fill(0);

  for (let i = 0; i < n; i++) matrix[i][i] = -1;

  for (const r of pairResults) {
    if (r.i < 0 || r.j < 0 || r.i >= n || r.j >= n) continue;
    const wrI = Math.max(0, Math.min(100, r.winRateI));
    const wrJ = 100 - wrI;
    matrix[r.i][r.j] = wrI;
    matrix[r.j][r.i] = wrJ;
    scores[r.i] += wrI;
    scores[r.j] += wrJ;
    matches[r.i]++;
    matches[r.j]++;
    if (wrI > 50) {
      wins[r.i]++;
      losses[r.j]++;
    } else if (wrI < 50) {
      wins[r.j]++;
      losses[r.i]++;
    } else {
      draws[r.i]++;
      draws[r.j]++;
    }
  }

  const standings: TournamentStanding[] = entries
    .map((e, idx) => ({
      rank: 0,
      index: idx,
      id: e.id,
      name: e.name,
      rangeType: e.player.rangeType,
      avgWinRate: matches[idx] > 0 ? scores[idx] / matches[idx] : 0,
      wins: wins[idx],
      losses: losses[idx],
      draws: draws[idx],
      matches: matches[idx],
    }))
    .sort((a, b) => b.avgWinRate - a.avgWinRate || b.wins - a.wins);

  standings.forEach((s, idx) => {
    s.rank = idx + 1;
  });

  return { standings, matrix };
}

export function exportTournamentCsv(
  entries: TournamentEntry[],
  matrix: number[][]
): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = ['Joueur', ...entries.map((e) => esc(e.name))].join(';');
  const rows = entries.map((e, i) => {
    const cells = matrix[i].map((v, j) => (i === j ? '-' : `${v.toFixed(1)}%`));
    return [esc(e.name), ...cells].join(';');
  });
  return [header, ...rows].join('\n');
}

export function parseClanWarRoster(
  text: string,
  defaultPrefix: string,
  defaultStyle: CombatStyle = 'dist'
): ClanWarMember[] {
  if (!text.trim()) return [];
  const lines = text.split(/\r?\n/);
  const members: ClanWarMember[] = [];
  let idx = 0;

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    let style: CombatStyle = defaultStyle;
    const styleMatch = line.match(/(?:^|\s)\[?(CAC|DIST|MELEE|RANGED)\]?(?=\s|$)/i);
    if (styleMatch) {
      const token = styleMatch[1].toUpperCase();
      style = token === 'CAC' || token === 'MELEE' ? 'cac' : 'dist';
      line = line.replace(styleMatch[0], ' ').replace(/\s+/g, ' ').trim();
    }

    const parts = line.split(/\s+/);
    if (parts.length === 0) continue;

    const powerStr = parts[parts.length - 1];
    let power = parsePowerValue(powerStr);
    let name = parts.slice(0, -1).join(' ').trim();

    if (power <= 0) {
      power = parsePowerValue(line);
      name = '';
    }
    if (power <= 0) continue;

    idx++;
    members.push({
      id: `${defaultPrefix.toLowerCase()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name: name || `${defaultPrefix} ${idx}`,
      power,
      rangeType: style,
      fairyId: style === 'cac' ? 'lora' : 'tira',
    });

    if (members.length >= 50) break;
  }

  return members;
}

export function createClanWarPlayerInput(
  member: ClanWarMember,
  rollQuality = 0.65,
  template?: PlayerInput
): PlayerInput {
  const q = Math.max(0.1, Math.min(1, rollQuality));
  const base = createDefaultPlayerInput(member.rangeType);

  if (member.rangeType === 'dist') {
    // Realistic 24-slot ranged distribution (3 spd, 8 dcc, 8 ccc, 3 ls, 2 dbl)
    base.attackSpeedPct = Number((3 * q * 40).toFixed(2));
    base.critDmgPct = Number((8 * q * 80).toFixed(2));
    base.critChancePct = Number((8 * q * 12).toFixed(2));
    base.lifeStealPct = Number((3 * q * 20).toFixed(2));
    base.doubleChancePct = Number((2 * q * 20).toFixed(2));
  } else {
    // Realistic 24-slot melee distribution (3 spd, 7 ls, 11 meleeDmg, 3 hp)
    base.attackSpeedPct = Number((3 * q * 40).toFixed(2));
    base.lifeStealPct = Number((7 * q * 20).toFixed(2));
    base.meleeDmgPct = Number((11 * q * 50).toFixed(2));
    base.hpPct = Number((3 * q * 15).toFixed(2));
  }

  return {
    ...base,
    name: member.name,
    baseDmg: member.power,
    hpBase: member.power * 15,
    fairyId: member.fairyId,
    ascensionLevel: template?.ascensionLevel ?? 2,
    skills: template?.skills ? template.skills.map((s) => ({ ...s })) : [],
  };
}

/**
 * Reset threshold aligned with V2/GuildWarConfig.json:
 * MinMembersDefeatedForReset = 5, MaxMembersDefeatedForReset = 45.
 */
export function computeGuildWarResetThreshold(enemyCount: number): number {
  if (enemyCount <= 0) return 0;
  const raw = Math.floor(enemyCount * 0.9);
  const clamped = Math.max(
    GUILD_WAR_CONFIG.minMembersDefeatedForReset,
    Math.min(GUILD_WAR_CONFIG.maxMembersDefeatedForReset, raw)
  );
  return Math.min(enemyCount, clamped);
}

/**
 * Single Baston Générale (1v1 chain, hpMult = 1, timer = 120s).
 * Uses the unified DES engine and carries surviving HP to the next duel.
 */
export function simulateBrawlOnce(
  allies: ResolvedFighter[],
  enemies: ResolvedFighter[],
  settings: GlobalCombatSettings,
  seed: number
): 'ally' | 'enemy' | 'draw' {
  if (allies.length === 0) return 'enemy';
  if (enemies.length === 0) return 'ally';

  const brawlSettings: GlobalCombatSettings = {
    ...settings,
    mode: 'brawl',
    hpMult: 1,
    matchTimerSeconds: settings.matchTimerSeconds || 120,
  };

  let aIdx = 0;
  let eIdx = 0;
  let aHpOverride: number | null = null;
  let eHpOverride: number | null = null;
  let duelNum = 0;

  while (aIdx < allies.length && eIdx < enemies.length) {
    const baseA = allies[aIdx];
    const baseE = enemies[eIdx];
    const maxA = Math.max(1, baseA.hpBeforeMult);
    const maxE = Math.max(1, baseE.hpBeforeMult);
    const fighterA: ResolvedFighter = { ...baseA, maxHp: maxA };
    const fighterE: ResolvedFighter = { ...baseE, maxHp: maxE };

    const res = simulateSingleCombat(fighterA, fighterE, brawlSettings, {
      seed: (seed + Math.imul(++duelNum, 2654435761)) >>> 0,
      recordEvents: false,
      initialHp1: aHpOverride !== null ? Math.min(maxA, aHpOverride) : undefined,
      initialHp2: eHpOverride !== null ? Math.min(maxE, eHpOverride) : undefined,
    });

    if (res.winner === 'p1') {
      eIdx++;
      eHpOverride = null;
      aHpOverride = Math.max(1, res.p1.finalHp);
    } else if (res.winner === 'p2') {
      aIdx++;
      aHpOverride = null;
      eHpOverride = Math.max(1, res.p2.finalHp);
    } else {
      aIdx++;
      eIdx++;
      aHpOverride = null;
      eHpOverride = null;
    }
  }

  if (aIdx < allies.length && eIdx >= enemies.length) return 'ally';
  if (eIdx < enemies.length && aIdx >= allies.length) return 'enemy';
  return 'draw';
}

export function optimizeClanWarSchedule(
  allies: ClanWarMember[],
  enemies: ClanWarMember[],
  winRates: number[][], // [allyIdx][enemyIdx] in 0..1
  options?: { scenarios?: number; seed?: number }
): ClanWarPlan {
  const rng = createRng(options?.seed ?? 20261229);
  const scenarios = Math.max(50, Math.floor(options?.scenarios ?? 1500));
  const maxTickets = GUILD_WAR_CONFIG.maxTicketsPerMember; // 5
  const maxPts = GUILD_WAR_CONFIG.maxPointsPerAttack; // 50
  const resetThreshold = computeGuildWarResetThreshold(enemies.length);
  const enemyResetThreshold = computeGuildWarResetThreshold(allies.length);

  // Estimate enemy naive strategy score (average over 20 seeded passes to reduce variance)
  const enemyOrder = enemies
    .map((m, idx) => ({ m, idx }))
    .sort((a, b) => b.m.power - a.m.power);
  let enemyEstimatedIndivPoints = 0;

  if (allies.length > 0 && enemies.length > 0) {
    const estPasses = 20;
    let sumEnemyPts = 0;
    for (let pass = 0; pass < estPasses; pass++) {
      const allyDefeatedByEnemy = Array(allies.length).fill(false);
      let enemyDefCount = 0;
      let passPts = 0;
      for (let k = 0; k < enemyOrder.length; k++) {
        const eIdx = enemyOrder[k].idx;
        for (let t = 0; t < maxTickets; t++) {
          const aIdx = (k * maxTickets + t) % allies.length;
          const eWinProb = 1 - (winRates[aIdx]?.[eIdx] ?? 0.5);
          if (rng() < eWinProb && !allyDefeatedByEnemy[aIdx]) {
            passPts += Math.max(1, maxPts - aIdx);
            allyDefeatedByEnemy[aIdx] = true;
            enemyDefCount++;
            if (enemyDefCount >= enemyResetThreshold) {
              allyDefeatedByEnemy.fill(false);
              enemyDefCount = 0;
            }
          }
        }
      }
      sumEnemyPts += passPts;
    }
    enemyEstimatedIndivPoints = Math.round(sumEnemyPts / estPasses);
  }

  let bestPlan: ClanWarPlan = {
    cycles: [],
    totalIndivPoints: 0,
    totalAttacksUsed: 0,
    totalWins: 0,
    resetsCount: 0,
    enemyEstimatedIndivPoints,
    resetThreshold,
  };

  if (allies.length === 0 || enemies.length === 0) return bestPlan;

  const thresholds = [0.9, 0.85, 0.8];

  for (let run = 0; run < scenarios; run++) {
    const tickets = Array(allies.length).fill(maxTickets);
    let defeated = Array(enemies.length).fill(false);

    const cycles: ClanWarCycle[] = [];
    let currentMatches: ClanWarMatch[] = [];
    let cycleDefeated = 0;
    let totalIndivPoints = 0;
    let totalAttacksUsed = 0;
    let totalWins = 0;
    let resetsCount = 0;
    let cycleNum = 1;
    let active = true;

    while (active) {
      let progress = false;
      const enemyIndices = Array.from({ length: enemies.length }, (_, idx) => idx);
      if (run > 0) {
        const jitterScores = enemyIndices.map((idx) =>
          Math.max(1, maxPts - idx) * (1 + (rng() - 0.5) * 0.45)
        );
        enemyIndices.sort((a, b) => jitterScores[b] - jitterScores[a]);
      }

      for (const j of enemyIndices) {
        if (defeated[j]) continue;

        let chosenAlly = -1;
        let chosenWr = -1;

        for (const th of thresholds) {
          let bestPower = Infinity;
          for (let i = 0; i < allies.length; i++) {
            const wr = winRates[i]?.[j] ?? 0;
            if (tickets[i] > 0 && wr >= th) {
              const effPower =
                allies[i].power * (run === 0 ? 1 : 1 + (rng() - 0.5) * 0.35);
              if (effPower < bestPower) {
                bestPower = effPower;
                chosenAlly = i;
                chosenWr = wr;
              }
            }
          }
          if (chosenAlly !== -1) break;
        }

        if (chosenAlly !== -1) {
          const pts = Math.max(1, maxPts - j);
          tickets[chosenAlly]--;
          defeated[j] = true;
          currentMatches.push({
            allyIdx: chosenAlly,
            allyName: allies[chosenAlly].name,
            allyClass: allies[chosenAlly].rangeType,
            allyPower: allies[chosenAlly].power,
            enemyIdx: j,
            enemyName: enemies[j].name,
            enemyClass: enemies[j].rangeType,
            enemyPower: enemies[j].power,
            winRate: chosenWr,
            points: pts,
          });
          cycleDefeated++;
          totalIndivPoints += pts;
          totalAttacksUsed++;
          if (chosenWr >= 0.5) totalWins++;
          progress = true;

          if (resetThreshold > 0 && cycleDefeated >= resetThreshold) {
            cycles.push({ cycleNum, matches: currentMatches, reset: true });
            currentMatches = [];
            cycleDefeated = 0;
            defeated = Array(enemies.length).fill(false);
            resetsCount++;
            cycleNum++;
            break;
          }
        }
      }

      if (!progress) {
        if (currentMatches.length > 0) {
          cycles.push({ cycleNum, matches: currentMatches, reset: false });
        }
        active = false;
      }
    }

    if (
      totalIndivPoints > bestPlan.totalIndivPoints ||
      (totalIndivPoints === bestPlan.totalIndivPoints &&
        totalAttacksUsed < bestPlan.totalAttacksUsed)
    ) {
      bestPlan = {
        cycles,
        totalIndivPoints,
        totalAttacksUsed,
        totalWins,
        resetsCount,
        enemyEstimatedIndivPoints,
        resetThreshold,
      };
    }
  }

  return bestPlan;
}

export function formatClanWarDiscord(
  plan: ClanWarPlan,
  brawlWinRate: number,
  brawlPoints: number,
  enemyTotalPoints: number
): string {
  const lines: string[] = [];
  lines.push(`⚔️ **PLAN D'ATTAQUE OPTIMISÉ — GUERRE DE CLAN V5** ⚔️`);
  lines.push(
    `🏆 **Baston Générale** : ${brawlPoints} pts (${brawlWinRate.toFixed(1)}% Win) | 🎯 **Individuel** : ${plan.totalIndivPoints} pts (${plan.totalWins}V / ${plan.totalAttacksUsed} att. / ${plan.resetsCount} reset)`
  );
  lines.push(
    `📊 **Total Alliés** : **${brawlPoints + plan.totalIndivPoints} pts** vs Ennemis estimés **${enemyTotalPoints} pts** (seuil reset : ${plan.resetThreshold})`
  );
  lines.push('');

  for (const c of plan.cycles) {
    lines.push(
      `🔹 **CYCLE ${c.cycleNum}** ${c.reset ? '(🔄 Reset déclenché)' : '(🏁 Phase finale)'}`
    );
    c.matches.forEach((m, idx) => {
      const aTag = m.allyClass.toUpperCase();
      const eTag = m.enemyClass.toUpperCase();
      lines.push(
        `  ${idx + 1}. **${m.allyName}** [${aTag}] (${formatNumber(m.allyPower)}) ➜ **${m.enemyName}** [${eTag}] (${formatNumber(m.enemyPower)}) | +${m.points} pts (${(m.winRate * 100).toFixed(0)}%)`
      );
    });
    if (c.reset) {
      lines.push(`  *└ 🔄 Attendre la réinitialisation avant de lancer le cycle ${c.cycleNum + 1}.*`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
