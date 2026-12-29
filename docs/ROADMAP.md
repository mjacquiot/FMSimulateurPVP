# Feuille de Route (`ROADMAP.md`)

> **Statut global** : **5 / 5 paliers terminés (`V5.6.0`)** • `48/48` tests Vitest (`6` suites) • Build prod sans warning (`index` `116.72 kB`) • Audit indépendant `V5.5.0` : **`90 / 100`** • GitHub `main` synchronisé (`mjacquiot/FMSimulateurPVP`).

Transition structurée de **Forge Master Simulateur de Combat V4.0** vers **V5.6.0**.

---

## Palier 0 — Documentation & Cadrage (`2026-12-29`)
- [x] Inventaire complet de la V4.0 legacy et des 78 fichiers `V2/` (`1vcian` `2026_12_21_11_23`).
- [x] Validation avec Maxime des règles métier terrain (PV ×5 global, pas de ×2.6 CAC GdC, compétences, blocage, fées, stats saisonnières ignorées).
- [x] Rédaction de `README.md`, `docs/STATUS.md`, `docs/V2_CONFIG_DIFF.md`, `docs/ROADMAP.md`, `docs/CHANGELOG.md`.

---

## Palier 1 — Socle moderne & Moteur de combat DES (`V5.0-alpha`) ✅
- [x] Installation de Node.js LTS (`v26.15.1` / `npm 11.21.3`) et archivage de la V4.0 dans `legacy/`.
- [x] Initialisation du projet **Vite + React + TypeScript + Tailwind CSS v4 + Vitest** + lanceur `lancer-v5.bat`.
- [x] Script de génération/normalisation `scripts/generate-v2-data.mjs` → `src/data/generated/` (13 âges, 9 raretés, 27 skills + passifs, 78 armes jouables, 13 substats, Ascension, 8 ligues).
- [x] Implémentation du **moteur de combat à événements discrets (DES)** unique (`src/engine/`) :
  - [x] PRNG seedé déterministe (Mulberry32).
  - [x] Timers configurables par mode (`60s` Arène, `120s` Guerre de Clan).
  - [x] PV ×5 global (jamais ventilé par source, pas de ×2.6 CAC GdC).
  - [x] Armes réelles (`AttackDuration = 1.5s`, `WindupTime`, portée `0.3` / `7.0`) + option **temps de vol des projectiles** (`ProjectilesLibrary`).
  - [x] 27 compétences (niveaux 1–100, Ascension `1 / 50 / 2500 / 125000`), `t+3s` initial, CD buffs/`Drone` démarrant en fin d'effet, blocables, sans crit ni vol de vie.
  - [x] Suppression de l'ancien « Sort Global ».
  - [x] Substats `V2/` (`SkillCooldownMulti` 7% max, `DamageMulti` 15%, `GeneralCompounding` pour Melee/Ranged/SkillDmg, `SkillDamageMulti` + `HealthMulti` sur PV des skills).
  - [x] Blocage à 100 % indépendant par coup sur un double coup ; double coup capé à 100 %.
  - [x] Fées Niv. 20 (Mira, Tira, Lora + modèle extensible « Custom ») sur les 24 slots par paliers entiers (`Math.floor`).
  - [x] Calculateur théorique corrigé (sans auto-blocage sur le DPS, avec `damageMultiPct`, `GeneralCompounding` et unités jusqu'à `T / Qa / Qi`).
- [x] Suite de tests unitaires **Vitest** (`15/15` au Palier 1 → **`48/48`** sur `6` suites en `V5.6.0`, 10 000 combats DES en ~`58 ms`).

---

## Palier 2 — Interface V5.0 : Duel 1v1, Visualisation & Presets (`V5.0`) ✅
- [x] Layout moderne à onglets (Duel & Arène / Optimiseur & Poly-Bench / Tournoi & GdC / Build Builder / Base `V2/`).
- [x] Configurateur Joueur 1 & Joueur 2 :
  - [x] Sélection libre des 3 compétences (filtre par rareté/avancement + sélecteur niveau 1–100).
  - [x] Sélecteur d'arme (`WeaponLibrary`, âges 0–12) ou profil moyen CAC/DIST.
  - [x] Sélecteur de fée (Aucune / Mira / Tira / Lora / Custom) avec aperçu du bonus calculé.
  - [x] Saisie de puissances avec unités étendues (`1`, `K`, `M`, `B`, `T`, `Qa`, `Qi`).
  - [x] Action « Copier J1 → J2 », inversion J1 ↔ J2, duplication, presets sauvegardés (`localStorage`).
- [x] Arène visuelle fluide (projectiles animés, buffs/DoTs visibles, journal d'événements de combat, contrôle de vitesse).
- [x] Graphiques d'analyse : courbe de PV au fil du temps, répartition du DPS (coups normaux / crits / doubles / compétences), intervalle de confiance 95 % sur les winrates.
- [x] Import rétrocompatible des anciens fichiers `forge_master_config_*.json` de la V4.0.

---

## Palier 3 — Web Workers, Optimiseur 1v1 & Poly-Bench (`V5.1`) ✅
- [x] Pool de **Web Workers** multi-cœur (utilisation de `navigator.hardwareConcurrency`) sans jamais geler l'UI.
- [x] Optimiseur 1v1 corrigé (symétrie des cooldowns initiaux, 24 jets / 12 max par stat, option fée optimale).
- [x] Poly-Bench & Gauntlet refactorisés (correction du bug `#poly-btn`, algorithme d'exploration/polissage plus stable, métriques min/moy/max, export/application directe d'un build).
- [x] Annulation propre, progression temps réel et cache LRU.

---

## Palier 4 — Tournoi 50 joueurs & Guerre de Clan 50v50 (`V5.2`) ✅
- [x] Tournoi Round-Robin 50 joueurs exécuté sur le pool de Web Workers (matrice complète de matchups exportable).
- [x] Guerre de Clan 50v50 alignée `V2/` :
  - [x] Timer `120s`, reset `5–45` membres vaincus (`GuildWarConfig.json`).
  - [x] Support réel **CAC & DIST** (fin de l'hypothèse 100 % DIST).
  - [x] Optimisation des cycles d'attaques et export **Discord** enrichi.

---

## Palier 5 — Constructeur de Build complet & Explorateur `V2/` (`V5.3`) ✅
- [x] Calculateur complet de stats depuis `V2/` :
  - [x] 8 slots d'équipement (`ItemBalancingLibrary`, raretés/âges, unlocks substats).
  - [x] Pets (34 pets, niveaux, raretés, unlocks substats).
  - [x] Montures (21 montures, niveaux, `ColliderRadius`).
  - [x] Skins & Sets (125 skins, 33 sets).
  - [x] Passifs de compétences (`SkillPassiveLibrary`).
  - [x] Arbres Tech Joueur & Guilde (`TechNodesLibrary`, `GuildTechTreeUpgradeLibrary`, incl. `ClanWarDamage`, `ClanWarHealth`, `PlayerMoveSpeed`, `PlayerAttackRange`).
- [x] Onglet **Explorateur `V2/`** (recherche et consultation des armes, compétences, passifs, ligues d'arène `0–7`, coûts fées N2–20).

---

## Refonte UX & Analyse Deep (`V5.6.0`) ✅
- [x] **Mode Simple / Expert** (défaut : Simple, persisté dans `localStorage`), cartes J1/J2 placées en haut de *Duel & Arène*, résultats compacts avant la première simulation, `GlobalSettingsPanel` en bas.
- [x] **Support Build Sort (Compétences)** : 2 nouveaux presets intégrés (*Build Sort — Mythic*, *Build Sort — Eternal 600T*), orientations `'sort'` / `'crit'` / `'tank'` / `'auto'` dans `generateRandomAllocation`, et recherche optionnelle des 3 meilleurs sorts (`pickRandomSkillTrio`).
- [x] **Analyse Deep (Top 10)** : `DeepFinderPanel` en 3 étapes guidées, bouton proéminent en 1 clic depuis *Duel & Arène*, évaluation multi-cœur (8 archétypes méta via `poly_batch` ou 1v1 via `opt_1v1_batch`), Top 10 avec badge d'écart %, jets en français lisible et application 1 clic sur J1.
- [x] **Nettoyage du jargon** : suppression des termes techniques en Mode Simple (`Layer None`, `Compounding`, `Windup/Recovery`, `IC 95%`, `Sims / build`, `Cache LRU`) + info-bulles pédagogiques.
- [x] **Correctifs mineurs post-audit** : imports strictement en tête de `src/App.tsx`, nom réel de `customFairy` dans `PolyBenchPanel.tsx`, texte flottant `skill_dot` distinct (`text-purple-300`) de `BLOQUÉ` dans `ArenaViewer.tsx`.
