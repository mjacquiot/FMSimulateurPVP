import { useEffect, useState, type KeyboardEvent } from 'react';
import { parsePowerValue } from '../engine';

const UNITS = [
  { label: '1', mult: 1 },
  { label: 'K', mult: 1e3 },
  { label: 'M', mult: 1e6 },
  { label: 'B', mult: 1e9 },
  { label: 'T', mult: 1e12 },
  { label: 'Qa', mult: 1e15 },
  { label: 'Qi', mult: 1e18 },
] as const;

function pickBestUnit(value: number): number {
  const abs = Math.abs(value);
  if (abs === 0) return 1e6;
  let best = 1;
  for (const u of UNITS) {
    if (abs >= u.mult) best = u.mult;
  }
  return best;
}

function formatMantissa(value: number, unit: number): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  const scaled = value / unit;
  return parseFloat(scaled.toPrecision(6)).toString();
}

export interface PowerInputProps {
  value: number;
  onChange: (value: number) => void;
  label?: string;
  accentClass?: string;
}

export function PowerInput({ value, onChange, label, accentClass }: PowerInputProps) {
  const [unit, setUnit] = useState<number>(() => pickBestUnit(value));
  const [text, setText] = useState<string>(() => formatMantissa(value, pickBestUnit(value)));
  const [isFocused, setIsFocused] = useState(false);

  // Sync external updates (preset load, import JSON, copy J1->J2) when user isn't actively typing
  useEffect(() => {
    if (isFocused) return;
    const currentParsed = parsePowerValue(text) * (hasSuffix(text) ? 1 : unit);
    if (Math.abs(currentParsed - value) > Math.max(1e-6, Math.abs(value) * 1e-6)) {
      const nextUnit = pickBestUnit(value);
      setUnit(nextUnit);
      setText(formatMantissa(value, nextUnit));
    }
  }, [value, isFocused, text, unit]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setText('0');
      onChange(0);
      return;
    }
    if (hasSuffix(trimmed)) {
      const full = parsePowerValue(trimmed);
      const nextUnit = pickBestUnit(full);
      setUnit(nextUnit);
      setText(formatMantissa(full, nextUnit));
      onChange(Math.max(0, full));
    } else {
      const num = parsePowerValue(trimmed);
      const full = Math.max(0, num * unit);
      setText(formatMantissa(full, unit));
      onChange(full);
    }
  };

  const handleTextChange = (raw: string) => {
    setText(raw);
    if (hasSuffix(raw)) {
      const full = parsePowerValue(raw);
      if (Number.isFinite(full) && full >= 0) {
        onChange(full);
      }
    } else {
      const cleaned = raw.trim().replace(',', '.');
      if (cleaned === '' || cleaned === '-') return;
      const num = Number.parseFloat(cleaned);
      if (Number.isFinite(num)) {
        onChange(Math.max(0, num * unit));
      }
    }
  };

  const handleUnitChange = (newUnit: number) => {
    // Keep the represented value constant when possible, OR rescale nicely if user just typed a mantissa
    const mantissa = parsePowerValue(text);
    setUnit(newUnit);
    if (Number.isFinite(mantissa) && !hasSuffix(text)) {
      const full = Math.max(0, mantissa * newUnit);
      onChange(full);
    } else {
      setText(formatMantissa(value, newUnit));
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className={`text-[10px] font-black uppercase tracking-wider ${accentClass ?? 'text-slate-400'}`}>
          {label}
        </label>
      )}
      <div className="flex gap-1">
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false);
            commit(text);
          }}
          onKeyDown={handleKeyDown}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder="ex: 600T"
          className="w-full min-w-0 bg-slate-950/80 border border-slate-700/80 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white outline-none transition"
        />
        <select
          value={unit}
          onChange={(e) => handleUnitChange(Number(e.target.value))}
          aria-label="Unité"
          className="w-14 shrink-0 bg-slate-900 border border-slate-700/80 focus:border-indigo-500 rounded-lg px-1 py-1.5 text-xs font-black text-slate-200 text-center outline-none cursor-pointer transition"
        >
          {UNITS.map((u) => (
            <option key={u.label} value={u.mult}>
              {u.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function hasSuffix(raw: string): boolean {
  return /(Qi|Qa|K|M|B|T)\s*$/i.test(raw.trim());
}
