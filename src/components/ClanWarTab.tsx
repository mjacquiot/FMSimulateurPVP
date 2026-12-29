import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { GUILD_WAR_CONFIG, PVP_CONFIG } from '../data/generated';
import type { CombatStyle, GlobalCombatSettings, PlayerInput } from '../engine';
import type { FighterPreset } from '../utils/presets';
import { getPoolConcurrency } from '../workers/workerPool';
import { GuildWarPanel } from './clanwar/GuildWarPanel';
import { TournamentPanel } from './clanwar/TournamentPanel';

type SubTab = 'guild_war' | 'tournament';

export interface ClanWarTabProps {
  p1: PlayerInput;
  p2: PlayerInput;
  presets: readonly FighterPreset[];
  settings: GlobalCombatSettings;
}

export function ClanWarTab({ p1, p2, presets, settings }: ClanWarTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('guild_war');
  const concurrency = getPoolConcurrency();
  const [defaultStyle, setDefaultStyle] = useState<CombatStyle>('dist');
  const [rollQualityPct, setRollQualityPct] = useState(65);
  const [tournamentCount, setTournamentCount] = useState<number>(Math.min(4, presets.length));

  return (
    <section className="space-y-4">
      <div className="bg-slate-900/75 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
            <Trophy className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-white">
              Tournoi 50 joueurs & Guerre de Clan 50v50
            </h2>
            <p className="text-[11px] text-slate-400">
              Timer GdC <strong className="text-white">{PVP_CONFIG.guildWarTimerSeconds}s</strong> •
              Reset <strong className="text-cyan-300">{GUILD_WAR_CONFIG.minMembersDefeatedForReset}–{GUILD_WAR_CONFIG.maxMembersDefeatedForReset}</strong> •
              {GUILD_WAR_CONFIG.maxTicketsPerMember} tickets/membre • CAC & DIST • {concurrency} Workers
            </p>
          </div>
        </div>

        <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('guild_war')}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
              subTab === 'guild_war' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Guerre de Clan 50v50
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tournament')}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
              subTab === 'tournament' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Tournoi Round-Robin ({tournamentCount}/50)
          </button>
        </div>
      </div>

      {subTab === 'guild_war' ? (
        <GuildWarPanel
          p1={p1}
          settings={settings}
          concurrency={concurrency}
          defaultStyle={defaultStyle}
          setDefaultStyle={setDefaultStyle}
          rollQualityPct={rollQualityPct}
          setRollQualityPct={setRollQualityPct}
        />
      ) : (
        <TournamentPanel
          p1={p1}
          p2={p2}
          presets={presets}
          settings={settings}
          concurrency={concurrency}
          defaultStyle={defaultStyle}
          rollQualityPct={rollQualityPct}
          entriesCountChanged={setTournamentCount}
        />
      )}
    </section>
  );
}
