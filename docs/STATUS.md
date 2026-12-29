# État du Projet (`STATUS.md`)

> **Dernière mise à jour** : `2026-12-29`
> **Phase actuelle** : **V5.6.0** (Paliers 0 → 5 + correctifs d'audit + refonte UX **Mode Simple / Expert**, **Build Sort** et **Analyse Deep multi-paliers Top 10** en 1 clic, correctifs retours terrain `hpIncludesPct` / bannière résultat / Deep Finder `100% + 125% + 150%` + Stress-Test `→ 200%`, `48/48` tests Vitest sur `6` suites, build sans warning `index` `116.72 kB`). **Audit indépendant `V5.5.0` : `90 / 100`** ([AUDIT_V5.md](AUDIT_V5.md)). V4.0 archivée intacte dans `legacy/`.

## 1. Avancement global par module

| Module | État | Détails |
| :--- | :--- | :--- |
| Documentation & cadrage (`README.md`, `docs/*.md`) | **Terminé** | Règles métier, diff `V2/` et fées validés avec Maxime |
| Socle V5.0 (Vite + React + TS + Tailwind + Vitest) | **Terminé** (Palier 1) | Node.js LTS `v26.15.1`, build `tsc --noEmit && vite build` OK |
| Pipeline d'extraction `V2/*.json` | **Terminé** (Paliers 1 & 5) | `scripts/generate-v2-data.mjs` → `src/data/generated/` (incl. `builderData.ts` : 296 items, 34 pets, 21 montures, 125 skins, 33 sets, 32 nœuds tech, coûts fées) |
| Moteur de combat DES unifié + tests unitaires | **Terminé** (`V5.6.0`) | `48/48` tests Vitest OK (`6` suites incl. `workerRpc`, `hpIncludesPct`, multi-paliers & stress-test), `initialHp1/2`, KO simultanés attaques + sorts/DoT, `skillDmgTechPct` DMG+HP, `lifestealHeal` |
| Compétences (27, L1–100, Ascension `1/50/2500/125000`) | **Terminé** (Palier 2) | 3 slots libres, filtre rareté, remplissage rapide, niveau 1–100 |
| Fées saisonnières (Mira, Tira, Lora + Custom) | **Terminé** (Palier 2) | Niv. 20, 24 slots, mode Custom, aperçu temps réel |
| Armes & Projectiles (`WeaponLibrary`, `ProjectilesLibrary`) | **Terminé** (Palier 2) | 78 armes jouables (`ages 0–12`), temps de vol animé |
| UI Duel 1v1, Arène, Graphiques, Presets, Import V4.0 | **Terminé** (`V5.6.0`) | Mode Simple par défaut / Expert persisté, cartes J1/J2 en haut, 6 presets intégrés (incl. Build Sort Mythic & Eternal), SVG PV & DPS sans jargon, couleurs `skill_dot` distinctes |
| Optimiseur 1v1, Analyse Deep (Top 10) & Gauntlet | **Terminé** (`V5.6.0`) | `DeepFinderPanel` en 3 étapes (Général vs 8 archétypes méta ou 1v1 vs J2), orientations `auto/sort/crit/tank`, recherche optionnelle des 3 sorts, Top 10 avec écart % et application 1 clic |
| Tournoi 50 joueurs & Guerre de Clan 50v50 (Workers) | **Terminé** (Palier 4) | Timers 120s, reset 5–45, support CAC & DIST, export Discord & CSV |
| Constructeur de Build complet & Explorateur `V2/` | **Terminé** (Palier 5) | Équipement 8 slots, Pets, Montures, Skins/Sets, Passifs, Tech Trees |

## 2. Règles métier validées sur le terrain (source de vérité)

Ces règles priment sur toute interprétation ambiguë des fichiers JSON bruts :

### PvP, Arène & Guerre de Clan
- **Multiplicateur PV PvP** : conserver **×5 global** (ne **pas** ventiler par source malgré la présence de `PvpHpBaseMultiplier` / `Pet` / `Skill` / `Mount` dans `V2/PvpBaseConfig.json`).
- **Bonus PV CAC en Guerre de Clan** : **ne pas appliquer** `GuildWarMeleeHpScaling = 2.6` (non effectif en réalité).
- **Durée maximale d'un combat** : **`60s`** en PvP Arène, **`120s`** en Guerre de Clan (remplace `180s` hardcodé).
- **Reset en Guerre de Clan** : `MinMembersDefeatedForReset = 5`, `MaxMembersDefeatedForReset = 45` (`GuildWarConfig.json`), `5` tickets par membre, `50` pts max par attaque, `1000` pts pour la Baston Générale.
- **Unités de puissance** : étendre le formatage et la saisie au moins jusqu'à **`T` (`1e12`), `Qa` (`1e15`), `Qi` (`1e18`)** (niveau `600t` constaté en jeu).

### Compétences & Ascension
- **Catalogue** : **27 compétences** sur **9 raretés** (`Common` → `Eternal`), niveaux **1 à 100**.
- **Équipement des slots** : les 3 slots peuvent être choisis **librement** (y compris en mélangeant des raretés différentes), avec filtres/presets par rareté et progression pour ne pas proposer des sorts non débloqués.
- **Ancien « Sort Global »** : **supprimé** (doublon avec `HigherMorale`).
- **Types d'effets** :
  - `Meat` → buff PV.
  - `Berserk` → buff ATK.
  - `Buff`, `Morale`, `HigherMorale`, `InfiniteRenewal` → buff ATK + PV pendant leur durée.
  - `Drone` → dégâts continus (DoT) pendant `10s`.
  - Toutes les autres compétences → dégâts instantanés.
- **Timing de lancement & CD** :
  - Les 3 compétences se lancent toutes à **`t + 3s`** du début du combat.
  - Pour les compétences instantanées, le CD repart **au lancement**.
  - Pour les **buffs et `Drone`**, le CD démarre **à la fin de leur effet (`dur`)**.
- **Interactions de combat** : les compétences **ne peuvent pas critiquer**, **ne déclenchent pas le Vol de vie**, mais **peuvent être bloquées** (`BlockChance`).
- **Multiplicateurs d'Ascension** : **`[x1, x50, x2500, x125000]`** (remplace `[x1, x50, x2549, x127548]`).
- **Passifs de compétences** : intégrés depuis `V2/SkillPassiveLibrary.json` (9 raretés × niveaux, `src/data/generated/skills.ts` + `src/engine/buildCalculator.ts`).

### Combat de base & Substats
- **Blocage (`BlockChance`)** : annule **100 %** des dégâts d'un coup. En cas de **double coup**, chaque coup teste le blocage **indépendamment** (0, 1 ou 2 coups bloqués).
- **Double coup (`DoubleDamageChance`)** : plafonné à **100 %** (0 ou 1 coup bonus).
- **Optimiseur / Substats** : toujours **24 slots** au total, **12 slots max par stat** (et vérifier le cap `SkillCooldownMulti = 7%`, ajout de `DamageMulti = 15%`, couches `GeneralCompounding` pour `MeleeDamageMulti` / `RangedDamageMulti` / `SkillDamageMulti`, et application de `SkillDamageMulti` + `HealthMulti` aux PV des compétences).
- **Stats saisonnières** (`ReflectChance`, `CriticalDamageReduction`, `NthAttackDamage`, `FreebieChance`) : **ignorées**.
- **Projectiles DIST** (`V2/ProjectilesLibrary.json`) : simulation du **temps de vol** intégrée (option activable/désactivable).

### Fées saisonnières
- **1 seule fée équipée à la fois**, niveau **20** fixe, **passif permanent**.
- Effets connus (rotation saisonnière ~2 mois → prévoir un modèle extensible avec mode « Fée custom ») :
  - **Mira (Niv. 20)** : `+6.86% Vol de vie` pour chaque `+5% Santé` sur l'équipement.
  - **Tira (Niv. 20)** : `+4.45% Dégâts à distance` pour chaque `+10% Vitesse d'attaque` sur l'équipement.
  - **Lora (Niv. 20)** : `+10% Double chance` pour chaque `+10% Vol de vie` sur l'équipement.
- *Validé terrain* : comptage sur l'ensemble des **24 slots** (équipement + pets + monture), appliqué par **paliers entiers** (`Math.floor(stat / palier)`).

## 3. Bugs de la V4.0 legacy corrigés en V5.x ✅

1. **Buffs simulés comme des DoTs + doublon Sort Global** : *corrigé* — typage explicite des compétences (`instant`, `buff_hp`, `buff_atk`, `buff_atk_hp`, `dot`) dans `src/data/generated/skills.ts` et suppression complète de l'ancien « Sort Global ».
2. **Calcul théorique erroné (`computeTheoretics`)** : *corrigé* — le propre blocage de l'attaquant n'est plus appliqué sur son DPS (seul `opponentBlockChance` est optionnellement passé), et `damageMultiPct` + `GeneralCompounding` sont bien inclus.
3. **Asymétrie dans le Benchmark / Gauntlet** : *corrigé* — candidat et adversaire passent tous deux par `resolveFighter` et démarrent à `t + initialSkillDelay` (`3s`).
4. **Moteur dupliqué 4 fois** : *corrigé* — moteur DES unique (`src/engine/simulator.ts`) réutilisé partout (Duel visuel, Batch, Optimiseur, Poly-Bench, Tournoi, Baston Générale).
5. **Bug CSS mineur sur `#poly-btn`** : *corrigé* — réécriture complète en React/Tailwind (`src/components/OptimizerTab.tsx`).

*(Voir [AUDIT_V5.md](AUDIT_V5.md) pour le dernier audit indépendant `V5.4.0` — `84,5 / 100` — et les nouvelles pistes P0/P1/P2.)*

## 4. Prérequis environnement & notes

- **Node.js / `npm`** : installé (`v26.15.1` / `npm 11.21.3` via `winget OpenJS.NodeJS.LTS`).
- **PowerShell Windows** : si la politique d'exécution bloque `npm.ps1`, utiliser `npm.cmd` (ou lancer [lancer-v5.bat](../lancer-v5.bat)).
- **Espace de travail** : `C:\Users\Maxime\Documents\Test MAM\Projets ponctuels\Forge master simulateur de combat`.
- **Dépôt Git** : initialisé (`.git` présent à la racine).
