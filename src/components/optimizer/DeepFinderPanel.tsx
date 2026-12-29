import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crown,
  Flame,
  Gauge,
  Loader2,
  Play,
  Shield,
  Sparkles,
  Square,
  Swords,
  Target,
  Wand2,
} from 'lucide-react';
import { FAIRY_PRESETS } from '../../data/fairies';
import { SKILLS_DB } from '../../data/generated';
import {
  applyRollsToPlayer,
  buildMultiTierMetaOpponents,
  buildStressTestOpponents,
  createSeededRngForWave,
  generateRandomAllocation,
  mutateAllocation,
  OPTIMIZER_STATS,
  scoreMultiTierPerOpponent,
  summarizeStressTest,
  type CombatStyle,
  type GlobalCombatSettings,
  type OptimizerFocus,
  type PlayerInput,
  type RollAllocation,
  type SkillSlotConfig,
} from '../../engine';
import type { WorkerJobRequest, WorkerJobResponse } from '../../workers/sim.worker';
import { getSimWorkerPool } from '../../workers/workerPool';
import { FAIRY_CANDIDATES } from './shared';

type DeepObjective = 'general' | 'vs_j2';
type DeepStyleChoice = 'both' | CombatStyle;
type DeepSortMode = 'global' | 'equal_100' | 'strong_150';

interface StressTestSummary {
  tiers: Array<{ scalePct: number; winRate: number }>;
  maxBeatenScalePct: number;
}

interface DeepResultEntry {
  key: string;
  rolls: RollAllocation;
  style: CombatStyle;
  fairyId: string;
  skills: SkillSlotConfig[];
  primaryPct: number; // globalScore in general mode, winRate in vs_j2
  avg100?: number;
  min100?: number;
  avg125?: number;
  avg150?: number;
  ci95?: number;
  sims: number;
}

export interface DeepFinderPanelProps {
  p1: PlayerInput;
  p2: PlayerInput;
  settings: GlobalCombatSettings;
  concurrency: number;
  totalSlots: number;
  maxPerStat: number;
  optimizeFairy: boolean;
  setOptimizeFairy: (v: boolean) => void;
  onApplyToP1: (player: PlayerInput, label: string) => void;
  autoStartTrigger?: number;
}

function skillsSignature(skills: readonly SkillSlotConfig[]): string {
  return skills
    .map((s) => `${s.id}:${s.level}`)
    .sort()
    .join('+');
}

function buildKey(
  rolls: RollAllocation,
  style: CombatStyle,
  fairyId: string,
  skills: readonly SkillSlotConfig[]
): string {
  const r = OPTIMIZER_STATS.map((d) => rolls[d.key] ?? 0).join(',');
  return `${style}|${fairyId}|${r}|${skillsSignature(skills)}`;
}

const FOCUS_OPTIONS: Array<{
  id: OptimizerFocus;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'auto',
    label: 'Automatique',
    desc: 'Teste tous les types de builds',
    icon: <Target className="w-3.5 h-3.5" />,
  },
  {
    id: 'sort',
    label: 'Sort / Compétences',
    desc: 'Dégât comp., Réduc. CD, Dégât total',
    icon: <Wand2 className="w-3.5 h-3.5" />,
  },
  {
    id: 'crit',
    label: 'Critique & Vitesse',
    desc: 'CC, Dégât CC, Vitesse, Double',
    icon: <Flame className="w-3.5 h-3.5" />,
  },
  {
    id: 'tank',
    label: 'Tank & Survie',
    desc: 'PV %, Vol de vie, Blocage, Regen',
    icon: <Shield className="w-3.5 h-3.5" />,
  },
];

function ReadableRolls({
  rolls,
  style,
}: {
  rolls: RollAllocation;
  style: CombatStyle;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {OPTIMIZER_STATS.filter((def) => (rolls[def.key] ?? 0) > 0).map((def) => {
        const count = rolls[def.key];
        const maxVal = style === 'cac' ? def.maxRollCac : def.maxRollDist;
        const label =
          def.key === 'styleDmgPct'
            ? style === 'cac'
              ? 'Dégât CAC'
              : 'Dégât DIST'
            : def.label;
        return (
          <span
            key={def.key}
            title={`Total avec jets parfaits : +${count * maxVal}%`}
            className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700/80 text-[10px] flex items-center gap-1.5"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: def.color }}
            />
            <span className="text-slate-300 font-semibold">{label}</span>
            <strong className="text-white font-mono">×{count}</strong>
          </span>
        );
      })}
    </div>
  );
}

export function DeepFinderPanel({
  p1,
  p2,
  settings,
  concurrency,
  totalSlots,
  maxPerStat,
  optimizeFairy,
  setOptimizeFairy,
  onApplyToP1,
  autoStartTrigger,
}: DeepFinderPanelProps) {
  const [objective, setObjective] = useState<DeepObjective>('general');
  const [focus, setFocus] = useState<OptimizerFocus>('auto');
  const [styleChoice, setStyleChoice] = useState<DeepStyleChoice>('both');
  const [simsDepth, setSimsDepth] = useState<number>(500);
  const [sortBy, setSortBy] = useState<DeepSortMode>('global');

  const [running, setRunning] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState('Prêt à analyser');
  const [testedCount, setTestedCount] = useState(0);
  const [rate, setRate] = useState(0);
  const [candidatesPool, setCandidatesPool] = useState<DeepResultEntry[]>([]);
  const [stressResults, setStressResults] = useState<Record<string, StressTestSummary>>({});
  const [stressLoadingKey, setStressLoadingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const lastTriggerRef = useRef<number>(autoStartTrigger ?? 0);

  const metaBench = useMemo(() => buildMultiTierMetaOpponents(p1, 1.0), [p1]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const stop = () => {
    runningRef.current = false;
    abortRef.current?.abort();
    setRunning(false);
    setPhaseLabel('Analyse arrêtée (résultats conservés)');
  };

  const runStressTest = async (entry: DeepResultEntry) => {
    if (stressLoadingKey) return;
    setStressLoadingKey(entry.key);
    setErrorMsg(null);
    try {
      const pool = getSimWorkerPool();
      const bench = buildStressTestOpponents(p1, 1.0);
      const candidate: PlayerInput = {
        ...applyRollsToPlayer(p1, entry.rolls, entry.style, 1, entry.fairyId),
        skills: entry.skills.map((s) => ({ ...s })),
      };
      const responses = await pool.runJobs<
        Extract<WorkerJobResponse, { type: 'poly_batch' }>
      >([
        {
          type: 'poly_batch',
          opponents: bench.opponents,
          settings,
          simsPerOpponent: 80,
          items: [{ id: entry.key, candidate, seed: (Date.now() ^ 0x9e3779b9) >>> 0 }],
        },
      ]);
      const res = responses[0]?.results[0];
      if (res) {
        const summary = summarizeStressTest(res.perOpponent, bench.perTierCount);
        setStressResults((prev) => ({ ...prev, [entry.key]: summary }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setStressLoadingKey(null);
    }
  };

  const runDeepSearch = async () => {
    if (runningRef.current) {
      stop();
      return;
    }

    const pool = getSimWorkerPool();
    const controller = new AbortController();
    abortRef.current = controller;
    runningRef.current = true;
    setRunning(true);
    setErrorMsg(null);
    setTestedCount(0);
    setRate(0);
    setCandidatesPool([]);
    setStressResults({});

    const styles: CombatStyle[] =
      styleChoice === 'both' ? ['cac', 'dist'] : [styleChoice];
    const fairyPool = optimizeFairy
      ? [...FAIRY_CANDIDATES]
      : [p1.customFairy ? 'custom' : p1.fairyId ?? 'none'];
    const baseSkills = p1.skills.map((s) => ({ ...s }));
    const bench = buildMultiTierMetaOpponents(p1, 1.0);

    const bestMap = new Map<string, DeepResultEntry>();
    let bestSorted: DeepResultEntry[] = [];
    let totalTested = 0;
    let waveIdx = 0;
    const startTs = performance.now();

    try {
      while (runningRef.current) {
        waveIdx++;
        const isPolish = bestSorted.length > 0 && waveIdx % 3 === 0;
        const waveSims1v1 = isPolish ? Math.min(2000, simsDepth * 2) : simsDepth;
        const waveSimsPoly = isPolish
          ? Math.max(50, Math.round((simsDepth / 16) * 2))
          : Math.max(25, Math.round(simsDepth / 16));

        setPhaseLabel(
          isPolish
            ? `Affinage Deep du Top ${Math.min(10, bestSorted.length)} (${
                objective === 'general'
                  ? `${waveSimsPoly} combats × 16 adversaires (100/125/150%)`
                  : `${waveSims1v1} combats/build`
              })`
            : `Exploration multi-paliers — Vague #${waveIdx}`
        );

        const rng = createSeededRngForWave((Date.now() + waveIdx * 7919) >>> 0);
        const batchSize =
          objective === 'general'
            ? Math.max(10, concurrency * 3)
            : Math.max(16, concurrency * 6);

        const candidates: Array<{
          id: string;
          key: string;
          style: CombatStyle;
          fairyId: string;
          rolls: RollAllocation;
          skills: SkillSlotConfig[];
          player: PlayerInput;
        }> = [];

        for (let i = 0; i < batchSize; i++) {
          let style: CombatStyle;
          let fairyId: string;
          let rolls: RollAllocation;
          const skills: SkillSlotConfig[] = baseSkills.map((s) => ({ ...s }));

          if (isPolish) {
            const parent = bestSorted[i % bestSorted.length];
            style = parent.style;
            rolls = mutateAllocation(parent.rolls, 1, settings, rng, maxPerStat);
            fairyId =
              optimizeFairy && rng() < 0.25
                ? fairyPool[Math.floor(rng() * fairyPool.length)]
                : parent.fairyId;
          } else if (bestSorted.length > 0 && rng() < 0.65) {
            const parent = bestSorted[Math.floor(rng() * bestSorted.length)];
            style = styleChoice === 'both' && rng() < 0.2 ? styles[Math.floor(rng() * styles.length)] : parent.style;
            rolls = mutateAllocation(
              parent.rolls,
              rng() < 0.5 ? 2 : 3,
              settings,
              rng,
              maxPerStat
            );
            fairyId =
              optimizeFairy && rng() < 0.35
                ? fairyPool[Math.floor(rng() * fairyPool.length)]
                : parent.fairyId;
          } else {
            style = styles[Math.floor(rng() * styles.length)];
            rolls = generateRandomAllocation(
              totalSlots,
              settings,
              rng,
              maxPerStat,
              focus
            );
            fairyId = fairyPool[Math.floor(rng() * fairyPool.length)];
          }

          const key = buildKey(rolls, style, fairyId, skills);
          const pl: PlayerInput = {
            ...applyRollsToPlayer(p1, rolls, style, 1, fairyId),
            skills: skills.map((s) => ({ ...s })),
          };
          candidates.push({
            id: `${waveIdx}-${i}`,
            key,
            style,
            fairyId,
            rolls,
            skills,
            player: pl,
          });
        }

        const candById = new Map(candidates.map((c) => [c.id, c]));
        const chunkSize = Math.max(1, Math.ceil(candidates.length / concurrency));

        if (objective === 'general') {
          const jobs: WorkerJobRequest[] = [];
          for (let s = 0; s < candidates.length; s += chunkSize) {
            const slice = candidates.slice(s, s + chunkSize);
            jobs.push({
              type: 'poly_batch',
              opponents: bench.opponents,
              settings,
              simsPerOpponent: waveSimsPoly,
              items: slice.map((c, idx) => ({
                id: c.id,
                candidate: c.player,
                seed: (waveIdx * 100003 + s + idx * 7919) >>> 0,
              })),
            });
          }

          const responses = await pool.runJobs<
            Extract<WorkerJobResponse, { type: 'poly_batch' }>
          >(jobs, undefined, controller.signal);

          if (!runningRef.current) break;

          for (const resp of responses) {
            for (const item of resp.results) {
              const c = candById.get(item.id);
              if (!c) continue;
              const breakdown = scoreMultiTierPerOpponent(item.perOpponent, bench);
              const prev = bestMap.get(c.key);
              const totalSims = waveSimsPoly * bench.opponents.length;
              if (
                !prev ||
                totalSims > prev.sims ||
                (totalSims === prev.sims && breakdown.globalScore > prev.primaryPct)
              ) {
                bestMap.set(c.key, {
                  key: c.key,
                  rolls: c.rolls,
                  style: c.style,
                  fairyId: c.fairyId,
                  skills: c.skills,
                  primaryPct: breakdown.globalScore,
                  avg100: breakdown.avg100,
                  min100: breakdown.min100,
                  avg125: breakdown.avg125,
                  avg150: breakdown.avg150,
                  sims: totalSims,
                });
              }
            }
          }
        } else {
          const jobs: WorkerJobRequest[] = [];
          for (let s = 0; s < candidates.length; s += chunkSize) {
            const slice = candidates.slice(s, s + chunkSize);
            jobs.push({
              type: 'opt_1v1_batch',
              settings,
              items: slice.map((c, idx) => ({
                id: c.id,
                candidate: c.player,
                opponent: p2,
                sims: waveSims1v1,
                seed: (waveIdx * 100003 + s + idx * 7919) >>> 0,
              })),
            });
          }

          const responses = await pool.runJobs<
            Extract<WorkerJobResponse, { type: 'opt_1v1_batch' }>
          >(jobs, undefined, controller.signal);

          if (!runningRef.current) break;

          for (const resp of responses) {
            for (const item of resp.results) {
              const c = candById.get(item.id);
              if (!c) continue;
              const prev = bestMap.get(c.key);
              if (
                !prev ||
                item.sims > prev.sims ||
                (item.sims === prev.sims && item.winRate > prev.primaryPct)
              ) {
                bestMap.set(c.key, {
                  key: c.key,
                  rolls: c.rolls,
                  style: c.style,
                  fairyId: c.fairyId,
                  skills: c.skills,
                  primaryPct: item.winRate,
                  ci95: item.ci95,
                  sims: item.sims,
                });
              }
            }
          }
        }

        bestSorted = Array.from(bestMap.values())
          .sort(
            (a, b) =>
              b.primaryPct - a.primaryPct ||
              (b.avg150 ?? 0) - (a.avg150 ?? 0) ||
              (b.min100 ?? 0) - (a.min100 ?? 0) ||
              b.sims - a.sims
          )
          .slice(0, 30);

        totalTested += candidates.length;
        const elapsed = Math.max(0.1, (performance.now() - startTs) / 1000);
        setTestedCount(totalTested);
        setRate(totalTested / elapsed);
        setCandidatesPool([...bestSorted]);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(msg);
        setPhaseLabel('Erreur pendant l’analyse');
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  useEffect(() => {
    if (autoStartTrigger && autoStartTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = autoStartTrigger;
      if (!runningRef.current) {
        void runDeepSearch();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartTrigger]);

  const metricForSort = (entry: DeepResultEntry): number => {
    if (objective !== 'general') return entry.primaryPct;
    if (sortBy === 'equal_100') return entry.avg100 ?? entry.primaryPct;
    if (sortBy === 'strong_150') return entry.avg150 ?? entry.primaryPct;
    return entry.primaryPct;
  };

  const top10 = useMemo(() => {
    return [...candidatesPool]
      .sort((a, b) => {
        const diff = metricForSort(b) - metricForSort(a);
        if (Math.abs(diff) > 1e-6) return diff;
        return b.primaryPct - a.primaryPct || (b.avg150 ?? 0) - (a.avg150 ?? 0);
      })
      .slice(0, 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidatesPool, sortBy, objective]);

  const bestScore = top10[0] ? metricForSort(top10[0]) : 0;

  return (
    <div className="space-y-4">
      {/* Guided 3-step panel */}
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-6 space-y-5">
        {/* Step 1: Objective */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
              1
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Quel est votre objectif ?
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setObjective('general')}
              className={`text-left rounded-2xl p-3.5 border transition cursor-pointer ${
                objective === 'general'
                  ? 'bg-indigo-600/20 border-indigo-400/70 ring-1 ring-indigo-400/30'
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-white flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-400" />
                  Meilleur build général
                </span>
                <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Recommandé
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Évalue chaque build simultanément à{' '}
                <strong className="text-slate-200">puissance égale (100%)</strong>, contre{' '}
                <strong className="text-amber-300">plus fort (125%)</strong> et{' '}
                <strong className="text-rose-300">très fort (150%)</strong> — tout est pris en compte.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setObjective('vs_j2')}
              className={`text-left rounded-2xl p-3.5 border transition cursor-pointer ${
                objective === 'vs_j2'
                  ? 'bg-indigo-600/20 border-indigo-400/70 ring-1 ring-indigo-400/30'
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-white flex items-center gap-1.5">
                  <Swords className="w-4 h-4 text-rose-400" />
                  Battre mon adversaire J2 (1v1)
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Optimise <strong className="text-slate-200">{p1.name || 'J1'}</strong> pour contrer
                spécifiquement <strong className="text-slate-200">{p2.name || 'J2'}</strong>.
              </p>
            </button>
          </div>
        </div>

        {/* Step 2: Preferences */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
              2
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Préférences de recherche
            </h3>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {FOCUS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFocus(opt.id)}
                className={`text-left rounded-xl px-3 py-2.5 border transition cursor-pointer ${
                  focus === opt.id
                    ? 'bg-purple-600/20 border-purple-400/70 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-black">
                  <span className={focus === opt.id ? 'text-purple-300' : 'text-slate-400'}>
                    {opt.icon}
                  </span>
                  {opt.label}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-bold text-slate-400">Style de combat</span>
              <select
                value={styleChoice}
                onChange={(e) => setStyleChoice(e.target.value as DeepStyleChoice)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="both">CAC + DIST (compare les deux)</option>
                <option value="cac">CAC uniquement</option>
                <option value="dist">DIST uniquement</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-bold text-slate-400">
                Profondeur d’analyse
              </span>
              <select
                value={simsDepth}
                onChange={(e) => setSimsDepth(Number(e.target.value))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value={200}>Rapide (200 combats / build)</option>
                <option value={500}>Équilibrée (500 combats / build)</option>
                <option value={1000}>Deep (1 000 combats / build)</option>
              </select>
            </label>

            <label className="flex items-center gap-2.5 bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={optimizeFairy}
                onChange={(e) => setOptimizeFairy(e.target.checked)}
                className="accent-pink-500 w-4 h-4 shrink-0"
              />
              <span className="text-[11px] font-bold text-pink-200 leading-tight">
                Chercher la meilleure fée
              </span>
            </label>

            {objective === 'general' ? (
              <div className="flex flex-col justify-center bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2">
                <span className="text-[10px] font-bold text-slate-400">
                  Évaluation multi-paliers
                </span>
                <span className="text-[11px] font-bold text-emerald-300">
                  100% + 125% + 150% ({metaBench.opponents.length} adv.)
                </span>
              </div>
            ) : (
              <div className="flex flex-col justify-center bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2">
                <span className="text-[10px] font-bold text-slate-400">Adversaire cible</span>
                <span className="text-xs font-bold text-rose-300 truncate">
                  {p2.name || 'J2'} ({p2.rangeType.toUpperCase()})
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
            <span>Sorts conservés (identiques pour la comparaison) :</span>
            {p1.skills.map((s, sIdx) => {
              const def = SKILLS_DB[s.id?.toLowerCase() ?? ''];
              if (!def) return null;
              return (
                <span
                  key={`${s.id}-${sIdx}`}
                  className="px-2 py-0.5 rounded-md font-bold bg-purple-500/15 text-purple-200 border border-purple-500/30"
                >
                  {def.name} Niv.{s.level}
                </span>
              );
            })}
          </div>
        </div>

        {/* Step 3: Prominent Launch button */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
              3
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Lancer la recherche
            </h3>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center gap-4">
            <button
              type="button"
              onClick={() => void runDeepSearch()}
              className={`px-7 py-4 rounded-2xl text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2.5 shadow-xl transition cursor-pointer ${
                running
                  ? 'bg-red-600 hover:bg-red-500 text-white shadow-red-950/60'
                  : 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:via-orange-400 hover:to-rose-400 text-slate-950 shadow-orange-950/50'
              }`}
            >
              {running ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  Arrêter l’analyse
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Lancer l’analyse Deep (Top 10)
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-300">
              <span>
                État : <strong className="text-indigo-300">{phaseLabel}</strong>
              </span>
              <span>
                Builds testés :{' '}
                <strong className="text-white font-mono">
                  {testedCount.toLocaleString('fr-FR')}
                </strong>
              </span>
              <span>
                Vitesse :{' '}
                <strong className="text-emerald-400 font-mono">
                  {rate.toFixed(0)} builds/s
                </strong>
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {objective === 'general' && (
            <p className="text-[11px] text-slate-500">
              Score global pondéré :{' '}
              <strong className="text-slate-300">35%</strong> moyenne à puissance égale (100%) +{' '}
              <strong className="text-slate-300">10%</strong> pire match à 100% +{' '}
              <strong className="text-amber-300">30%</strong> contre 125% +{' '}
              <strong className="text-rose-300">25%</strong> contre 150%. Les 16 adversaires gardent
              les mêmes 24 jets (qualité 100%) et vos sorts équipés.
            </p>
          )}
        </div>
      </div>

      {/* Instant Sort Switcher */}
      {objective === 'general' && candidatesPool.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-2xl px-3.5 py-2.5">
          <span className="text-[11px] font-bold text-slate-400">
            Trier instantanément le Top 10 (sans recalcul) :
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['global', 'Score global (tout inclus)'],
                ['equal_100', 'Puissance égale (100%)'],
                ['strong_150', 'Contre très forts (150%)'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSortBy(mode)}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border transition cursor-pointer ${
                  sortBy === mode
                    ? mode === 'strong_150'
                      ? 'bg-rose-600/30 border-rose-400/70 text-rose-100'
                      : mode === 'equal_100'
                      ? 'bg-blue-600/30 border-blue-400/70 text-blue-100'
                      : 'bg-amber-500/25 border-amber-400/70 text-amber-100'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results: Top 10 */}
      <div className="space-y-3">
        {top10.length === 0 ? (
          <div className="bg-slate-900/50 border border-dashed border-slate-800 rounded-3xl p-8 text-center space-y-2">
            <div className="text-sm font-bold text-slate-300">
              Aucun classement pour le moment
            </div>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Cliquez sur « Lancer l’analyse Deep (Top 10) » pour comparer des centaines de
              répartitions de {totalSlots} jets (max {maxPerStat} par stat) simultanément à{' '}
              <strong className="text-blue-300">100%</strong>,{' '}
              <strong className="text-amber-300">125%</strong> et{' '}
              <strong className="text-rose-300">150%</strong> de puissance adverse.
            </p>
          </div>
        ) : (
          top10.map((entry, idx) => {
            const isBest = idx === 0;
            const displayedScore = metricForSort(entry);
            const gap = bestScore - displayedScore;
            const fairyLabel =
              entry.fairyId === 'custom' && p1.customFairy
                ? p1.customFairy.name
                : FAIRY_PRESETS[entry.fairyId]?.name ?? entry.fairyId;
            const stress = stressResults[entry.key];
            const isStressLoading = stressLoadingKey === entry.key;

            const candidatePlayer: PlayerInput = {
              ...applyRollsToPlayer(p1, entry.rolls, entry.style, 1, entry.fairyId),
              skills: entry.skills.map((s) => ({ ...s })),
            };

            return (
              <div
                key={entry.key}
                className={`rounded-2xl p-4 border space-y-3 transition ${
                  isBest
                    ? 'bg-gradient-to-r from-amber-500/15 via-slate-900/90 to-emerald-500/10 border-amber-400/60 shadow-lg shadow-amber-950/20'
                    : 'bg-slate-900/75 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span
                      className={`px-2.5 py-1 rounded-xl font-black font-mono text-xs flex items-center gap-1 ${
                        isBest
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {isBest && <Crown className="w-3.5 h-3.5" />}#{idx + 1}
                    </span>

                    {isBest && (
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                        {sortBy === 'equal_100'
                          ? 'N°1 à puissance égale'
                          : sortBy === 'strong_150'
                          ? 'N°1 contre très forts'
                          : 'Meilleur build global'}
                      </span>
                    )}

                    <span className="text-xl font-black font-mono text-white">
                      {displayedScore.toFixed(1)}%
                    </span>

                    {!isBest && (
                      <span
                        title="Écart par rapport au build #1 selon le tri actif"
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700"
                      >
                        -{gap.toFixed(1)}%
                      </span>
                    )}

                    {objective === 'general' && entry.avg100 !== undefined ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                        <span
                          title={`Pire match à puissance égale : ${(entry.min100 ?? 0).toFixed(0)}%`}
                          className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/30 text-blue-200 font-bold"
                        >
                          Égal 100% : {entry.avg100.toFixed(1)}%
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-200 font-bold">
                          Fort 125% : {(entry.avg125 ?? 0).toFixed(1)}%
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-200 font-bold">
                          Très fort 150% : {(entry.avg150 ?? 0).toFixed(1)}%
                        </span>
                      </div>
                    ) : (
                      <span
                        title="Intervalle de confiance à 95% : plus vous lancez de combats, plus cette marge est faible"
                        className="text-[11px] font-mono text-slate-400"
                      >
                        marge ±{(entry.ci95 ?? 0).toFixed(1)}% ({entry.sims} combats)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      disabled={isStressLoading || Boolean(stressLoadingKey)}
                      onClick={() => void runStressTest(entry)}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-amber-200 border border-amber-500/30 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {isStressLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Gauge className="w-3.5 h-3.5" />
                      )}
                      {stress ? 'Retester → 200%' : 'Tester jusqu’à 200%'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onApplyToP1(
                          candidatePlayer,
                          `Deep #${idx + 1} (${displayedScore.toFixed(1)}%)`
                        )
                      }
                      className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 ${
                        isBest
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-blue-600/25 hover:bg-blue-600/40 text-blue-200 border border-blue-500/40'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Appliquer sur J1
                    </button>
                  </div>
                </div>

                {/* Inline 100% -> 200% Stress-Test Strip */}
                {stress && (
                  <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <span className="font-bold text-slate-300 flex items-center gap-1.5">
                        <Gauge className="w-3.5 h-3.5 text-amber-400" />
                        Résistance aux adversaires plus forts (100% → 200%)
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono font-black ${
                          stress.maxBeatenScalePct >= 150
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : stress.maxBeatenScalePct >= 120
                            ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                            : 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                        }`}
                      >
                        Gagne jusqu’à ~{stress.maxBeatenScalePct}%
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {stress.tiers.map((tier) => (
                        <div key={tier.scalePct} className="space-y-1">
                          <div className="flex justify-between text-[9px] font-mono text-slate-400">
                            <span>{tier.scalePct}%</span>
                            <strong
                              className={
                                tier.winRate >= 50 ? 'text-emerald-300' : 'text-rose-300'
                              }
                            >
                              {tier.winRate.toFixed(0)}%
                            </strong>
                          </div>
                          <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                            <div
                              className={`h-full transition-[width] duration-300 ${
                                tier.winRate >= 65
                                  ? 'bg-emerald-400'
                                  : tier.winRate >= 50
                                  ? 'bg-amber-400'
                                  : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.max(0, Math.min(100, tier.winRate))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Badges: style, fairy, skills */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    className={`px-2 py-0.5 rounded-md font-black uppercase border ${
                      entry.style === 'cac'
                        ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                        : 'bg-red-500/15 text-red-300 border-red-500/30'
                    }`}
                  >
                    {entry.style === 'cac' ? 'CAC (Mêlée)' : 'DIST (Distance)'}
                  </span>

                  <span className="px-2 py-0.5 rounded-md font-bold bg-pink-500/15 text-pink-200 border border-pink-500/30 flex items-center gap-1">
                    <Sparkles className="w-2.5 h-2.5" />
                    Fée : {fairyLabel}
                  </span>

                  {entry.skills.map((s, sIdx) => {
                    const def = SKILLS_DB[s.id?.toLowerCase() ?? ''];
                    if (!def) return null;
                    return (
                      <span
                        key={`${s.id}-${sIdx}`}
                        className="px-2 py-0.5 rounded-md font-bold bg-purple-500/15 text-purple-200 border border-purple-500/30"
                      >
                        {def.name} Niv.{s.level}
                      </span>
                    );
                  })}
                </div>

                {/* Readable rolls */}
                <ReadableRolls rolls={entry.rolls} style={entry.style} />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
