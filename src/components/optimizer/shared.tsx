import {
  OPTIMIZER_STATS,
  type CombatStyle,
  type GlobalCombatSettings,
  type PlayerInput,
  type RollAllocation,
} from '../../engine';

export const FAIRY_CANDIDATES = ['none', 'mira', 'tira', 'lora'] as const;

export function exportOptimizedBuildJson(
  player: PlayerInput,
  opponent: PlayerInput,
  settings: GlobalCombatSettings,
  name: string
): void {
  const payload = {
    version: 5,
    exportedAt: new Date().toISOString(),
    settings,
    p1: player,
    p2: opponent,
    simCount: 1000,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `forge_master_opt_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function AllocationPills({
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
        return (
          <span
            key={def.key}
            title={`${def.label} : ${count} jet(s) × ${maxVal}% = ${count * maxVal}%`}
            className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700/80 text-[10px] font-mono flex items-center gap-1"
          >
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: def.color }} />
            <span className="text-slate-300 font-bold">{def.shortLabel}</span>
            <strong className="text-white">×{count}</strong>
          </span>
        );
      })}
    </div>
  );
}

export function SmallNum({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
        {label}
      </span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const v = Number.parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
        }}
        className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white outline-none focus:border-indigo-500"
      />
    </label>
  );
}

export function MetricBox({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2">
      <div className={`text-sm font-mono font-black ${color}`}>{value}</div>
      <div className="text-[9px] font-bold uppercase text-slate-500">{label}</div>
    </div>
  );
}
