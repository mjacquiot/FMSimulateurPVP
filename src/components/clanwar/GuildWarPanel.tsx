import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Play, Square, X } from 'lucide-react';
import { GUILD_WAR_CONFIG, PVP_CONFIG } from '../../data/generated';
import {
  computeGuildWarResetThreshold,
  createClanWarPlayerInput,
  formatClanWarDiscord,
  formatNumber,
  parseClanWarRoster,
  type ClanWarMember,
  type ClanWarPlan,
  type CombatStyle,
  type GlobalCombatSettings,
  type PlayerInput,
} from '../../engine';
import type { WorkerJobRequest, WorkerJobResponse } from '../../workers/sim.worker';
import { getSimWorkerPool } from '../../workers/workerPool';

const ROSTERS_STORAGE_KEY = 'forge_master_v5_gdc_rosters';

const SAMPLE_ALLIES = `Alpha 450T CAC
Bravo 420T DIST
Charlie 380T DIST
Delta 360T CAC
Echo 340T DIST
Foxtrot 320T CAC
Golf 300T DIST
Hotel 280T DIST
India 260T CAC
Juliet 240T DIST
Kilo 220T DIST
Lima 200T CAC`;

const SAMPLE_ENEMIES = `Viper 430T DIST
Titan 410T CAC
Nova 390T DIST
Apex 370T CAC
Raptor 350T DIST
Phantom 330T DIST
Blaze 310T CAC
Frost 290T DIST
Storm 270T CAC
EchoE 250T DIST
Pulse 230T DIST
Shade 210T CAC`;

function loadRosters(): { alliesText: string; enemiesText: string } {
  try {
    const raw = localStorage.getItem(ROSTERS_STORAGE_KEY);
    if (!raw) return { alliesText: SAMPLE_ALLIES, enemiesText: SAMPLE_ENEMIES };
    const parsed = JSON.parse(raw) as { alliesText?: string; enemiesText?: string };
    return {
      alliesText: typeof parsed.alliesText === 'string' ? parsed.alliesText : SAMPLE_ALLIES,
      enemiesText: typeof parsed.enemiesText === 'string' ? parsed.enemiesText : SAMPLE_ENEMIES,
    };
  } catch {
    return { alliesText: SAMPLE_ALLIES, enemiesText: SAMPLE_ENEMIES };
  }
}

export interface GuildWarPanelProps {
  p1: PlayerInput;
  settings: GlobalCombatSettings;
  concurrency: number;
  defaultStyle: CombatStyle;
  setDefaultStyle: (s: CombatStyle) => void;
  rollQualityPct: number;
  setRollQualityPct: (v: number) => void;
}

export function GuildWarPanel({
  p1,
  settings,
  concurrency,
  defaultStyle,
  setDefaultStyle,
  rollQualityPct,
  setRollQualityPct,
}: GuildWarPanelProps) {
  const abortRef = useRef<AbortController | null>(null);
  const initialRosters = useMemo(() => loadRosters(), []);

  const [alliesText, setAlliesText] = useState(initialRosters.alliesText);
  const [enemiesText, setEnemiesText] = useState(initialRosters.enemiesText);
  const [simsPerPair, setSimsPerPair] = useState(100);
  const [alliesOverride, setAlliesOverride] = useState<ClanWarMember[] | null>(null);
  const [enemiesOverride, setEnemiesOverride] = useState<ClanWarMember[] | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ pct: 0, label: '' });
  const [result, setResult] = useState<{
    brawlWinRate: number;
    brawlPoints: number;
    enemyBrawlPoints: number;
    plan: ClanWarPlan;
  } | null>(null);
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [manualDiscordText, setManualDiscordText] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ROSTERS_STORAGE_KEY, JSON.stringify({ alliesText, enemiesText }));
    } catch {
      // Ignore storage errors
    }
  }, [alliesText, enemiesText]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const parsedAllies = useMemo(
    () => alliesOverride ?? parseClanWarRoster(alliesText, 'Allié', defaultStyle),
    [alliesOverride, alliesText, defaultStyle]
  );
  const parsedEnemies = useMemo(
    () => enemiesOverride ?? parseClanWarRoster(enemiesText, 'Ennemi', defaultStyle),
    [enemiesOverride, enemiesText, defaultStyle]
  );
  const resetThreshold = computeGuildWarResetThreshold(parsedEnemies.length);

  const toggleMemberStyle = (side: 'ally' | 'enemy', idx: number) => {
    if (side === 'ally') {
      setAlliesOverride(
        parsedAllies.map((m, i) =>
          i === idx
            ? {
                ...m,
                rangeType: (m.rangeType === 'cac' ? 'dist' : 'cac') as CombatStyle,
                fairyId: m.rangeType === 'cac' ? 'tira' : 'lora',
              }
            : m
        )
      );
    } else {
      setEnemiesOverride(
        parsedEnemies.map((m, i) =>
          i === idx
            ? {
                ...m,
                rangeType: (m.rangeType === 'cac' ? 'dist' : 'cac') as CombatStyle,
                fairyId: m.rangeType === 'cac' ? 'tira' : 'lora',
              }
            : m
        )
      );
    }
  };

  const runGuildWar = async () => {
    if (running) {
      abortRef.current?.abort();
      setRunning(false);
      return;
    }
    if (parsedAllies.length === 0 || parsedEnemies.length === 0) return;

    const pool = getSimWorkerPool();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setResult(null);
    setProgress({ pct: 2, label: 'Préparation des équipes (CAC & DIST)...' });

    const gwSettings: GlobalCombatSettings = {
      ...settings,
      mode: 'guild_war',
      matchTimerSeconds: PVP_CONFIG.guildWarTimerSeconds,
      hpMult: PVP_CONFIG.defaultHpMultiplier,
    };

    const q = rollQualityPct / 100;
    const allyInputs = parsedAllies.map((m) => createClanWarPlayerInput(m, q, p1));
    const enemyInputs = parsedEnemies.map((m) => createClanWarPlayerInput(m, q, p1));

    try {
      // 1. Baston Générale (500 runs distributed on Worker pool for tighter CI95)
      setProgress({ pct: 8, label: 'Simulation de la Baston Générale (500 matchs, hpMult = 1)...' });
      const brawlRunsTotal = 500;
      const runsPerWorker = Math.max(1, Math.ceil(brawlRunsTotal / concurrency));
      const brawlJobs: WorkerJobRequest[] = [];
      let assigned = 0;
      let chunkIdx = 0;
      while (assigned < brawlRunsTotal) {
        const runs = Math.min(runsPerWorker, brawlRunsTotal - assigned);
        brawlJobs.push({
          type: 'clan_war_brawl_chunk',
          allies: allyInputs,
          enemies: enemyInputs,
          settings: gwSettings,
          runs,
          seed: (Date.now() + chunkIdx * 9973) >>> 0,
        });
        assigned += runs;
        chunkIdx++;
      }

      const brawlRes = await pool.runJobs<
        Extract<WorkerJobResponse, { type: 'clan_war_brawl_chunk' }>
      >(brawlJobs, undefined, controller.signal);
      let allyBrawlWins = 0;
      for (const r of brawlRes) allyBrawlWins += r.allyWins;
      const brawlWinRate = (allyBrawlWins / brawlRunsTotal) * 100;
      const brawlPoints = brawlWinRate >= 50 ? GUILD_WAR_CONFIG.brawlWinPoints : 0;
      const enemyBrawlPoints = GUILD_WAR_CONFIG.brawlWinPoints - brawlPoints;

      // 2. Pairwise matrix (A x E, 120s, PV x5)
      const pairs: Array<{ allyIdx: number; enemyIdx: number }> = [];
      for (let i = 0; i < allyInputs.length; i++) {
        for (let j = 0; j < enemyInputs.length; j++) {
          pairs.push({ allyIdx: i, enemyIdx: j });
        }
      }

      const matrixJobs: WorkerJobRequest[] = [];
      const chunkSize = Math.max(1, Math.ceil(pairs.length / Math.max(concurrency * 2, 1)));
      for (let s = 0; s < pairs.length; s += chunkSize) {
        matrixJobs.push({
          type: 'clan_war_matrix_chunk',
          allies: allyInputs,
          enemies: enemyInputs,
          pairs: pairs.slice(s, s + chunkSize),
          settings: gwSettings,
          sims: simsPerPair,
          seed: (Date.now() + s * 31) >>> 0,
        });
      }

      const matrixRes = await pool.runJobs<
        Extract<WorkerJobResponse, { type: 'clan_war_matrix_chunk' }>
      >(
        matrixJobs,
        (done, total) => {
          setProgress({
            pct: 15 + Math.round((done / total) * 70),
            label: `Matrice ${allyInputs.length}×${enemyInputs.length} (chunk ${done}/${total})...`,
          });
        },
        controller.signal
      );

      const winRates: number[][] = Array.from({ length: allyInputs.length }, () =>
        Array(enemyInputs.length).fill(0)
      );
      for (const chunk of matrixRes) {
        for (const r of chunk.results) {
          winRates[r.allyIdx][r.enemyIdx] = r.winRate;
        }
      }

      // 3. Optimize tactical attack cycles inside Web Worker (zero UI freeze!)
      setProgress({ pct: 90, label: 'Optimisation tactique des cycles (Web Worker)...' });
      const [optResp] = await pool.runJobs<
        Extract<WorkerJobResponse, { type: 'clan_war_optimize' }>
      >(
        [
          {
            type: 'clan_war_optimize',
            allies: parsedAllies,
            enemies: parsedEnemies,
            winRates,
            scenarios: 1500,
            seed: Date.now() >>> 0,
          },
        ],
        undefined,
        controller.signal
      );

      setResult({
        brawlWinRate,
        brawlPoints,
        enemyBrawlPoints,
        plan: optResp.plan,
      });
      setProgress({ pct: 100, label: 'Terminé !' });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setProgress({
          pct: 0,
          label: `Erreur : ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    } finally {
      setRunning(false);
    }
  };

  const handleCopyDiscord = async () => {
    if (!result) return;
    const text = formatClanWarDiscord(
      result.plan,
      result.brawlWinRate,
      result.brawlPoints,
      result.enemyBrawlPoints + result.plan.enemyEstimatedIndivPoints
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDiscord(true);
      window.setTimeout(() => setCopiedDiscord(false), 2000);
    } catch {
      // Clipboard blocked/unavailable => open manual copy fallback modal
      setManualDiscordText(text);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase tracking-widest text-blue-400">
              Alliés ({parsedAllies.length}/50) — format: Nom Puissance [CAC/DIST]
            </label>
            <textarea
              rows={7}
              value={alliesText}
              onChange={(e) => {
                setAlliesText(e.target.value);
                setAlliesOverride(null);
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs font-mono text-white outline-none focus:border-blue-500 custom-scroll"
            />
            <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto custom-scroll">
              {parsedAllies.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMemberStyle('ally', idx)}
                  title="Cliquer pour basculer CAC ↔ DIST"
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                    m.rangeType === 'cac'
                      ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                      : 'bg-red-500/15 text-red-300 border-red-500/30'
                  }`}
                >
                  {m.name} [{m.rangeType.toUpperCase()}]
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase tracking-widest text-red-400">
              Ennemis ({parsedEnemies.length}/50) — Seuil reset : {resetThreshold}
            </label>
            <textarea
              rows={7}
              value={enemiesText}
              onChange={(e) => {
                setEnemiesText(e.target.value);
                setEnemiesOverride(null);
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs font-mono text-white outline-none focus:border-red-500 custom-scroll"
            />
            <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto custom-scroll">
              {parsedEnemies.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMemberStyle('enemy', idx)}
                  title="Cliquer pour basculer CAC ↔ DIST"
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                    m.rangeType === 'cac'
                      ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                      : 'bg-red-500/15 text-red-300 border-red-500/30'
                  }`}
                >
                  {m.name} [{m.rangeType.toUpperCase()}]
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-800">
          <label className="flex flex-col gap-1">
            <span className="text-[9px] font-black uppercase text-slate-400">Style défaut</span>
            <select
              value={defaultStyle}
              onChange={(e) => {
                setDefaultStyle(e.target.value as CombatStyle);
                setAlliesOverride(null);
                setEnemiesOverride(null);
              }}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white"
            >
              <option value="dist">DIST</option>
              <option value="cac">CAC</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[9px] font-black uppercase text-slate-400">Qualité jets %</span>
            <input
              type="number"
              min={20}
              max={100}
              value={rollQualityPct}
              onChange={(e) => setRollQualityPct(Number.parseFloat(e.target.value) || 65)}
              className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[9px] font-black uppercase text-slate-400">Duels / paire</span>
            <select
              value={simsPerPair}
              onChange={(e) => setSimsPerPair(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
            >
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>
          </label>
          <button
            type="button"
            onClick={runGuildWar}
            className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition cursor-pointer ${
              running
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
            }`}
          >
            {running ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {running ? 'Annuler' : 'Simuler & Optimiser la GdC'}
          </button>
          <span className="text-[11px] font-mono text-slate-400 ml-auto">
            {progress.label}
          </span>
        </div>

        {running && (
          <div className="h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-cyan-500 transition-[width] duration-200"
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        )}
      </div>

      {result && (
        <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="grid grid-cols-3 gap-3 flex-1">
              <SummaryCard
                label="Baston Générale"
                value={`${result.brawlPoints} pts`}
                sub={`${result.brawlWinRate.toFixed(1)}% Win`}
                color={result.brawlPoints > 0 ? 'text-emerald-400' : 'text-rose-400'}
              />
              <SummaryCard
                label="Score Individuel"
                value={`${result.plan.totalIndivPoints} pts`}
                sub={`${result.plan.totalWins}V / ${result.plan.totalAttacksUsed} att. / ${result.plan.resetsCount} reset`}
                color="text-cyan-300"
              />
              <SummaryCard
                label="Total Alliés vs Ennemis"
                value={`${result.brawlPoints + result.plan.totalIndivPoints} pts`}
                sub={`Ennemi est. : ${result.enemyBrawlPoints + result.plan.enemyEstimatedIndivPoints} pts`}
                color="text-amber-300"
              />
            </div>
            <button
              type="button"
              onClick={handleCopyDiscord}
              className={`px-4 py-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition cursor-pointer shrink-0 ${
                copiedDiscord
                  ? 'bg-emerald-600 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
              }`}
            >
              {copiedDiscord ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedDiscord ? 'Copié !' : 'Copier Discord'}
            </button>
          </div>

          <div className="space-y-3 max-h-[460px] overflow-y-auto custom-scroll pr-1">
            {result.plan.cycles.map((c) => (
              <div
                key={c.cycleNum}
                className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-xs font-black uppercase text-white">
                    Cycle {c.cycleNum}
                  </span>
                  <span
                    className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${
                      c.reset
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {c.reset ? `Reset déclenché (${result.plan.resetThreshold})` : 'Phase finale'}
                  </span>
                </div>
                <div className="space-y-1 text-[11px] font-mono">
                  {c.matches.map((m, idx) => (
                    <div
                      key={`${c.cycleNum}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-0.5 border-b border-slate-900/80 last:border-0"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-slate-500">#{idx + 1}</span>
                        <strong className="text-white">{m.allyName}</strong>
                        <span className={m.allyClass === 'cac' ? 'text-blue-400' : 'text-red-400'}>
                          [{m.allyClass.toUpperCase()}]
                        </span>
                        <span className="text-slate-400">({formatNumber(m.allyPower)})</span>
                        <span className="text-cyan-400">→</span>
                        <span className="text-slate-200">{m.enemyName}</span>
                        <span className={m.enemyClass === 'cac' ? 'text-blue-400/70' : 'text-red-400/70'}>
                          [{m.enemyClass.toUpperCase()}]
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-400">+{m.points} pts</span>
                        <span
                          className={
                            m.winRate >= 0.9
                              ? 'text-emerald-400 font-bold'
                              : m.winRate >= 0.8
                              ? 'text-amber-300 font-bold'
                              : 'text-rose-400 font-bold'
                          }
                        >
                          {(m.winRate * 100).toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manual copy fallback modal if clipboard API is denied */}
      {manualDiscordText !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => setManualDiscordText(null)}
        >
          <div
            className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-3xl p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase text-white">
                Copie manuelle du planning Discord
              </h3>
              <button
                type="button"
                onClick={() => setManualDiscordText(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-amber-300">
              L’accès automatique au presse-papiers a été refusé par le navigateur. Sélectionnez le texte ci-dessous (`Ctrl+A` puis `Ctrl+C`).
            </p>
            <textarea
              readOnly
              rows={12}
              value={manualDiscordText}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs font-mono text-slate-200 custom-scroll"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3">
      <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`text-lg font-black font-mono ${color}`}>{value}</div>
      <div className="text-[10px] text-slate-500">{sub}</div>
    </div>
  );
}
