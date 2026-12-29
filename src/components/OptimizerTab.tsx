import { useState } from 'react';
import { Cpu, SlidersHorizontal } from 'lucide-react';
import type { GlobalCombatSettings, PlayerInput } from '../engine';
import { getPoolConcurrency } from '../workers/workerPool';
import { Optimizer1v1Panel } from './optimizer/Optimizer1v1Panel';
import { PolyBenchPanel } from './optimizer/PolyBenchPanel';

type SubTab = '1v1' | 'poly';

export interface OptimizerTabProps {
  p1: PlayerInput;
  p2: PlayerInput;
  settings: GlobalCombatSettings;
  onApplyToP1: (player: PlayerInput, label: string) => void;
  onApplyToP2: (player: PlayerInput, label: string) => void;
}

export function OptimizerTab({
  p1,
  p2,
  settings,
  onApplyToP1,
  onApplyToP2,
}: OptimizerTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('1v1');
  const concurrency = getPoolConcurrency();
  const [totalSlots, setTotalSlots] = useState(24);
  const [maxPerStat, setMaxPerStat] = useState(12);
  const [optimizeFairy, setOptimizeFairy] = useState(true);

  return (
    <section className="space-y-4">
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
            <SlidersHorizontal className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-white">
              Optimiseur Multi-Cœur & Poly-Bench
            </h2>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" />
              Pool Web Workers actif : <strong className="text-emerald-300">{concurrency} thread(s)</strong> •
              Cooldowns symétriques • Cache LRU
            </p>
          </div>
        </div>

        <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('1v1')}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
              subTab === '1v1' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Optimiseur 1v1
          </button>
          <button
            type="button"
            onClick={() => setSubTab('poly')}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
              subTab === 'poly' ? 'bg-fuchsia-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Poly-Bench & Gauntlet
          </button>
        </div>
      </div>

      {subTab === '1v1' ? (
        <Optimizer1v1Panel
          p1={p1}
          p2={p2}
          settings={settings}
          concurrency={concurrency}
          totalSlots={totalSlots}
          setTotalSlots={setTotalSlots}
          maxPerStat={maxPerStat}
          setMaxPerStat={setMaxPerStat}
          optimizeFairy={optimizeFairy}
          setOptimizeFairy={setOptimizeFairy}
          onApplyToP1={onApplyToP1}
        />
      ) : (
        <PolyBenchPanel
          p1={p1}
          p2={p2}
          settings={settings}
          concurrency={concurrency}
          totalSlots={totalSlots}
          maxPerStat={maxPerStat}
          optimizeFairy={optimizeFairy}
          setOptimizeFairy={setOptimizeFairy}
          onApplyToP1={onApplyToP1}
          onApplyToP2={onApplyToP2}
        />
      )}
    </section>
  );
}
