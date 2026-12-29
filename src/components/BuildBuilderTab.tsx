import { useEffect, useMemo, useState } from 'react';
import { Hammer, RotateCcw, Send, Sparkles } from 'lucide-react';
import { FAIRY_PRESETS } from '../data/fairies';
import {
  AGES,
  ASCENSION_MULTS,
  EQUIPMENT_SLOTS,
  GUILD_TECH_COMBAT_NODES,
  MOUNTS_DB,
  PETS_DB,
  PLAYER_TECH_COMBAT_NODES,
  RARITIES,
  SETS_DB,
  SKINS_CATALOG,
  type EquipmentSlot,
} from '../data/generated';
import {
  buildToPlayerInput,
  computeFullBuild,
  computeSkinInventoryTotals,
  createDefaultFullBuild,
  formatNumber,
  getEquipmentSubstatSlots,
  getPetSubstatSlots,
  type FullBuildConfig,
  type PlayerInput,
  type SkinInventoryEntry,
  type SubstatKey,
  type SubstatRollEntry,
} from '../engine';

const STORAGE_KEY = 'forge_master_v5_builder';
const SKIN_INV_KEY = 'forge_master_v5_skin_inv';

const SUBSTAT_OPTIONS: Array<{ key: SubstatKey; label: string; max: number }> = [
  { key: 'critChancePct', label: 'Chance CC %', max: 12 },
  { key: 'critDmgPct', label: 'Dégât CC %', max: 80 },
  { key: 'blockPct', label: 'Bloc %', max: 5 },
  { key: 'lifeStealPct', label: 'Vol de vie %', max: 20 },
  { key: 'doubleChancePct', label: 'Double %', max: 20 },
  { key: 'attackSpeedPct', label: 'Vit. Attq %', max: 40 },
  { key: 'damageMultiPct', label: 'Dégât Tot %', max: 15 },
  { key: 'meleeDmgPct', label: 'Dégât CAC %', max: 50 },
  { key: 'rangedDmgPct', label: 'Dégât DIST %', max: 15 },
  { key: 'hpPct', label: 'Santé %', max: 15 },
  { key: 'skillDmgPct', label: 'Dégât Comp %', max: 30 },
  { key: 'skillCdrPct', label: 'Réduc CD %', max: 7 },
  { key: 'regenPct', label: 'Regen %', max: 4 },
];

type Section = 'equipment' | 'companions' | 'skins' | 'tech';

function loadBuilderState(): FullBuildConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultFullBuild();
    const parsed = JSON.parse(raw) as Partial<FullBuildConfig>;
    const def = createDefaultFullBuild();
    const equipment = { ...def.equipment };
    if (parsed.equipment && typeof parsed.equipment === 'object') {
      for (const slot of EQUIPMENT_SLOTS) {
        const s = parsed.equipment[slot];
        if (s && typeof s === 'object') {
          equipment[slot] = {
            age: Number.isFinite(s.age) ? Math.max(0, Math.min(12, Math.floor(s.age))) : def.equipment[slot].age,
            level: Number.isFinite(s.level) ? Math.max(1, Math.min(98, Math.round(s.level))) : def.equipment[slot].level,
            ascension: ([0, 1, 2, 3].includes(s.ascension) ? s.ascension : 0) as 0 | 1 | 2 | 3,
            substats: Array.isArray(s.substats) ? s.substats : [],
          };
        }
      }
    }
    const pets =
      Array.isArray(parsed.pets) && parsed.pets.length > 0
        ? [0, 1, 2].map((idx) => {
            const p = parsed.pets?.[idx];
            if (!p || typeof p !== 'object') return def.pets[idx];
            return {
              petId: typeof p.petId === 'string' ? p.petId : '',
              level: Number.isFinite(p.level) ? Math.max(1, Math.min(100, Math.round(p.level))) : 1,
              ascension: ([0, 1, 2, 3].includes(p.ascension) ? p.ascension : 0) as 0 | 1 | 2 | 3,
              substats: Array.isArray(p.substats) ? p.substats : [],
            };
          })
        : def.pets;
    const mount =
      parsed.mount && typeof parsed.mount === 'object'
        ? {
            mountId: typeof parsed.mount.mountId === 'string' ? parsed.mount.mountId : '',
            level: Number.isFinite(parsed.mount.level) ? Math.max(1, Math.min(100, Math.round(parsed.mount.level))) : 1,
            ascension: ([0, 1, 2, 3].includes(parsed.mount.ascension) ? parsed.mount.ascension : 0) as 0 | 1 | 2 | 3,
            substats: Array.isArray(parsed.mount.substats) ? parsed.mount.substats : [],
          }
        : def.mount;
    return {
      ...def,
      style: parsed.style === 'cac' || parsed.style === 'dist' ? parsed.style : def.style,
      weaponId: typeof parsed.weaponId === 'string' ? parsed.weaponId : null,
      fairyId: typeof parsed.fairyId === 'string' ? parsed.fairyId : def.fairyId,
      ascensionLevel: ([0, 1, 2, 3].includes(parsed.ascensionLevel as number)
        ? parsed.ascensionLevel
        : def.ascensionLevel) as 0 | 1 | 2 | 3,
      skills: Array.isArray(parsed.skills) ? parsed.skills.slice(0, 3) : def.skills,
      equipment,
      pets,
      mount,
      skins: {
        totalSkinDmgPct: Number.isFinite(parsed.skins?.totalSkinDmgPct) ? parsed.skins!.totalSkinDmgPct : 0,
        totalSkinHpPct: Number.isFinite(parsed.skins?.totalSkinHpPct) ? parsed.skins!.totalSkinHpPct : 0,
        activeSetIds: Array.isArray(parsed.skins?.activeSetIds) ? parsed.skins!.activeSetIds : [],
      },
      skillPassives: { ...def.skillPassives, ...(parsed.skillPassives ?? {}) },
      playerTech: { ...def.playerTech, ...(parsed.playerTech ?? {}) },
      guildTech: { ...def.guildTech, ...(parsed.guildTech ?? {}) },
      applyClanWarTech: Boolean(parsed.applyClanWarTech),
    };
  } catch {
    return createDefaultFullBuild();
  }
}

export interface BuildBuilderTabProps {
  onApplyToP1: (player: PlayerInput, label: string) => void;
  onApplyToP2: (player: PlayerInput, label: string) => void;
  onApplyGlobalTech: (moveSpeed: number, rangeBonus: number) => void;
}

export function BuildBuilderTab({
  onApplyToP1,
  onApplyToP2,
  onApplyGlobalTech,
}: BuildBuilderTabProps) {
  const [config, setConfig] = useState<FullBuildConfig>(() => loadBuilderState());
  const [section, setSection] = useState<Section>('equipment');
  const [bulkAge, setBulkAge] = useState(9);
  const [bulkLevel, setBulkLevel] = useState(50);
  const [skinInvOpen, setSkinInvOpen] = useState(false);
  const [skinInv, setSkinInv] = useState<Record<string, SkinInventoryEntry>>(() => {
    try {
      const raw = localStorage.getItem(SKIN_INV_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const migrated: Record<string, SkinInventoryEntry> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'number' && v > 0) {
          // Soft migration from legacy numeric format
          migrated[k] = { stat: 'dmg', level: Math.max(1, Math.min(5, Math.round(v))) };
        } else if (v && typeof v === 'object') {
          const obj = v as { stat?: unknown; level?: unknown };
          const lvl = Number(obj.level);
          if (Number.isFinite(lvl) && lvl > 0) {
            migrated[k] = {
              stat: obj.stat === 'hp' ? 'hp' : 'dmg',
              level: Math.max(1, Math.min(5, Math.round(lvl))),
            };
          }
        }
      }
      return migrated;
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SKIN_INV_KEY, JSON.stringify(skinInv));
    } catch {
      // Ignore storage errors
    }
  }, [skinInv]);

  const applySkinInventoryTotals = () => {
    const totals = computeSkinInventoryTotals(skinInv);
    setConfig((prev) => ({
      ...prev,
      skins: {
        ...prev.skins,
        totalSkinDmgPct: totals.totalSkinDmgPct,
        totalSkinHpPct: totals.totalSkinHpPct,
      },
    }));
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage errors
    }
  }, [config]);

  const breakdown = useMemo(() => computeFullBuild(config), [config]);

  const patchEquipment = (
    slot: EquipmentSlot,
    partial: Partial<FullBuildConfig['equipment'][EquipmentSlot]>
  ) => {
    setConfig((prev) => ({
      ...prev,
      equipment: {
        ...prev.equipment,
        [slot]: { ...prev.equipment[slot], ...partial },
      },
    }));
  };

  const alignAllEquipment = () => {
    setConfig((prev) => {
      const nextEq = { ...prev.equipment };
      for (const slot of EQUIPMENT_SLOTS) {
        nextEq[slot] = { ...nextEq[slot], age: bulkAge, level: bulkLevel };
      }
      return { ...prev, equipment: nextEq };
    });
  };

  const setAllTech = (mode: 'zero' | 'half' | 'max') => {
    setConfig((prev) => {
      const playerTech: Record<string, number> = {};
      for (const n of PLAYER_TECH_COMBAT_NODES) {
        playerTech[n.key] =
          mode === 'zero' ? 0 : mode === 'half' ? Math.floor(n.maxLevel / 2) : n.maxLevel;
      }
      const guildTech: Record<string, number> = {};
      for (const n of GUILD_TECH_COMBAT_NODES) {
        guildTech[n.key] =
          mode === 'zero' ? 0 : mode === 'half' ? Math.floor(n.maxLevel / 2) : n.maxLevel;
      }
      return { ...prev, playerTech, guildTech };
    });
  };

  const sendTo = (target: 'p1' | 'p2') => {
    const player = buildToPlayerInput(config, breakdown, `Build ${AGES[config.equipment.Weapon.age]?.label ?? 'V2'}`);
    if (target === 'p1') onApplyToP1(player, 'Build Builder');
    else onApplyToP2(player, 'Build Builder');
  };

  return (
    <section className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-5 items-start">
      <div className="space-y-4">
        {/* Header & Section Tabs */}
        <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <Hammer className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-sm font-black uppercase tracking-widest text-white">
                  Constructeur de Build complet (V2)
                </h2>
                <p className="text-[11px] text-slate-400">
                  8 équipements • 34 Pets • 21 Montures • 33 Sets • Passifs • Arbres Tech Joueur & Guilde
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={config.style}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, style: e.target.value as 'cac' | 'dist' }))
                }
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white"
              >
                <option value="dist">DIST</option>
                <option value="cac">CAC (+60% Arme)</option>
              </select>
              <select
                value={config.fairyId}
                onChange={(e) => setConfig((prev) => ({ ...prev, fairyId: e.target.value }))}
                className="bg-slate-950 border border-pink-500/30 rounded-lg px-2.5 py-1.5 text-xs font-bold text-pink-200"
              >
                {Object.values(FAIRY_PRESETS).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setConfig(createDefaultFullBuild())}
                title="Réinitialiser le build"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {(
              [
                ['equipment', 'Équipement (8)'],
                ['companions', 'Pets & Monture'],
                ['skins', 'Skins, Sets & Passifs'],
                ['tech', 'Arbres Tech'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                  section === id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Section 1: Equipment */}
        {section === 'equipment' && (
          <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                8 Slots d’équipement (unlock substats : Âge 0–2 → 0, 3–6 → 1, 7–12 → 2)
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={bulkAge}
                  onChange={(e) => setBulkAge(Number(e.target.value))}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[10px] font-bold text-white"
                >
                  {AGES.map((a) => (
                    <option key={a.key} value={a.index}>
                      Âge {a.index} {a.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={98}
                  value={bulkLevel}
                  onChange={(e) => setBulkLevel(Math.max(1, Math.min(98, Number.parseInt(e.target.value, 10) || 1)))}
                  className="w-14 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1 text-[10px] font-mono text-white text-center"
                />
                <button
                  type="button"
                  onClick={alignAllEquipment}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 text-[10px] font-black uppercase cursor-pointer"
                >
                  Tout aligner
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {EQUIPMENT_SLOTS.map((slot) => {
                const slotCfg = config.equipment[slot];
                const unlocked = getEquipmentSubstatSlots(slotCfg.age);
                return (
                  <div
                    key={slot}
                    className="bg-slate-950/65 border border-slate-800 rounded-2xl p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase text-white">{slot}</span>
                      <span className="text-[10px] font-mono text-cyan-300">
                        {unlocked} substat{unlocked > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <select
                        value={slotCfg.age}
                        onChange={(e) => patchEquipment(slot, { age: Number(e.target.value) })}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-[11px] text-white"
                      >
                        {AGES.map((a) => (
                          <option key={a.key} value={a.index}>
                            {a.index} {a.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={98}
                        value={slotCfg.level}
                        title="Niveau (1–98)"
                        onChange={(e) =>
                          patchEquipment(slot, {
                            level: Math.max(1, Math.min(98, Number.parseInt(e.target.value, 10) || 1)),
                          })
                        }
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono text-white text-center"
                      />
                      <select
                        value={slotCfg.ascension}
                        onChange={(e) =>
                          patchEquipment(slot, { ascension: Number(e.target.value) as 0 | 1 | 2 | 3 })
                        }
                        className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-[11px] text-white"
                      >
                        {ASCENSION_MULTS.map((m, idx) => (
                          <option key={idx} value={idx}>
                            A{idx} (×{m >= 1000 ? `${m / 1000}K` : m})
                          </option>
                        ))}
                      </select>
                    </div>
                    <SubstatEditor
                      unlocked={unlocked}
                      entries={slotCfg.substats}
                      onChange={(substats) => patchEquipment(slot, { substats })}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Section 2: Pets & Mount */}
        {section === 'companions' && (
          <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-purple-300">
              Pets (3 slots • Common–Epic = 1 substat, Legendary–Eternal = 2)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {config.pets.map((pSlot, idx) => {
                const def = PETS_DB.find((p) => p.id === pSlot.petId);
                const unlocked = def ? getPetSubstatSlots(def.rarity) : 0;
                return (
                  <div
                    key={idx}
                    className="bg-slate-950/65 border border-slate-800 rounded-2xl p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs font-black text-white">
                      <span>Pet #{idx + 1}</span>
                      {def && <span className="text-[10px] text-purple-300">{def.type}</span>}
                    </div>
                    <select
                      value={pSlot.petId}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          pets: prev.pets.map((p, i) =>
                            i === idx ? { ...p, petId: e.target.value } : p
                          ),
                        }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                    >
                      <option value="">Aucun pet</option>
                      {PETS_DB.map((p) => (
                        <option key={p.id} value={p.id}>
                          [{p.rarity}] {p.name} ({p.type})
                        </option>
                      ))}
                    </select>
                    {def && (
                      <>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={pSlot.level}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                pets: prev.pets.map((p, i) =>
                                  i === idx
                                    ? { ...p, level: Math.max(1, Math.min(100, Number.parseInt(e.target.value, 10) || 1)) }
                                    : p
                                ),
                              }))
                            }
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono text-white text-center"
                          />
                          <select
                            value={pSlot.ascension}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                pets: prev.pets.map((p, i) =>
                                  i === idx ? { ...p, ascension: Number(e.target.value) as 0 | 1 | 2 | 3 } : p
                                ),
                              }))
                            }
                            className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-[11px] text-white"
                          >
                            {ASCENSION_MULTS.map((_, aIdx) => (
                              <option key={aIdx} value={aIdx}>
                                Asc. {aIdx}
                              </option>
                            ))}
                          </select>
                        </div>
                        <SubstatEditor
                          unlocked={unlocked}
                          entries={pSlot.substats}
                          onChange={(substats) =>
                            setConfig((prev) => ({
                              ...prev,
                              pets: prev.pets.map((p, i) => (i === idx ? { ...p, substats } : p)),
                            }))
                          }
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                  Monture (1 slot • 21 modèles)
                </h3>
                <span className="text-[10px] font-mono text-slate-400">
                  ColliderRadius : <strong className="text-white">{breakdown.mountColliderRadius}</strong>
                </span>
              </div>
              <div className="bg-slate-950/65 border border-slate-800 rounded-2xl p-3 grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
                <div className="space-y-2">
                  <select
                    value={config.mount.mountId}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        mount: { ...prev.mount, mountId: e.target.value },
                      }))
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                  >
                    <option value="">Aucune monture</option>
                    {MOUNTS_DB.map((m) => (
                      <option key={m.id} value={m.id}>
                        [{m.rarity}] Monture #{m.idNum} (r={m.colliderRadius})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={config.mount.level}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          mount: {
                            ...prev.mount,
                            level: Math.max(1, Math.min(100, Number.parseInt(e.target.value, 10) || 1)),
                          },
                        }))
                      }
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white text-center"
                    />
                    <select
                      value={config.mount.ascension}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          mount: { ...prev.mount, ascension: Number(e.target.value) as 0 | 1 | 2 | 3 },
                        }))
                      }
                      className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-xs text-white"
                    >
                      {ASCENSION_MULTS.map((_, aIdx) => (
                        <option key={aIdx} value={aIdx}>
                          Asc. {aIdx}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="md:col-span-2">
                  <SubstatEditor
                    unlocked={config.mount.mountId ? 2 : 0}
                    entries={config.mount.substats}
                    onChange={(substats) =>
                      setConfig((prev) => ({
                        ...prev,
                        mount: { ...prev.mount, substats },
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section 3: Skins, Sets & Skill Passives */}
        {section === 'skins' && (
          <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-black uppercase text-slate-400">
                  Bonus total Skins Dégâts (%)
                </span>
                <input
                  type="number"
                  value={config.skins.totalSkinDmgPct}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      skins: { ...prev.skins, totalSkinDmgPct: Number.parseFloat(e.target.value) || 0 },
                    }))
                  }
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-black uppercase text-slate-400">
                  Bonus total Skins PV (%)
                </span>
                <input
                  type="number"
                  value={config.skins.totalSkinHpPct}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      skins: { ...prev.skins, totalSkinHpPct: Number.parseFloat(e.target.value) || 0 },
                    }))
                  }
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-white"
                />
              </label>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSkinInvOpen((v) => !v)}
                  className="text-[10px] font-black uppercase tracking-widest text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  {skinInvOpen ? '▼' : '▶'} Inventaire individuel de skins ({Object.keys(skinInv).length} / {SKINS_CATALOG.length})
                </button>
                <button
                  type="button"
                  onClick={applySkinInventoryTotals}
                  className="px-2.5 py-1 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/40 text-cyan-200 border border-cyan-500/30 text-[10px] font-black uppercase cursor-pointer"
                >
                  Appliquer le total
                </button>
              </div>
              {skinInvOpen && (
                <div className="space-y-1.5">
                  <div className="text-[10px] text-slate-400">
                    Règle <code className="text-slate-300">V2/SkinsLibrary.json</code> : <strong className="text-cyan-200">MaxStatCount = 1</strong> — chaque skin apporte soit <strong>DMG</strong> soit <strong>PV</strong>.
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto custom-scroll pr-1">
                    {SKINS_CATALOG.map((s) => {
                      const entry = skinInv[s.id];
                      const active = Boolean(entry && entry.level > 0);
                      return (
                        <div
                          key={s.id}
                          className={`px-2 py-1.5 rounded-lg border text-[10px] flex items-center justify-between gap-1 ${
                            active
                              ? 'bg-cyan-500/15 border-cyan-500/40 text-white'
                              : 'bg-slate-950/60 border-slate-800 text-slate-400'
                          }`}
                        >
                          <label className="flex items-center gap-1 cursor-pointer truncate flex-1">
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() =>
                                setSkinInv((prev) => {
                                  const next = { ...prev };
                                  if (active) delete next[s.id];
                                  else next[s.id] = { stat: 'dmg', level: 1 };
                                  return next;
                                })
                              }
                              className="accent-cyan-500"
                            />
                            <span className="truncate font-mono">{s.id}</span>
                          </label>
                          {active && entry && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setSkinInv((prev) => ({
                                    ...prev,
                                    [s.id]: {
                                      ...entry,
                                      stat: entry.stat === 'dmg' ? 'hp' : 'dmg',
                                    },
                                  }))
                                }
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black cursor-pointer ${
                                  entry.stat === 'dmg'
                                    ? 'bg-rose-500/25 text-rose-200 border border-rose-500/30'
                                    : 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/30'
                                }`}
                                title="Basculer entre Dégâts et PV (MaxStatCount = 1)"
                              >
                                {entry.stat === 'dmg' ? 'DMG' : 'PV'}
                              </button>
                              <select
                                value={entry.level}
                                aria-label={`Niveau skin ${s.id}`}
                                onChange={(e) =>
                                  setSkinInv((prev) => ({
                                    ...prev,
                                    [s.id]: { ...entry, level: Number(e.target.value) },
                                  }))
                                }
                                className="bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-[9px] font-mono text-cyan-200"
                              >
                                {[1, 2, 3, 4, 5].map((lv) => (
                                  <option key={lv} value={lv}>
                                    L{lv}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-pink-300">
                Sets actifs ({config.skins.activeSetIds.length} / {SETS_DB.length})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-48 overflow-y-auto custom-scroll">
                {SETS_DB.map((s) => {
                  const checked = config.skins.activeSetIds.includes(s.id);
                  const dSum = s.tiers.reduce((a, t) => a + t.dmgPct, 0);
                  const hSum = s.tiers.reduce((a, t) => a + t.hpPct, 0);
                  return (
                    <label
                      key={s.id}
                      className={`px-2 py-1.5 rounded-lg border text-[10px] flex items-center gap-1.5 cursor-pointer transition ${
                        checked
                          ? 'bg-pink-500/15 border-pink-500/40 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setConfig((prev) => ({
                            ...prev,
                            skins: {
                              ...prev.skins,
                              activeSetIds: checked
                                ? prev.skins.activeSetIds.filter((id) => id !== s.id)
                                : [...prev.skins.activeSetIds, s.id],
                            },
                          }))
                        }
                        className="accent-pink-500"
                      />
                      <span className="truncate font-bold flex-1">{s.id}</span>
                      <span className="font-mono text-[9px] text-pink-300">
                        +{dSum.toFixed(0)}/{hSum.toFixed(0)}%
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-800">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-purple-300">
                Passifs de Compétences (9 raretés)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {RARITIES.map((r) => {
                  const pCfg = config.skillPassives[r.key];
                  return (
                    <div
                      key={r.key}
                      className="bg-slate-950/65 border border-slate-800 rounded-xl p-2.5 space-y-1.5"
                    >
                      <div className="text-[11px] font-black" style={{ color: r.color }}>
                        {r.label}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-500">Nb (0-3)</span>
                          <input
                            type="number"
                            min={0}
                            max={3}
                            value={pCfg.ownedCount}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                skillPassives: {
                                  ...prev.skillPassives,
                                  [r.key]: {
                                    ...pCfg,
                                    ownedCount: Math.max(0, Math.min(3, Number.parseInt(e.target.value, 10) || 0)),
                                  },
                                },
                              }))
                            }
                            className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-mono text-white text-center"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-500">Niv.</span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={pCfg.avgLevel}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                skillPassives: {
                                  ...prev.skillPassives,
                                  [r.key]: {
                                    ...pCfg,
                                    avgLevel: Math.max(1, Math.min(100, Number.parseInt(e.target.value, 10) || 1)),
                                  },
                                },
                              }))
                            }
                            className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-mono text-white text-center"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-500">Asc.</span>
                          <select
                            value={pCfg.ascension}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                skillPassives: {
                                  ...prev.skillPassives,
                                  [r.key]: { ...pCfg, ascension: Number(e.target.value) as 0 | 1 | 2 | 3 },
                                },
                              }))
                            }
                            className="bg-slate-900 border border-slate-700 rounded px-1 py-1 text-white"
                          >
                            {[0, 1, 2, 3].map((a) => (
                              <option key={a} value={a}>
                                A{a}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Section 4: Tech Trees */}
        {section === 'tech' && (
          <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <label className="flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.applyClanWarTech}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, applyClanWarTech: e.target.checked }))
                  }
                  className="accent-amber-500"
                />
                Appliquer ClanWarDamage / ClanWarHealth
              </label>
              <div className="flex gap-1.5">
                {(['zero', 'half', 'max'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setAllTech(m)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-black uppercase text-slate-200 cursor-pointer"
                  >
                    {m === 'zero' ? 'Tout 0%' : m === 'half' ? 'Tout 50%' : 'Tout Max'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-blue-400">
                  Tech Tree Joueur ({PLAYER_TECH_COMBAT_NODES.length} nœuds combat)
                </h3>
                <div className="space-y-1.5 max-h-96 overflow-y-auto custom-scroll pr-1">
                  {PLAYER_TECH_COMBAT_NODES.map((node) => {
                    const lv = config.playerTech[node.key] ?? 0;
                    const val = node.cumulativeValues[Math.min(lv, node.maxLevel)] ?? 0;
                    return (
                      <div
                        key={node.key}
                        className="bg-slate-950/65 border border-slate-800 rounded-xl px-3 py-1.5 flex items-center gap-2 text-[11px]"
                      >
                        <span className="flex-1 text-slate-200 font-semibold truncate">
                          {node.label}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={node.maxLevel}
                          value={lv}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              playerTech: { ...prev.playerTech, [node.key]: Number(e.target.value) },
                            }))
                          }
                          className="w-24 accent-blue-500"
                        />
                        <span className="w-16 text-right font-mono text-blue-300">
                          {lv}/{node.maxLevel} (+{(val * 100).toFixed(0)}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                  Tech Tree Guilde ({GUILD_TECH_COMBAT_NODES.length} nœuds combat)
                </h3>
                <div className="space-y-1.5 max-h-96 overflow-y-auto custom-scroll pr-1">
                  {GUILD_TECH_COMBAT_NODES.map((node) => {
                    const lv = config.guildTech[node.key] ?? 0;
                    const val = lv * node.valuePerLevel;
                    const display =
                      node.key === 'PlayerAttackRange' || node.category === 'ClanWar'
                        ? `+${val}`
                        : `+${(val * 100).toFixed(0)}%`;
                    return (
                      <div
                        key={node.key}
                        className="bg-slate-950/65 border border-slate-800 rounded-xl px-3 py-1.5 flex items-center gap-2 text-[11px]"
                      >
                        <span className="flex-1 text-slate-200 font-semibold truncate">
                          {node.label}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={node.maxLevel}
                          value={lv}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              guildTech: { ...prev.guildTech, [node.key]: Number(e.target.value) },
                            }))
                          }
                          className="w-24 accent-emerald-500"
                        />
                        <span className="w-16 text-right font-mono text-emerald-300">
                          {lv}/{node.maxLevel} ({display})
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Build Breakdown Panel */}
      <aside className="bg-slate-900/85 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4 xl:sticky xl:top-5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" />
            Synthèse Build V2
          </h3>
          <span className="text-[10px] font-mono text-slate-400">
            {breakdown.substatSlotCount}/{breakdown.unlockedSlotCount} substats
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2.5">
            <div className="text-base font-black font-mono text-rose-400">
              {formatNumber(breakdown.totalBaseDmg)}
            </div>
            <div className="text-[9px] font-bold uppercase text-slate-500">ATK Base</div>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2.5">
            <div className="text-base font-black font-mono text-emerald-400">
              {formatNumber(breakdown.totalBaseHp)}
            </div>
            <div className="text-[9px] font-bold uppercase text-slate-500">PV Base (avant ×5)</div>
          </div>
        </div>

        <div className="space-y-1 text-[11px] font-mono border-y border-slate-800 py-3">
          <SourceRow label="Équipement (8)" dmg={breakdown.equipDmg} hp={breakdown.equipHp} />
          <SourceRow label="Pets (3)" dmg={breakdown.petDmg} hp={breakdown.petHp} />
          <SourceRow label="Monture" dmg={breakdown.mountDmg} hp={breakdown.mountHp} />
          <SourceRow label="Passifs Comp." dmg={breakdown.passiveDmg} hp={breakdown.passiveHp} />
          {config.applyClanWarTech && (
            <SourceRow label="Tech GdC Flat" dmg={breakdown.clanWarFlatDmg} hp={breakdown.clanWarFlatHp} />
          )}
          <div className="flex justify-between pt-1.5 text-pink-300">
            <span>Skins & Sets</span>
            <span>
              ×{breakdown.skinSetDmgMult.toFixed(2)} / ×{breakdown.skinSetHpMult.toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between text-cyan-300">
            <span>Vitesse / Portée</span>
            <span>
              {breakdown.effectiveMoveSpeed.toFixed(2)}m/s / +{breakdown.attackRangeBonus}m
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => sendTo('p1')}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition"
          >
            <Send className="w-3.5 h-3.5" />
            Envoyer vers Joueur 1
          </button>
          <button
            type="button"
            onClick={() => sendTo('p2')}
            className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition"
          >
            <Send className="w-3.5 h-3.5" />
            Envoyer vers Joueur 2
          </button>
          <button
            type="button"
            onClick={() =>
              onApplyGlobalTech(
                Number(breakdown.effectiveMoveSpeed.toFixed(2)),
                breakdown.attackRangeBonus
              )
            }
            className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[10px] font-black uppercase tracking-wider cursor-pointer transition"
          >
            Appliquer Vitesse & Portée globales
          </button>
        </div>
      </aside>
    </section>
  );
}

function SubstatEditor({
  unlocked,
  entries,
  onChange,
}: {
  unlocked: number;
  entries: SubstatRollEntry[];
  onChange: (next: SubstatRollEntry[]) => void;
}) {
  if (unlocked <= 0) {
    return (
      <div className="text-[10px] text-slate-600 italic">Aucun substat débloqué à cet âge.</div>
    );
  }

  const slots: SubstatRollEntry[] = Array.from({ length: unlocked }, (_, idx) => {
    return entries[idx] ?? { stat: 'critChancePct', valuePct: 0 };
  });

  const update = (idx: number, partial: Partial<SubstatRollEntry>) => {
    const next = slots.map((s, i) => (i === idx ? { ...s, ...partial } : s));
    onChange(next);
  };

  return (
    <div className="space-y-1">
      {slots.map((s, idx) => (
        <div key={idx} className="flex gap-1">
          <select
            value={s.stat}
            onChange={(e) => update(idx, { stat: e.target.value as SubstatKey })}
            className="flex-1 min-w-0 bg-slate-900 border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] text-slate-200"
          >
            {SUBSTAT_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label} (max {o.max}%)
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.5"
            min="0"
            value={s.valuePct}
            onChange={(e) => update(idx, { valuePct: Number.parseFloat(e.target.value) || 0 })}
            className="w-14 bg-slate-900 border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] font-mono text-white text-center"
          />
        </div>
      ))}
    </div>
  );
}

function SourceRow({ label, dmg, hp }: { label: string; dmg: number; hp: number }) {
  return (
    <div className="flex justify-between gap-2 text-slate-300">
      <span className="font-sans text-slate-400">{label}</span>
      <span>
        <span className="text-rose-300">{formatNumber(dmg)}</span>
        <span className="text-slate-600"> / </span>
        <span className="text-emerald-300">{formatNumber(hp)}</span>
      </span>
    </div>
  );
}
