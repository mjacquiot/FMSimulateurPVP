import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Shield, Square, Zap } from 'lucide-react';
import { FAIRY_PRESETS } from '../../data/fairies';
import {
  allocationDistanceL1,
  applyRollsToPlayer,
  createSeededRngForWave,
  generateRandomAllocation,
  mutateAllocation,
  type CombatStyle,
  type GauntletEntry,
  type GlobalCombatSettings,
  type PlayerInput,
  type PolyEvalResult,
  type RollAllocation,
} from '../../engine';
import type { WorkerJobRequest, WorkerJobResponse } from '../../workers/sim.worker';
import { getSimWorkerPool } from '../../workers/workerPool';
import {
  AllocationPills,
  exportOptimizedBuildJson,
  FAIRY_CANDIDATES,
  MetricBox,
  SmallNum,
} from './shared';

const GAUNTLET_STORAGE_KEY = 'forge_master_v5_gauntlet';

function loadGauntlet(): { cac: GauntletEntry[]; dist: GauntletEntry[] } {
  try {
    const raw = localStorage.getItem(GAUNTLET_STORAGE_KEY);
    if (!raw) return { cac: [], dist: [] };
    const parsed = JSON.parse(raw) as { cac?: GauntletEntry[]; dist?: GauntletEntry[] };
    return {
      cac: Array.isArray(parsed.cac) ? parsed.cac.slice(0, 5) : [],
      dist: Array.isArray(parsed.dist) ? parsed.dist.slice(0, 5) : [],
    };
  } catch {
    return { cac: [], dist: [] };
  }
}

export interface PolyBenchPanelProps {
  p1: PlayerInput;
  p2: PlayerInput;
  settings: GlobalCombatSettings;
  concurrency: number;
  totalSlots: number;
  maxPerStat: number;
  optimizeFairy: boolean;
  setOptimizeFairy: (v: boolean) => void;
  onApplyToP1: (player: PlayerInput, label: string) => void;
  onApplyToP2: (player: PlayerInput, label: string) => void;
}

export function PolyBenchPanel({
  p1,
  p2,
  settings,
  concurrency,
  totalSlots,
  maxPerStat,
  optimizeFairy,
  setOptimizeFairy,
  onApplyToP1,
  onApplyToP2,
}: PolyBenchPanelProps) {
  const [gauntletQualityPct, setGauntletQualityPct] = useState(65);
  const [candidateQualityPct, setCandidateQualityPct] = useState(100);
  const [opponentPowerScalePct, setOpponentPowerScalePct] = useState(100);
  const [gauntlet, setGauntlet] = useState<{ cac: GauntletEntry[]; dist: GauntletEntry[] }>(() =>
    loadGauntlet()
  );
  const [gauntletRunning, setGauntletRunning] = useState(false);
  const [polyRunning, setPolyRunning] = useState(false);
  const [polyTested, setPolyTested] = useState(0);
  const [polyStatus, setPolyStatus] = useState(() => {
    const g = loadGauntlet();
    return g.cac.length === 5 && g.dist.length === 5
      ? 'Gauntlet chargé depuis la sauvegarde locale.'
      : 'En attente';
  });
  const [polyBestCac, setPolyBestCac] = useState<PolyEvalResult | null>(null);
  const [polyBestDist, setPolyBestDist] = useState<PolyEvalResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(GAUNTLET_STORAGE_KEY, JSON.stringify(gauntlet));
    } catch {
      // Ignore storage errors
    }
  }, [gauntlet]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const stop = () => {
    runningRef.current = false;
    abortRef.current?.abort();
    setGauntletRunning(false);
    setPolyRunning(false);
    setPolyStatus('Arrêté');
  };

  const insertIntoGauntlet = (list: GauntletEntry[], entry: GauntletEntry): GauntletEntry[] => {
    const next = [...list];
    let minDiff = Infinity;
    let simIdx = -1;
    for (let i = 0; i < next.length; i++) {
      const d = allocationDistanceL1(entry.rolls, next[i].rolls);
      if (d < minDiff) {
        minDiff = d;
        simIdx = i;
      }
    }

    if (minDiff >= 12 || next.length < 5) {
      if (next.length < 5) {
        if (minDiff > 0) next.push(entry);
      } else if (entry.winRate > next[next.length - 1].winRate) {
        next[next.length - 1] = entry;
      }
    } else if (simIdx !== -1 && entry.winRate > next[simIdx].winRate) {
      next[simIdx] = entry;
    }

    return next.sort((a, b) => b.winRate - a.winRate).slice(0, 5);
  };

  const runGauntlet = async (singleWaveOnly = false) => {
    if (gauntletRunning || polyRunning) {
      stop();
      return;
    }

    const pool = getSimWorkerPool();
    const controller = new AbortController();
    abortRef.current = controller;
    runningRef.current = true;
    setGauntletRunning(true);
    setPolyStatus(
      singleWaveOnly
        ? 'Remplissage rapide du Gauntlet (5 CAC + 5 DIST)...'
        : 'Recherche de Gauntlet diversifié (L1 ≥ 12) en cours...'
    );

    const gQuality = gauntletQualityPct / 100;
    const fairyPool = optimizeFairy
      ? [...FAIRY_CANDIDATES]
      : [p1.customFairy ? 'custom' : p1.fairyId ?? 'none'];
    let curCac: GauntletEntry[] = singleWaveOnly ? [...gauntlet.cac] : [];
    let curDist: GauntletEntry[] = singleWaveOnly ? [...gauntlet.dist] : [];
    if (!singleWaveOnly) setGauntlet({ cac: [], dist: [] });

    let wave = 0;
    try {
      while (runningRef.current) {
        wave++;
        const rng = createSeededRngForWave((Date.now() + wave * 3571) >>> 0);
        const items: Array<{
          id: string;
          style: CombatStyle;
          rolls: RollAllocation;
          fairyId: string;
          player: PlayerInput;
        }> = [];

        const perStyle = Math.max(10, concurrency * 4);
        for (const style of ['cac', 'dist'] as const) {
          const list = style === 'cac' ? curCac : curDist;
          for (let i = 0; i < perStyle; i++) {
            const rolls =
              list.length > 0 && rng() < 0.55
                ? mutateAllocation(list[Math.floor(rng() * list.length)].rolls, 3, settings, rng, maxPerStat)
                : generateRandomAllocation(totalSlots, settings, rng, maxPerStat);
            const fairyId = fairyPool[Math.floor(rng() * fairyPool.length)];
            items.push({
              id: `${style}-${wave}-${i}`,
              style,
              rolls,
              fairyId,
              player: applyRollsToPlayer(p1, rolls, style, gQuality, fairyId),
            });
          }
        }

        const jobs: WorkerJobRequest[] = [];
        const chunkSize = Math.max(1, Math.ceil(items.length / concurrency));
        for (let s = 0; s < items.length; s += chunkSize) {
          const slice = items.slice(s, s + chunkSize);
          jobs.push({
            type: 'opt_1v1_batch',
            settings,
            items: slice.map((it, idx) => ({
              id: it.id,
              candidate: it.player,
              opponent: p1,
              sims: 120,
              seed: (wave * 7919 + s + idx * 101) >>> 0,
            })),
          });
        }

        const responses = await pool.runJobs<
          Extract<WorkerJobResponse, { type: 'opt_1v1_batch' }>
        >(jobs, undefined, controller.signal);

        const byId = new Map(items.map((it) => [it.id, it]));
        for (const resp of responses) {
          for (const res of resp.results) {
            const it = byId.get(res.id);
            if (!it) continue;
            const entry: GauntletEntry = {
              style: it.style,
              rolls: it.rolls,
              fairyId: it.fairyId,
              winRate: res.winRate,
            };
            if (it.style === 'cac') curCac = insertIntoGauntlet(curCac, entry);
            else curDist = insertIntoGauntlet(curDist, entry);
          }
        }

        setGauntlet({ cac: [...curCac], dist: [...curDist] });

        if (singleWaveOnly && curCac.length >= 5 && curDist.length >= 5) {
          setPolyStatus('Gauntlet prêt (5 CAC + 5 DIST). Lancez le Poly-Bench !');
          break;
        }
        if (wave >= 8 && singleWaveOnly) {
          setPolyStatus('Remplissage rapide terminé.');
          break;
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setPolyStatus(`Erreur : ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      runningRef.current = false;
      setGauntletRunning(false);
    }
  };

  const togglePolyBench = async () => {
    if (polyRunning) {
      stop();
      return;
    }
    if (gauntlet.cac.length < 5 || gauntlet.dist.length < 5) {
      setPolyStatus('Générez d’abord un Gauntlet complet (5 CAC + 5 DIST).');
      return;
    }

    const pool = getSimWorkerPool();
    const controller = new AbortController();
    abortRef.current = controller;
    runningRef.current = true;
    setPolyRunning(true);
    setPolyTested(0);
    setPolyBestCac(null);
    setPolyBestDist(null);
    setPolyStatus('Poly-Bench multi-cœur en cours...');

    const cQuality = candidateQualityPct / 100;
    const gQuality = gauntletQualityPct / 100;
    const powerScale = opponentPowerScalePct / 100;
    const fairyPool = optimizeFairy
      ? [...FAIRY_CANDIDATES]
      : [p1.customFairy ? 'custom' : p1.fairyId ?? 'none'];

    const opponents: PlayerInput[] = [...gauntlet.cac, ...gauntlet.dist].map((g) => {
      const scaledBase: PlayerInput = {
        ...p1,
        baseDmg: p1.baseDmg * powerScale,
        hpBase: p1.hpBase * powerScale,
      };
      return applyRollsToPlayer(scaledBase, g.rolls, g.style, gQuality, g.fairyId);
    });

    let bestCac: PolyEvalResult | null = null;
    let bestDist: PolyEvalResult | null = null;
    let tested = 0;
    let wave = 0;

    try {
      while (runningRef.current) {
        wave++;
        const rng = createSeededRngForWave((Date.now() + wave * 6151) >>> 0);
        const items: Array<{
          id: string;
          style: CombatStyle;
          rolls: RollAllocation;
          fairyId: string;
          player: PlayerInput;
        }> = [];
        const perStyle = Math.max(8, concurrency * 3);

        for (const style of ['cac', 'dist'] as const) {
          const curBest = style === 'cac' ? bestCac : bestDist;
          for (let i = 0; i < perStyle; i++) {
            const rolls =
              curBest && rng() < 0.72
                ? mutateAllocation(curBest.rolls, rng() < 0.5 ? 1 : 2, settings, rng, maxPerStat)
                : generateRandomAllocation(totalSlots, settings, rng, maxPerStat);
            const fairyId =
              optimizeFairy && curBest && rng() < 0.65
                ? curBest.fairyId
                : fairyPool[Math.floor(rng() * fairyPool.length)];
            items.push({
              id: `${style}-${wave}-${i}`,
              style,
              rolls,
              fairyId,
              player: applyRollsToPlayer(p1, rolls, style, cQuality, fairyId),
            });
          }
        }

        const jobs: WorkerJobRequest[] = [];
        const chunkSize = Math.max(1, Math.ceil(items.length / concurrency));
        for (let s = 0; s < items.length; s += chunkSize) {
          const slice = items.slice(s, s + chunkSize);
          jobs.push({
            type: 'poly_batch',
            opponents,
            settings,
            simsPerOpponent: 100,
            items: slice.map((it, idx) => ({
              id: it.id,
              candidate: it.player,
              seed: (wave * 10007 + s + idx * 991) >>> 0,
            })),
          });
        }

        const responses = await pool.runJobs<
          Extract<WorkerJobResponse, { type: 'poly_batch' }>
        >(jobs, undefined, controller.signal);

        const byId = new Map(items.map((it) => [it.id, it]));
        for (const resp of responses) {
          for (const res of resp.results) {
            const it = byId.get(res.id);
            if (!it) continue;
            const evalObj: PolyEvalResult = {
              rolls: it.rolls,
              style: it.style,
              fairyId: it.fairyId,
              avgWinRate: res.avgWinRate,
              minWinRate: res.minWinRate,
              maxWinRate: res.maxWinRate,
              score: res.score,
              perOpponent: res.perOpponent,
            };
            if (it.style === 'cac') {
              if (!bestCac || evalObj.score > bestCac.score) {
                bestCac = evalObj;
                setPolyBestCac(evalObj);
              }
            } else {
              if (!bestDist || evalObj.score > bestDist.score) {
                bestDist = evalObj;
                setPolyBestDist(evalObj);
              }
            }
          }
        }

        tested += items.length;
        setPolyTested(tested);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setPolyStatus(`Erreur : ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      runningRef.current = false;
      setPolyRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SmallNum
            label="Qualité jets Gauntlet %"
            value={gauntletQualityPct}
            min={20}
            max={100}
            onChange={setGauntletQualityPct}
          />
          <SmallNum
            label="Qualité jets Candidat %"
            value={candidateQualityPct}
            min={20}
            max={100}
            onChange={setCandidateQualityPct}
          />
          <SmallNum
            label="Puissance Adv. %"
            value={opponentPowerScalePct}
            min={50}
            max={200}
            onChange={setOpponentPowerScalePct}
          />
          <label className="flex items-center gap-2 pt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={optimizeFairy}
              onChange={(e) => setOptimizeFairy(e.target.checked)}
              className="accent-pink-500 w-4 h-4"
            />
            <span className="text-[11px] font-bold text-pink-300">Optimiser fée</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={() => runGauntlet(false)}
            disabled={polyRunning}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition cursor-pointer disabled:opacity-40 ${
              gauntletRunning
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-slate-700 hover:bg-slate-600 text-white'
            }`}
          >
            {gauntletRunning ? <Square className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
            {gauntletRunning ? 'Arrêter Gauntlet' : '1. Générer Gauntlet'}
          </button>
          <button
            type="button"
            onClick={() => runGauntlet(true)}
            disabled={gauntletRunning || polyRunning}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 disabled:opacity-40 transition cursor-pointer"
          >
            Auto-remplir rapide
          </button>
          <button
            type="button"
            onClick={togglePolyBench}
            disabled={gauntletRunning || (!polyRunning && (gauntlet.cac.length < 5 || gauntlet.dist.length < 5))}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition cursor-pointer disabled:opacity-40 ${
              polyRunning
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-fuchsia-600 hover:bg-fuchsia-500 text-white'
            }`}
          >
            {polyRunning ? <Square className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
            {polyRunning ? 'Arrêter Poly-Bench' : '2. Lancer Poly-Bench'}
          </button>
          <button
            type="button"
            onClick={() => {
              stop();
              setGauntlet({ cac: [], dist: [] });
              setPolyBestCac(null);
              setPolyBestDist(null);
              setPolyTested(0);
            }}
            className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 transition cursor-pointer"
            title="Réinitialiser"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <span className="text-[11px] font-mono text-slate-400 ml-auto">
            {polyStatus} • <strong className="text-white">{polyTested}</strong> builds poly
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(['cac', 'dist'] as const).map((style) => {
            const list = gauntlet[style];
            return (
              <div key={style} className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-widest flex justify-between">
                  <span className={style === 'cac' ? 'text-blue-400' : 'text-red-400'}>
                    Gauntlet {style.toUpperCase()} ({list.length}/5)
                  </span>
                  <span className="text-slate-500">
                    Max {list[0] ? `${list[0].winRate.toFixed(1)}%` : '0%'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[0, 1, 2, 3, 4].map((idx) => {
                    const entry = list[idx];
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl p-2 border text-center ${
                          entry
                            ? style === 'cac'
                              ? 'bg-blue-500/10 border-blue-500/30'
                              : 'bg-red-500/10 border-red-500/30'
                            : 'bg-slate-950/50 border-dashed border-slate-800 text-slate-600'
                        }`}
                      >
                        {entry ? (
                          <>
                            <div className="text-[11px] font-mono font-black text-white">
                              {entry.winRate.toFixed(0)}%
                            </div>
                            <div className="text-[9px] text-pink-300 truncate">
                              {entry.fairyId === 'custom' && p1.customFairy
                                ? p1.customFairy.name
                                : FAIRY_PRESETS[entry.fairyId]?.name ?? entry.fairyId}
                            </div>
                          </>
                        ) : (
                          <div className="text-[10px] py-1">#{idx + 1}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[
          { style: 'cac' as const, best: polyBestCac, title: 'Meilleur Build Polyvalent CAC', accent: 'border-t-blue-500', text: 'text-blue-400' },
          { style: 'dist' as const, best: polyBestDist, title: 'Meilleur Build Polyvalent DIST', accent: 'border-t-red-500', text: 'text-red-400' },
        ].map((card) => (
          <div
            key={card.style}
            className={`bg-slate-900/75 border border-slate-800 border-t-4 ${card.accent} rounded-3xl p-4 space-y-3`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className={`text-xs font-black uppercase tracking-wider ${card.text}`}>
                {card.title}
              </h3>
              {card.best && (
                <span className="text-[10px] font-bold text-pink-300 bg-pink-500/15 px-2 py-0.5 rounded border border-pink-500/30">
                  {card.best.fairyId === 'custom' && p1.customFairy
                    ? p1.customFairy.name
                    : FAIRY_PRESETS[card.best.fairyId]?.name ?? card.best.fairyId}
                </span>
              )}
            </div>

            {!card.best ? (
              <div className="text-xs text-slate-500 italic py-6 text-center">
                Aucun résultat pour l’instant.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <MetricBox label="Score" value={`${card.best.score.toFixed(1)}`} color="text-fuchsia-300" />
                  <MetricBox label="Moy." value={`${card.best.avgWinRate.toFixed(1)}%`} color="text-white" />
                  <MetricBox label="Min" value={`${card.best.minWinRate.toFixed(1)}%`} color="text-amber-300" />
                  <MetricBox label="Max" value={`${card.best.maxWinRate.toFixed(1)}%`} color="text-emerald-400" />
                </div>
                <AllocationPills rolls={card.best.rolls} style={card.style} />
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onApplyToP1(
                        applyRollsToPlayer(p1, card.best!.rolls, card.style, candidateQualityPct / 100, card.best!.fairyId),
                        `Poly ${card.style.toUpperCase()}`
                      )
                    }
                    className="flex-1 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase transition cursor-pointer"
                  >
                    Appliquer → J1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyToP2(
                        applyRollsToPlayer(p1, card.best!.rolls, card.style, candidateQualityPct / 100, card.best!.fairyId),
                        `Poly ${card.style.toUpperCase()}`
                      )
                    }
                    className="flex-1 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/30 text-[10px] font-black uppercase transition cursor-pointer"
                  >
                    Appliquer → J2
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportOptimizedBuildJson(
                        applyRollsToPlayer(p1, card.best!.rolls, card.style, candidateQualityPct / 100, card.best!.fairyId),
                        p2,
                        settings,
                        `poly_${card.style}`
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] font-bold transition cursor-pointer"
                  >
                    JSON
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
