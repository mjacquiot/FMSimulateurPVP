import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Crown,
  Database,
  Download,
  Hammer,
  Play,
  SlidersHorizontal,
  Swords,
  Trophy,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { ArenaViewer } from './components/ArenaViewer';
import { DpsBreakdownChart } from './components/DpsBreakdownChart';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSettingsPanel } from './components/GlobalSettingsPanel';
import { HpTimelineChart } from './components/HpTimelineChart';
import { PlayerConfigCard } from './components/PlayerConfigCard';
import { PresetManagerModal } from './components/PresetManagerModal';
import { DATA_VERSION, PVP_CONFIG } from './data/generated';
import {
  computeTheoretics,
  resolveFighter,
  simulateBatch,
  simulateSingleCombat,
  type BatchResult,
  type CombatMode,
  type CombatResult,
  type GlobalCombatSettings,
  type PlayerInput,
} from './engine';
import {
  hasV4LocalStorage,
  importV4Config,
  isV4Config,
  isV5Config,
  loadV4LocalStorage,
} from './utils/importV4';
import {
  buildV5ExportPayload,
  BUILT_IN_PRESETS,
  clonePlayer,
  loadAppState,
  loadUserPresets,
  sanitizeGlobalSettings,
  sanitizePlayerInput,
  sanitizeSimCount,
  saveAppState,
  saveUserPresets,
  type FighterPreset,
  type PersistedAppStateV5,
} from './utils/presets';

const OptimizerTab = lazy(() =>
  import('./components/OptimizerTab').then((m) => ({ default: m.OptimizerTab }))
);
const ClanWarTab = lazy(() =>
  import('./components/ClanWarTab').then((m) => ({ default: m.ClanWarTab }))
);
const BuildBuilderTab = lazy(() =>
  import('./components/BuildBuilderTab').then((m) => ({ default: m.BuildBuilderTab }))
);
const DatabaseExplorerTab = lazy(() =>
  import('./components/DatabaseExplorerTab').then((m) => ({ default: m.DatabaseExplorerTab }))
);

function TabLoader() {
  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-10 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
      Chargement du module...
    </div>
  );
}

const STORAGE_KEY_SIMPLE_MODE = 'forge_master_v5_simple_mode';

function loadSimpleMode(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SIMPLE_MODE);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

type AppTab = 'duel' | 'optimizer' | 'clan_war' | 'builder' | 'database';

interface ToastState {
  kind: 'success' | 'warning' | 'error';
  title: string;
  details?: string[];
}

const SIM_COUNTS = [500, 1000, 5000, 10_000] as const;

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('duel');
  const [simpleMode, setSimpleMode] = useState<boolean>(() => loadSimpleMode());
  const [autoStartDeepTrigger, setAutoStartDeepTrigger] = useState<number>(0);
  const [state, setState] = useState<PersistedAppStateV5>(() => loadAppState());
  const [userPresets, setUserPresets] = useState<FighterPreset[]>(() => loadUserPresets());
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [showV4Banner, setShowV4Banner] = useState<boolean>(() => hasV4LocalStorage());
  const [toast, setToast] = useState<ToastState | null>(null);

  const [lastSeed, setLastSeed] = useState<number>(42);
  const [visualResult, setVisualResult] = useState<CombatResult | null>(null);
  const [playTime, setPlayTime] = useState<number>(0);
  const [batchResult, setBatchResult] = useState<BatchResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((next: ToastState, durationMs = 5000) => {
    setToast(next);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Persist app state & presets
  useEffect(() => {
    saveAppState(state);
  }, [state]);

  useEffect(() => {
    saveUserPresets(userPresets);
  }, [userPresets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SIMPLE_MODE, String(simpleMode));
    } catch {
      // Ignore storage errors
    }
  }, [simpleMode]);

  const openDeepFinder = () => {
    setActiveTab('optimizer');
    setAutoStartDeepTrigger((n) => n + 1);
  };

  const allPresets = useMemo(
    () => [...userPresets, ...BUILT_IN_PRESETS],
    [userPresets]
  );

  const p1Resolved = useMemo(
    () => resolveFighter(state.p1, state.settings),
    [state.p1, state.settings]
  );
  const p2Resolved = useMemo(
    () => resolveFighter(state.p2, state.settings),
    [state.p2, state.settings]
  );

  const p1Theo = useMemo(
    () => computeTheoretics(p1Resolved, p2Resolved.blockChance),
    [p1Resolved, p2Resolved.blockChance]
  );
  const p2Theo = useMemo(
    () => computeTheoretics(p2Resolved, p1Resolved.blockChance),
    [p2Resolved, p1Resolved.blockChance]
  );

  const updateSettings = (settings: GlobalCombatSettings) => {
    setState((prev) => ({ ...prev, settings }));
  };

  const switchMode = (mode: CombatMode) => {
    const timer =
      mode === 'guild_war'
        ? PVP_CONFIG.guildWarTimerSeconds
        : PVP_CONFIG.arenaTimerSeconds;
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        mode,
        matchTimerSeconds: timer,
      },
    }));
  };

  const updateP1 = (p1: PlayerInput) => setState((prev) => ({ ...prev, p1 }));
  const updateP2 = (p2: PlayerInput) => setState((prev) => ({ ...prev, p2 }));

  const copyP1ToP2 = () => {
    setState((prev) => ({
      ...prev,
      p2: { ...clonePlayer(prev.p1), name: `${prev.p1.name || 'Joueur 1'} (copie)` },
    }));
    showToast({ kind: 'success', title: 'Configuration Joueur 1 copiée vers Joueur 2.' }, 2500);
  };

  const swapPlayers = () => {
    setState((prev) => ({
      ...prev,
      p1: clonePlayer(prev.p2),
      p2: clonePlayer(prev.p1),
    }));
    showToast({ kind: 'success', title: 'Combattants J1 ↔ J2 inversés.' }, 2500);
  };

  const runVisualDuel = (seed?: number) => {
    const nextSeed = seed ?? Math.floor(Math.random() * 0xffffffff);
    setLastSeed(nextSeed);
    const res = simulateSingleCombat(p1Resolved, p2Resolved, state.settings, {
      seed: nextSeed,
      recordEvents: true,
    });
    setVisualResult(res);
    setPlayTime(0);
  };

  const runBatchSim = () => {
    const res = simulateBatch(
      p1Resolved,
      p2Resolved,
      state.settings,
      state.simCount,
      Date.now() >>> 0
    );
    setBatchResult(res);
  };

  const handleExport = () => {
    const payload = buildV5ExportPayload(state, userPresets);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forge_master_v5_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ kind: 'success', title: 'Configuration V5.0 exportée en JSON.' }, 3000);
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (isV5Config(parsed)) {
          setState((prev) => ({
            version: 5,
            settings: sanitizeGlobalSettings(parsed.settings ?? prev.settings),
            p1: sanitizePlayerInput(parsed.p1, 'cac'),
            p2: sanitizePlayerInput(parsed.p2, 'dist'),
            simCount:
              parsed.simCount !== undefined
                ? sanitizeSimCount(parsed.simCount)
                : prev.simCount,
          }));
          const maybePresets = (parsed as unknown as { userPresets?: unknown }).userPresets;
          if (Array.isArray(maybePresets)) {
            const importedPresets = maybePresets as FighterPreset[];
            setUserPresets((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              const additions = importedPresets.filter(
                (p) => p && typeof p.id === 'string' && !existingIds.has(p.id)
              );
              return [...additions, ...prev];
            });
          }
          showToast({ kind: 'success', title: `Config V5.0 importée (${file.name}).` });
        } else if (isV4Config(parsed)) {
          const migrated = importV4Config(parsed);
          setState((prev) => ({
            ...prev,
            settings: migrated.settings,
            p1: migrated.p1,
            p2: migrated.p2,
          }));
          showToast(
            {
              kind: migrated.warnings.length > 0 ? 'warning' : 'success',
              title: `Config V4.0 migrée vers V5.0 (${file.name})`,
              details: migrated.warnings.slice(0, 6),
            },
            8000
          );
        } else {
          showToast({
            kind: 'error',
            title: 'Format JSON non reconnu (attendu : V5.0 ou V4.0 legacy).',
          });
        }
      } catch {
        showToast({
          kind: 'error',
          title: 'Impossible de lire le fichier JSON.',
        });
      }
    };
    reader.readAsText(file);
  };

  const handleMigrateV4Local = () => {
    const raw = loadV4LocalStorage();
    if (!raw) {
      setShowV4Banner(false);
      showToast({ kind: 'error', title: 'Sauvegarde V4.0 introuvable ou invalide.' });
      return;
    }
    const migrated = importV4Config(raw);
    setState((prev) => ({
      ...prev,
      settings: migrated.settings,
      p1: migrated.p1,
      p2: migrated.p2,
    }));
    setShowV4Banner(false);
    showToast(
      {
        kind: 'warning',
        title: 'Sauvegarde locale V4.0 migrée vers V5.0',
        details: migrated.warnings.slice(0, 6),
      },
      9000
    );
  };

  const handleSavePreset = (source: 'p1' | 'p2', name: string) => {
    const player = clonePlayer(source === 'p1' ? state.p1 : state.p2);
    player.name = name;
    const preset: FighterPreset = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      tag: player.rangeType.toUpperCase(),
      player,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setUserPresets((prev) => [preset, ...prev]);
    showToast({ kind: 'success', title: `Preset « ${name} » enregistré.` }, 2500);
  };

  const handleLoadPreset = (target: 'p1' | 'p2', preset: FighterPreset) => {
    const cloned = clonePlayer(preset.player);
    setState((prev) => ({ ...prev, [target]: cloned }));
    setPresetModalOpen(false);
    showToast(
      {
        kind: 'success',
        title: `Preset « ${preset.name} » chargé sur ${target.toUpperCase()}.`,
      },
      2500
    );
  };

  const handleDuplicatePreset = (preset: FighterPreset) => {
    const copy: FighterPreset = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${preset.name} (copie)`,
      tag: preset.tag,
      player: clonePlayer(preset.player),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setUserPresets((prev) => [copy, ...prev]);
    showToast({ kind: 'success', title: `Preset dupliqué : « ${copy.name} ».` }, 2500);
  };

  const handleDeletePreset = (id: string) => {
    setUserPresets((prev) => prev.filter((p) => p.id !== id));
    showToast({ kind: 'success', title: 'Preset supprimé.' }, 2000);
  };

  const applyToPlayer = (target: 'p1' | 'p2', player: PlayerInput, label: string) => {
    setState((prev) => ({
      ...prev,
      [target]: clonePlayer(player),
    }));
    setActiveTab('duel');
    showToast(
      { kind: 'success', title: `« ${label} » appliqué sur ${target.toUpperCase()}.` },
      3000
    );
  };

  const applyGlobalTech = (moveSpeed: number, rangeBonus: number) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        moveSpeed,
        playerAttackRangeBonus: rangeBonus,
      },
    }));
    showToast(
      {
        kind: 'success',
        title: `Tech globales appliquées : vitesse ${moveSpeed.toFixed(2)} m/s, portée +${rangeBonus} m.`,
      },
      3000
    );
  };

  const tabs: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'duel', label: 'Duel & Arène', icon: <Swords className="w-4 h-4" /> },
    {
      id: 'optimizer',
      label: 'Meilleurs Builds (Deep)',
      icon: <Crown className="w-4 h-4" />,
    },
    {
      id: 'clan_war',
      label: 'Tournoi & GdC',
      icon: <Trophy className="w-4 h-4" />,
    },
    {
      id: 'builder',
      label: 'Build Builder',
      icon: <Hammer className="w-4 h-4" />,
    },
    { id: 'database', label: 'Base V2', icon: <Database className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen p-3 sm:p-5 md:p-7 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl sm:text-4xl font-black italic tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-red-400">
              FORGE MASTER
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              V5.6
            </span>
          </div>
          <p className="text-[11px] text-slate-400 font-semibold mt-1">
            Simulateur de duels PvP & recherche du meilleur build • Données du jeu{' '}
            <code className="text-slate-300">{DATA_VERSION}</code> • PV ×5 en combat
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Mode Switch */}
          <div className="flex bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            {(['arena', 'guild_war'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                  state.settings.mode === m
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {m === 'arena' ? 'Arène 60s' : 'GdC 120s'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPresetModalOpen(true)}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5 text-emerald-400" />
            Presets
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-blue-400" />
            Exporter
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-amber-400" />
            Importer (V5/V4)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </header>

      {/* Legacy V4 migration banner */}
      {showV4Banner && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong>Ancienne sauvegarde V4.0 détectée</strong> dans ce navigateur (
              <code className="text-amber-100">forge_master_v4</code>). Vous pouvez migrer vos
              combattants vers le format V5.0 en un clic.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleMigrateV4Local}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] uppercase transition cursor-pointer"
            >
              Migrer vers V5.0
            </button>
            <button
              type="button"
              onClick={() => setShowV4Banner(false)}
              className="p-1 rounded-lg text-amber-300/70 hover:text-amber-100 hover:bg-amber-500/20 transition cursor-pointer"
              title="Masquer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav className="flex gap-1.5 overflow-x-auto pb-1 custom-scroll">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 border transition whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-indigo-600/90 border-indigo-400/60 text-white shadow-lg shadow-indigo-950/50'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <ErrorBoundary key={activeTab} label={activeTab}>
        {activeTab === 'duel' && (
        <main className="space-y-5">
          {/* 1. Primary Action Bar */}
          <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl px-4 py-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={runBatchSim}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-950/50 transition cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                Simuler {state.simCount.toLocaleString('fr-FR')} combats
              </button>
              <button
                type="button"
                onClick={() => runVisualDuel()}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-indigo-950/60 transition cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Voir 1 duel animé
              </button>
              <button
                type="button"
                onClick={openDeepFinder}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:via-orange-400 hover:to-rose-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-orange-950/40 transition cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                Trouver les meilleurs builds (Deep)
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between xl:justify-end gap-3">
              {!simpleMode && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Combats :
                  </span>
                  <div className="flex bg-slate-950 rounded-xl p-0.5 border border-slate-800">
                    {SIM_COUNTS.map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setState((prev) => ({ ...prev, simCount: cnt }))}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-black transition cursor-pointer ${
                          state.simCount === cnt
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-500 hover:text-slate-200'
                        }`}
                      >
                        {cnt >= 1000 ? `${cnt / 1000}K` : cnt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex bg-slate-950 rounded-xl p-0.5 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setSimpleMode(true)}
                  className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                    simpleMode
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Mode Simple
                </button>
                <button
                  type="button"
                  onClick={() => setSimpleMode(false)}
                  className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition cursor-pointer ${
                    !simpleMode
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Expert
                </button>
              </div>
            </div>
          </div>

          {/* Immediate compact simulation result banner */}
          {batchResult && (
            <div className="bg-slate-900/90 border border-emerald-500/40 rounded-2xl px-4 py-3 flex flex-col md:flex-row md:items-center gap-3 shadow-lg shadow-emerald-950/20">
              <div className="flex items-center justify-between md:justify-start gap-3 shrink-0">
                <div>
                  <span className="text-base sm:text-lg font-black font-mono text-blue-400">
                    {batchResult.winRate1.toFixed(1)}%
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 ml-1.5">
                    {state.p1.name || 'J1'}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-500">vs</span>
                <div>
                  <span className="text-base sm:text-lg font-black font-mono text-red-400">
                    {batchResult.winRate2.toFixed(1)}%
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 ml-1.5">
                    {state.p2.name || 'J2'}
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-[140px] space-y-1">
                <div className="h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-700 flex">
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
                  <div className="h-full bg-gradient-to-l from-red-600 to-red-400 flex-1" />
                </div>
                <div className="text-[10px] font-mono text-slate-400 flex flex-wrap gap-x-2">
                  <span>{batchResult.simulations.toLocaleString('fr-FR')} combats</span>
                  <span
                    title="Intervalle de confiance à 95% : plus il y a de combats, plus cette marge est faible"
                  >
                    marge ±{batchResult.ci95.toFixed(1)}%
                  </span>
                  <span>
                    durée moy. <strong className="text-slate-200">{batchResult.avgDuration.toFixed(1)}s</strong>
                  </span>
                  {batchResult.draws > 0 && (
                    <span className="text-amber-300">{batchResult.draws} égalité(s)</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-black uppercase tracking-wider text-slate-200 transition cursor-pointer shrink-0"
              >
                Voir les détails ↓
              </button>
            </div>
          )}

          {/* 2. Player Config Cards right at the top */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <PlayerConfigCard
              side="p1"
              simpleMode={simpleMode}
              player={state.p1}
              resolved={p1Resolved}
              theoretics={p1Theo}
              opponentBlockPct={p2Resolved.blockChance * 100}
              presets={allPresets}
              onChange={updateP1}
              onSwapPlayers={swapPlayers}
              onOpenSavePreset={() => setPresetModalOpen(true)}
            />
            <PlayerConfigCard
              side="p2"
              simpleMode={simpleMode}
              player={state.p2}
              resolved={p2Resolved}
              theoretics={p2Theo}
              opponentBlockPct={p1Resolved.blockChance * 100}
              presets={allPresets}
              onChange={updateP2}
              onCopyOther={copyP1ToP2}
              onOpenSavePreset={() => setPresetModalOpen(true)}
            />
          </div>

          {/* 3. Results section (compact prompt before first sim) */}
          <div ref={resultsRef} className="scroll-mt-4">
          {!batchResult && !visualResult ? (
            <div className="bg-slate-900/55 border border-dashed border-slate-700 rounded-3xl p-6 text-center space-y-3">
              <div className="text-sm font-black text-slate-200">
                Prêt à comparer {state.p1.name || 'J1'} vs {state.p2.name || 'J2'}
              </div>
              <p className="text-xs text-slate-400 max-w-xl mx-auto">
                Réglez vos deux combattants ci-dessus (ou choisissez un preset comme{' '}
                <strong className="text-purple-300">Build Sort — Mythic</strong>), puis lancez une
                simulation ou cherchez directement le meilleur build actuel (Top 10).
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={runBatchSim}
                  className="px-4 py-2 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-500/40 text-xs font-black uppercase transition cursor-pointer"
                >
                  Simuler {state.simCount.toLocaleString('fr-FR')} combats
                </button>
                <button
                  type="button"
                  onClick={() => runVisualDuel()}
                  className="px-4 py-2 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40 text-xs font-black uppercase transition cursor-pointer"
                >
                  Voir 1 duel animé
                </button>
                <button
                  type="button"
                  onClick={openDeepFinder}
                  className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 text-xs font-black uppercase transition cursor-pointer"
                >
                  Trouver le meilleur build (Deep)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <DpsBreakdownChart
                  p1={p1Resolved}
                  p2={p2Resolved}
                  batchResult={batchResult}
                  lastDuel={visualResult}
                />
                {visualResult ? (
                  <HpTimelineChart
                    p1={p1Resolved}
                    p2={p2Resolved}
                    result={visualResult}
                    playTime={playTime}
                    onSeek={(t) => setPlayTime(t)}
                  />
                ) : (
                  <div className="bg-slate-900/55 border border-dashed border-slate-800 rounded-3xl p-6 flex flex-col items-center justify-center text-center gap-3">
                    <p className="text-xs text-slate-400">
                      Lancez un duel animé pour visualiser la courbe de PV seconde par seconde et
                      le combat dans l’arène.
                    </p>
                    <button
                      type="button"
                      onClick={() => runVisualDuel()}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Voir 1 duel animé
                    </button>
                  </div>
                )}
              </div>

              {visualResult && (
                <ArenaViewer
                  p1={p1Resolved}
                  p2={p2Resolved}
                  settings={state.settings}
                  result={visualResult}
                  playTime={playTime}
                  onPlayTimeChange={setPlayTime}
                  onNewDuel={() => runVisualDuel()}
                  onReplaySameSeed={() => runVisualDuel(lastSeed)}
                />
              )}
            </div>
          )}
          </div>

          {/* 4. Global settings at bottom (collapsed / subtle in Simple mode) */}
          <div className={simpleMode ? 'opacity-80 hover:opacity-100 transition' : ''}>
            <GlobalSettingsPanel
              settings={state.settings}
              onChange={updateSettings}
              onSwitchMode={switchMode}
            />
          </div>
        </main>
        )}

        <Suspense fallback={<TabLoader />}>
          {activeTab === 'optimizer' && (
            <OptimizerTab
              p1={state.p1}
              p2={state.p2}
              settings={state.settings}
              onApplyToP1={(pl, label) => applyToPlayer('p1', pl, label)}
              onApplyToP2={(pl, label) => applyToPlayer('p2', pl, label)}
              autoStartDeepTrigger={autoStartDeepTrigger}
            />
          )}

          {activeTab === 'clan_war' && (
            <ClanWarTab
              p1={state.p1}
              p2={state.p2}
              presets={allPresets}
              settings={state.settings}
            />
          )}

          {activeTab === 'builder' && (
            <BuildBuilderTab
              onApplyToP1={(pl, label) => applyToPlayer('p1', pl, label)}
              onApplyToP2={(pl, label) => applyToPlayer('p2', pl, label)}
              onApplyGlobalTech={applyGlobalTech}
            />
          )}

          {activeTab === 'database' && <DatabaseExplorerTab />}
        </Suspense>
      </ErrorBoundary>

      {/* Preset Manager Modal */}
      <PresetManagerModal
        open={presetModalOpen}
        onClose={() => setPresetModalOpen(false)}
        userPresets={userPresets}
        p1={state.p1}
        p2={state.p2}
        onLoadPreset={handleLoadPreset}
        onSavePreset={handleSavePreset}
        onDuplicatePreset={handleDuplicatePreset}
        onDeletePreset={handleDeletePreset}
      />

      {/* Non-blocking Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-2xl p-4 shadow-2xl border backdrop-blur-md space-y-1.5 ${
            toast.kind === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
              : toast.kind === 'warning'
              ? 'bg-amber-950/95 border-amber-500/40 text-amber-100'
              : 'bg-rose-950/95 border-rose-500/40 text-rose-100'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-black">
              {toast.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    toast.kind === 'warning' ? 'text-amber-400' : 'text-rose-400'
                  }`}
                />
              )}
              <span>{toast.title}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {toast.details && toast.details.length > 0 && (
            <ul className="text-[11px] space-y-0.5 pl-6 list-disc opacity-90">
              {toast.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
