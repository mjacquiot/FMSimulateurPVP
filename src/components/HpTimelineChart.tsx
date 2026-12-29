import { useMemo, useState, type MouseEvent } from 'react';
import { Activity } from 'lucide-react';
import { formatNumber, type CombatResult, type ResolvedFighter } from '../engine';

interface HpPoint {
  t: number;
  p1Hp: number;
  p2Hp: number;
  p1MaxHp: number;
  p2MaxHp: number;
}

export interface HpTimelineChartProps {
  p1: ResolvedFighter;
  p2: ResolvedFighter;
  result: CombatResult | null;
  playTime: number;
  onSeek: (t: number) => void;
}

const WIDTH = 640;
const HEIGHT = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 52 };

export function HpTimelineChart({
  p1,
  p2,
  result,
  playTime,
  onSeek,
}: HpTimelineChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    if (!result) return null;
    const points: HpPoint[] = [
      {
        t: 0,
        p1Hp: p1.maxHp,
        p2Hp: p2.maxHp,
        p1MaxHp: p1.maxHp,
        p2MaxHp: p2.maxHp,
      },
    ];
    const skillMarks: Array<{ t: number; actor: 'p1' | 'p2' }> = [];
    let maxHpSeen = Math.max(p1.maxHp, p2.maxHp, 1);

    for (const ev of result.events ?? []) {
      const m1 = ev.p1MaxHp ?? p1.maxHp;
      const m2 = ev.p2MaxHp ?? p2.maxHp;
      if (m1 > maxHpSeen) maxHpSeen = m1;
      if (m2 > maxHpSeen) maxHpSeen = m2;
      if (ev.kind === 'skill_cast') {
        skillMarks.push({ t: ev.t, actor: ev.actor });
      }
      points.push({
        t: ev.t,
        p1Hp: Math.max(0, ev.p1Hp),
        p2Hp: Math.max(0, ev.p2Hp),
        p1MaxHp: m1,
        p2MaxHp: m2,
      });
    }

    const duration = Math.max(0.1, result.duration);
    return { points, skillMarks, maxHpSeen, duration };
  }, [result, p1.maxHp, p2.maxHp]);

  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;

  const toX = (t: number, duration: number) => PAD.left + (t / duration) * innerW;
  const toY = (hp: number, maxHp: number) =>
    PAD.top + innerH - (Math.max(0, hp) / Math.max(1, maxHp)) * innerH;

  const buildPolyline = (
    points: HpPoint[],
    duration: number,
    maxHp: number,
    key: 'p1Hp' | 'p2Hp' | 'p1MaxHp' | 'p2MaxHp'
  ) => {
    if (points.length === 0) return '';
    return points
      .map((pt) => `${toX(pt.t, duration).toFixed(1)},${toY(pt[key], maxHp).toFixed(1)}`)
      .join(' ');
  };

  const handleMouse = (e: MouseEvent<SVGSVGElement>, seek: boolean) => {
    if (!series) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xSvg = ((e.clientX - rect.left) / Math.max(1, rect.width)) * WIDTH;
    const frac = Math.max(0, Math.min(1, (xSvg - PAD.left) / innerW));
    const targetT = frac * series.duration;

    if (seek) {
      onSeek(targetT);
      return;
    }

    let closest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < series.points.length; i++) {
      const d = Math.abs(series.points[i].t - targetT);
      if (d < bestDist) {
        bestDist = d;
        closest = i;
      }
    }
    setHoverIdx(closest);
  };

  const hovered = series && hoverIdx !== null ? series.points[hoverIdx] : null;
  const hasHpBuff =
    series?.points.some(
      (pt) => pt.p1MaxHp > p1.maxHp * 1.001 || pt.p2MaxHp > p2.maxHp * 1.001
    ) ?? false;

  return (
    <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-cyan-400" />
          <h3 className="text-xs font-black uppercase tracking-widest text-white">
            Courbe des PV au fil du temps
          </h3>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-bold">
          <span className="flex items-center gap-1 text-blue-400">
            <span className="w-2.5 h-0.5 bg-blue-400 rounded" /> {p1.name}
          </span>
          <span className="flex items-center gap-1 text-red-400">
            <span className="w-2.5 h-0.5 bg-red-400 rounded" /> {p2.name}
          </span>
          {hasHpBuff && (
            <span className="text-slate-400">--- PV max (buffs)</span>
          )}
        </div>
      </div>

      {!series ? (
        <div className="h-[220px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">
          Lancez un duel visuel pour afficher la courbe de PV.
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="w-full h-auto cursor-crosshair select-none"
            onMouseMove={(e) => handleMouse(e, false)}
            onMouseLeave={() => setHoverIdx(null)}
            onClick={(e) => handleMouse(e, true)}
          >
            {/* Horizontal gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const y = PAD.top + innerH * (1 - f);
              return (
                <g key={f}>
                  <line
                    x1={PAD.left}
                    y1={y}
                    x2={WIDTH - PAD.right}
                    y2={y}
                    stroke="#1e293b"
                    strokeWidth={1}
                  />
                  <text
                    x={PAD.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-500 text-[9px] font-mono"
                  >
                    {formatNumber(series.maxHpSeen * f, 1)}
                  </text>
                </g>
              );
            })}

            {/* Time ticks */}
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const t = series.duration * f;
              const x = toX(t, series.duration);
              return (
                <text
                  key={f}
                  x={x}
                  y={HEIGHT - 8}
                  textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
                  className="fill-slate-500 text-[9px] font-mono"
                >
                  {t.toFixed(1)}s
                </text>
              );
            })}

            {/* Skill cast markers on bottom axis */}
            {series.skillMarks.map((m, idx) => (
              <circle
                key={idx}
                cx={toX(m.t, series.duration)}
                cy={PAD.top + innerH}
                r={2.5}
                className={m.actor === 'p1' ? 'fill-blue-400/80' : 'fill-red-400/80'}
              />
            ))}

            {/* Optional dynamic max HP dashed lines */}
            {hasHpBuff && (
              <>
                <polyline
                  fill="none"
                  stroke="#60a5fa"
                  strokeOpacity={0.35}
                  strokeWidth={1.2}
                  strokeDasharray="4 3"
                  points={buildPolyline(series.points, series.duration, series.maxHpSeen, 'p1MaxHp')}
                />
                <polyline
                  fill="none"
                  stroke="#f87171"
                  strokeOpacity={0.35}
                  strokeWidth={1.2}
                  strokeDasharray="4 3"
                  points={buildPolyline(series.points, series.duration, series.maxHpSeen, 'p2MaxHp')}
                />
              </>
            )}

            {/* Main HP curves */}
            <polyline
              fill="none"
              stroke="#3b82f6"
              strokeWidth={2.2}
              strokeLinejoin="round"
              points={buildPolyline(series.points, series.duration, series.maxHpSeen, 'p1Hp')}
            />
            <polyline
              fill="none"
              stroke="#ef4444"
              strokeWidth={2.2}
              strokeLinejoin="round"
              points={buildPolyline(series.points, series.duration, series.maxHpSeen, 'p2Hp')}
            />

            {/* Synchronized playhead */}
            <line
              x1={toX(Math.min(playTime, series.duration), series.duration)}
              y1={PAD.top}
              x2={toX(Math.min(playTime, series.duration), series.duration)}
              y2={PAD.top + innerH}
              stroke="#e2e8f0"
              strokeOpacity={0.6}
              strokeWidth={1.2}
              strokeDasharray="3 3"
            />

            {/* Hover vertical indicator */}
            {hovered && (
              <>
                <circle
                  cx={toX(hovered.t, series.duration)}
                  cy={toY(hovered.p1Hp, series.maxHpSeen)}
                  r={4}
                  className="fill-blue-400 stroke-slate-950"
                  strokeWidth={1.5}
                />
                <circle
                  cx={toX(hovered.t, series.duration)}
                  cy={toY(hovered.p2Hp, series.maxHpSeen)}
                  r={4}
                  className="fill-red-400 stroke-slate-950"
                  strokeWidth={1.5}
                />
              </>
            )}
          </svg>

          {hovered && (
            <div className="absolute top-2 right-4 bg-slate-950/95 border border-slate-700 rounded-xl px-3 py-1.5 text-[10px] font-mono shadow-xl pointer-events-none">
              <div className="text-slate-400 mb-0.5">t = {hovered.t.toFixed(2)}s</div>
              <div className="text-blue-400">
                {p1.name} : {formatNumber(hovered.p1Hp)} (
                {((hovered.p1Hp / Math.max(1, hovered.p1MaxHp)) * 100).toFixed(0)}%)
              </div>
              <div className="text-red-400">
                {p2.name} : {formatNumber(hovered.p2Hp)} (
                {((hovered.p2Hp / Math.max(1, hovered.p2MaxHp)) * 100).toFixed(0)}%)
              </div>
            </div>
          )}

          <div className="text-[9px] text-slate-500 text-right mt-1">
            Cliquez sur le graphique pour déplacer la tête de lecture • Points = lancements de compétences
          </div>
        </div>
      )}
    </div>
  );
}
