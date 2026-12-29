import { useMemo, useState } from 'react';
import { Database, Search, Sparkles } from 'lucide-react';
import { FAIRY_PRESETS } from '../data/fairies';
import {
  AGES,
  ARENA_LEAGUES,
  ASCENSION_MULTS,
  DATA_VERSION,
  FAIRY_UPGRADE_COSTS,
  FAIRY_UPGRADE_TOTALS,
  GUILD_TECH_COMBAT_NODES,
  GUILD_WAR_CONFIG,
  ITEM_TOTAL_COUNT,
  MOUNTS_DB,
  MOUNT_UPGRADES,
  PETS_DB,
  PET_UPGRADES,
  PLAYER_TECH_COMBAT_NODES,
  PVP_CONFIG,
  RARITIES,
  SECONDARY_STATS,
  SETS_DB,
  SKILLS_DB,
  SKILL_PASSIVES,
  SKINS_CATALOG,
  WEAPONS,
} from '../data/generated';
import { formatNumber } from '../engine';

type SubTab = 'skills' | 'weapons' | 'companions' | 'skins' | 'tech' | 'stats' | 'leagues';

export function DatabaseExplorerTab() {
  const [subTab, setSubTab] = useState<SubTab>('skills');
  const [query, setQuery] = useState('');
  const [rarityFilter, setRarityFilter] = useState<string>('all');
  const [ageFilter, setAgeFilter] = useState<string>('all');
  const [styleFilter, setStyleFilter] = useState<'all' | 'cac' | 'dist'>('all');

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(SKILLS_DB)
      .filter((s) => {
        if (rarityFilter !== 'all' && s.rarity !== rarityFilter) return false;
        if (q && !s.name.toLowerCase().includes(q) && !s.kind.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
  }, [query, rarityFilter]);

  const filteredWeapons = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WEAPONS.filter((w) => {
      if (ageFilter !== 'all' && w.age !== Number(ageFilter)) return false;
      if (styleFilter === 'cac' && w.isRanged) return false;
      if (styleFilter === 'dist' && !w.isRanged) return false;
      const ageLabel = AGES[w.age]?.label.toLowerCase() ?? '';
      if (q && !w.id.includes(q) && !ageLabel.includes(q)) return false;
      return true;
    });
  }, [query, ageFilter, styleFilter]);

  const filteredPets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PETS_DB.filter((p) => {
      if (rarityFilter !== 'all' && p.rarity !== rarityFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.type.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [query, rarityFilter]);

  const filteredSets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SETS_DB.filter((s) => !q || s.id.toLowerCase().includes(q));
  }, [query]);

  return (
    <section className="space-y-4">
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-black uppercase tracking-widest text-white">
                Explorateur complet V2 (1vcian)
              </h2>
              <p className="text-[11px] text-slate-400">
                Snapshot <code className="text-slate-200">{DATA_VERSION}</code> • {ITEM_TOTAL_COUNT} équipements • {SKINS_CATALOG.length} skins • {SETS_DB.length} sets
              </p>
            </div>
          </div>

          <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800 gap-1 flex-wrap">
            {(
              [
                ['skills', `Skills (${Object.keys(SKILLS_DB).length})`],
                ['weapons', `Armes (${WEAPONS.length})`],
                ['companions', `Pets/Montures`],
                ['skins', `Skins/Sets`],
                ['tech', `Tech Trees`],
                ['stats', `Substats`],
                ['leagues', `Ligues & Fées`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSubTab(key);
                  setQuery('');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                  subTab === key
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {(subTab === 'skills' || subTab === 'weapons' || subTab === 'companions' || subTab === 'skins') && (
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher..."
                className="w-full bg-slate-950/80 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
              />
            </div>

            {(subTab === 'skills' || subTab === 'companions') && (
              <select
                value={rarityFilter}
                onChange={(e) => setRarityFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
              >
                <option value="all">Toutes les raretés</option>
                {RARITIES.map((r) => (
                  <option key={r.key} value={r.key}>
                    T{r.index + 1} — {r.label}
                  </option>
                ))}
              </select>
            )}

            {subTab === 'weapons' && (
              <>
                <select
                  value={ageFilter}
                  onChange={(e) => setAgeFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
                >
                  <option value="all">Tous les âges</option>
                  {AGES.map((a) => (
                    <option key={a.key} value={a.index}>
                      Âge {a.index} — {a.label}
                    </option>
                  ))}
                </select>
                <select
                  value={styleFilter}
                  onChange={(e) => setStyleFilter(e.target.value as 'all' | 'cac' | 'dist')}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
                >
                  <option value="all">CAC + DIST</option>
                  <option value="cac">CAC uniquement</option>
                  <option value="dist">DIST uniquement</option>
                </select>
              </>
            )}
          </div>
        )}

        {/* Skills + Skill Passives */}
        {subTab === 'skills' && (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-2xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Compétence</th>
                    <th className="px-3 py-2.5">Rareté</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5 text-right">CD / Dur.</th>
                    <th className="px-3 py-2.5 text-right">DMG L1 → L50 → L100</th>
                    <th className="px-3 py-2.5 text-right">HP L1 → L50 → L100</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
                  {filteredSkills.map((s) => {
                    const r = RARITIES[s.tier - 1];
                    const d1 = s.damagePerLevel[0] ?? 0;
                    const d50 = s.damagePerLevel[49] ?? 0;
                    const d100 = s.damagePerLevel[99] ?? 0;
                    const h1 = s.healthPerLevel[0] ?? 0;
                    const h50 = s.healthPerLevel[49] ?? 0;
                    const h100 = s.healthPerLevel[99] ?? 0;
                    return (
                      <tr key={s.id} className="hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-black text-white">{s.name}</td>
                        <td className="px-3 py-2 font-bold" style={{ color: r?.color }}>
                          T{s.tier} {s.rarity}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-300">{s.kind}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-300">
                          {s.cooldown}s{s.duration > 0 ? ` / ${s.duration}s` : ''}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-rose-300">
                          {d100 > 0
                            ? `${formatNumber(d1)} → ${formatNumber(d50)} → ${formatNumber(d100)}`
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-300">
                          {h100 > 0
                            ? `${formatNumber(h1)} → ${formatNumber(h50)} → ${formatNumber(h100)}`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-black uppercase tracking-widest text-purple-300">
                Passifs de compétences (`SkillPassiveLibrary`)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono">
                  <thead className="text-[10px] text-slate-400 uppercase">
                    <tr>
                      <th className="py-1 text-left">Rareté</th>
                      <th className="py-1 text-right">DMG L1</th>
                      <th className="py-1 text-right">DMG L50</th>
                      <th className="py-1 text-right">DMG L100</th>
                      <th className="py-1 text-right">HP L100</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {RARITIES.map((r) => {
                      const c = SKILL_PASSIVES[r.key];
                      return (
                        <tr key={r.key}>
                          <td className="py-1 font-sans font-bold" style={{ color: r.color }}>
                            {r.label}
                          </td>
                          <td className="py-1 text-right text-rose-300">{formatNumber(c?.damage[0] ?? 0)}</td>
                          <td className="py-1 text-right text-rose-300">{formatNumber(c?.damage[49] ?? 0)}</td>
                          <td className="py-1 text-right text-rose-300">{formatNumber(c?.damage[99] ?? 0)}</td>
                          <td className="py-1 text-right text-emerald-300">{formatNumber(c?.health[99] ?? 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Weapons */}
        {subTab === 'weapons' && (
          <div className="overflow-x-auto rounded-2xl border border-slate-800 max-h-[520px] custom-scroll">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-[10px] uppercase tracking-wider text-slate-400 sticky top-0">
                <tr>
                  <th className="px-3 py-2.5">ID</th>
                  <th className="px-3 py-2.5">Âge</th>
                  <th className="px-3 py-2.5">Style</th>
                  <th className="px-3 py-2.5 text-right">Portée</th>
                  <th className="px-3 py-2.5 text-right">Windup</th>
                  <th className="px-3 py-2.5 text-right">Recovery</th>
                  <th className="px-3 py-2.5 text-right">Projectile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900/40 font-mono">
                {filteredWeapons.map((w) => {
                  const age = AGES[w.age];
                  return (
                    <tr key={w.id} className="hover:bg-slate-800/40">
                      <td className="px-3 py-2 text-white font-bold">{w.id}</td>
                      <td className="px-3 py-2 font-sans font-bold" style={{ color: age?.color }}>
                        {w.age} — {age?.label}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                            w.isRanged ? 'bg-red-500/15 text-red-300' : 'bg-blue-500/15 text-blue-300'
                          }`}
                        >
                          {w.isRanged ? 'DIST' : 'CAC'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-cyan-300">{w.attackRange}m</td>
                      <td className="px-3 py-2 text-right text-slate-200">{w.windupTime.toFixed(3)}s</td>
                      <td className="px-3 py-2 text-right text-slate-400">{w.recoveryTime.toFixed(3)}s</td>
                      <td className="px-3 py-2 text-right text-amber-300">
                        {w.projectileSpeed ? `${w.projectileSpeed} m/s` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pets & Mounts */}
        {subTab === 'companions' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2 max-h-[500px] overflow-y-auto custom-scroll">
              <h3 className="text-xs font-black uppercase tracking-widest text-purple-300">
                Pets ({filteredPets.length}/{PETS_DB.length})
              </h3>
              <table className="w-full text-xs">
                <thead className="text-[10px] text-slate-400 uppercase">
                  <tr>
                    <th className="py-1 text-left">Nom</th>
                    <th className="py-1 text-left">Rareté</th>
                    <th className="py-1 text-left">Type</th>
                    <th className="py-1 text-right">L100 DMG/HP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredPets.map((p) => {
                    const r = RARITIES[p.rarityIndex];
                    const lv = PET_UPGRADES[p.rarity]?.[99] ?? [0, 0];
                    return (
                      <tr key={p.id}>
                        <td className="py-1.5 font-bold text-white">{p.name}</td>
                        <td className="py-1.5 font-bold" style={{ color: r?.color }}>{p.rarity}</td>
                        <td className="py-1.5 text-slate-300">{p.type}</td>
                        <td className="py-1.5 text-right font-mono text-slate-300">
                          {formatNumber(lv[0])} / {formatNumber(lv[1])}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2 max-h-[500px] overflow-y-auto custom-scroll">
              <h3 className="text-xs font-black uppercase tracking-widest text-amber-300">
                Montures ({MOUNTS_DB.length})
              </h3>
              <table className="w-full text-xs font-mono">
                <thead className="text-[10px] text-slate-400 uppercase">
                  <tr>
                    <th className="py-1 text-left">ID</th>
                    <th className="py-1 text-left">Rareté</th>
                    <th className="py-1 text-right">Radius</th>
                    <th className="py-1 text-right">L100 DMG/HP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {MOUNTS_DB.filter((m) => rarityFilter === 'all' || m.rarity === rarityFilter).map((m) => {
                    const r = RARITIES[m.rarityIndex];
                    const lv = MOUNT_UPGRADES[m.rarity]?.[99] ?? [0, 0];
                    return (
                      <tr key={m.id}>
                        <td className="py-1.5 text-white font-bold">{m.id}</td>
                        <td className="py-1.5 font-sans font-bold" style={{ color: r?.color }}>{m.rarity}</td>
                        <td className="py-1.5 text-right text-cyan-300">{m.colliderRadius}</td>
                        <td className="py-1.5 text-right text-slate-300">
                          {formatNumber(lv[0])} / {formatNumber(lv[1])}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Skins & Sets */}
        {subTab === 'skins' && (
          <div className="space-y-3">
            <div className="text-xs text-slate-400">
              <strong className="text-white">{SKINS_CATALOG.length}</strong> skins dans `SkinsLibrary.json` •{' '}
              <strong className="text-white">{filteredSets.length}</strong>/{SETS_DB.length} sets affichés
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[500px] overflow-y-auto custom-scroll">
              {filteredSets.map((s) => (
                <div key={s.id} className="bg-slate-950/65 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <div className="text-xs font-black text-pink-300">{s.id}</div>
                  {s.tiers.map((t, i) => (
                    <div key={i} className="flex justify-between text-[11px] font-mono text-slate-300">
                      <span>{t.requiredPieces} pièces</span>
                      <span>
                        <span className="text-rose-300">+{t.dmgPct}% DMG</span> /{' '}
                        <span className="text-emerald-300">+{t.hpPct}% PV</span>
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tech Trees */}
        {subTab === 'tech' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-black uppercase tracking-widest text-blue-400">
                Tech Tree Joueur (combat)
              </h3>
              <table className="w-full text-xs font-mono">
                <thead className="text-[10px] text-slate-400 uppercase">
                  <tr>
                    <th className="py-1 text-left">Nœud</th>
                    <th className="py-1 text-right">Niv max</th>
                    <th className="py-1 text-right">Bonus max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {PLAYER_TECH_COMBAT_NODES.map((n) => (
                    <tr key={n.key}>
                      <td className="py-1.5 font-sans text-white">{n.label}</td>
                      <td className="py-1.5 text-right text-slate-400">{n.maxLevel}</td>
                      <td className="py-1.5 text-right text-blue-300">
                        +{((n.cumulativeValues[n.maxLevel] ?? 0) * 100).toFixed(0)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400">
                Tech Tree Guilde (combat & GdC)
              </h3>
              <table className="w-full text-xs font-mono">
                <thead className="text-[10px] text-slate-400 uppercase">
                  <tr>
                    <th className="py-1 text-left">Nœud</th>
                    <th className="py-1 text-right">Max</th>
                    <th className="py-1 text-right">Effet max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {GUILD_TECH_COMBAT_NODES.map((n) => {
                    const tot = n.maxLevel * n.valuePerLevel;
                    return (
                      <tr key={n.key}>
                        <td className="py-1.5 font-sans text-white">{n.label}</td>
                        <td className="py-1.5 text-right text-slate-400">{n.maxLevel}</td>
                        <td className="py-1.5 text-right text-emerald-300">
                          {n.key === 'PlayerAttackRange' || n.category === 'ClanWar'
                            ? `+${tot}`
                            : `+${(tot * 100).toFixed(0)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Secondary stats */}
        {subTab === 'stats' && (
          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Stat V2</th>
                  <th className="px-3 py-2.5 text-right">Min – Max</th>
                  <th className="px-3 py-2.5">Nature / Layer</th>
                  <th className="px-3 py-2.5">Cibles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
                {Object.values(SECONDARY_STATS).map((st) => (
                  <tr key={st.key} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-mono font-bold text-white">{st.key}</td>
                    <td className="px-3 py-2 text-right font-mono text-emerald-300">
                      {(st.min * 100).toFixed(0)}% – {(st.max * 100).toFixed(0)}%
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-300">
                      {st.statNature} /{' '}
                      <span
                        className={
                          st.layer === 'GeneralCompounding'
                            ? 'text-amber-300 font-bold'
                            : 'text-slate-400'
                        }
                      >
                        {st.layer}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-300 font-mono text-[11px]">
                      {st.targets.map((t) => `${t.kind}.${t.statType}`).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Leagues & Fairies & Costs */}
        {subTab === 'leagues' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400">
                  Ligues d’Arène (0 → 7)
                </h3>
                <table className="w-full text-xs font-mono">
                  <thead className="text-[10px] text-slate-400 uppercase">
                    <tr>
                      <th className="py-1 text-left">Ligue</th>
                      <th className="py-1 text-right">Promo ≤</th>
                      <th className="py-1 text-right">Démo ≥</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {ARENA_LEAGUES.map((l) => (
                      <tr key={l.leagueId}>
                        <td className="py-1.5 text-white font-bold">Ligue {l.leagueId}</td>
                        <td className="py-1.5 text-right text-emerald-300">
                          {l.promotionEnd === -1 ? '—' : l.promotionEnd}
                        </td>
                        <td className="py-1.5 text-right text-rose-300">
                          {l.demotionStart === -1 ? '—' : l.demotionStart}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-800 space-y-1">
                  <div>Ascension mult. : <code className="text-slate-200">[{ASCENSION_MULTS.join(', ')}]</code></div>
                  <div>Timers : Arène <strong className="text-white">{PVP_CONFIG.arenaTimerSeconds}s</strong> / GdC <strong className="text-white">{PVP_CONFIG.guildWarTimerSeconds}s</strong></div>
                  <div>Reset GdC : <strong className="text-white">{GUILD_WAR_CONFIG.minMembersDefeatedForReset}–{GUILD_WAR_CONFIG.maxMembersDefeatedForReset}</strong> membres • {GUILD_WAR_CONFIG.maxTicketsPerMember} tickets</div>
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-black uppercase tracking-widest text-pink-400 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  Fées Saisonnières (Niv. 20) & Coûts N2–20
                </h3>
                <div className="space-y-2">
                  {Object.values(FAIRY_PRESETS)
                    .filter((f) => f.id !== 'none')
                    .map((f) => (
                      <div key={f.id} className="bg-slate-900/70 border border-pink-500/20 rounded-xl p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-white">{f.name}</span>
                          <span className="text-[10px] font-mono text-pink-300">Niv. {f.level}</span>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-0.5">{f.description}</p>
                      </div>
                    ))}
                </div>
                <div className="pt-2 border-t border-slate-800 space-y-1 text-[10px] font-mono">
                  <div className="text-pink-300 font-sans font-black uppercase">
                    Coût cumulé Niv. 2 → 20 ({FAIRY_UPGRADE_COSTS.length} niveaux)
                  </div>
                  {Object.entries(FAIRY_UPGRADE_TOTALS).map(([cur, amt]) => (
                    <div key={cur} className="flex justify-between text-slate-300">
                      <span>{cur}</span>
                      <strong className="text-white">{formatNumber(amt)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
