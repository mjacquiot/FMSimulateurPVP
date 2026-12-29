# Journal des Modifications (`CHANGELOG.md`)

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/).

## [5.6.0] — `2026-12-29` (Refonte UX, Build Sort & Analyse Deep Top 10)

### Ajouté
- **Analyse Deep (Top 10)** (`src/components/optimizer/DeepFinderPanel.tsx`) : nouveau sous-onglet par défaut dans *Meilleurs Builds (Deep)* en 3 étapes simples (objectif Général vs 8 archétypes méta / 1v1 vs J2, préférences `auto/sort/crit/tank`, style, profondeur `200/500/1000` combats/build, recherche fée et sorts optionnelle). Affiche `#1 — Meilleur build actuel` et `#2..#10` avec badge d'écart %, jets en français lisible et application 1 clic sur J1.
- **Accès direct en 1 clic** : bouton proéminent **« Trouver les meilleurs builds (Deep) »** dans la barre d'action de *Duel & Arène* qui bascule et démarre automatiquement la recherche Top 10 (`autoStartDeepTrigger`).
- **Support Build Sort (Compétences)** : ajout de 2 presets intégrés dans `src/utils/presets.ts` (*Build Sort — Mythic (Burst / CDR)* et *Build Sort — Eternal (600T)*), ainsi que les helpers `OptimizerFocus` (`'auto' | 'sort' | 'crit' | 'tank'`), `pickRandomSkillTrio()` et `buildQuickMetaOpponents()` dans `src/engine/optimizer.ts`.
- **Mode Simple / Expert** (`src/App.tsx`, `src/components/PlayerConfigCard.tsx`) : mode Simple activé par défaut (persisté via `forge_master_v5_simple_mode`), cartes J1/J2 placées en haut, bloc compact avant la première simulation, `GlobalSettingsPanel` déplacé en bas, 3 tuiles de synthèse claires (`DPS effectif`, `Survie / s`, `PV en combat`) en Mode Simple.

### Amélioré & Corrigé
- **Suppression du jargon technique** : `Moy. Batch` → `Moyenne`, `IC 95%` → `marge ±X%` avec info-bulle (`DpsBreakdownChart.tsx`), `Sims / build` → `Combats par build`, `Cache LRU` → `Cache`, `Slots totaux` → `Nombre de jets` (`Optimizer1v1Panel.tsx`), masquage en Mode Simple des mentions `Layer None`, `Compounding`, `Windup/Recovery/Portée`, `Tech Comp. %`, `Niv. global` et `Max rareté`.
- **Correctifs mineurs post-audit Cycle 1** : imports strictement regroupés en haut de `src/App.tsx`, affichage du nom réel `p1.customFairy.name` dans `PolyBenchPanel.tsx`, et couleur `skill_dot` flottante (`text-purple-300`) différenciée de `BLOQUÉ` (`text-cyan-300`) dans `ArenaViewer.tsx`.
- **Tests & Build** : **`48/48` tests Vitest** (`6` suites en `1,13s`), `tsc --noEmit && vite build` sans erreur ni warning (`index` `116.72 kB` / gzip `31.79 kB`, `OptimizerTab` `46.46 kB`).

### Correctifs retours terrain (V5.6.0)
- **Option `PV déjà boostés par % PV (fiche en jeu)`** (`hpIncludesPct`) ajoutée à `PlayerInput`, `resolveFighter()`, `applyRollsToPlayer()`, `sanitizePlayerInput()` et `PlayerConfigCard.tsx` (évite de compter `% PV` deux fois lors de la saisie depuis la fiche en jeu ; `buildToPlayerInput` force `hpIncludesPct: false`).
- **Résultat immédiat de simulation** : bannière compacte affichée directement sous la barre d'action dès qu'un batch est lancé, avec taux de victoire, marge, barre de progression et bouton `Voir les détails ↓` (scroll fluide).
- **Équité de l'Analyse Deep** : `buildQuickMetaOpponents()` passé à `rollQuality = 1.0` par défaut, conservation systématique des 3 sorts équipés de J1 (retrait de la case « Chercher les meilleurs sorts »).
- **Analyse Deep multi-paliers (`100%` + `125%` + `150%`) & Stress-Test (`100% → 200%`)** :
  - `buildMultiTierMetaOpponents()` et `scoreMultiTierPerOpponent()` évaluent simultanément **16 adversaires** (`8` à `100%`, `4` à `125%`, `4` à `150%`) avec score global pondéré (`35%` moy. 100% + `10%` min 100% + `30%` moy. 125% + `25%` moy. 150%).
  - Tri instantané du Top 10 (pool interne de 30 builds, sans recalcul) : **Score global (tout inclus)** / **Puissance égale (100%)** / **Contre très forts (150%)**.
  - Bouton **« Tester jusqu'à 200% »** sur chaque carte du Top 10 (`buildStressTestOpponents()`, `summarizeStressTest()` : 6 paliers de `100%` à `200%` + badge `Gagne jusqu'à ~XXX%`).

---

## [5.5.0] — `2026-12-29` (Correctifs Audit Indépendant V5.4.0)

### Corrigé (P0 — Précision moteur & `V2/`)
- **Inventaire skins (`MaxStatCount = 1`)** : ajout de `SkinInventoryEntry` et `computeSkinInventoryTotals()` (`src/engine/buildCalculator.ts`) avec toggle explicite `DMG` / `PV` par skin dans `BuildBuilderTab.tsx` (et migration douce depuis l'ancien format numérique).
- **`skillDmgTechPct` sur buffs PV & UI** : couche multiplicative appliquée aux `hp` des compétences dans `src/engine/stats.ts` et champ `Tech Comp. %` rendu visible/éditable dans `PlayerConfigCard.tsx`.
- **KO simultanés sur compétences & DoT** : `hasSimultaneousLethalEvent()` dans `src/engine/simulator.ts` inclut désormais `PRIO_SKILL_CAST` et `PRIO_SKILL_DOT_TICK`, avec `winner` renseigné sur `combat_end`.

### Corrigé / Ajouté (P1 & P2 — Robustesse, UX & Hygiène)
- **Sanitizers runtime** : `sanitizePlayerInput`, `sanitizeGlobalSettings` et `sanitizeSimCount` (`100..50_000`) dans `src/utils/presets.ts`, utilisés dans `loadAppState()` et `handleImportFile()` (`src/App.tsx`). Durcissement de `loadBuilderState()` dans `BuildBuilderTab.tsx`.
- **Préservation de `customFairy`** dans `applyRollsToPlayer`, `Optimizer1v1Panel` et `PolyBenchPanel` lorsque `optimizeFairy === false`.
- **Erreurs visibles dans `TournamentPanel.tsx`** (`errorMsg` affiché au lieu d'un `catch` silencieux).
- **`ArenaViewer.tsx`** : libellé `fin du combat — égalité` sur `combat_end` lorsque `ev.winner === 'draw'`, et texte flottant cyan sur les ticks `skill_dot`.
- **Précision GdC** : Baston Générale passée à `500` runs sur le pool Worker ; estimation ennemie moyennée sur `20` passes Monte-Carlo.
- **Nettoyage `workerPool.ts`** : `activeCleanups` + `terminate()` systématique en cas d'erreur non-abort sur un worker frère.
- **Git initialisé** (`.git` créé à la racine du projet) et `41/41` tests Vitest sur `6` suites.
- **Audit indépendant Cycle 1/5 (`docs/AUDIT_V5.md`)** : **`90 / 100`** (`83 → 84,5 → 90 / 100`) — seuil ≥ 90 atteint dès la première itération. Correction des mentions mineures (`73` → `78` JSON `V2/`, `108.37 kB`).

---

## [5.4.0] — `2026-12-29` (Correctifs Audit & Audit Indépendant)

### Corrigé (P0 — Précision moteur)
- **Baston Générale (`simulateBrawlOnce`)** : ajout de `initialHp1` / `initialHp2` dans `simulateSingleCombat` (`src/engine/simulator.ts`) afin de conserver le vrai `maxHp` du survivant entre deux duels (le Vol de vie et la Regen peuvent désormais remonter jusqu'au vrai plafond).
- **Équité miroir DES** : tie-breaking alterné (`tiePref`) sur égalités exactes de timestamp et vérification `hasSimultaneousImpact` pour autoriser les KO simultanés sur attaques.
- **Couche Tech `SkillDamage`** : ajout de `skillDmgTechPct` séparé de `skillDmgPct` (`GeneralCompounding`) dans `types.ts`, `stats.ts` et `buildCalculator.ts`.

### Ajouté (P1 & P2 — Performance, Modularisation, UX, Tests)
- RPC Web Worker `clan_war_optimize` (`src/workers/sim.worker.ts`) déportant la phase 3 de la Guerre de Clan hors du thread UI.
- Code-splitting Vite (`manualChunks`: `react-vendor`, `v2-data`) + `React.lazy` / `Suspense` sur les 4 onglets secondaires (`index` réduit de `564.29 kB` à **`105.28 kB`**, zéro warning).
- `ErrorBoundary` React par onglet (`src/components/ErrorBoundary.tsx`).
- `ArenaViewer.tsx` : recherche binaire `upperBoundEvents`, soins **Vol de vie** (`lifestealHeal`) en texte flottant vert et dans le filtre `Soins`, raccourcis clavier (`Space`, `←/→`), `aria-label`s.
- Modularisation `src/components/optimizer/` (`Optimizer1v1Panel` avec option **Optimiser l'arme**, `PolyBenchPanel` avec persistance Gauntlet) et `src/components/clanwar/` (`GuildWarPanel` avec persistance rosters + fallback modal Discord, `TournamentPanel` avec persistance participants).
- Inventaire individuel de skins (`125` modèles, `localStorage`) dans `BuildBuilderTab.tsx`.
- Nouvelle suite `tests/workerRpc.test.ts` (6 RPC) + tests de précision (`37/37` tests verts sur `6` suites).
- Audit indépendant `V5.4.0` par sous-agent dédié dans `docs/AUDIT_V5.md` (**`84,5 / 100`**).

---

## [5.3.0] — `2026-12-29` (Paliers 3, 4 & 5)

### Ajouté — Palier 3 (`V5.1` — Web Workers, Optimiseur 1v1 & Poly-Bench)
- Pool multi-cœur `SimWorkerPool` (`src/workers/workerPool.ts` + `src/workers/sim.worker.ts`) basé sur `navigator.hardwareConcurrency` avec annulation `AbortSignal` et repli synchrone sous Node/Vitest.
- Moteur d'optimisation (`src/engine/optimizer.ts`) : 12 substats `V2/`, 24 jets / 12 max par stat, cache LRU, cooldowns symétriques, distance L1 pour le Gauntlet, et optimisation de la fée (`Aucune`, `Mira`, `Tira`, `Lora`).
- Onglet `OptimiseurTab.tsx` : Top 5 1v1 interactif + Gauntlet (5 CAC + 5 DIST) + Poly-Bench (scores moy/min/max, application directe vers J1/J2 et export JSON).

### Ajouté — Palier 4 (`V5.2` — Tournoi 50 joueurs & Guerre de Clan 50v50)
- Moteur `src/engine/clanWar.ts` : parsing de roster `CAC/DIST` avec unités `1..Qi`, seuil de reset `5–45` (`GuildWarConfig.json`), `5` tickets par membre, Baston Générale DES (`hpMult = 1`), planification tactique et export **Discord**.
- Onglet `ClanWarTab.tsx` : Guerre de Clan 50v50 multi-cœur (bascule individuelle `CAC/DIST`) + Tournoi Round-Robin 50 joueurs avec heatmap de matchups et export **CSV**.

### Ajouté — Palier 5 (`V5.3` — Constructeur de Build & Explorateur `V2/` complet)
- Pipeline `scripts/generate-v2-data.mjs` étendu (`src/data/generated/builderData.ts`) : 296 items (`8` slots × `13` âges), `34` pets, `21` montures, `125` skins, `33` sets, `15` nœuds Tech Joueur, `17` nœuds Tech Guilde et coûts fées N2–20.
- Moteur `src/engine/buildCalculator.ts` et onglet `BuildBuilderTab.tsx` avec persistance `localStorage`, ventilation ATK/PV par source, substats débloqués dynamiquement, envoi vers J1/J2 et application globale de vitesse/portée.
- `DatabaseExplorerTab.tsx` enrichi avec les passifs de compétences, pets/montures, skins/sets, arbres tech et coûts fées N2–20.
- Mise à jour complète de la documentation (`README.md`, `STATUS.md`, `ROADMAP.md`, `V2_CONFIG_DIFF.md`, `CHANGELOG.md`) et création de l'audit technique `docs/AUDIT_V5.md` (`83 / 100`).

---

## [5.0.0] — `2026-12-29` (Palier 2)

### Ajouté
- **Interface modulaire V5.0** à 5 onglets (`Duel & Arène`, `Optimiseur & Poly-Bench`, `Tournoi & GdC`, `Build Builder`, `Base V2`).
- **Configurateurs J1 / J2 complets** : sélecteur d'arme (`WeaponLibrary`, 78 armes par âge ou profil moyen), 3 slots de compétences libres (filtre rareté max, niveau 1–100, Ascension `1/50/2500/125000`, remplissage rapide), fées Niv. 20 (`Aucune`, `Mira`, `Tira`, `Lora`, `Fée Custom`) avec aperçu temps réel, unités `1..Qi` (`PowerInput`), copie J1→J2 et inversion J1↔J2.
- **Arène visuelle 2D animée** (`requestAnimationFrame`) : lecture/pause, vitesse `0.5×–4×`, slider timeline, projectiles DIST animés en vol, badges de buffs/DoTs avec compte à rebours, textes flottants, et journal d'événements filtrable.
- **Graphiques d'analyse SVG** : courbe de PV synchronisée avec la tête de lecture (et PV max dynamiques pour les buffs), barre de winrate avec intervalle de confiance 95 %, répartition des dégâts en 4 tranches disjointes (Coups normaux, Critiques, Doubles coups, Compétences).
- **Presets & persistance `localStorage`** (`forge_master_v5_state` / `forge_master_v5_presets`) avec 4 presets intégrés V2, export JSON V5 et **import rétrocompatible V4.0** (fichiers JSON + bannière de migration `localStorage` `forge_master_v4`).
- **Explorateur `V2/`** en lecture seule (compétences, armes, substats, ligues d'arène `0–7`, fées).
- Enrichissement du moteur DES : `computeKinematics(...).getPositionsAt(t)`, `doubleNormalDmg` / `doubleCritDmg`, `p1MaxHp` / `p2MaxHp` / `launchTime` sur `CombatEvent`, et moyennes `p1Avg` / `p2Avg` sur `BatchResult`.

---

## [5.0.0-alpha.1] — `2026-12-29` (Palier 1)

### Ajouté
- Archivage complet de la V4.0 legacy dans `legacy/` (`index.html`, `script.js`, `style.css`).
- Socle moderne **Vite 6 + React 19 + TypeScript 5 + Tailwind CSS v4 + Vitest 3** + script `lancer-v5.bat`.
- Pipeline `scripts/generate-v2-data.mjs` générant `src/data/generated/` depuis `V2/` (`2026_12_21_11_23`) : 13 âges, 9 raretés, 27 compétences + passifs (100 niveaux), 78 armes jouables (`AttackDuration = 1.5s`, projectiles), 13 substats, Ascension `[1, 50, 2500, 125000]`, 8 ligues d'arène.
- Module fées Niv. 20 (`src/data/fairies.ts`) : Mira, Tira, Lora + modèle extensible, comptant les **24 slots** par paliers entiers (`Math.floor`).
- Moteur de combat DES unifié (`src/engine/`) avec PRNG Mulberry32, temps de vol des projectiles optionnel, buffs/DoT/instant corrigés, CD démarrant en fin d'effet pour buffs/`Drone`, blocage indépendant par coup sur double coup, unités jusqu'à `T / Qa / Qi`, et `computeTheoretics` corrigé.
- Interface bac à sable `V5.0-alpha` (`src/App.tsx`) et suite de tests Vitest (`tests/engine.test.ts` — `15/15` OK, 10 000 combats DES en ~`58 ms`).

---

## [5.0.0-cadrage] — `2026-12-29` (Palier 0)

### Ajouté
- Création de la documentation de suivi du projet : `README.md`, `docs/STATUS.md`, `docs/V2_CONFIG_DIFF.md`, `docs/ROADMAP.md`, `docs/CHANGELOG.md`.
- Intégration documentaire des 78 fichiers de configuration `V2/` (`1vcian`, snapshot `2026_12_21_11_23`).
- Spécification des 3 fées saisonnières Niv. 20 relevées en jeu (**Mira**, **Tira**, **Lora**) + modèle extensible pour rotations futures.

### Décisions validées (cadrage V5.0)
- Conservation du multiplicateur **PV ×5 global** en PvP (malgré la ventilation présente dans `V2/PvpBaseConfig.json`).
- Exclusion de `GuildWarMeleeHpScaling = 2.6` (non effectif en jeu).
- Exclusion des stats saisonnières (`ReflectChance`, `CriticalDamageReduction`, `NthAttackDamage`, `FreebieChance`).
- Adoption de la stack moderne **Vite + React + TypeScript + Tailwind CSS + Web Workers + Vitest** avec moteur de combat unifié **DES** et migration par paliers (0 → 5).
- Suppression prévue de l'ancien « Sort Global » au profit des compétences corrigées (27 skills, L1–100, Ascension `1/50/2500/125000`).
- Validation des mécaniques de blocage (100 %, indépendant par coup sur double coup), de CD des buffs/`Drone` (démarre à la fin de la durée), de projection de vol optionnelle et d'unités jusqu'à `T / Qa / Qi`.

---

## [4.0.0] — État existant à la reprise (`2026-12-29`)

### Fonctionnalités présentes (legacy HTML/JS)
- Application monolithique (`index.html`, `script.js`, `style.css`) avec Tailwind CDN et persistance `localStorage` (`forge_master_v4`) + import/export JSON.
- Arène visuelle 1v1 et simulation de masse (1 000 combats, pas fixe `dt = 0.05s`, timer `180s`).
- 18 compétences (Tiers 1–6) avec valeurs figées et Ascension `[1, 50, 2549, 127548]`.
- Benchmark 1v1 (24 jets) et Poly-Bench / Gauntlet (5 CAC + 5 DIST).
- Mode Tournoi Guerre de Clan (50 joueurs) et Mode Guerre de Clan Simplifiée (50v50 + export Discord).
- Configuration ligues d'arène `Config/ArenaLeagueLibrary.json` (6 ligues `0–5`).

### Limites & bugs identifiés (à corriger en V5.0)
- Buffs traités comme des DoTs et doublon avec le « Sort Global ».
- `computeTheoretics` impacté par le blocage de l'attaquant et ignorant `pdegat`.
- Asymétrie `nextCastTime` dans le Benchmark / Gauntlet.
- Boucle de simulation dupliquée 4 fois sans Web Workers ni tests unitaires.
- Classe CSS incohérente sur `#poly-btn` (`bg-emerald-600` vs `bg-fuchsia-600`).
