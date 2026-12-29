import { ITEM_BALANCING } from '../data/generated';
import { createRng } from './prng';
import type {
  BatchFighterAverage,
  BatchResult,
  CombatEvent,
  CombatResult,
  FighterBreakdown,
  GlobalCombatSettings,
  ResolvedFighter,
  ResolvedSkill,
} from './types';

const EPS = 1e-9;
const BASE_CRIT_MULT = 1 + ITEM_BALANCING.playerBaseCritDamage; // 1.2

// Event ordering priority when timestamps tie (lower runs first)
const PRIO_HIT_IMPACT = 0;
const PRIO_SKILL_BUFF_END = 1;
const PRIO_SKILL_DOT_TICK = 2;
const PRIO_SKILL_CAST = 3;
const PRIO_REGEN_TICK = 4;
const PRIO_ATTACK_START = 5;

interface SimEvent {
  time: number;
  prio: number;
  side: 0 | 1;
  skillIdx?: number;
  isDoubleHit?: boolean;
  launchTime?: number;
}

interface FighterState {
  fighter: ResolvedFighter;
  side: 0 | 1;
  hp: number;
  maxHp: number;
  activeAtkBuff: number;
  breakdown: FighterBreakdown;
}

function makeBreakdown(maxHp: number): FighterBreakdown {
  return {
    attacksStarted: 0,
    doubleProcs: 0,
    hitsAttempted: 0,
    hitsLanded: 0,
    hitsBlocked: 0,
    crits: 0,
    normalDmg: 0,
    critDmg: 0,
    doubleNormalDmg: 0,
    doubleCritDmg: 0,
    skillDmg: 0,
    skillCasts: 0,
    skillHitsBlocked: 0,
    dotTicks: 0,
    healingFromLifesteal: 0,
    healingFromRegen: 0,
    finalHp: maxHp,
    finalMaxHp: maxHp,
  };
}

export function computeKinematics(
  arenaSize: number,
  moveSpeed: number,
  range0: number,
  range1: number
): {
  tReach0: number;
  tReach1: number;
  getDistanceAt: (t: number) => number;
  getPositionsAt: (t: number) => { x1: number; x2: number; distance: number };
} {
  const d0 = Math.max(0, arenaSize);
  const rMax = Math.max(range0, range1);
  const rMin = Math.min(range0, range1);

  if (moveSpeed <= 0) {
    return {
      tReach0: d0 <= range0 ? 0 : Infinity,
      tReach1: d0 <= range1 ? 0 : Infinity,
      getDistanceAt: () => d0,
      getPositionsAt: () => ({ x1: 0, x2: d0, distance: d0 }),
    };
  }

  const dPhase1 = Math.max(0, d0 - rMax);
  const t1 = dPhase1 / (2 * moveSpeed);
  const dAfterPhase1 = Math.min(d0, rMax);
  const dPhase2 = Math.max(0, dAfterPhase1 - rMin);
  const t2 = t1 + dPhase2 / moveSpeed;

  const tReach0 = range0 >= range1 ? t1 : t2;
  const tReach1 = range1 >= range0 ? t1 : t2;

  const getPositionsAt = (t: number): { x1: number; x2: number; distance: number } => {
    if (t <= 0) return { x1: 0, x2: d0, distance: d0 };
    if (t < t1) {
      const x1 = moveSpeed * t;
      const x2 = d0 - moveSpeed * t;
      return { x1, x2, distance: x2 - x1 };
    }
    const base1 = moveSpeed * t1;
    const base2 = d0 - moveSpeed * t1;
    if (t < t2) {
      const extra = moveSpeed * (t - t1);
      if (range0 < range1) {
        const x1 = base1 + extra;
        return { x1, x2: base2, distance: base2 - x1 };
      }
      if (range1 < range0) {
        const x2 = base2 - extra;
        return { x1: base1, x2, distance: x2 - base1 };
      }
    }
    const finalExtra = moveSpeed * (t2 - t1);
    if (range0 < range1) {
      const x1 = base1 + finalExtra;
      return { x1, x2: base2, distance: Math.max(0, base2 - x1) };
    }
    if (range1 < range0) {
      const x2 = base2 - finalExtra;
      return { x1: base1, x2, distance: Math.max(0, x2 - base1) };
    }
    return { x1: base1, x2: base2, distance: Math.max(0, base2 - base1) };
  };

  const getDistanceAt = (t: number): number => getPositionsAt(t).distance;

  return { tReach0, tReach1, getDistanceAt, getPositionsAt };
}

function applySkillDamage(
  attacker: FighterState,
  defender: FighterState,
  skill: ResolvedSkill,
  damage: number,
  rng: () => number,
  isDot: boolean,
  t: number,
  recordEvents: boolean,
  events: CombatEvent[] | undefined
): void {
  if (damage <= 0 || defender.hp <= 0) return;

  // Skills cannot crit and do not trigger lifesteal, but CAN be blocked.
  if (rng() < defender.fighter.blockChance) {
    attacker.breakdown.skillHitsBlocked++;
    if (recordEvents && events) {
      events.push({
        t,
        actor: attacker.side === 0 ? 'p1' : 'p2',
        kind: 'skill_blocked',
        amount: 0,
        skillId: skill.id,
        p1Hp: attacker.side === 0 ? attacker.hp : defender.hp,
        p2Hp: attacker.side === 0 ? defender.hp : attacker.hp,
        p1MaxHp: attacker.side === 0 ? attacker.maxHp : defender.maxHp,
        p2MaxHp: attacker.side === 0 ? defender.maxHp : attacker.maxHp,
      });
    }
    return;
  }

  defender.hp -= damage;
  attacker.breakdown.skillDmg += damage;
  if (isDot) attacker.breakdown.dotTicks++;

  if (recordEvents && events) {
    events.push({
      t,
      actor: attacker.side === 0 ? 'p1' : 'p2',
      kind: isDot ? 'skill_dot' : 'skill_cast',
      amount: damage,
      skillId: skill.id,
      p1Hp: attacker.side === 0 ? attacker.hp : defender.hp,
      p2Hp: attacker.side === 0 ? defender.hp : attacker.hp,
      p1MaxHp: attacker.side === 0 ? attacker.maxHp : defender.maxHp,
      p2MaxHp: attacker.side === 0 ? defender.maxHp : attacker.maxHp,
    });
  }
}

export function simulateSingleCombat(
  p1: ResolvedFighter,
  p2: ResolvedFighter,
  settings: GlobalCombatSettings,
  options?: {
    seed?: number;
    recordEvents?: boolean;
    initialHp1?: number;
    initialHp2?: number;
  }
): CombatResult {
  const seedVal = options?.seed ?? 42;
  const rng = createRng(seedVal);
  const recordEvents = Boolean(options?.recordEvents);
  const events: CombatEvent[] | undefined = recordEvents ? [] : undefined;
  const maxTime = settings.matchTimerSeconds;

  const initHp1 =
    options?.initialHp1 !== undefined
      ? Math.max(1, Math.min(p1.maxHp, options.initialHp1))
      : p1.maxHp;
  const initHp2 =
    options?.initialHp2 !== undefined
      ? Math.max(1, Math.min(p2.maxHp, options.initialHp2))
      : p2.maxHp;

  const fighters: [FighterState, FighterState] = [
    {
      fighter: p1,
      side: 0,
      hp: initHp1,
      maxHp: p1.maxHp,
      activeAtkBuff: 0,
      breakdown: makeBreakdown(p1.maxHp),
    },
    {
      fighter: p2,
      side: 1,
      hp: initHp2,
      maxHp: p2.maxHp,
      activeAtkBuff: 0,
      breakdown: makeBreakdown(p2.maxHp),
    },
  ];

  const { tReach0, tReach1, getDistanceAt } = computeKinematics(
    settings.arenaSize,
    settings.moveSpeed,
    p1.range,
    p2.range
  );

  // Small sorted-array priority queue (typical size < 20 events)
  const queue: SimEvent[] = [];
  const pushEvent = (ev: SimEvent): void => {
    if (ev.time > maxTime + EPS) return;
    queue.push(ev);
  };

  // Alternate tie-breaking preference to avoid permanent first-mover bias
  let tiePref: 0 | 1 = (seedVal & 1) as 0 | 1;

  const popNextEvent = (): SimEvent | null => {
    if (queue.length === 0) return null;
    let bestIdx = 0;
    let best = queue[0];
    let hadTie = false;
    for (let i = 1; i < queue.length; i++) {
      const cand = queue[i];
      if (cand.time < best.time - EPS) {
        best = cand;
        bestIdx = i;
        hadTie = false;
      } else if (Math.abs(cand.time - best.time) <= EPS) {
        if (cand.prio < best.prio) {
          best = cand;
          bestIdx = i;
          hadTie = false;
        } else if (cand.prio === best.prio && cand.side !== best.side) {
          hadTie = true;
          if (cand.side === tiePref) {
            best = cand;
            bestIdx = i;
          }
        }
      }
    }
    if (hadTie) {
      tiePref = tiePref === 0 ? 1 : 0;
    }
    const last = queue.length - 1;
    if (bestIdx !== last) {
      queue[bestIdx] = queue[last];
    }
    queue.pop();
    return best;
  };

  const hasSimultaneousLethalEvent = (time: number): boolean => {
    for (let i = 0; i < queue.length; i++) {
      const cand = queue[i];
      if (
        cand.time <= time + EPS &&
        (cand.prio === PRIO_HIT_IMPACT ||
          cand.prio === PRIO_SKILL_CAST ||
          cand.prio === PRIO_SKILL_DOT_TICK)
      ) {
        return true;
      }
    }
    return false;
  };

  // Initial attack starts
  if (Number.isFinite(tReach0)) {
    pushEvent({ time: tReach0, prio: PRIO_ATTACK_START, side: 0 });
  }
  if (Number.isFinite(tReach1)) {
    pushEvent({ time: tReach1, prio: PRIO_ATTACK_START, side: 1 });
  }

  // Initial regen ticks (every 1s)
  if (p1.regenPerSec > 0) pushEvent({ time: 1, prio: PRIO_REGEN_TICK, side: 0 });
  if (p2.regenPerSec > 0) pushEvent({ time: 1, prio: PRIO_REGEN_TICK, side: 1 });

  // Initial skill casts (all 3 skills cast at t + initialSkillDelay, default 3s)
  const firstSkillTime = Math.max(0, settings.initialSkillDelay);
  for (let side = 0 as 0 | 1; side <= 1; side = (side + 1) as 0 | 1) {
    const f = fighters[side].fighter;
    for (let i = 0; i < f.skills.length; i++) {
      pushEvent({
        time: firstSkillTime,
        prio: PRIO_SKILL_CAST,
        side,
        skillIdx: i,
      });
    }
  }

  let currentTime = 0;
  let timedOut = false;

  while (true) {
    const someoneDead = fighters[0].hp <= 0 || fighters[1].hp <= 0;
    if (someoneDead && !hasSimultaneousLethalEvent(currentTime)) {
      break;
    }

    const ev = popNextEvent();
    if (!ev) {
      if (!someoneDead) {
        currentTime = maxTime;
        timedOut = true;
      }
      break;
    }
    if (
      someoneDead &&
      (ev.time > currentTime + EPS ||
        (ev.prio !== PRIO_HIT_IMPACT &&
          ev.prio !== PRIO_SKILL_CAST &&
          ev.prio !== PRIO_SKILL_DOT_TICK))
    ) {
      break;
    }

    currentTime = ev.time;
    const actor = fighters[ev.side];
    const target = fighters[ev.side === 0 ? 1 : 0];

    switch (ev.prio) {
      case PRIO_HIT_IMPACT: {
        actor.breakdown.hitsAttempted++;
        if (rng() < target.fighter.blockChance) {
          actor.breakdown.hitsBlocked++;
          if (recordEvents && events) {
            events.push({
              t: currentTime,
              actor: actor.side === 0 ? 'p1' : 'p2',
              kind: 'attack_block',
              amount: 0,
              isDoubleHit: ev.isDoubleHit,
              launchTime: ev.launchTime,
              p1Hp: fighters[0].hp,
              p2Hp: fighters[1].hp,
              p1MaxHp: fighters[0].maxHp,
              p2MaxHp: fighters[1].maxHp,
            });
          }
        } else {
          const baseDmg = actor.fighter.combatBaseDmg + actor.activeAtkBuff;
          const isCrit = rng() < actor.fighter.critChance;
          const dmg = isCrit
            ? baseDmg * (BASE_CRIT_MULT + actor.fighter.critDmg)
            : baseDmg;

          target.hp -= dmg;
          actor.breakdown.hitsLanded++;
          if (isCrit) {
            actor.breakdown.crits++;
            actor.breakdown.critDmg += dmg;
            if (ev.isDoubleHit) actor.breakdown.doubleCritDmg += dmg;
          } else {
            actor.breakdown.normalDmg += dmg;
            if (ev.isDoubleHit) actor.breakdown.doubleNormalDmg += dmg;
          }

          let heal = 0;
          if (actor.fighter.lifeSteal > 0 && actor.hp > 0) {
            heal = Math.min(
              actor.maxHp - actor.hp,
              dmg * actor.fighter.lifeSteal
            );
            if (heal > 0) {
              actor.hp += heal;
              actor.breakdown.healingFromLifesteal += heal;
            }
          }

          if (recordEvents && events) {
            events.push({
              t: currentTime,
              actor: actor.side === 0 ? 'p1' : 'p2',
              kind: isCrit ? 'attack_crit' : 'attack_hit',
              amount: dmg,
              isDoubleHit: ev.isDoubleHit,
              launchTime: ev.launchTime,
              lifestealHeal: heal > 0 ? heal : undefined,
              p1Hp: fighters[0].hp,
              p2Hp: fighters[1].hp,
              p1MaxHp: fighters[0].maxHp,
              p2MaxHp: fighters[1].maxHp,
            });
          }
        }
        break;
      }

      case PRIO_SKILL_BUFF_END: {
        const skill = actor.fighter.skills[ev.skillIdx!];
        if (skill) {
          if (skill.dmg > 0) {
            actor.activeAtkBuff = Math.max(0, actor.activeAtkBuff - skill.dmg);
          }
          if (skill.hp > 0) {
            actor.maxHp = Math.max(1, actor.maxHp - skill.hp);
            if (actor.hp > 0) {
              actor.hp = Math.min(actor.maxHp, Math.max(1, actor.hp - skill.hp));
            }
          }
          if (recordEvents && events) {
            events.push({
              t: currentTime,
              actor: actor.side === 0 ? 'p1' : 'p2',
              kind: 'skill_buff_end',
              skillId: skill.id,
              p1Hp: fighters[0].hp,
              p2Hp: fighters[1].hp,
              p1MaxHp: fighters[0].maxHp,
              p2MaxHp: fighters[1].maxHp,
            });
          }
        }
        break;
      }

      case PRIO_SKILL_DOT_TICK: {
        const skill = actor.fighter.skills[ev.skillIdx!];
        const canAct = actor.hp > 0 || (someoneDead && ev.time <= currentTime + EPS);
        if (skill && canAct) {
          const ticks = Math.max(1, Math.round(skill.duration));
          const tickDmg = skill.dmg / ticks;
          applySkillDamage(
            actor,
            target,
            skill,
            tickDmg,
            rng,
            true,
            currentTime,
            recordEvents,
            events
          );
        }
        break;
      }

      case PRIO_SKILL_CAST: {
        const skill = actor.fighter.skills[ev.skillIdx!];
        const canAct = actor.hp > 0 || (someoneDead && ev.time <= currentTime + EPS);
        if (!skill || !canAct) break;

        actor.breakdown.skillCasts++;

        if (skill.kind === 'instant') {
          applySkillDamage(
            actor,
            target,
            skill,
            skill.dmg,
            rng,
            false,
            currentTime,
            recordEvents,
            events
          );
          pushEvent({
            time: currentTime + skill.cd,
            prio: PRIO_SKILL_CAST,
            side: actor.side,
            skillIdx: ev.skillIdx,
          });
        } else if (skill.kind === 'dot') {
          // Drone: first tick at cast time, remaining (dur - 1) ticks every 1s.
          // CD starts at the END of the effect (currentTime + duration + cd).
          if (recordEvents && events) {
            events.push({
              t: currentTime,
              actor: actor.side === 0 ? 'p1' : 'p2',
              kind: 'skill_cast',
              skillId: skill.id,
              p1Hp: fighters[0].hp,
              p2Hp: fighters[1].hp,
              p1MaxHp: fighters[0].maxHp,
              p2MaxHp: fighters[1].maxHp,
            });
          }
          const ticks = Math.max(1, Math.round(skill.duration));
          const tickDmg = skill.dmg / ticks;
          applySkillDamage(
            actor,
            target,
            skill,
            tickDmg,
            rng,
            true,
            currentTime,
            recordEvents,
            events
          );
          for (let k = 1; k < ticks; k++) {
            pushEvent({
              time: currentTime + k,
              prio: PRIO_SKILL_DOT_TICK,
              side: actor.side,
              skillIdx: ev.skillIdx,
            });
          }
          pushEvent({
            time: currentTime + skill.duration + skill.cd,
            prio: PRIO_SKILL_CAST,
            side: actor.side,
            skillIdx: ev.skillIdx,
          });
        } else {
          // Buff (buff_hp, buff_atk, buff_atk_hp):
          // CD starts at the END of the effect (currentTime + duration + cd).
          if (skill.dmg > 0) actor.activeAtkBuff += skill.dmg;
          if (skill.hp > 0) {
            actor.maxHp += skill.hp;
            actor.hp += skill.hp;
          }
          if (recordEvents && events) {
            events.push({
              t: currentTime,
              actor: actor.side === 0 ? 'p1' : 'p2',
              kind: 'skill_cast',
              skillId: skill.id,
              amount: skill.dmg > 0 ? skill.dmg : skill.hp,
              p1Hp: fighters[0].hp,
              p2Hp: fighters[1].hp,
              p1MaxHp: fighters[0].maxHp,
              p2MaxHp: fighters[1].maxHp,
            });
          }
          pushEvent({
            time: currentTime + skill.duration,
            prio: PRIO_SKILL_BUFF_END,
            side: actor.side,
            skillIdx: ev.skillIdx,
          });
          pushEvent({
            time: currentTime + skill.duration + skill.cd,
            prio: PRIO_SKILL_CAST,
            side: actor.side,
            skillIdx: ev.skillIdx,
          });
        }
        break;
      }

      case PRIO_REGEN_TICK: {
        if (actor.hp > 0 && actor.fighter.regenPerSec > 0) {
          const heal = Math.min(
            actor.maxHp - actor.hp,
            actor.fighter.regenPerSec
          );
          if (heal > 0) {
            actor.hp += heal;
            actor.breakdown.healingFromRegen += heal;
            if (recordEvents && events) {
              events.push({
                t: currentTime,
                actor: actor.side === 0 ? 'p1' : 'p2',
                kind: 'regen',
                amount: heal,
                p1Hp: fighters[0].hp,
                p2Hp: fighters[1].hp,
                p1MaxHp: fighters[0].maxHp,
                p2MaxHp: fighters[1].maxHp,
              });
            }
          }
          pushEvent({
            time: currentTime + 1,
            prio: PRIO_REGEN_TICK,
            side: actor.side,
          });
        }
        break;
      }

      case PRIO_ATTACK_START: {
        if (actor.hp <= 0) break;
        const f = actor.fighter;
        actor.breakdown.attacksStarted++;

        const isDouble = rng() < f.doubleChance;
        if (isDouble) actor.breakdown.doubleProcs++;

        const tLaunch1 = currentTime + f.windup;
        const flight1 = Number.isFinite(f.projectileSpeed)
          ? getDistanceAt(tLaunch1) / f.projectileSpeed
          : 0;
        pushEvent({
          time: tLaunch1 + flight1,
          prio: PRIO_HIT_IMPACT,
          side: actor.side,
          isDoubleHit: false,
          launchTime: tLaunch1,
        });

        if (isDouble) {
          const tLaunch2 = currentTime + f.windup + f.tExtraDouble;
          const flight2 = Number.isFinite(f.projectileSpeed)
            ? getDistanceAt(tLaunch2) / f.projectileSpeed
            : 0;
          pushEvent({
            time: tLaunch2 + flight2,
            prio: PRIO_HIT_IMPACT,
            side: actor.side,
            isDoubleHit: true,
            launchTime: tLaunch2,
          });
        }

        const nextStart = currentTime + f.tNorm + (isDouble ? f.tExtraDouble : 0);
        pushEvent({
          time: nextStart,
          prio: PRIO_ATTACK_START,
          side: actor.side,
        });
        break;
      }
    }
  }

  fighters[0].breakdown.finalHp = Math.max(0, fighters[0].hp);
  fighters[0].breakdown.finalMaxHp = fighters[0].maxHp;
  fighters[1].breakdown.finalHp = Math.max(0, fighters[1].hp);
  fighters[1].breakdown.finalMaxHp = fighters[1].maxHp;

  let winner: 'p1' | 'p2' | 'draw';
  if (fighters[0].hp <= 0 && fighters[1].hp <= 0) {
    winner = 'draw';
  } else if (fighters[1].hp <= 0) {
    winner = 'p1';
  } else if (fighters[0].hp <= 0) {
    winner = 'p2';
  } else {
    timedOut = true;
    const pct0 = fighters[0].hp / fighters[0].maxHp;
    const pct1 = fighters[1].hp / fighters[1].maxHp;
    if (Math.abs(pct0 - pct1) <= EPS) winner = 'draw';
    else winner = pct0 > pct1 ? 'p1' : 'p2';
  }

  if (recordEvents && events) {
    events.push({
      t: currentTime,
      actor: winner === 'p2' ? 'p2' : 'p1',
      kind: 'combat_end',
      winner,
      p1Hp: fighters[0].breakdown.finalHp,
      p2Hp: fighters[1].breakdown.finalHp,
      p1MaxHp: fighters[0].maxHp,
      p2MaxHp: fighters[1].maxHp,
    });
  }

  return {
    winner,
    duration: currentTime,
    timedOut,
    p1: fighters[0].breakdown,
    p2: fighters[1].breakdown,
    events,
  };
}

export function simulateBatch(
  p1: ResolvedFighter,
  p2: ResolvedFighter,
  settings: GlobalCombatSettings,
  simulations: number,
  baseSeed = 123456789
): BatchResult {
  const start =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const n = Math.max(1, Math.floor(simulations));

  let wins1 = 0;
  let wins2 = 0;
  let draws = 0;
  let totalDuration = 0;
  let minDuration = Infinity;
  let maxDuration = 0;

  const createAcc = () => ({
    primaryNormalDmg: 0,
    primaryCritDmg: 0,
    doubleDmg: 0,
    skillDmg: 0,
    lifestealHeal: 0,
    regenHeal: 0,
    hitsLanded: 0,
    hitsBlocked: 0,
    crits: 0,
    doubleProcs: 0,
    skillCasts: 0,
    skillHitsBlocked: 0,
  });

  const acc1 = createAcc();
  const acc2 = createAcc();

  const addBreakdown = (acc: ReturnType<typeof createAcc>, b: FighterBreakdown) => {
    const doubleDmg = b.doubleNormalDmg + b.doubleCritDmg;
    acc.primaryNormalDmg += b.normalDmg - b.doubleNormalDmg;
    acc.primaryCritDmg += b.critDmg - b.doubleCritDmg;
    acc.doubleDmg += doubleDmg;
    acc.skillDmg += b.skillDmg;
    acc.lifestealHeal += b.healingFromLifesteal;
    acc.regenHeal += b.healingFromRegen;
    acc.hitsLanded += b.hitsLanded;
    acc.hitsBlocked += b.hitsBlocked;
    acc.crits += b.crits;
    acc.doubleProcs += b.doubleProcs;
    acc.skillCasts += b.skillCasts;
    acc.skillHitsBlocked += b.skillHitsBlocked;
  };

  for (let i = 0; i < n; i++) {
    const seed = (baseSeed + Math.imul(i, 2654435761)) >>> 0;
    const res = simulateSingleCombat(p1, p2, settings, {
      seed,
      recordEvents: false,
    });
    if (res.winner === 'p1') wins1++;
    else if (res.winner === 'p2') wins2++;
    else draws++;

    totalDuration += res.duration;
    if (res.duration < minDuration) minDuration = res.duration;
    if (res.duration > maxDuration) maxDuration = res.duration;

    addBreakdown(acc1, res.p1);
    addBreakdown(acc2, res.p2);
  }

  const end =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const avgDuration = totalDuration / n;
  const denom = Math.max(EPS, avgDuration);
  const finalizeAvg = (acc: ReturnType<typeof createAcc>): BatchFighterAverage => {
    const primaryNormalDmg = acc.primaryNormalDmg / n;
    const primaryCritDmg = acc.primaryCritDmg / n;
    const doubleDmg = acc.doubleDmg / n;
    const skillDmg = acc.skillDmg / n;
    const totalDmg = primaryNormalDmg + primaryCritDmg + doubleDmg + skillDmg;
    return {
      primaryNormalDmg,
      primaryCritDmg,
      doubleDmg,
      skillDmg,
      totalDmg,
      dps: totalDmg / denom,
      lifestealHeal: acc.lifestealHeal / n,
      regenHeal: acc.regenHeal / n,
      hitsLanded: acc.hitsLanded / n,
      hitsBlocked: acc.hitsBlocked / n,
      crits: acc.crits / n,
      doubleProcs: acc.doubleProcs / n,
      skillCasts: acc.skillCasts / n,
      skillHitsBlocked: acc.skillHitsBlocked / n,
    };
  };

  const p = wins1 / n;
  const ci95 = 1.96 * Math.sqrt((p * (1 - p)) / n) * 100;

  return {
    simulations: n,
    wins1,
    wins2,
    draws,
    winRate1: (wins1 / n) * 100,
    winRate2: (wins2 / n) * 100,
    drawRate: (draws / n) * 100,
    ci95,
    avgDuration,
    minDuration: Number.isFinite(minDuration) ? minDuration : 0,
    maxDuration,
    elapsedMs: end - start,
    p1Avg: finalizeAvg(acc1),
    p2Avg: finalizeAvg(acc2),
  };
}
