# Forge Master — Simulateur de Combat & Optimiseur PvP

Outil d'analyse, de simulation Monte-Carlo, d'optimisation multi-cœur et de construction de builds PvP pour le jeu **Forge Master**. L'application est en **V5.5.0** (architecture moderne **Vite + React + TypeScript + Tailwind CSS + Web Workers + Vitest**, Paliers 0 → 5 terminés + correctifs d'audits indépendants). L'ancienne version V4.0 monolithique est conservée intacte dans `legacy/`.

## Fonctionnalités principales (`V5.5.0`)

- **Précision métier** : alignement complet sur les données `1vcian` (`V2/`, snapshot `2026_12_21_11_23`) et sur les règles réelles vérifiées en jeu (PV ×5 global, timers `60s`/`120s`, 27 compétences L1–100, Ascension `1/50/2500/125000`, blocage indépendant par coup sur double coup, fées Niv. 20 Mira/Tira/Lora + Custom).
- **Duel 1v1 & Arène animée** : configuration complète J1/J2, 78 armes réelles + projectiles DIST en vol, buffs/DoTs avec compte à rebours, textes flottants, journal d'événements filtrable, courbe de PV SVG synchronisée, répartition des dégâts (4 tranches disjointes), winrate + intervalle de confiance 95 %, presets (`localStorage`) et import rétrocompatible V4.0.
- **Optimiseur 1v1 & Poly-Bench / Gauntlet** : pool de **Web Workers** multi-cœur (`navigator.hardwareConcurrency`), cache LRU, 24 jets / max 12 par stat, cooldowns symétriques et optimisation de la fée.
- **Tournoi 50 joueurs & Guerre de Clan 50v50** : Round-Robin avec heatmap + export CSV ; Guerre de Clan (`120s`, reset `5–45`, `5` tickets/membre, Baston Générale DES, support réel **CAC & DIST**) + export **Discord**.
- **Constructeur de Build & Explorateur `V2/`** : 8 slots d'équipement (`296` entrées), `34` pets, `21` montures, `125` skins, `33` sets, passifs de compétences (`9` raretés), arbres Tech Joueur (`15` nœuds) & Guilde (`17` nœuds), ligues d'arène `0–7` et coûts fées N2–20.

## Stack technique

| Brique | Choix | Rôle |
| :--- | :--- | :--- |
| Build & Dev | **Vite 6** | Bundling rapide, HMR, bundling natif du Web Worker |
| UI & État | **React 19 + TypeScript 5 (`strict`)** | Interface modulaire à 5 onglets, graphiques SVG purs |
| Styling | **Tailwind CSS v4** | Design system compilé |
| Simulation | **Moteur DES TypeScript + Web Workers** | Combat unifié déterministe (PRNG Mulberry32, ~`58 ms` / 10 000 combats) |
| Tests | **Vitest 3** | `41/41` tests unitaires (6 suites) |

## Structure du dépôt

```text
Forge master simulateur de combat/
├── README.md                  # Présentation et points d'entrée du projet
├── lancer-v5.bat              # Lanceur rapide Windows (Vite dev server)
├── package.json               # Dépendances et scripts (version 5.5.0)
├── index.html                 # Point d'entrée Vite V5.x
├── vite.config.ts             # Config Vite + Tailwind v4 + Vitest
├── tsconfig.json              # TypeScript strict (noUnusedLocals/Parameters)
├── scripts/
│   └── generate-v2-data.mjs   # Pipeline d'extraction V2/*.json -> src/data/generated/
├── src/
│   ├── App.tsx                # Shell à 5 onglets, import/export V5/V4, toasts
│   ├── main.tsx / index.css   # Bootstrap React & styles globaux
│   ├── data/
│   │   ├── fairies.ts         # Fées Niv. 20 (Mira, Tira, Lora + Custom)
│   │   └── generated/         # Données V2 typées auto-générées (tiers, skills, weapons, stats, config, builderData)
│   ├── engine/                # Moteur DES unifié, stats, optimiseur, GdC/tournoi, buildCalculator, PRNG, format
│   ├── workers/               # sim.worker.ts & pool multi-cœur workerPool.ts
│   ├── components/            # Duel, Arène, Graphiques SVG, Optimiseur, GdC/Tournoi, Build Builder, Explorateur V2
│   └── utils/                 # Presets localStorage & import rétrocompatible V4.0
├── tests/                     # 6 suites Vitest (engine, importV4, optimizer, clanWar, buildCalculator, workerRpc)
├── V2/                        # 78 fichiers JSON source 1vcian (2026_12_21_11_23) — intacts
├── Config/                    # Ancienne config Arène (6 ligues)
├── legacy/                    # Archive intacte de la V4.0 (index.html, script.js, style.css)
└── docs/
    ├── STATUS.md              # État actuel, règles validées et correctifs V4.0
    ├── V2_CONFIG_DIFF.md      # Diff technique V4.0 vs V2/ + fées + décisions
    ├── ROADMAP.md             # Feuille de route (Paliers 0 → 5 tous terminés)
    ├── CHANGELOG.md           # Historique des versions (4.0 → 5.5.0)
    └── AUDIT_V5.md            # Audits techniques indépendants (historique & améliorations)
```

## Documentation de suivi

- [STATUS.md](docs/STATUS.md) — État par module, règles métier terrain et correctifs des bugs V4.0.
- [V2_CONFIG_DIFF.md](docs/V2_CONFIG_DIFF.md) — Comparatif technique chiffré V4.0 vs `V2/` (`1vcian`) et spécifications des fées.
- [ROADMAP.md](docs/ROADMAP.md) — Feuille de route détaillée par paliers (Paliers 0 → 5 terminés).
- [CHANGELOG.md](docs/CHANGELOG.md) — Journal des changements.
- [AUDIT_V5.md](docs/AUDIT_V5.md) — Audits techniques indépendants (`83 → 84,5 →` **`90 / 100`** en `V5.5.0`) et pistes d'amélioration.

## Lancement

### Application V5.5.0 (recommandé)
Double-cliquer sur [lancer-v5.bat](lancer-v5.bat), ou en ligne de commande :

```bash
npm install
npm run dev      # Serveur de développement Vite
npm run test     # Tests unitaires Vitest (41/41)
npm run build    # Vérification TypeScript + build de production (dist/)
```

> **Astuce Windows PowerShell** : si l'exécution de `npm.ps1` est bloquée par la politique d'exécution PowerShell, utiliser `npm.cmd` (ex. `npm.cmd run dev`, `npm.cmd run test`, `npm.cmd run build`).

### Régénérer les données `V2/`
```bash
npm run generate:data
```

### Archive V4.0 (legacy)
L'ancienne application monolithique reste ouvrable directement via [legacy/index.html](legacy/index.html) dans un navigateur moderne.
