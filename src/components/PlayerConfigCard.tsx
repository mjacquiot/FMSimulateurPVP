import { useMemo, useState } from 'react';
import { ArrowLeftRight, BookmarkPlus, Copy, Crosshair, Sparkles, Sword } from 'lucide-react';
import {
  FAIRY_PRESETS,
  type FairyConfig,
  type FairyStatKey,
} from '../data/fairies';
import {
  AGES,
  ASCENSION_MULTS,
  RARITIES,
  SKILLS_DB,
  WEAPONS,
  type SkillDef,
  type SkillKind,
} from '../data/generated';
import {
  formatNumber,
  type CombatStyle,
  type PlayerInput,
  type ResolvedFighter,
  type SkillSlotConfig,
  type TheoreticalStats,
} from '../engine';
import type { FighterPreset } from '../utils/presets';
import { PowerInput } from './PowerInput';

const FAIRY_STAT_OPTIONS: { key: FairyStatKey; label: string }[] = [
  { key: 'hpPct', label: '% Santé' },
  { key: 'attackSpeedPct', label: "% Vitesse d'attaque" },
  { key: 'lifeStealPct', label: '% Vol de vie' },
  { key: 'critChancePct', label: '% Chance CC' },
  { key: 'critDmgPct', label: '% Dégât CC' },
  { key: 'blockPct', label: '% Blocage' },
  { key: 'doubleChancePct', label: '% Double chance' },
  { key: 'damageMultiPct', label: '% Dégât total' },
  { key: 'meleeDmgPct', label: '% Dégât CAC' },
  { key: 'rangedDmgPct', label: '% Dégât DIST' },
  { key: 'skillDmgPct', label: '% Dégât comp.' },
  { key: 'skillCdrPct', label: '% Réduc. CD' },
  { key: 'regenPct', label: '% Regen PV' },
];

const SKILL_KIND_LABEL: Record<SkillKind, { label: string; color: string }> = {
  instant: { label: 'Instant', color: 'text-amber-300 bg-amber-500/10 border-amber-500/20' },
  buff_hp: { label: 'Buff PV', color: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20' },
  buff_atk: { label: 'Buff ATK', color: 'text-rose-300 bg-rose-500/10 border-rose-500/20' },
  buff_atk_hp: {
    label: 'Buff ATK+PV',
    color: 'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/20',
  },
  dot: { label: 'DoT 10s', color: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/20' },
};

const DEFAULT_CUSTOM_FAIRY: FairyConfig = {
  id: 'custom',
  name: 'Fée Custom',
  level: 20,
  description: 'Bonus personnalisé par paliers entiers.',
  sourceStat: 'hpPct',
  stepSize: 5,
  bonusPerStep: 5,
  targetStat: 'lifeStealPct',
};

const ALL_SKILLS: SkillDef[] = Object.values(SKILLS_DB).sort(
  (a, b) => a.tier - b.tier || a.name.localeCompare(b.name)
);

export interface PlayerConfigCardProps {
  side: 'p1' | 'p2';
  simpleMode?: boolean;
  player: PlayerInput;
  resolved: ResolvedFighter;
  theoretics: TheoreticalStats;
  opponentBlockPct: number;
  presets: readonly FighterPreset[];
  onChange: (next: PlayerInput) => void;
  onCopyOther?: () => void;
  onSwapPlayers?: () => void;
  onOpenSavePreset?: () => void;
}

export function PlayerConfigCard({
  side,
  simpleMode = false,
  player,
  resolved,
  theoretics,
  opponentBlockPct,
  presets,
  onChange,
  onCopyOther,
  onSwapPlayers,
  onOpenSavePreset,
}: PlayerConfigCardProps) {
  const isP1 = side === 'p1';
  const [maxUnlockedTier, setMaxUnlockedTier] = useState<number>(9);
  const [bulkLevel, setBulkLevel] = useState<number>(80);

  const borderAccent = isP1 ? 'border-t-blue-500' : 'border-t-red-500';
  const textAccent = isP1 ? 'text-blue-400' : 'text-red-400';

  const patch = <K extends keyof PlayerInput>(key: K, value: PlayerInput[K]) => {
    onChange({ ...player, [key]: value });
  };

  const setStyle = (style: CombatStyle) => {
    const currentWeapon = player.weaponId
      ? WEAPONS.find((w) => w.id === player.weaponId)
      : undefined;
    const keepWeapon =
      currentWeapon && currentWeapon.isRanged === (style === 'dist')
        ? player.weaponId
        : null;
    onChange({
      ...player,
      rangeType: style,
      weaponId: keepWeapon,
    });
  };

  const filteredWeaponsByAge = useMemo(() => {
    const isRanged = player.rangeType === 'dist';
    const matching = WEAPONS.filter((w) => w.isRanged === isRanged);
    const groups = new Map<number, typeof matching>();
    for (const w of matching) {
      const list = groups.get(w.age) ?? [];
      list.push(w);
      groups.set(w.age, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [player.rangeType]);

  const selectedWeapon = useMemo(
    () => (player.weaponId ? WEAPONS.find((w) => w.id === player.weaponId) ?? null : null),
    [player.weaponId]
  );

  // Ensure exactly 3 editable slots
  const slots: SkillSlotConfig[] = [0, 1, 2].map(
    (idx) => player.skills[idx] ?? { id: 'none', level: 80 }
  );

  const updateSlot = (index: number, nextSlot: SkillSlotConfig) => {
    const updated = [...slots];
    updated[index] = nextSlot;
    patch(
      'skills',
      updated.map((s) => ({ ...s, level: Math.max(1, Math.min(100, Math.round(s.level || 1))) }))
    );
  };

  const applyTierPreset = (tier: number) => {
    const matching = ALL_SKILLS.filter((s) => s.tier === tier).slice(0, 3);
    patch(
      'skills',
      matching.map((s) => ({ id: s.id, level: bulkLevel }))
    );
  };

  const applyBulkLevel = (lvl: number) => {
    const clamped = Math.max(1, Math.min(100, Math.round(lvl || 1)));
    setBulkLevel(clamped);
    patch(
      'skills',
      slots.map((s) => ({ ...s, level: clamped }))
    );
  };

  const isCustomFairy = Boolean(player.customFairy);
  const fairySelectValue = isCustomFairy ? 'custom' : player.fairyId ?? 'none';

  const handleFairySelect = (val: string) => {
    if (val === 'custom') {
      onChange({
        ...player,
        fairyId: 'custom',
        customFairy: player.customFairy ?? { ...DEFAULT_CUSTOM_FAIRY },
      });
    } else {
      onChange({
        ...player,
        fairyId: val,
        customFairy: null,
      });
    }
  };

  const updateCustomFairy = (partial: Partial<FairyConfig>) => {
    patch('customFairy', {
      ...(player.customFairy ?? DEFAULT_CUSTOM_FAIRY),
      ...partial,
    });
  };

  const activeFairyTarget = resolved.fairyBonus.active ? resolved.fairyBonus.targetStat : null;
  const effectiveDoubleTotalPct = resolved.effectiveStatsPct.doubleChancePct;

  const theoRaw = useMemo(() => {
    // Pure attacker DPS (0% opponent block)
    const mult = opponentBlockPct > 0 ? 1 / Math.max(1e-6, 1 - opponentBlockPct / 100) : 1;
    return theoretics.dpsTotal * mult;
  }, [theoretics.dpsTotal, opponentBlockPct]);

  return (
    <div
      className={`bg-slate-900/75 border border-slate-800 border-t-4 ${borderAccent} rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border shrink-0 ${
              isP1
                ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                : 'bg-red-500/15 text-red-300 border-red-500/30'
            }`}
          >
            {isP1 ? 'J1' : 'J2'}
          </span>
          <input
            type="text"
            value={player.name ?? (isP1 ? 'Joueur 1' : 'Joueur 2')}
            onChange={(e) => patch('name', e.target.value)}
            className={`bg-transparent hover:bg-slate-800/50 focus:bg-slate-950/80 border border-transparent focus:border-slate-700 rounded-lg px-2 py-0.5 text-base font-black uppercase italic outline-none min-w-0 flex-1 ${textAccent}`}
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {isP1 && onSwapPlayers && (
            <button
              type="button"
              onClick={onSwapPlayers}
              title="Inverser J1 et J2"
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[10px] font-bold uppercase flex items-center gap-1 transition cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" />
              Inverser
            </button>
          )}
          {!isP1 && onCopyOther && (
            <button
              type="button"
              onClick={onCopyOther}
              title="Copier la configuration de J1 vers J2"
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[10px] font-bold uppercase flex items-center gap-1 transition cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              Copier J1
            </button>
          )}
          {onOpenSavePreset && (
            <button
              type="button"
              onClick={onOpenSavePreset}
              title="Sauvegarder ce build"
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 hover:text-emerald-200 border border-slate-700 text-[10px] font-bold uppercase flex items-center gap-1 transition cursor-pointer"
            >
              <BookmarkPlus className="w-3 h-3" />
              Sauver
            </button>
          )}
          <div className="flex bg-slate-950 rounded-lg p-0.5 border border-slate-800">
            {(['cac', 'dist'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStyle(st)}
                className={`px-2.5 py-1 text-[10px] font-black uppercase rounded-md flex items-center gap-1 transition cursor-pointer ${
                  player.rangeType === st
                    ? isP1
                      ? 'bg-blue-600 text-white'
                      : 'bg-red-600 text-white'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {st === 'cac' ? <Sword className="w-3 h-3" /> : <Crosshair className="w-3 h-3" />}
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick preset loader + optional Weapon selector */}
      <div className={`grid grid-cols-1 ${simpleMode ? '' : 'sm:grid-cols-2'} gap-2.5`}>
        {!simpleMode && (
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Arme ({player.rangeType === 'dist' ? 'Distance' : 'Mêlée'}) — {WEAPONS.filter((w) => w.isRanged === (player.rangeType === 'dist')).length} modèles
            </label>
            <select
              value={player.weaponId ?? ''}
              onChange={(e) => patch('weaponId', e.target.value || null)}
              className="bg-slate-950/80 border border-slate-700/80 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none cursor-pointer"
            >
              <option value="">
                Profil moyen {player.rangeType === 'dist' ? 'DIST' : 'CAC'} (V2)
              </option>
              {filteredWeaponsByAge.map(([ageIdx, list]) => {
                const age = AGES[ageIdx];
                return (
                  <optgroup
                    key={ageIdx}
                    label={`Âge ${ageIdx} — ${age?.label ?? 'Inconnu'}`}
                  >
                    {list.map((w) => (
                      <option key={w.id} value={w.id}>
                        {age?.label ?? `Age ${w.age}`} #{w.idx} — W:{w.windupTime.toFixed(2)}s
                        {w.isRanged && w.projectileSpeed ? ` • Proj ${w.projectileSpeed}m/s` : ''}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Charger un build préconfiguré
          </label>
          <select
            value=""
            onChange={(e) => {
              const preset = presets.find((p) => p.id === e.target.value);
              if (preset) {
                onChange({
                  ...preset.player,
                  skills: preset.player.skills.map((s) => ({ ...s })),
                  customFairy: preset.player.customFairy
                    ? { ...preset.player.customFairy }
                    : null,
                });
              }
            }}
            className="bg-slate-950/80 border border-slate-700/80 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-300 outline-none cursor-pointer"
          >
            <option value="">Sélectionner un preset...</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.tag ?? p.player.rangeType.toUpperCase()}] {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Weapon technical pills (Expert mode only) */}
      {!simpleMode && (
        <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
          <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
            Windup <strong className="text-white">{(selectedWeapon?.windupTime ?? resolved.windup * resolved.attackSpeedMult).toFixed(3)}s</strong>
          </span>
          <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
            Recovery <strong className="text-white">{(selectedWeapon?.recoveryTime ?? resolved.recovery * resolved.attackSpeedMult).toFixed(3)}s</strong>
          </span>
          <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
            Portée <strong className="text-cyan-300">{resolved.range.toFixed(1)}m</strong>
          </span>
          {player.rangeType === 'dist' && (
            <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
              Projectile{' '}
              <strong className="text-amber-300">
                {Number.isFinite(resolved.projectileSpeed)
                  ? `${resolved.projectileSpeed.toFixed(0)} m/s`
                  : 'Instantané'}
              </strong>
            </span>
          )}
        </div>
      )}

      {/* Substats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <StatInput
          label="Chance CC %"
          value={player.critChancePct}
          onChange={(v) => patch('critChancePct', v)}
          bonus={activeFairyTarget === 'critChancePct' ? resolved.fairyBonus.bonusPct : undefined}
        />
        <StatInput
          label="Dégât CC %"
          value={player.critDmgPct}
          onChange={(v) => patch('critDmgPct', v)}
          bonus={activeFairyTarget === 'critDmgPct' ? resolved.fairyBonus.bonusPct : undefined}
        />
        <StatInput
          label="Chance Bloc %"
          value={player.blockPct}
          onChange={(v) => patch('blockPct', v)}
          bonus={activeFairyTarget === 'blockPct' ? resolved.fairyBonus.bonusPct : undefined}
        />
        <StatInput
          label="Vol de Vie %"
          value={player.lifeStealPct}
          onChange={(v) => patch('lifeStealPct', v)}
          bonus={activeFairyTarget === 'lifeStealPct' ? resolved.fairyBonus.bonusPct : undefined}
        />
        <StatInput
          label="Double Chance %"
          value={player.doubleChancePct}
          onChange={(v) => patch('doubleChancePct', v)}
          bonus={activeFairyTarget === 'doubleChancePct' ? resolved.fairyBonus.bonusPct : undefined}
          badge={effectiveDoubleTotalPct > 100 ? 'Capé 100%' : undefined}
        />
        <StatInput
          label="Vit. Attaque %"
          value={player.attackSpeedPct}
          onChange={(v) => patch('attackSpeedPct', v)}
          bonus={activeFairyTarget === 'attackSpeedPct' ? resolved.fairyBonus.bonusPct : undefined}
        />
      </div>

      {/* Dégâts & Santé */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-slate-950/55 border border-slate-800 rounded-2xl p-3 space-y-2.5">
          <div className="text-[10px] font-black uppercase tracking-widest text-rose-400">
            Dégâts
          </div>
          <PowerInput
            label="Base ATK"
            value={player.baseDmg}
            onChange={(v) => patch('baseDmg', v)}
          />
          <div className="grid grid-cols-2 gap-2">
            <StatInput
              label="% Dégât Tot."
              hint={simpleMode ? undefined : 'Layer None'}
              value={player.damageMultiPct}
              onChange={(v) => patch('damageMultiPct', v)}
              bonus={activeFairyTarget === 'damageMultiPct' ? resolved.fairyBonus.bonusPct : undefined}
            />
            {player.rangeType === 'cac' ? (
              <StatInput
                label="% Dégât CAC"
                hint={simpleMode ? undefined : 'Compounding'}
                value={player.meleeDmgPct}
                onChange={(v) => patch('meleeDmgPct', v)}
                bonus={activeFairyTarget === 'meleeDmgPct' ? resolved.fairyBonus.bonusPct : undefined}
              />
            ) : (
              <StatInput
                label="% Dégât DIST"
                hint={simpleMode ? undefined : 'Compounding'}
                value={player.rangedDmgPct}
                onChange={(v) => patch('rangedDmgPct', v)}
                bonus={activeFairyTarget === 'rangedDmgPct' ? resolved.fairyBonus.bonusPct : undefined}
              />
            )}
          </div>
        </div>

        <div className="bg-slate-950/55 border border-slate-800 rounded-2xl p-3 space-y-2.5">
          <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
            Santé
          </div>
          <PowerInput
            label={
              player.hpIncludesPct
                ? 'PV affichés en jeu (avant ×5)'
                : 'Base PV brute (avant % PV et ×5)'
            }
            value={player.hpBase}
            onChange={(v) => patch('hpBase', v)}
          />
          <label
            className="flex items-center gap-2 cursor-pointer select-none"
            title="Cochez si vous copiez les PV directement depuis votre fiche en jeu (le bonus % PV y est déjà inclus). Évite de compter le % PV deux fois."
          >
            <input
              type="checkbox"
              checked={Boolean(player.hpIncludesPct)}
              onChange={(e) => patch('hpIncludesPct', e.target.checked)}
              className="accent-emerald-500 w-3.5 h-3.5 shrink-0"
            />
            <span className="text-[10px] font-semibold text-emerald-200/90 leading-tight">
              PV déjà boostés par % PV (fiche en jeu)
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <StatInput
              label="% PV"
              value={player.hpPct}
              onChange={(v) => patch('hpPct', v)}
              bonus={activeFairyTarget === 'hpPct' ? resolved.fairyBonus.bonusPct : undefined}
            />
            <StatInput
              label="Regen %/s"
              value={player.regenPct}
              onChange={(v) => patch('regenPct', v)}
              bonus={activeFairyTarget === 'regenPct' ? resolved.fairyBonus.bonusPct : undefined}
            />
          </div>
        </div>
      </div>

      {/* Fairy selector */}
      <div className="bg-pink-500/5 border border-pink-500/20 rounded-2xl p-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-pink-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Fée Saisonnière (Niv. 20 • 24 slots)
          </span>
          <select
            value={fairySelectValue}
            onChange={(e) => handleFairySelect(e.target.value)}
            className="bg-slate-950/90 border border-pink-500/30 rounded-lg px-2.5 py-1 text-xs font-bold text-white outline-none cursor-pointer"
          >
            {Object.values(FAIRY_PRESETS).map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value="custom">Fée Custom (rotation future)</option>
          </select>
        </div>

        {isCustomFairy && player.customFairy && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 border-t border-pink-500/15">
            <label className="flex flex-col gap-0.5 col-span-2 sm:col-span-1">
              <span className="text-[9px] font-bold uppercase text-pink-200/70">Nom</span>
              <input
                type="text"
                value={player.customFairy.name}
                onChange={(e) => updateCustomFairy({ name: e.target.value })}
                className="bg-slate-950/80 border border-slate-700 rounded-md px-2 py-1 text-xs text-white outline-none"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] font-bold uppercase text-pink-200/70">Stat source</span>
              <select
                value={player.customFairy.sourceStat ?? 'hpPct'}
                onChange={(e) =>
                  updateCustomFairy({ sourceStat: e.target.value as FairyStatKey })
                }
                className="bg-slate-950/80 border border-slate-700 rounded-md px-1.5 py-1 text-xs text-white outline-none"
              >
                {FAIRY_STAT_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] font-bold uppercase text-pink-200/70">Palier (%)</span>
              <input
                type="number"
                step="0.5"
                min="0.1"
                value={player.customFairy.stepSize}
                onChange={(e) =>
                  updateCustomFairy({
                    stepSize: Math.max(0.1, Number.parseFloat(e.target.value) || 1),
                  })
                }
                className="bg-slate-950/80 border border-slate-700 rounded-md px-2 py-1 text-xs font-mono text-white outline-none"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] font-bold uppercase text-pink-200/70">
                Bonus / palier (%)
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={player.customFairy.bonusPerStep}
                onChange={(e) =>
                  updateCustomFairy({
                    bonusPerStep: Math.max(0, Number.parseFloat(e.target.value) || 0),
                  })
                }
                className="bg-slate-950/80 border border-slate-700 rounded-md px-2 py-1 text-xs font-mono text-white outline-none"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] font-bold uppercase text-pink-200/70">Stat cible</span>
              <select
                value={player.customFairy.targetStat ?? 'lifeStealPct'}
                onChange={(e) =>
                  updateCustomFairy({ targetStat: e.target.value as FairyStatKey })
                }
                className="bg-slate-950/80 border border-slate-700 rounded-md px-1.5 py-1 text-xs text-white outline-none"
              >
                {FAIRY_STAT_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] font-bold uppercase text-pink-200/70">Restriction</span>
              <select
                value={
                  player.customFairy.onlyRanged
                    ? 'dist'
                    : player.customFairy.onlyMelee
                    ? 'cac'
                    : 'all'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  updateCustomFairy({
                    onlyRanged: v === 'dist',
                    onlyMelee: v === 'cac',
                  });
                }}
                className="bg-slate-950/80 border border-slate-700 rounded-md px-1.5 py-1 text-xs text-white outline-none"
              >
                <option value="all">Tous</option>
                <option value="dist">DIST uniq.</option>
                <option value="cac">CAC uniq.</option>
              </select>
            </label>
          </div>
        )}

        {/* Live bonus preview */}
        {(() => {
          const activeCfg =
            player.customFairy ?? FAIRY_PRESETS[player.fairyId ?? 'none'];
          if (!activeCfg || activeCfg.id === 'none') {
            return (
              <div className="text-[10px] text-slate-500">
                Aucune fée équipée.
              </div>
            );
          }
          if (activeCfg.onlyRanged && player.rangeType !== 'dist') {
            return (
              <div className="text-[10px] text-amber-300/90">
                {activeCfg.name} inactive sur un build CAC (effet réservé aux builds DIST).
              </div>
            );
          }
          if (activeCfg.onlyMelee && player.rangeType !== 'cac') {
            return (
              <div className="text-[10px] text-amber-300/90">
                {activeCfg.name} inactive sur un build DIST (effet réservé aux builds CAC).
              </div>
            );
          }
          const targetLabel =
            FAIRY_STAT_OPTIONS.find((o) => o.key === resolved.fairyBonus.targetStat)?.label ??
            resolved.fairyBonus.targetStat;
          return (
            <div className="text-[11px] text-pink-200 bg-pink-500/10 border border-pink-500/20 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
              <span>
                {activeCfg.description}
              </span>
              <span className="font-mono font-black text-pink-300">
                {resolved.fairyBonus.steps} paliers → +{resolved.fairyBonus.bonusPct.toFixed(2)}%{' '}
                {targetLabel}
              </span>
            </div>
          );
        })()}
      </div>

      {/* Skills section */}
      <div className="bg-purple-500/5 border border-purple-500/25 rounded-2xl p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-purple-300">
            Compétences (3 slots libres • L1–100)
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {!simpleMode && (
              <select
                value={maxUnlockedTier}
                onChange={(e) => setMaxUnlockedTier(Number(e.target.value))}
                title="Filtrer la rareté maximale affichée dans les listes"
                className="bg-slate-950 border border-slate-700 rounded-md px-2 py-1 text-[10px] font-bold text-slate-300 outline-none cursor-pointer"
              >
                {RARITIES.map((r) => (
                  <option key={r.key} value={r.index + 1}>
                    Max : {r.label}
                  </option>
                ))}
              </select>
            )}
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) applyTierPreset(Number(e.target.value));
              }}
              title="Remplir les 3 slots avec les 3 sorts d'une rareté"
              className="bg-slate-950 border border-purple-500/30 rounded-md px-2 py-1 text-[10px] font-bold text-purple-200 outline-none cursor-pointer"
            >
              <option value="">Remplir rareté...</option>
              {RARITIES.map((r) => (
                <option key={r.key} value={r.index + 1}>
                  3× {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Ascension, skill dmg, skill tech, skill cdr, bulk level */}
        <div className={`grid grid-cols-2 ${simpleMode ? 'sm:grid-cols-3' : 'sm:grid-cols-5'} gap-2`}>
          <label className="flex flex-col gap-1">
            <span className="text-[9px] font-black uppercase tracking-wider text-purple-300">
              Ascension
            </span>
            <select
              value={player.ascensionLevel}
              onChange={(e) =>
                patch('ascensionLevel', Number(e.target.value) as 0 | 1 | 2 | 3)
              }
              className="bg-slate-950/80 border border-slate-700/80 rounded-lg px-2 py-1 text-xs font-bold text-white outline-none cursor-pointer"
            >
              {ASCENSION_MULTS.map((m, idx) => (
                <option key={idx} value={idx}>
                  Asc. {idx} (×{m.toLocaleString('fr-FR')})
                </option>
              ))}
            </select>
          </label>
          <StatInput
            label="Dégât Comp. %"
            value={player.skillDmgPct}
            onChange={(v) => patch('skillDmgPct', v)}
            bonus={activeFairyTarget === 'skillDmgPct' ? resolved.fairyBonus.bonusPct : undefined}
          />
          {!simpleMode && (
            <StatInput
              label="Tech Comp. %"
              hint="Couche Tech"
              value={player.skillDmgTechPct ?? 0}
              onChange={(v) => patch('skillDmgTechPct', v)}
            />
          )}
          <StatInput
            label="Réduc. CD %"
            hint={simpleMode ? undefined : '7%/slot max'}
            value={player.skillCdrPct}
            onChange={(v) => patch('skillCdrPct', v)}
            bonus={activeFairyTarget === 'skillCdrPct' ? resolved.fairyBonus.bonusPct : undefined}
          />
          {!simpleMode && (
            <label className="flex flex-col gap-1">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                Niv. global
              </span>
              <div className="flex gap-1">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={bulkLevel}
                  onChange={(e) => setBulkLevel(Number.parseInt(e.target.value, 10) || 1)}
                  className="w-full min-w-0 bg-slate-950/80 border border-slate-700/80 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => applyBulkLevel(bulkLevel)}
                  className="px-2 rounded-lg bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-[10px] font-black text-purple-200 transition cursor-pointer"
                  title="Appliquer ce niveau aux 3 slots"
                >
                  OK
                </button>
              </div>
            </label>
          )}
        </div>

        {/* 3 independent skill slots */}
        <div className="space-y-2">
          {slots.map((slot, idx) => {
            const def = slot.id && slot.id !== 'none' ? SKILLS_DB[slot.id.toLowerCase()] : null;
            const resolvedSkill = def
              ? resolved.skills.find((rs) => rs.id === def.id)
              : undefined;
            const rarity = def ? RARITIES[def.tier - 1] : null;
            const kindMeta = def ? SKILL_KIND_LABEL[def.kind] : null;

            return (
              <div
                key={idx}
                className="bg-slate-950/65 border border-slate-800 rounded-xl p-2 space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black text-slate-500 w-5 text-center shrink-0">
                    S{idx + 1}
                  </span>
                  <select
                    value={slot.id || 'none'}
                    onChange={(e) =>
                      updateSlot(idx, { ...slot, id: e.target.value })
                    }
                    style={rarity ? { borderColor: `${rarity.color}55` } : undefined}
                    className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-bold text-white outline-none cursor-pointer"
                  >
                    <option value="none">Aucune compétence</option>
                    {RARITIES.map((r) => {
                      const tier = r.index + 1;
                      const tierSkills = ALL_SKILLS.filter((s) => s.tier === tier);
                      if (
                        tier > maxUnlockedTier &&
                        !tierSkills.some((s) => s.id === slot.id)
                      ) {
                        return null;
                      }
                      return (
                        <optgroup key={r.key} label={`T${tier} — ${r.label}`}>
                          {tierSkills.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({SKILL_KIND_LABEL[s.kind].label})
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[9px] font-bold text-slate-500 uppercase">Niv</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      disabled={!def}
                      value={slot.level}
                      onChange={(e) =>
                        updateSlot(idx, {
                          ...slot,
                          level: Math.max(
                            1,
                            Math.min(100, Number.parseInt(e.target.value, 10) || 1)
                          ),
                        })
                      }
                      className="w-14 bg-slate-900 border border-slate-700 disabled:opacity-40 rounded-lg px-1.5 py-1.5 text-xs font-mono font-bold text-white text-center outline-none"
                    />
                  </div>
                </div>

                {def && kindMeta && resolvedSkill && (
                  <div className="flex items-center gap-2 flex-wrap pl-7 text-[10px]">
                    <span
                      className="font-black"
                      style={{ color: rarity?.color ?? '#fff' }}
                    >
                      {rarity?.label}
                    </span>
                    <span className={`px-1.5 py-0.25 rounded border font-bold ${kindMeta.color}`}>
                      {kindMeta.label}
                    </span>
                    <span className="text-slate-400 font-mono">
                      CD <strong className="text-white">{resolvedSkill.cd.toFixed(2)}s</strong>
                      {resolvedSkill.duration > 0 && ` (+${resolvedSkill.duration}s)`}
                    </span>
                    {resolvedSkill.dmg > 0 && (
                      <span className="text-rose-300 font-mono font-bold">
                        {def.kind === 'buff_atk' || def.kind === 'buff_atk_hp' ? '+ATK ' : 'DMG '}
                        {formatNumber(resolvedSkill.dmg)}
                      </span>
                    )}
                    {resolvedSkill.hp > 0 && (
                      <span className="text-emerald-300 font-mono font-bold">
                        +PV {formatNumber(resolvedSkill.hp)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Theoretical stats */}
      {simpleMode ? (
        <div className="grid grid-cols-3 gap-2">
          <StatTile label="DPS effectif" value={formatNumber(theoretics.dpsTotal)} color="text-rose-400" />
          <StatTile label="Survie / s" value={formatNumber(theoretics.sustainPerSec)} color="text-emerald-400" />
          <StatTile label="PV en combat" value={formatNumber(resolved.maxHp)} color="text-cyan-300" />
        </div>
      ) : (
        <div>
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center justify-between">
            <span>Statistiques théoriques (hors compétences)</span>
            <span className="font-mono text-[9px] text-slate-600">
              vs Bloc adv. {opponentBlockPct.toFixed(1)}%
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <StatTile label="Attaque / s" value={theoretics.attacksPerSec.toFixed(3)} color="text-white" />
            <StatTile label="Dégât Base" value={formatNumber(theoretics.baseHitDmg)} color="text-slate-200" />
            <StatTile label="Dégât CC" value={formatNumber(theoretics.critHitDmg)} color="text-amber-300" />
            <StatTile label="Dégât / Cycle" value={formatNumber(theoretics.avgDmgPerCycle)} color="text-orange-300" />
            <StatTile label="DPS Brut" value={formatNumber(theoRaw)} color="text-rose-300" />
            <StatTile label="DPS vs Adv." value={formatNumber(theoretics.dpsTotal)} color="text-rose-400" />
            <StatTile label="Survie / s" value={formatNumber(theoretics.sustainPerSec)} color="text-emerald-400" />
            <StatTile label="PV Total (×5)" value={formatNumber(resolved.maxHp)} color="text-cyan-300" />
          </div>
        </div>
      )}
    </div>
  );
}

function StatInput({
  label,
  hint,
  value,
  bonus,
  badge,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  bonus?: number;
  badge?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 truncate">
          {label}
        </span>
        {hint && <span className="text-[8px] font-bold text-slate-500 shrink-0">{hint}</span>}
        {badge && (
          <span className="text-[8px] font-black text-amber-300 bg-amber-500/15 px-1 rounded shrink-0">
            {badge}
          </span>
        )}
      </div>
      <div className="relative">
        <input
          type="number"
          step="any"
          value={value}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            onChange(Number.isFinite(v) ? v : 0);
          }}
          className="w-full bg-slate-950/80 border border-slate-700/80 focus:border-indigo-500 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white outline-none transition"
        />
        {bonus !== undefined && bonus > 0 && (
          <span
            title="Bonus ajouté par la fée active"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono font-black text-pink-300 bg-pink-500/20 px-1 rounded pointer-events-none"
          >
            +{bonus.toFixed(1)}%
          </span>
        )}
      </div>
    </label>
  );
}

function StatTile({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="bg-slate-950/70 border border-slate-800/90 rounded-xl px-2 py-2 text-center">
      <div className={`text-xs font-mono font-black ${color}`}>{value}</div>
      <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500 mt-0.5 truncate">
        {label}
      </div>
    </div>
  );
}
