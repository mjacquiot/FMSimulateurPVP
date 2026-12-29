import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Shuffle,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { SKILLS_DB } from '../data/generated';
import {
  computeKinematics,
  formatNumber,
  type CombatEvent,
  type CombatResult,
  type GlobalCombatSettings,
  type ResolvedFighter,
} from '../engine';

type LogFilter = 'all' | 'attacks' | 'skills' | 'blocks' | 'heals';

const SPEEDS = [0.5, 1, 2, 4] as const;

function upperBoundEvents(events: readonly CombatEvent[], targetTime: number): number {
  let lo = 0;
  let hi = events.length;
  const limit = targetTime + 1e-6;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid].t <= limit) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

interface ActiveStatus {
  id: string;
  name: string;
  isDot: boolean;
  expiresAt: number;
}

export interface ArenaViewerProps {
  p1: ResolvedFighter;
  p2: ResolvedFighter;
  settings: GlobalCombatSettings;
  result: CombatResult | null;
  playTime: number;
  onPlayTimeChange: (t: number) => void;
  onNewDuel: () => void;
  onReplaySameSeed: () => void;
}

export function ArenaViewer({
  p1,
  p2,
  settings,
  result,
  playTime,
  onPlayTimeChange,
  onNewDuel,
  onReplaySameSeed,
}: ArenaViewerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [logOpen, setLogOpen] = useState(true);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [showAllEvents, setShowAllEvents] = useState(false);

  const playTimeRef = useRef(playTime);
  playTimeRef.current = playTime;

  const duration = result?.duration ?? 0;

  // Auto-play when a new combat result arrives
  useEffect(() => {
    if (result) {
      setIsPlaying(result.duration > 0);
    } else {
      setIsPlaying(false);
    }
  }, [result]);

  useEffect(() => {
    if (!isPlaying || !result || result.duration <= 0) return;

    let rafId = 0;
    let lastTs: number | null = null;

    const tick = (ts: number) => {
      if (lastTs === null) {
        lastTs = ts;
      } else {
        const dt = ((ts - lastTs) / 1000) * speed;
        lastTs = ts;
        const next = Math.min(result.duration, playTimeRef.current + dt);
        onPlayTimeChange(next);
        if (next >= result.duration) {
          setIsPlaying(false);
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, result, speed, onPlayTimeChange]);

  const kinematics = useMemo(
    () =>
      computeKinematics(settings.arenaSize, settings.moveSpeed, p1.range, p2.range),
    [settings.arenaSize, settings.moveSpeed, p1.range, p2.range]
  );

  const positions = useMemo(
    () => kinematics.getPositionsAt(playTime),
    [kinematics, playTime]
  );

  // Keyboard shortcuts: Space = Play/Pause, ArrowLeft/Right = ±0.5s
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (!result || result.duration <= 0) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (playTimeRef.current >= result.duration) {
          onPlayTimeChange(0);
          setIsPlaying(true);
        } else {
          setIsPlaying((v) => !v);
        }
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        onPlayTimeChange(Math.max(0, playTimeRef.current - 0.5));
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        onPlayTimeChange(Math.min(result.duration, playTimeRef.current + 0.5));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [result, onPlayTimeChange]);

  const arenaSpan = Math.max(1, settings.arenaSize);
  const p1LeftPct = Math.max(4, Math.min(92, 4 + (positions.x1 / arenaSpan) * 88));
  const p2LeftPct = Math.max(8, Math.min(96, 4 + (positions.x2 / arenaSpan) * 88));

  // Derive current HP, active buffs/DoTs, active projectiles & floating numbers from events
  const frameState = useMemo(() => {
    const events = result?.events ?? [];
    let p1Hp = p1.maxHp;
    let p2Hp = p2.maxHp;
    let p1MaxHp = p1.maxHp;
    let p2MaxHp = p2.maxHp;
    let p1HitFlash = false;
    let p2HitFlash = false;

    const p1Statuses: ActiveStatus[] = [];
    const p2Statuses: ActiveStatus[] = [];

    const floating: Array<{
      key: string;
      actor: 'p1' | 'p2'; // side where the text appears
      text: string;
      color: string;
      age: number;
    }> = [];

    const projectiles: Array<{
      key: string;
      fromSide: 'p1' | 'p2';
      leftPct: number;
      isCrit: boolean;
      isDouble: boolean;
      isBlocked: boolean;
    }> = [];

    const endIdx = upperBoundEvents(events, playTime);

    // Past & current events (O(endIdx) with fast binary search boundary)
    for (let i = 0; i < endIdx; i++) {
      const ev = events[i];

      p1Hp = Math.max(0, ev.p1Hp);
      p2Hp = Math.max(0, ev.p2Hp);
      if (ev.p1MaxHp) p1MaxHp = ev.p1MaxHp;
      if (ev.p2MaxHp) p2MaxHp = ev.p2MaxHp;

      // Active buff / DoT windows
      if (ev.kind === 'skill_cast' && ev.skillId) {
        const def = SKILLS_DB[ev.skillId];
        if (def && def.duration > 0) {
          const expiresAt = ev.t + def.duration;
          if (expiresAt > playTime) {
            if (def.kind === 'dot') {
              const targetList = ev.actor === 'p1' ? p2Statuses : p1Statuses;
              targetList.push({
                id: `${ev.skillId}-${i}`,
                name: def.name,
                isDot: true,
                expiresAt,
              });
            } else {
              const casterList = ev.actor === 'p1' ? p1Statuses : p2Statuses;
              casterList.push({
                id: `${ev.skillId}-${i}`,
                name: def.name,
                isDot: false,
                expiresAt,
              });
            }
          }
        }
      }

      // Floating text window (0.75s)
      const age = playTime - ev.t;
      if (age >= 0 && age <= 0.75) {
        const targetSide: 'p1' | 'p2' = ev.actor === 'p1' ? 'p2' : 'p1';
        if (
          age <= 0.14 &&
          (ev.kind === 'attack_hit' ||
            ev.kind === 'attack_crit' ||
            ev.kind === 'skill_dot' ||
            (ev.kind === 'skill_cast' && (ev.amount ?? 0) > 0 && SKILLS_DB[ev.skillId ?? '']?.kind === 'instant'))
        ) {
          if (targetSide === 'p1') p1HitFlash = true;
          else p2HitFlash = true;
        }

        if (ev.kind === 'attack_hit') {
          floating.push({
            key: `f-${i}`,
            actor: targetSide,
            text: `-${formatNumber(ev.amount ?? 0)}${ev.isDoubleHit ? ' ×2' : ''}`,
            color: 'text-white',
            age,
          });
          if (ev.lifestealHeal && ev.lifestealHeal > 0) {
            floating.push({
              key: `ls-${i}`,
              actor: ev.actor,
              text: `+${formatNumber(ev.lifestealHeal)}`,
              color: 'text-emerald-300',
              age,
            });
          }
        } else if (ev.kind === 'attack_crit') {
          floating.push({
            key: `f-${i}`,
            actor: targetSide,
            text: `CRIT -${formatNumber(ev.amount ?? 0)}!`,
            color: 'text-amber-300',
            age,
          });
          if (ev.lifestealHeal && ev.lifestealHeal > 0) {
            floating.push({
              key: `ls-${i}`,
              actor: ev.actor,
              text: `+${formatNumber(ev.lifestealHeal)}`,
              color: 'text-emerald-300',
              age,
            });
          }
        } else if (ev.kind === 'skill_dot' && (ev.amount ?? 0) > 0) {
          floating.push({
            key: `dot-${i}`,
            actor: targetSide,
            text: `-${formatNumber(ev.amount ?? 0)}`,
            color: 'text-purple-300',
            age,
          });
        } else if (ev.kind === 'attack_block' || ev.kind === 'skill_blocked') {
          floating.push({
            key: `f-${i}`,
            actor: targetSide,
            text: 'BLOQUÉ',
            color: 'text-cyan-300',
            age,
          });
        } else if (ev.kind === 'skill_cast' && ev.skillId) {
          const def = SKILLS_DB[ev.skillId];
          const isBuff = def && (def.kind === 'buff_atk' || def.kind === 'buff_hp' || def.kind === 'buff_atk_hp');
          floating.push({
            key: `f-${i}`,
            actor: isBuff ? ev.actor : targetSide,
            text: isBuff
              ? `${def?.name ?? ev.skillId} ↑`
              : def?.kind === 'dot'
              ? `${def.name} DoT`
              : `${def?.name ?? ev.skillId} -${formatNumber(ev.amount ?? 0)}`,
            color: isBuff ? 'text-fuchsia-300' : 'text-purple-300',
            age,
          });
        } else if (ev.kind === 'regen' && (ev.amount ?? 0) > 0) {
          floating.push({
            key: `f-${i}`,
            actor: ev.actor,
            text: `+${formatNumber(ev.amount ?? 0)}`,
            color: 'text-emerald-300',
            age,
          });
        }
      }
    }

    // In-flight projectiles: only inspect a small window ahead of playTime
    const projLimit = Math.min(events.length, endIdx + 40);
    for (let i = endIdx; i < projLimit; i++) {
      const ev = events[i];
      if (ev.t > playTime + 2.5) break;
      if (
        ev.launchTime !== undefined &&
        (ev.kind === 'attack_hit' ||
          ev.kind === 'attack_crit' ||
          ev.kind === 'attack_block') &&
        ev.t > ev.launchTime + 0.02 &&
        playTime >= ev.launchTime &&
        playTime < ev.t
      ) {
        const progress = (playTime - ev.launchTime) / (ev.t - ev.launchTime);
        const startPos = kinematics.getPositionsAt(ev.launchTime);
        const endPos = kinematics.getPositionsAt(ev.t);
        const startX = ev.actor === 'p1' ? startPos.x1 : startPos.x2;
        const endX = ev.actor === 'p1' ? endPos.x2 : endPos.x1;
        const x = startX + (endX - startX) * progress;
        const leftPct = Math.max(4, Math.min(96, 4 + (x / arenaSpan) * 88));
        projectiles.push({
          key: `proj-${i}`,
          fromSide: ev.actor,
          leftPct,
          isCrit: ev.kind === 'attack_crit',
          isDouble: Boolean(ev.isDoubleHit),
          isBlocked: ev.kind === 'attack_block',
        });
      }
    }

    return {
      p1Hp,
      p2Hp,
      p1MaxHp,
      p2MaxHp,
      p1HitFlash,
      p2HitFlash,
      p1Statuses,
      p2Statuses,
      floating: floating.slice(-6),
      projectiles,
    };
  }, [result, playTime, p1.maxHp, p2.maxHp, kinematics, arenaSpan]);

  const filteredEvents = useMemo(() => {
    const all = result?.events ?? [];
    const scoped = showAllEvents
      ? all
      : all.filter((ev) => ev.t <= playTime + 1e-6);

    const byFilter = scoped.filter((ev) => {
      if (logFilter === 'all') return true;
      if (logFilter === 'attacks') {
        return ev.kind === 'attack_hit' || ev.kind === 'attack_crit';
      }
      if (logFilter === 'skills') {
        return (
          ev.kind === 'skill_cast' ||
          ev.kind === 'skill_dot' ||
          ev.kind === 'skill_buff_end'
        );
      }
      if (logFilter === 'blocks') {
        return ev.kind === 'attack_block' || ev.kind === 'skill_blocked';
      }
      if (logFilter === 'heals') {
        return ev.kind === 'regen' || Boolean(ev.lifestealHeal && ev.lifestealHeal > 0);
      }
      return true;
    });

    return showAllEvents ? byFilter.slice(0, 200) : byFilter.slice(-80).reverse();
  }, [result, playTime, showAllEvents, logFilter]);

  const p1Pct = frameState.p1MaxHp > 0 ? (frameState.p1Hp / frameState.p1MaxHp) * 100 : 0;
  const p2Pct = frameState.p2MaxHp > 0 ? (frameState.p2Hp / frameState.p2MaxHp) * 100 : 0;

  const p1HasBuff = frameState.p1Statuses.some((s) => !s.isDot);
  const p2HasBuff = frameState.p2Statuses.some((s) => !s.isDot);

  const togglePlay = () => {
    if (!result) {
      onNewDuel();
      return;
    }
    if (playTime >= duration && duration > 0) {
      onPlayTimeChange(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((v) => !v);
    }
  };

  return (
    <section className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4 shadow-2xl">
      {/* Top HP Bars */}
      <div className="flex items-center gap-3 sm:gap-5">
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <span className="text-xs font-black uppercase text-blue-400 truncate">
              {p1.name}
            </span>
            <span className="text-[11px] font-mono font-bold text-slate-200 shrink-0">
              {formatNumber(frameState.p1Hp)}{' '}
              <span className="text-slate-500">
                / {formatNumber(frameState.p1MaxHp)} ({p1Pct.toFixed(0)}%)
              </span>
            </span>
          </div>
          <div className="h-3.5 bg-slate-950 rounded-full overflow-hidden border border-slate-700/80">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-[width] duration-75"
              style={{ width: `${Math.max(0, Math.min(100, p1Pct))}%` }}
            />
          </div>
        </div>

        <div className="shrink-0 text-center px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700/80">
          <div className="text-xs sm:text-sm font-mono font-black text-white leading-none">
            {playTime.toFixed(1)}s
          </div>
          <div className="text-[9px] font-mono text-slate-500 mt-0.5">
            / {settings.matchTimerSeconds}s
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <span className="text-[11px] font-mono font-bold text-slate-200 shrink-0">
              <span className="text-slate-500">({p2Pct.toFixed(0)}%) </span>
              {formatNumber(frameState.p2Hp)}
              <span className="text-slate-500"> / {formatNumber(frameState.p2MaxHp)}</span>
            </span>
            <span className="text-xs font-black uppercase text-red-400 truncate">
              {p2.name}
            </span>
          </div>
          <div className="h-3.5 bg-slate-950 rounded-full overflow-hidden border border-slate-700/80 flex justify-end">
            <div
              className="h-full bg-gradient-to-l from-red-600 to-rose-400 transition-[width] duration-75"
              style={{ width: `${Math.max(0, Math.min(100, p2Pct))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Arena Stage */}
      <div className="relative h-40 sm:h-44 rounded-2xl bg-slate-950/90 border border-slate-800 overflow-hidden select-none">
        {/* Floor grid */}
        <div
          className="absolute inset-0 opacity-25 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to top, #334155 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div className="absolute bottom-6 left-4 right-4 h-px bg-slate-700/80" />
        <div className="absolute top-2 left-3 text-[10px] font-mono text-slate-500">
          Distance : <strong className="text-slate-300">{positions.distance.toFixed(1)}m</strong>
        </div>

        {/* Winner banner */}
        {result && playTime >= duration - 1e-4 && (
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border bg-slate-900/95 shadow-lg z-20 whitespace-nowrap">
            {result.winner === 'p1' ? (
              <span className="text-blue-300">Victoire : {p1.name}</span>
            ) : result.winner === 'p2' ? (
              <span className="text-red-300">Victoire : {p2.name}</span>
            ) : (
              <span className="text-amber-300">Égalité</span>
            )}
            <span className="text-slate-400 ml-2 font-mono">
              {result.duration.toFixed(2)}s{result.timedOut ? ' (timeout)' : ''}
            </span>
          </div>
        )}

        {/* Fighter 1 sprite */}
        <div
          className="absolute bottom-6 -translate-x-1/2 flex flex-col items-center z-10"
          style={{ left: `${p1LeftPct}%` }}
        >
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xs font-black border-2 transition-transform ${
              frameState.p1HitFlash ? 'scale-110 brightness-150' : ''
            } ${
              p1HasBuff
                ? 'shadow-[0_0_20px_rgba(217,70,239,0.65)] ring-2 ring-fuchsia-400/70'
                : 'shadow-lg shadow-blue-900/50'
            } bg-gradient-to-br from-blue-500 to-blue-700 border-blue-300/70 text-white`}
          >
            J1
          </div>
        </div>

        {/* Fighter 2 sprite */}
        <div
          className="absolute bottom-6 -translate-x-1/2 flex flex-col items-center z-10"
          style={{ left: `${p2LeftPct}%` }}
        >
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xs font-black border-2 transition-transform ${
              frameState.p2HitFlash ? 'scale-110 brightness-150' : ''
            } ${
              p2HasBuff
                ? 'shadow-[0_0_20px_rgba(217,70,239,0.65)] ring-2 ring-fuchsia-400/70'
                : 'shadow-lg shadow-red-900/50'
            } bg-gradient-to-br from-red-500 to-red-700 border-red-300/70 text-white`}
          >
            J2
          </div>
        </div>

        {/* Animated projectiles */}
        {frameState.projectiles.map((proj) => (
          <div
            key={proj.key}
            style={{ left: `${proj.leftPct}%` }}
            className={`absolute bottom-11 -translate-x-1/2 rounded-full pointer-events-none z-20 ${
              proj.isCrit
                ? 'w-4 h-2 bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.9)]'
                : proj.isDouble
                ? 'w-3 h-1.5 bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.8)]'
                : proj.fromSide === 'p1'
                ? 'w-3 h-1.5 bg-blue-300 shadow-[0_0_8px_rgba(147,197,253,0.8)]'
                : 'w-3 h-1.5 bg-rose-300 shadow-[0_0_8px_rgba(253,164,175,0.8)]'
            }`}
          />
        ))}

        {/* Floating combat text */}
        {frameState.floating.map((ft, idx) => {
          const xPct = ft.actor === 'p1' ? p1LeftPct : p2LeftPct;
          const opacity = Math.max(0, 1 - ft.age / 0.75);
          const liftPx = 56 + ft.age * 52 + (idx % 3) * 14;
          return (
            <div
              key={ft.key}
              style={{
                left: `${xPct}%`,
                bottom: `${liftPx}px`,
                opacity,
              }}
              className={`absolute -translate-x-1/2 text-[11px] font-black font-mono whitespace-nowrap pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] z-30 ${ft.color}`}
            >
              {ft.text}
            </div>
          );
        })}

        {/* Status labels bar (under fighters) */}
        <div className="absolute bottom-1 left-3 right-3 flex justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-1 flex-wrap">
            {frameState.p1Statuses.map((st) => (
              <span
                key={st.id}
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex items-center gap-1 border ${
                  st.isDot
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/40'
                }`}
              >
                {st.isDot ? <Zap className="w-2.5 h-2.5" /> : <Sparkles className="w-2.5 h-2.5" />}
                {st.name} {(st.expiresAt - playTime).toFixed(1)}s
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1 flex-wrap justify-end">
            {frameState.p2Statuses.map((st) => (
              <span
                key={st.id}
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex items-center gap-1 border ${
                  st.isDot
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/40'
                }`}
              >
                {st.isDot ? <Zap className="w-2.5 h-2.5" /> : <Sparkles className="w-2.5 h-2.5" />}
                {st.name} {(st.expiresAt - playTime).toFixed(1)}s
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Controls & timeline slider */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Mettre en pause la lecture' : 'Lire le combat'}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : playTime >= duration && duration > 0 ? 'Revoir' : 'Lecture'}
          </button>
          <button
            type="button"
            onClick={() => {
              onReplaySameSeed();
              onPlayTimeChange(0);
              setIsPlaying(true);
            }}
            disabled={!result}
            title="Rejouer avec le même seed"
            className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold flex items-center gap-1 border border-slate-700 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Rejouer
          </button>
          <button
            type="button"
            onClick={onNewDuel}
            title="Lancer un nouveau duel avec un seed aléatoire"
            className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 border border-slate-700 transition cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            Nouveau duel
          </button>
          <div className="flex bg-slate-950 rounded-xl p-0.5 border border-slate-800">
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1.5 text-[10px] font-mono font-black rounded-lg transition cursor-pointer ${
                  speed === sp
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 flex items-center gap-2 min-w-0">
          <input
            type="range"
            aria-label="Position temporelle du duel"
            min={0}
            max={Math.max(0.01, duration)}
            step={0.05}
            disabled={!result || duration <= 0}
            value={Math.min(playTime, Math.max(0.01, duration))}
            onChange={(e) => {
              setIsPlaying(false);
              onPlayTimeChange(Number.parseFloat(e.target.value));
            }}
            className="flex-1 accent-indigo-500 cursor-pointer disabled:opacity-40"
          />
          <span className="text-[10px] font-mono text-slate-400 w-12 text-right shrink-0">
            {duration.toFixed(1)}s
          </span>
        </div>

        <button
          type="button"
          onClick={() => setLogOpen((v) => !v)}
          className={`px-2.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 ${
            logOpen
              ? 'bg-slate-800 border-slate-600 text-white'
              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          <ScrollText className="w-3.5 h-3.5" />
          Journal ({result?.events?.length ?? 0})
        </button>
      </div>

      {/* Combat Event Log */}
      {logOpen && (
        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ['all', 'Tous'],
                  ['attacks', 'Attaques'],
                  ['skills', 'Compétences'],
                  ['blocks', 'Blocages'],
                  ['heals', 'Soins'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLogFilter(key)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                    logFilter === key
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showAllEvents}
                onChange={(e) => setShowAllEvents(e.target.checked)}
                className="accent-indigo-500"
              />
              Tout afficher
            </label>
          </div>

          <div className="max-h-48 overflow-y-auto p-2 space-y-1 font-mono text-[11px] custom-scroll">
            {!result ? (
              <div className="text-slate-500 text-center py-4 font-sans text-xs">
                Lancez un duel visuel pour afficher le journal détaillé des événements.
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="text-slate-500 text-center py-4 font-sans text-xs">
                Aucun événement correspondant à ce filtre à t = {playTime.toFixed(1)}s.
              </div>
            ) : (
              filteredEvents.map((ev, idx) => (
                <EventLogLine
                  key={`${ev.t}-${ev.actor}-${ev.kind}-${idx}`}
                  ev={ev}
                  p1Name={p1.name}
                  p2Name={p2.name}
                />
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function EventLogLine({
  ev,
  p1Name,
  p2Name,
}: {
  ev: CombatEvent;
  p1Name: string;
  p2Name: string;
}) {
  const actorLabel = ev.actor === 'p1' ? p1Name : p2Name;
  const actorColor = ev.actor === 'p1' ? 'text-blue-400' : 'text-red-400';
  const skillName = ev.skillId ? SKILLS_DB[ev.skillId]?.name ?? ev.skillId : '';

  let message = '';
  let msgColor = 'text-slate-300';
  let icon: React.ReactNode = null;

  switch (ev.kind) {
    case 'attack_hit':
      message = `touche${ev.isDoubleHit ? ' (double)' : ''} pour ${formatNumber(ev.amount ?? 0)}${ev.lifestealHeal ? ` (+${formatNumber(ev.lifestealHeal)} VdV)` : ''}`;
      break;
    case 'attack_crit':
      message = `CRITIQUE${ev.isDoubleHit ? ' (double)' : ''} pour ${formatNumber(ev.amount ?? 0)} !${ev.lifestealHeal ? ` (+${formatNumber(ev.lifestealHeal)} VdV)` : ''}`;
      msgColor = 'text-amber-300';
      break;
    case 'attack_block':
      message = `voit son coup${ev.isDoubleHit ? ' (double)' : ''} BLOQUÉ`;
      msgColor = 'text-cyan-300';
      icon = <Shield className="w-3 h-3 text-cyan-400 shrink-0" />;
      break;
    case 'skill_cast':
      message = `lance ${skillName}${(ev.amount ?? 0) > 0 ? ` (${formatNumber(ev.amount ?? 0)})` : ''}`;
      msgColor = 'text-purple-300';
      icon = <Sparkles className="w-3 h-3 text-purple-400 shrink-0" />;
      break;
    case 'skill_dot':
      message = `${skillName} (DoT) inflige ${formatNumber(ev.amount ?? 0)}`;
      msgColor = 'text-cyan-200';
      break;
    case 'skill_blocked':
      message = `${skillName} BLOQUÉ`;
      msgColor = 'text-cyan-300';
      icon = <Shield className="w-3 h-3 text-cyan-400 shrink-0" />;
      break;
    case 'skill_buff_end':
      message = `fin du buff ${skillName}`;
      msgColor = 'text-slate-500';
      break;
    case 'regen':
      message = `régénère +${formatNumber(ev.amount ?? 0)} PV`;
      msgColor = 'text-emerald-300';
      break;
    case 'combat_end':
      message =
        ev.winner === 'draw'
          ? 'fin du combat — égalité'
          : `fin du combat — victoire de ${actorLabel}`;
      msgColor = 'text-amber-300 font-bold';
      break;
  }

  return (
    <div className="flex items-center gap-2 px-2 py-0.5 rounded hover:bg-slate-900/90">
      <span className="text-slate-500 w-12 shrink-0">[{ev.t.toFixed(2)}s]</span>
      {icon}
      <span className={`font-bold shrink-0 ${actorColor}`}>{actorLabel}</span>
      <span className={`truncate ${msgColor}`}>{message}</span>
    </div>
  );
}
