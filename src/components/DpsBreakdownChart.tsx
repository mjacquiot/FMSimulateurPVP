import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  formatNumber,
  type BatchFighterAverage,
  type BatchResult,
  type CombatResult,
  type ResolvedFighter,
} from '../engine';

export interface DpsBreakdownChartProps {
  p1: ResolvedFighter;
  p2: ResolvedFighter;
  batchResult: BatchResult | null;
  lastDuel: CombatResult | null;
}

const CATEGORIES = [
  { key: 'primaryNormalDmg', label: 'Coups normaux', color: 'bg-slate-400', text: 'text-slate-300' },
  { key: 'primaryCritDmg', label: 'Coups critiques', color: 'bg-amber-400', text: 'text-amber-300' },
  { key: 'doubleDmg', label: 'Doubles coups', color: 'bg-cyan-400', text: 'text-cyan-300' },
  { key: 'skillDmg', label: 'Compétences', color: 'bg-purple-500', text: 'text-purple-300' },
] as const;

function fromSingleCombat(
  b: CombatResult['p1'],
  duration: number
): BatchFighterAverage {
  const doubleDmg = b.doubleNormalDmg + b.doubleCritDmg;
  const primaryNormalDmg = Math.max(0, b.normalDmg - b.doubleNormalDmg);
  const primaryCritDmg = Math.max(0, b.critDmg - b.doubleCritDmg);
  const totalDmg = primaryNormalDmg + primaryCritDmg + doubleDmg + b.skillDmg;
  return {
    primaryNormalDmg,
    primaryCritDmg,
    doubleDmg,
    skillDmg: b.skillDmg,
    totalDmg,
    dps: totalDmg / Math.max(1e-6, duration),
    lifestealHeal: b.healingFromLifesteal,
    regenHeal: b.healingFromRegen,
    hitsLanded: b.hitsLanded,
    hitsBlocked: b.hitsBlocked,
    crits: b.crits,
    doubleProcs: b.doubleProcs,
    skillCasts: b.skillCasts,
    skillHitsBlocked: b.skillHitsBlocked,
  };
}

export function DpsBreakdownChart({
  p1,
  p2,
  batchResult,
  lastDuel,
}: DpsBreakdownChartProps) {
  const [source, setSource] = useState<'batch' | 'single'>('batch');

  const effectiveSource =
    source === 'batch' && batchResult
      ? 'batch'
      : lastDuel
      ? 'single'
      : batchResult
      ? 'batch'
      : null;

  const d1 =
    effectiveSource === 'batch' && batchResult
      ? batchResult.p1Avg
      : effectiveSource === 'single' && lastDuel
      ? fromSingleCombat(lastDuel.p1, lastDuel.duration)
      : null;

  const d2 =
    effectiveSource === 'batch' && batchResult
      ? batchResult.p2Avg
      : effectiveSource === 'single' && lastDuel
      ? fromSingleCombat(lastDuel.p2, lastDuel.duration)
      : null;

  const ciLow = batchResult ? Math.max(0, batchResult.winRate1 - batchResult.ci95) : 0;
  const ciHigh = batchResult ? Math.min(100, batchResult.winRate1 + batchResult.ci95) : 0;

  return (
    <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-purple-400" />
          <h3 className="text-xs font-black uppercase tracking-widest text-white">
            Taux de victoire & Répartition des dégâts
          </h3>
        </div>
        <div className="flex bg-slate-950 rounded-lg p-0.5 border border-slate-800">
          <button
            type="button"
            disabled={!batchResult}
            onClick={() => setSource('batch')}
            className={`px-2 py-1 text-[10px] font-bold rounded-md transition cursor-pointer disabled:opacity-40 ${
              effectiveSource === 'batch' ? 'bg-slate-700 text-white' : 'text-slate-500'
            }`}
          >
            Moyenne
          </button>
          <button
            type="button"
            disabled={!lastDuel}
            onClick={() => setSource('single')}
            className={`px-2 py-1 text-[10px] font-bold rounded-md transition cursor-pointer disabled:opacity-40 ${
              effectiveSource === 'single' ? 'bg-slate-700 text-white' : 'text-slate-500'
            }`}
          >
            Dernier duel
          </button>
        </div>
      </div>

      {/* Winrate + 95% CI bar */}
      {batchResult && (
        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 space-y-2">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <div>
              <span className="text-lg font-black font-mono text-blue-400">
                {batchResult.winRate1.toFixed(1)}%
              </span>
              <span
                title="Intervalle de confiance à 95% : plus vous simulez de combats, plus cette marge d'erreur est petite"
                className="text-[10px] font-mono text-slate-400 ml-1.5"
              >
                marge ±{batchResult.ci95.toFixed(1)}%
              </span>
            </div>
            <div className="text-[10px] font-mono text-slate-400">
              {batchResult.simulations.toLocaleString('fr-FR')} combats •{' '}
              <strong className="text-white">{batchResult.avgDuration.toFixed(1)}s</strong>{' '}
              <span className="text-slate-500">
                ({batchResult.minDuration.toFixed(1)}–{batchResult.maxDuration.toFixed(1)}s)
              </span>{' '}
              • <span className="text-emerald-400">{batchResult.elapsedMs.toFixed(0)}ms</span>
            </div>
            <div className="text-lg font-black font-mono text-red-400">
              {batchResult.winRate2.toFixed(1)}%
            </div>
          </div>

          <div className="relative h-4 bg-slate-900 rounded-full overflow-hidden border border-slate-700 flex">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-blue-400 transition-[width] duration-300"
              style={{ width: `${batchResult.winRate1}%` }}
            />
            {batchResult.drawRate > 0 && (
              <div
                className="h-full bg-amber-400/70"
                style={{ width: `${batchResult.drawRate}%` }}
              />
            )}
            <div
              className="h-full bg-gradient-to-l from-red-600 to-red-400 transition-[width] duration-300 flex-1"
            />
            {/* 95% confidence interval overlay band */}
            <div
              title={`Fourchette probable (intervalle de confiance à 95%) : [${ciLow.toFixed(1)}% ; ${ciHigh.toFixed(1)}%]`}
              style={{ left: `${ciLow}%`, width: `${Math.max(0.5, ciHigh - ciLow)}%` }}
              className="absolute top-0 bottom-0 border-x-2 border-white/90 bg-white/15 pointer-events-none"
            />
          </div>

          <div className="flex justify-between text-[10px] font-bold text-slate-500">
            <span>
              {p1.name} ({batchResult.wins1}V)
            </span>
            {batchResult.draws > 0 && (
              <span className="text-amber-300">{batchResult.draws} égalité(s)</span>
            )}
            <span>
              {p2.name} ({batchResult.wins2}V)
            </span>
          </div>
        </div>
      )}

      {/* Damage breakdown stacked bars */}
      {!d1 || !d2 ? (
        <div className="h-36 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">
          Lancez une simulation (Batch ou Duel visuel) pour analyser la répartition des dégâts.
        </div>
      ) : (
        <div className="space-y-3">
          {/* Legend */}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold">
            {CATEGORIES.map((c) => (
              <span key={c.key} className={`flex items-center gap-1.5 ${c.text}`}>
                <span className={`w-2.5 h-2.5 rounded-sm ${c.color}`} />
                {c.label}
              </span>
            ))}
          </div>

          {[
            { label: p1.name, data: d1, accent: 'text-blue-400' },
            { label: p2.name, data: d2, accent: 'text-red-400' },
          ].map((row) => {
            const total = Math.max(1e-6, row.data.totalDmg);
            return (
              <div key={row.label} className="space-y-1">
                <div className="flex items-baseline justify-between text-[11px]">
                  <span className={`font-black uppercase ${row.accent}`}>{row.label}</span>
                  <span className="font-mono text-slate-300">
                    Total <strong className="text-white">{formatNumber(row.data.totalDmg)}</strong>{' '}
                    <span className="text-slate-500">({formatNumber(row.data.dps)} DPS)</span>
                  </span>
                </div>
                <div className="h-5 bg-slate-950 rounded-lg overflow-hidden border border-slate-800 flex">
                  {CATEGORIES.map((c) => {
                    const val = row.data[c.key];
                    const pct = (val / total) * 100;
                    if (pct <= 0.1) return null;
                    return (
                      <div
                        key={c.key}
                        style={{ width: `${pct}%` }}
                        title={`${c.label} : ${formatNumber(val)} (${pct.toFixed(1)}%)`}
                        className={`h-full ${c.color} flex items-center justify-center text-[9px] font-black text-slate-950 overflow-hidden`}
                      >
                        {pct >= 12 ? `${pct.toFixed(0)}%` : ''}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[9px] font-mono text-slate-400">
                  <span>Touchés : {row.data.hitsLanded.toFixed(1)}</span>
                  <span>Bloqués : {row.data.hitsBlocked.toFixed(1)}</span>
                  <span>Crits : {row.data.crits.toFixed(1)}</span>
                  <span>Doubles : {row.data.doubleProcs.toFixed(1)}</span>
                  <span className="text-emerald-400">
                    Vol de vie : +{formatNumber(row.data.lifestealHeal)}
                  </span>
                  <span className="text-emerald-300">
                    Regen : +{formatNumber(row.data.regenHeal)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
