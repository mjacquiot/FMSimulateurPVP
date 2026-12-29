import { useState } from 'react';
import { ChevronDown, RotateCcw, Settings2, ShieldAlert } from 'lucide-react';
import {
  createDefaultGlobalSettings,
  type CombatMode,
  type GlobalCombatSettings,
} from '../engine';

export interface GlobalSettingsPanelProps {
  settings: GlobalCombatSettings;
  onChange: (next: GlobalCombatSettings) => void;
  onSwitchMode: (mode: CombatMode) => void;
}

export function GlobalSettingsPanel({
  settings,
  onChange,
  onSwitchMode,
}: GlobalSettingsPanelProps) {
  const [open, setOpen] = useState(false);

  const patch = <K extends keyof GlobalCombatSettings>(
    key: K,
    value: GlobalCombatSettings[K]
  ) => {
    onChange({ ...settings, [key]: value });
  };

  const resetV2 = () => {
    onChange(createDefaultGlobalSettings(settings.mode));
  };

  return (
    <section className="bg-slate-900/65 border border-slate-800 rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-800/40 transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <Settings2 className="w-4 h-4 text-indigo-400" />
          <span className="text-xs font-black uppercase tracking-widest text-slate-200">
            Paramètres Généraux & Règles V2
          </span>
          <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-bold">
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
              {settings.mode === 'guild_war' ? 'GdC' : 'Arène'} {settings.matchTimerSeconds}s
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-emerald-400 border border-slate-700">
              PV ×{settings.hpMult}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-cyan-400 border border-slate-700">
              Proj. {settings.useProjectiles ? 'ON' : 'OFF'}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-pink-400 border border-slate-700">
              Fées {settings.useFairies ? 'ON' : 'OFF'}
            </span>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="px-4 pb-5 pt-3 border-t border-slate-800 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Mode & Arène */}
            <div className="space-y-3">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-indigo-400">
                Mode & Arène
              </h3>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
                {(['arena', 'guild_war'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onSwitchMode(m)}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                      settings.mode === m
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m === 'arena' ? 'Arène (60s)' : 'GdC (120s)'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Timer max (s)"
                  value={settings.matchTimerSeconds}
                  min={10}
                  max={600}
                  step={5}
                  onChange={(v) => patch('matchTimerSeconds', Math.max(5, v))}
                />
                <NumberField
                  label="Mult. PV PvP"
                  value={settings.hpMult}
                  min={0.5}
                  max={20}
                  step={0.5}
                  onChange={(v) => patch('hpMult', Math.max(0.1, v))}
                />
                <NumberField
                  label="Taille arène (m)"
                  value={settings.arenaSize}
                  min={0}
                  max={60}
                  step={1}
                  onChange={(v) => patch('arenaSize', Math.max(0, v))}
                />
                <NumberField
                  label="Vitesse dép. (m/s)"
                  value={settings.moveSpeed}
                  min={0}
                  max={20}
                  step={0.05}
                  onChange={(v) => patch('moveSpeed', Math.max(0, v))}
                />
                <NumberField
                  label="Bonus portée Tech"
                  value={settings.playerAttackRangeBonus}
                  min={0}
                  max={10}
                  step={0.5}
                  onChange={(v) => patch('playerAttackRangeBonus', Math.max(0, v))}
                />
                <NumberField
                  label="Délai skills (s)"
                  value={settings.initialSkillDelay}
                  min={0}
                  max={30}
                  step={0.5}
                  onChange={(v) => patch('initialSkillDelay', Math.max(0, v))}
                />
              </div>
            </div>

            {/* Toggles simulation */}
            <div className="space-y-3">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                Options de Simulation
              </h3>
              <div className="space-y-2 bg-slate-950/50 border border-slate-800/80 rounded-xl p-3">
                <ToggleRow
                  label="Compétences (27 skills, L1–100)"
                  checked={settings.useSkills}
                  onChange={(v) => patch('useSkills', v)}
                />
                <ToggleRow
                  label="Régénération de santé (%/s)"
                  checked={settings.useRegen}
                  onChange={(v) => patch('useRegen', v)}
                />
                <ToggleRow
                  label="Blocage (100%, test indépendant)"
                  checked={settings.useBlock}
                  onChange={(v) => patch('useBlock', v)}
                />
                <ToggleRow
                  label="Temps de vol projectiles DIST"
                  checked={settings.useProjectiles}
                  onChange={(v) => patch('useProjectiles', v)}
                />
                <ToggleRow
                  label="Fées saisonnières (Niv. 20, 24 slots)"
                  checked={settings.useFairies}
                  onChange={(v) => patch('useFairies', v)}
                />
              </div>
              <div className="flex items-start gap-2 text-[10px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Règles terrain : PV <strong>×5 global</strong> (pas de ×2.6 CAC GdC) et ancien
                  « Sort Global » V4.0 supprimé.
                </span>
              </div>
            </div>

            {/* Moteur CAC / DIST */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-300">
                  Moteur & Portées (Défaut)
                </h3>
                <button
                  type="button"
                  onClick={resetV2}
                  className="flex items-center gap-1 text-[10px] font-bold text-slate-400 hover:text-white px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Réinit. V2
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-blue-500/5 border border-blue-500/15 space-y-2">
                  <div className="text-[10px] font-black uppercase text-blue-400">CAC</div>
                  <NumberField
                    label="Portée (m)"
                    value={settings.rangeCac}
                    min={0}
                    max={10}
                    step={0.1}
                    onChange={(v) => patch('rangeCac', Math.max(0, v))}
                  />
                  <NumberField
                    label="Intervalle (s)"
                    value={settings.cacFixedInt}
                    min={0}
                    max={2}
                    step={0.05}
                    onChange={(v) => patch('cacFixedInt', Math.max(0, v))}
                  />
                  <NumberField
                    label="Délai double (s)"
                    value={settings.cacDoubleDelay}
                    min={0}
                    max={2}
                    step={0.05}
                    onChange={(v) => patch('cacDoubleDelay', Math.max(0, v))}
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-red-500/5 border border-red-500/15 space-y-2">
                  <div className="text-[10px] font-black uppercase text-red-400">DIST</div>
                  <NumberField
                    label="Portée (m)"
                    value={settings.rangeDist}
                    min={0}
                    max={25}
                    step={0.5}
                    onChange={(v) => patch('rangeDist', Math.max(0, v))}
                  />
                  <NumberField
                    label="Intervalle (s)"
                    value={settings.distFixedInt}
                    min={0}
                    max={2}
                    step={0.05}
                    onChange={(v) => patch('distFixedInt', Math.max(0, v))}
                  />
                  <NumberField
                    label="Délai double (s)"
                    value={settings.distDoubleDelay}
                    min={0}
                    max={2}
                    step={0.05}
                    onChange={(v) => patch('distDoubleDelay', Math.max(0, v))}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
        {label}
      </span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number.parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        className="w-full bg-slate-950/80 border border-slate-700/80 focus:border-indigo-500 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white outline-none transition"
      />
    </label>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer group">
      <span className="text-[11px] font-semibold text-slate-300 group-hover:text-white transition">
        {label}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-emerald-500 w-4 h-4 cursor-pointer shrink-0"
      />
    </label>
  );
}
