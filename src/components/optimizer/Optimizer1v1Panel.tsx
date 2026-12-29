import { useEffect, useRef, useState } from 'react';
import { Download, Play, Sparkles, Square, Sword } from 'lucide-react';
import { FAIRY_PRESETS } from '../../data/fairies';
import { WEAPONS } from '../../data/generated';
import {
  allocationKey,
  applyRollsToPlayer,
  createSeededRngForWave,
  generateRandomAllocation,
  LruCache,
  mutateAllocation,
  type CombatStyle,
  type GlobalCombatSettings,
  type OptimizerCandidateResult,
  type PlayerInput,
  type RollAllocation,
} from '../../engine';
import type { WorkerJobRequest, WorkerJobResponse } from '../../workers/sim.worker';
import { getSimWorkerPool } from '../../workers/workerPool';
import {
  AllocationPills,
  exportOptimizedBuildJson,
  FAIRY_CANDIDATES,
  SmallNum,
} from './shared';

interface ExtendedOptResult extends OptimizerCandidateResult {
  weaponId: string | null;
}

export interface Optimizer1v1PanelProps {
  p1: PlayerInput;
  p2: PlayerInput;
  settings: GlobalCombatSettings;
  concurrency: number;
  totalSlots: number;
  setTotalSlots: (v: number) => void;
  maxPerStat: number;
  setMaxPerStat: (v: number) => void;
  optimizeFairy: boolean;
  setOptimizeFairy: (v: boolean) => void;
  onApplyToP1: (player: PlayerInput, label: string) => void;
}

export function Optimizer1v1Panel({
  p1,
  p2,
  settings,
  concurrency,
  totalSlots,
  setTotalSlots,
  maxPerStat,
  setMaxPerStat,
  optimizeFairy,
  setOptimizeFairy,
  onApplyToP1,
}: Optimizer1v1PanelProps) {
  const [rollQualityPct, setRollQualityPct] = useState(100);
  const [simsPerBuild, setSimsPerBuild] = useState(500);
  const [targetStyle, setTargetStyle] = useState<'p1' | CombatStyle>('p1');
  const [optimizeWeapon, setOptimizeWeapon] = useState(false);

  const [running, setRunning] = useState(false);
  const [tested, setTested] = useState(0);
  const [rate, setRate] = useState(0);
  const [cacheHit, setCacheHit] = useState(0);
  const [phase, setPhase] = useState('En attente');
  const [topBuilds, setTopBuilds] = useState<ExtendedOptResult[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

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
    setPhase('Arrêté');
  };

  const start = async () => {
    if (runningRef.current) {
      stop();
      return;
    }

    const pool = getSimWorkerPool();
    const controller = new AbortController();
    abortRef.current = controller;
    runningRef.current = true;
    setRunning(true);
    setTested(0);
    setRate(0);
    setCacheHit(0);
    setTopBuilds([]);

    const cache = new LruCache<string, { winRate: number; ci95: number; sims: number }>(5000);
    const style: CombatStyle = targetStyle === 'p1' ? p1.rangeType : targetStyle;
    const fairyPool = optimizeFairy
      ? [...FAIRY_CANDIDATES]
      : [p1.customFairy ? 'custom' : p1.fairyId ?? 'none'];
    const weaponPool: Array<string | null> = optimizeWeapon
      ? [
          null,
          ...WEAPONS.filter((w) => w.isRanged === (style === 'dist')).map((w) => w.id),
        ]
      : [p1.rangeType === style ? p1.weaponId ?? null : null];
    const quality = rollQualityPct / 100;

    let bestList: ExtendedOptResult[] = [];
    let totalTested = 0;
    let waveIdx = 0;
    const startTs = performance.now();

    try {
      while (runningRef.current) {
        waveIdx++;
        const isPolish = bestList.length > 0 && waveIdx % 4 === 0;
        const waveSims = isPolish ? Math.max(1000, simsPerBuild * 2) : simsPerBuild;
        setPhase(
          isPolish
            ? `Affinage Top ${bestList.length} (${waveSims} combats/build)`
            : `Exploration multi-cœur (${waveSims} combats/build)`
        );

        const rng = createSeededRngForWave((Date.now() + waveIdx * 9973) >>> 0);
        const batchSize = Math.max(16, concurrency * 6);
        const candidates: Array<{
          id: string;
          key: string;
          rolls: RollAllocation;
          fairyId: string;
          weaponId: string | null;
          player: PlayerInput;
        }> = [];
        const cachedHits: ExtendedOptResult[] = [];

        for (let i = 0; i < batchSize; i++) {
          let rolls: RollAllocation;
          let fairyId: string;
          let weaponId: string | null;

          if (isPolish) {
            const parent = bestList[i % bestList.length];
            rolls = mutateAllocation(parent.rolls, 1, settings, rng, maxPerStat);
            fairyId =
              optimizeFairy && rng() < 0.25
                ? fairyPool[Math.floor(rng() * fairyPool.length)]
                : parent.fairyId;
            weaponId =
              optimizeWeapon && rng() < 0.25
                ? weaponPool[Math.floor(rng() * weaponPool.length)]
                : parent.weaponId;
          } else if (bestList.length > 0 && rng() < 0.7) {
            const parent = bestList[Math.floor(rng() * bestList.length)];
            rolls = mutateAllocation(parent.rolls, rng() < 0.5 ? 2 : 3, settings, rng, maxPerStat);
            fairyId =
              optimizeFairy && rng() < 0.35
                ? fairyPool[Math.floor(rng() * fairyPool.length)]
                : parent.fairyId;
            weaponId =
              optimizeWeapon && rng() < 0.35
                ? weaponPool[Math.floor(rng() * weaponPool.length)]
                : parent.weaponId;
          } else {
            rolls = generateRandomAllocation(totalSlots, settings, rng, maxPerStat);
            fairyId = fairyPool[Math.floor(rng() * fairyPool.length)];
            weaponId = weaponPool[Math.floor(rng() * weaponPool.length)];
          }

          const key = `${allocationKey(rolls, style, fairyId)}|${weaponId ?? 'avg'}`;
          const cached = cache.get(key);
          if (cached && cached.sims >= waveSims) {
            cachedHits.push({
              rolls,
              style,
              fairyId,
              weaponId,
              winRate: cached.winRate,
              ci95: cached.ci95,
              sims: cached.sims,
            });
            continue;
          }

          const pl = {
            ...applyRollsToPlayer(p1, rolls, style, quality, fairyId),
            weaponId,
          };
          candidates.push({
            id: `${waveIdx}-${i}`,
            key,
            rolls,
            fairyId,
            weaponId,
            player: pl,
          });
        }

        const jobs: WorkerJobRequest[] = [];
        const chunkSize = Math.max(1, Math.ceil(candidates.length / concurrency));
        for (let s = 0; s < candidates.length; s += chunkSize) {
          const slice = candidates.slice(s, s + chunkSize);
          jobs.push({
            type: 'opt_1v1_batch',
            settings,
            items: slice.map((c, idx) => ({
              id: c.id,
              candidate: c.player,
              opponent: p2,
              sims: waveSims,
              seed: (waveIdx * 100003 + s + idx * 7919) >>> 0,
            })),
          });
        }

        const responses = await pool.runJobs<
          Extract<WorkerJobResponse, { type: 'opt_1v1_batch' }>
        >(jobs, undefined, controller.signal);

        if (!runningRef.current) break;

        const candById = new Map(candidates.map((c) => [c.id, c]));
        const merged: ExtendedOptResult[] = [...bestList, ...cachedHits];

        for (const resp of responses) {
          for (const item of resp.results) {
            const c = candById.get(item.id);
            if (!c) continue;
            cache.set(c.key, { winRate: item.winRate, ci95: item.ci95, sims: item.sims });
            merged.push({
              rolls: c.rolls,
              style,
              fairyId: c.fairyId,
              weaponId: c.weaponId,
              winRate: item.winRate,
              ci95: item.ci95,
              sims: item.sims,
            });
          }
        }

        const bestMap = new Map<string, ExtendedOptResult>();
        for (const entry of merged) {
          const k = `${allocationKey(entry.rolls, entry.style, entry.fairyId)}|${entry.weaponId ?? 'avg'}`;
          const prev = bestMap.get(k);
          if (!prev || entry.sims > prev.sims || (entry.sims === prev.sims && entry.winRate > prev.winRate)) {
            bestMap.set(k, entry);
          }
        }

        bestList = Array.from(bestMap.values())
          .sort((a, b) => b.winRate - a.winRate || b.sims - a.sims)
          .slice(0, 5);

        totalTested += batchSize;
        const elapsedSec = Math.max(0.1, (performance.now() - startTs) / 1000);
        setTested(totalTested);
        setRate(totalTested / elapsedSec);
        setCacheHit(cache.hitRate);
        setTopBuilds([...bestList]);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setPhase(`Erreur : ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
          <SmallNum label="Nombre de jets" value={totalSlots} min={4} max={24} onChange={setTotalSlots} />
          <SmallNum label="Max / stat" value={maxPerStat} min={1} max={24} onChange={setMaxPerStat} />
          <SmallNum label="Qualité jets %" value={rollQualityPct} min={20} max={100} onChange={setRollQualityPct} />
          <label className="flex flex-col gap-1">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              Combats par build
            </span>
            <select
              value={simsPerBuild}
              onChange={(e) => setSimsPerBuild(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white outline-none"
            >
              <option value={200}>200</option>
              <option value={500}>500</option>
              <option value={1000}>1 000</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              Style cible
            </span>
            <select
              value={targetStyle}
              onChange={(e) => setTargetStyle(e.target.value as 'p1' | CombatStyle)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-bold text-white outline-none"
            >
              <option value="p1">Actuel J1 ({p1.rangeType.toUpperCase()})</option>
              <option value="cac">CAC</option>
              <option value="dist">DIST</option>
            </select>
          </label>
          <label className="flex items-center gap-2 pt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={optimizeFairy}
              onChange={(e) => setOptimizeFairy(e.target.checked)}
              className="accent-pink-500 w-4 h-4"
            />
            <span className="text-[11px] font-bold text-pink-300">Optimiser fée</span>
          </label>
          <label className="flex items-center gap-2 pt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={optimizeWeapon}
              onChange={(e) => setOptimizeWeapon(e.target.checked)}
              className="accent-cyan-500 w-4 h-4"
            />
            <span className="text-[11px] font-bold text-cyan-300">Optimiser arme</span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={start}
            className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer ${
              running
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {running ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {running ? 'Arrêter l’optimiseur' : `Optimiser ${p1.name || 'J1'} vs ${p2.name || 'J2'}`}
          </button>

          <div className="flex flex-wrap gap-3 text-[11px] font-mono text-slate-300">
            <span>
              État : <strong className="text-indigo-300">{phase}</strong>
            </span>
            <span>
              Testés : <strong className="text-white">{tested.toLocaleString('fr-FR')}</strong>
            </span>
            <span>
              Débit : <strong className="text-emerald-400">{rate.toFixed(0)} b/s</strong>
            </span>
            <span>
              Cache : <strong className="text-amber-300">{cacheHit.toFixed(1)}%</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {topBuilds.length === 0 ? (
          <div className="bg-slate-900/50 border border-dashed border-slate-800 rounded-3xl p-8 text-center text-xs text-slate-500">
            Lancez l’optimiseur pour découvrir les 5 meilleures répartitions de {totalSlots} jets (max {maxPerStat}/stat) contre {p2.name || 'J2'}.
          </div>
        ) : (
          topBuilds.map((b, idx) => {
            const candidatePlayer: PlayerInput = {
              ...applyRollsToPlayer(p1, b.rolls, b.style, rollQualityPct / 100, b.fairyId),
              weaponId: b.weaponId,
            };
            const fairyName = FAIRY_PRESETS[b.fairyId]?.name ?? b.fairyId;
            return (
              <div
                key={`${allocationKey(b.rolls, b.style, b.fairyId)}|${b.weaponId ?? 'avg'}`}
                className="bg-slate-900/75 border border-slate-800 rounded-2xl p-4 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-sm font-black text-amber-400 font-mono">#{idx + 1}</span>
                    <span className="text-lg font-black font-mono text-white">
                      {b.winRate.toFixed(1)}%
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      ±{b.ci95.toFixed(1)}% ({b.sims} combats)
                    </span>
                    <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-slate-800 text-slate-300">
                      {b.style}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-pink-500/15 text-pink-300 border border-pink-500/30 flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5" />
                      {b.fairyId === 'custom' && p1.customFairy
                        ? p1.customFairy.name
                        : fairyName}
                    </span>
                    {b.weaponId && (
                      <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                        <Sword className="w-2.5 h-2.5" />
                        Arme {b.weaponId}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onApplyToP1(candidatePlayer, `Top #${idx + 1} (${b.winRate.toFixed(1)}%)`)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase transition cursor-pointer"
                    >
                      Appliquer → J1
                    </button>
                    <button
                      type="button"
                      onClick={() => exportOptimizedBuildJson(candidatePlayer, p2, settings, `top${idx + 1}`)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      JSON
                    </button>
                  </div>
                </div>
                <AllocationPills rolls={b.rolls} style={b.style} />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
