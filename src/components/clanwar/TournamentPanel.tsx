import { useEffect, useRef, useState } from 'react';
import { Download, Play, Plus, Square, Trash2, Users } from 'lucide-react';
import { FAIRY_PRESETS } from '../../data/fairies';
import {
  aggregateTournamentResults,
  buildRoundRobinPairs,
  createClanWarPlayerInput,
  exportTournamentCsv,
  formatNumber,
  parseClanWarRoster,
  type CombatStyle,
  type GlobalCombatSettings,
  type PlayerInput,
  type TournamentEntry,
  type TournamentPairResult,
  type TournamentStanding,
} from '../../engine';
import type { FighterPreset } from '../../utils/presets';
import type { WorkerJobRequest, WorkerJobResponse } from '../../workers/sim.worker';
import { getSimWorkerPool } from '../../workers/workerPool';

const TOURNAMENT_STORAGE_KEY = 'forge_master_v5_tournament';

function loadTournamentEntries(presets: readonly FighterPreset[]): TournamentEntry[] {
  try {
    const raw = localStorage.getItem(TOURNAMENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, 50) as TournamentEntry[];
      }
    }
  } catch {
    // Ignore storage errors
  }
  return presets.slice(0, 4).map((pr, idx) => ({
    id: `t-${idx}-${pr.id}`,
    name: pr.name,
    player: { ...pr.player, skills: pr.player.skills.map((s) => ({ ...s })) },
  }));
}

export interface TournamentPanelProps {
  p1: PlayerInput;
  p2: PlayerInput;
  presets: readonly FighterPreset[];
  settings: GlobalCombatSettings;
  concurrency: number;
  defaultStyle: CombatStyle;
  rollQualityPct: number;
  entriesCountChanged?: (count: number) => void;
}

export function TournamentPanel({
  p1,
  p2,
  presets,
  settings,
  concurrency,
  defaultStyle,
  rollQualityPct,
  entriesCountChanged,
}: TournamentPanelProps) {
  const abortRef = useRef<AbortController | null>(null);
  const [entries, setEntries] = useState<TournamentEntry[]>(() =>
    loadTournamentEntries(presets)
  );
  const [simsPerPair, setSimsPerPair] = useState(300);
  const [quickText, setQuickText] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [results, setResults] = useState<{
    standings: TournamentStanding[];
    matrix: number[][];
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(TOURNAMENT_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore storage errors
    }
    entriesCountChanged?.(entries.length);
  }, [entries, entriesCountChanged]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const addFromPlayer = (player: PlayerInput, label: string) => {
    if (entries.length >= 50) return;
    setEntries((prev) => [
      ...prev,
      {
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: player.name || label,
        player: { ...player, skills: player.skills.map((s) => ({ ...s })) },
      },
    ]);
  };

  const importQuick = () => {
    const members = parseClanWarRoster(quickText, 'Joueur', defaultStyle);
    if (members.length === 0) return;
    setEntries((prev) => {
      const space = Math.max(0, 50 - prev.length);
      const added: TournamentEntry[] = members.slice(0, space).map((m) => ({
        id: m.id,
        name: m.name,
        player: createClanWarPlayerInput(m, rollQualityPct / 100, p1),
      }));
      return [...prev, ...added];
    });
    setQuickText('');
  };

  const runTournament = async () => {
    if (running) {
      abortRef.current?.abort();
      setRunning(false);
      return;
    }
    if (entries.length < 2) return;

    const pool = getSimWorkerPool();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setErrorMsg(null);
    setResults(null);

    const pairs = buildRoundRobinPairs(entries.length);
    setProgress({ completed: 0, total: pairs.length });

    const jobs: WorkerJobRequest[] = [];
    const chunkSize = Math.max(1, Math.ceil(pairs.length / Math.max(concurrency * 2, 1)));
    const playerInputs = entries.map((e) => e.player);

    for (let s = 0; s < pairs.length; s += chunkSize) {
      jobs.push({
        type: 'tournament_chunk',
        players: playerInputs,
        pairs: pairs.slice(s, s + chunkSize),
        settings,
        sims: simsPerPair,
        seed: (Date.now() + s * 43) >>> 0,
      });
    }

    try {
      const responses = await pool.runJobs<
        Extract<WorkerJobResponse, { type: 'tournament_chunk' }>
      >(
        jobs,
        (done, total) => {
          setProgress({
            completed: Math.min(pairs.length, Math.round((done / total) * pairs.length)),
            total: pairs.length,
          });
        },
        controller.signal
      );

      const pairResults: TournamentPairResult[] = [];
      for (const resp of responses) pairResults.push(...resp.results);

      setResults(aggregateTournamentResults(entries, pairResults));
      setProgress({ completed: pairs.length, total: pairs.length });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setErrorMsg(
          err instanceof Error
            ? `Erreur tournoi : ${err.message}`
            : `Erreur tournoi : ${String(err)}`
        );
      }
    } finally {
      setRunning(false);
    }
  };

  const handleExportCsv = () => {
    if (!results) return;
    const csv = exportTournamentCsv(entries, results.matrix);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tournoi_forge_master_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => addFromPlayer(p1, 'Joueur 1')}
            className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Ajouter J1
          </button>
          <button
            type="button"
            onClick={() => addFromPlayer(p2, 'Joueur 2')}
            className="px-3 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/30 text-[10px] font-black uppercase flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Ajouter J2
          </button>
          <select
            value={simsPerPair}
            onChange={(e) => setSimsPerPair(Number(e.target.value))}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
          >
            <option value={100}>100 sims/match</option>
            <option value={300}>300 sims/match</option>
            <option value={500}>500 sims/match</option>
            <option value={1000}>1 000 sims/match</option>
          </select>
          <button
            type="button"
            onClick={runTournament}
            disabled={entries.length < 2}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-40 ml-auto ${
              running
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-amber-600 hover:bg-amber-500 text-white'
            }`}
          >
            {running ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {running
              ? `Arrêter (${progress.completed}/${progress.total})`
              : `Lancer Round-Robin (${(entries.length * (entries.length - 1)) / 2} matchs)`}
          </button>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            placeholder="Import rapide (ex: Alex 500T CAC)"
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white outline-none"
          />
          <button
            type="button"
            onClick={importQuick}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Ajouter
          </button>
        </div>

        {errorMsg && (
          <div className="text-xs text-rose-200 bg-rose-500/15 border border-rose-500/35 rounded-xl px-3 py-2">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto custom-scroll">
          {entries.map((e, idx) => (
            <div
              key={e.id}
              className="bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-white truncate flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-slate-500">#{idx + 1}</span>
                  <span className="truncate">{e.name}</span>
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  {e.player.rangeType.toUpperCase()} • ATK {formatNumber(e.player.baseDmg)} •{' '}
                  {FAIRY_PRESETS[e.player.fairyId ?? 'none']?.name ?? 'Aucune'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEntries((prev) => prev.filter((x) => x.id !== e.id))}
                aria-label={`Supprimer ${e.name}`}
                className="p-1 text-rose-400 hover:text-rose-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {results && (
        <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-widest text-amber-400 flex items-center gap-2">
              <Users className="w-4 h-4" /> Classement & Matrice de Matchups
            </h3>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-black uppercase text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Exporter CSV
            </button>
          </div>

          <div className="space-y-1.5">
            {results.standings.map((s) => (
              <div
                key={s.id}
                className="bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`font-black font-mono text-sm ${
                      s.rank === 1
                        ? 'text-yellow-400'
                        : s.rank === 2
                        ? 'text-slate-300'
                        : s.rank === 3
                        ? 'text-amber-600'
                        : 'text-slate-500'
                    }`}
                  >
                    #{s.rank}
                  </span>
                  <strong className="text-white">{s.name}</strong>
                  <span className="text-[10px] font-mono text-slate-400">
                    {s.rangeType.toUpperCase()}
                  </span>
                </div>
                <div className="font-mono flex items-center gap-4">
                  <span className="text-slate-400 text-[11px]">
                    {s.wins}V / {s.losses}D{s.draws > 0 ? ` / ${s.draws}N` : ''}
                  </span>
                  <strong className="text-emerald-400">{s.avgWinRate.toFixed(1)}%</strong>
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="text-[10px] font-mono border-collapse">
              <thead>
                <tr className="bg-slate-950 text-slate-400">
                  <th className="p-2 text-left sticky left-0 bg-slate-950">J \ Adv</th>
                  {entries.map((e, idx) => (
                    <th key={e.id} className="p-2 text-center whitespace-nowrap" title={e.name}>
                      #{idx + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={e.id} className="border-t border-slate-800/70">
                    <td className="p-2 font-sans font-bold text-white whitespace-nowrap sticky left-0 bg-slate-900">
                      #{i + 1} {e.name.slice(0, 12)}
                    </td>
                    {results.matrix[i].map((val, j) => (
                      <td
                        key={j}
                        className={`p-1.5 text-center ${
                          i === j
                            ? 'bg-slate-950 text-slate-600'
                            : val >= 65
                            ? 'bg-emerald-500/25 text-emerald-200'
                            : val >= 45
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-rose-500/25 text-rose-200'
                        }`}
                      >
                        {i === j ? '—' : `${val.toFixed(0)}%`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
