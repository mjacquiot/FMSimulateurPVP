import { useState } from 'react';
import { BookmarkPlus, Copy, Sparkles, Trash2, X } from 'lucide-react';
import { FAIRY_PRESETS } from '../data/fairies';
import { formatNumber, type PlayerInput } from '../engine';
import { BUILT_IN_PRESETS, type FighterPreset } from '../utils/presets';

export interface PresetManagerModalProps {
  open: boolean;
  onClose: () => void;
  userPresets: FighterPreset[];
  p1: PlayerInput;
  p2: PlayerInput;
  onLoadPreset: (target: 'p1' | 'p2', preset: FighterPreset) => void;
  onSavePreset: (source: 'p1' | 'p2', name: string) => void;
  onDuplicatePreset: (preset: FighterPreset) => void;
  onDeletePreset: (id: string) => void;
}

export function PresetManagerModal({
  open,
  onClose,
  userPresets,
  p1,
  p2,
  onLoadPreset,
  onSavePreset,
  onDuplicatePreset,
  onDeletePreset,
}: PresetManagerModalProps) {
  const [saveName, setSaveName] = useState('');
  const [saveSource, setSaveSource] = useState<'p1' | 'p2'>('p1');

  if (!open) return null;

  const handleSave = () => {
    const fallbackName =
      saveSource === 'p1' ? p1.name || 'Build J1' : p2.name || 'Build J2';
    onSavePreset(saveSource, saveName.trim() || fallbackName);
    setSaveName('');
  };

  const renderPresetRow = (preset: FighterPreset) => {
    const fairyName =
      preset.player.customFairy?.name ??
      FAIRY_PRESETS[preset.player.fairyId ?? 'none']?.name ??
      'Aucune';
    const isCac = preset.player.rangeType === 'cac';
    return (
      <div
        key={preset.id}
        className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-black text-white truncate">{preset.name}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                isCac
                  ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                  : 'bg-red-500/20 text-red-300 border border-red-500/30'
              }`}
            >
              {isCac ? 'CAC' : 'DIST'}
            </span>
            {preset.builtIn && (
              <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                Intégré
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-400 font-mono flex-wrap">
            <span>ATK {formatNumber(preset.player.baseDmg)}</span>
            <span>PV {formatNumber(preset.player.hpBase)}</span>
            <span>Asc. {preset.player.ascensionLevel}</span>
            <span className="flex items-center gap-1 text-pink-300 font-sans font-bold">
              <Sparkles className="w-3 h-3" />
              {fairyName}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => onLoadPreset('p1', preset)}
            className="px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/30 transition cursor-pointer"
          >
            → J1
          </button>
          <button
            type="button"
            onClick={() => onLoadPreset('p2', preset)}
            className="px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/30 transition cursor-pointer"
          >
            → J2
          </button>
          <button
            type="button"
            onClick={() => onDuplicatePreset(preset)}
            title="Dupliquer dans mes presets"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          {!preset.builtIn && (
            <button
              type="button"
              onClick={() => onDeletePreset(preset.id)}
              title="Supprimer"
              className="p-1.5 rounded-lg text-rose-400 hover:text-rose-200 bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/25 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-black uppercase tracking-wider text-white">
              Gestionnaire de Presets
            </h2>
            <p className="text-[11px] text-slate-400">
              Sauvegarde locale (<code className="text-slate-300">localStorage</code>) & builds V2 prêts à l’emploi
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 custom-scroll">
          {/* Save current fighter */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
              <BookmarkPlus className="w-3.5 h-3.5" />
              Sauvegarder un combattant actuel
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={saveSource}
                onChange={(e) => setSaveSource(e.target.value as 'p1' | 'p2')}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold text-white outline-none"
              >
                <option value="p1">Source : Joueur 1 ({p1.name || 'J1'})</option>
                <option value="p2">Source : Joueur 2 ({p2.name || 'J2'})</option>
              </select>
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                }}
                placeholder="Nom du preset (ex: Mon Ranger GdC)"
                className="flex-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={handleSave}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </div>

          {/* User presets */}
          <div className="space-y-2">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Mes presets ({userPresets.length})
            </h3>
            {userPresets.length === 0 ? (
              <div className="text-xs text-slate-500 italic bg-slate-950/40 border border-dashed border-slate-800 rounded-xl p-4 text-center">
                Aucun preset personnel sauvegardé pour l’instant.
              </div>
            ) : (
              <div className="space-y-2">{userPresets.map(renderPresetRow)}</div>
            )}
          </div>

          {/* Built-in presets */}
          <div className="space-y-2">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-indigo-400">
              Presets intégrés V2 ({BUILT_IN_PRESETS.length})
            </h3>
            <div className="space-y-2">{BUILT_IN_PRESETS.map(renderPresetRow)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
