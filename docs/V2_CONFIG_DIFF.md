# Diff Technique : V4.0 Legacy vs `V2/` (`1vcian`)

> **Statut d'intégration** : **Toutes les règles retenues ci-dessous sont intégrées dans la `V5.5.0`** (à l'exception de `AscensionStarsBonusLibrary.json`, confirmé `Currency`-only sans impact combat).
> **Référence V4.0** : `index.html`, `script.js`, `style.css`, `Config/ArenaLeagueLibrary.json`.

---

## 1. PvP, Arène & Guerre de Clan

Sources : `V2/PvpBaseConfig.json`, `V2/GuildWarConfig.json`, `V2/ArenaLeagueLibrary.json`, `Config/ArenaLeagueLibrary.json`.

| Paramètre | V4.0 Legacy | Valeur `V2/` | Décision |
| :--- | :--- | :--- | :--- |
| Multiplicateur PV PvP | `5` global | Ventilé : Base `1.0`, Pet `0.5`, Skill `0.5`, Mount `2.0` | **Ignoré terrain** — conserver **`×5` global** |
| `GuildWarMeleeHpScaling` | Absent | `2.6` | **Ignoré terrain** — non réel en jeu |
| Timer PvP Arène | `180s` (hardcodé) | `PvpMatchTimerSeconds = 60` | **Intégré** (Palier 1) |
| Timer Guerre de Clan | `180s` (hardcodé) | `GuildWarBattleMatchTimerSeconds = 120` | **Intégré** (Palier 1 & 4) |
| Reset Guerre de Clan | `Math.max(1, Math.floor(n * 0.9))` | `MinMembersDefeatedForReset = 5`, `MaxMembersDefeatedForReset = 45` | **Intégré (`V5.2`)** |
| Tickets / Pts max / Baston GdC | `5` / `50` / `1000` | `5` / `50` / `1000` (`MaxGuildTierPoints = 60`) | Déjà aligné |
| Tickets Arène quotidiens | Non référencé | `DailyArenaTickets = 5` | **Intégré DB (`V5.3`)** |
| Ligues Arène | 6 ligues (`0`–`5`) | **8 ligues (`0`–`7`)** | **Intégré DB (`V5.3`)** |

### Détail `ArenaLeagueLibrary.json` (6 → 8 ligues)

| Ligue | Promo (V4.0) | Démo (V4.0) | Promo (`V2/`) | Démo (`V2/`) |
| :---: | :---: | :---: | :---: | :---: |
| 0 | 90 | -1 | 90 | -1 |
| 1 | 80 | -1 | 80 | -1 |
| 2 | 50 | 90 | 50 | 90 |
| 3 | 20 | 80 | **30** | 80 |
| 4 | 10 | 70 | **20** | 70 |
| 5 | -1 | 60 | **20** | 60 |
| 6 | — | — | **10** | **40** |
| 7 | — | — | **-1** | **20** |

---

## 2. Raretés & Âges (`V2/GameTiers.json`)

- **Raretés (6 → 9)** : `0: Common`, `1: Rare`, `2: Epic`, `3: Legendary`, `4: Ultimate`, `5: Mythic`, **`6: Heroic`**, **`7: Infinite`**, **`8: Eternal`**.
- **Âges (13)** : `0: Primitive`, `1: Medieval`, `2: EarlyModern`, `3: Modern`, `4: Space`, `5: Interstellar`, `6: Multiverse`, `7: Quantum`, `8: Underworld`, `9: Divine`, `10: Heroic`, `11: Infinite`, `12: Eternal`.

---

## 3. Compétences (18 → 27) & Passifs

Sources : `V2/SkillLibrary.json`, `V2/SkillUpgradeLibrary.json`, `V2/SkillPassiveLibrary.json`.

- **Ajout de 9 nouvelles compétences** (tiers 7 à 9 : `Heroic`, `Infinite`, `Eternal`).
- **Tableaux de niveaux 1 à 100** (`DamagePerLevel`, `HealthPerLevel`) remplaçant les valeurs uniques figées de la V4.0.
- **Passifs de compétences** disponibles dans `SkillPassiveLibrary.json` (bonus additifs par rareté et niveau, ex. `Common L1 = +10`, `Rare L1 = +80`, `Epic L1 = +640`, `Legendary L1 = +5120`…).
- **Règles validées** : `t+3s` initial, CD des **buffs et `Drone`** démarrant à la **fin de leur durée**, pas de crit, pas de vol de vie, **blocables**.
- **Décision** : **Intégré (`V5.0`–`V5.3`)** — 27 compétences L1–100 + passifs complets dans le Constructeur de Build et l'Explorateur `V2/`.

| Compétence | Rareté (Tier) | Type combat | CD (s) | Dur (s) | V4.0 Dmg / HP | `V2/` Dmg L1 → L100 | `V2/` HP L1 → L100 |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| `Meat` | Common (1) | Buff PV | 8 | 10 | 0 / 157 | 0 | 100 → 250 |
| `Arrows` | Common (1) | Instant | 7 | 0 | 315 / 0 | 200 → 500 | 0 |
| `Shout` | Common (1) | Instant | 6 | 0 | 236 / 0 | 150 → 375 | 0 |
| `Berserk` | Rare (2) | Buff ATK | 8 | 10 | 2 015 / 0 | 1 280 → 3 200 | 0 |
| `Shuriken` | Rare (2) | Instant | 4 | 0 | 2 015 / 0 | 1 280 → 3 200 | 0 |
| `CannonBarrage` | Rare (2) | Instant | 5 | 0 | 2 015 / 0 | 1 280 → 3 200 | 0 |
| `Buff` | Epic (3) | Buff ATK+PV | 8 | 10 | 21 250 / 169 990 | 13 500 → 33 756 | 108 000 → 270 042 |
| `RainOfArrows` | Epic (3) | Instant | 10 | 0 | 212 484 / 0 | 135 000 → 337 552 | 0 |
| `Thorns` | Epic (3) | Instant | 5 | 0 | 43 518 / 0 | 27 648 → 69 132 | 0 |
| `Morale` | Legendary (4) | Buff ATK+PV | 8 | 10 | 201 467 / 1 611 734 | 150 000 → 401 707 | 1 200 000 → 3 213 656 |
| `Bomb` | Legendary (4) | Instant | 6 | 0 | 944 376 / 0 | 1 200 000 → 2 913 449 | 0 |
| `Meteorite` | Legendary (4) | Instant | 9 | 0 | 1 573 959 / 0 | 2 000 000 → 4 855 742 | 0 |
| `Stampede` | Ultimate (5) | Instant | 20 | 0 | 3 399 751 / 0 | 4 000 000 → 9 711 477 | 0 |
| `Worm` | Ultimate (5) | Instant | 8 | 0 | 6 799 502 / 0 | 8 000 000 → 19 422 964 | 0 |
| `Lightning` | Ultimate (5) | Instant | 3 | 0 | 3 399 751 / 0 | 4 000 000 → 9 711 477 | 0 |
| `HigherMorale` | Mythic (6) | Buff ATK+PV | 8 | 8 | 9 791 283 / 78 330 269 | 8 000 000 → 19 422 964 | 64 000 000 → 155 383 712 |
| `StrafeRun` | Mythic (6) | Instant | 10 | 0 | 21 758 408 / 0 | 26 000 000 → 63 124 624 | 0 |
| `Drone` | Mythic (6) | DoT | 8 | 10 | 23 609 384 / 0 | 30 000 000 → 72 836 106 | 0 |
| **`RisingBlades`** | **Heroic (7)** | Instant | 10 | 0 | — (nouveau) | 600 000 000 → 1 456 722 096 | 0 |
| **`BarrelRoll`** | **Heroic (7)** | Instant | 6 | 0 | — (nouveau) | 350 000 000 → 849 754 556 | 0 |
| **`GhostRush`** | **Heroic (7)** | Instant | 7 | 0 | — (nouveau) | 400 000 000 → 971 148 064 | 0 |
| **`Stomp`** | **Infinite (8)** | Instant | 10 | 0 | — (nouveau) | 5 000 000 000 → 12 139 350 801 | 0 |
| **`FiringSquad`** | **Infinite (8)** | Instant | 7 | 0 | — (nouveau) | 3 500 000 000 → 8 497 545 561 | 0 |
| **`InfiniteRenewal`** | **Infinite (8)** | Buff ATK+PV | 10 | 8 | — (nouveau) | 300 000 000 → 728 361 048 | 2 400 000 000 → 5 826 888 385 |
| **`DeathStar`** | **Eternal (9)** | Instant | 12 | 0 | — (nouveau) | 20 000 000 000 → 48 557 403 206 | 0 |
| **`GiantForge`** | **Eternal (9)** | Instant | 10 | 0 | — (nouveau) | 20 000 000 000 → 48 557 403 206 | 0 |
| **`EternalLeaves`** | **Eternal (9)** | Instant | 8 | 0 | — (nouveau) | 15 000 000 000 → 36 418 052 404 | 0 |

*(Note : pour `Common` → `Epic`, les anciennes valeurs V4.0 correspondaient exactement au niveau 50 de `V2/`. Pour `Legendary` → `Mythic`, `V2/` intègre des revalorisations notables.)*

---

## 4. Multiplicateurs d'Ascension (`V2/AscensionConfigsLibrary.json`)

Catégories concernées : `Forge` (`Equipment`), `Mounts`, `Pets`, `Skills` (`ActiveSkill` + `PassiveSkill`).

| Niveau | V4.0 Legacy | `V2/` (valeur ajoutée / mult total) | Décision |
| :---: | :---: | :---: | :--- |
| 0 | `×1` | `+0` (**`×1`**) | Aligne |
| 1 | `×50` | `+49.0` (**`×50`**) | Aligne |
| 2 | `×2 549` | `+2 499.0` (**`×2 500`**) | **Intégré** (Palier 1) |
| 3 | `×127 548` | `+124 999.0` (**`×125 000`**) | **Intégré** (Palier 1) |

*(Note : `V2/AscensionStarsBonusLibrary.json` ne contient que des bonus `Currency` de `+5%`, sans impact combat — vérifié en `V5.4.0`.)*

---

## 5. Stats secondaires (`V2/SecondaryStatLibrary.json`)

Règles d'unlock (`SecondaryStatItemUnlockLibrary.json` / `SecondaryStatPetUnlockLibrary.json`) :
- **Items** : Âge 0–2 → `0` substat, Âge 3–6 → `1` substat, Âge 7–12 → `2` substats.
- **Pets** : `Common`–`Epic` → `1` substat, `Legendary`–`Eternal` → `2` substats.

| Stat `V2/` | Min | Max | V4.0 Max | Nature / Layer | Cibles (`Target.Kind`) | Décision |
| :--- | :---: | :---: | :---: | :--- | :--- | :--- |
| `CriticalChance` | 1% | 12% | 12% | `Multiplier` / `None` | `Player` | Aligné |
| `CriticalMulti` | 1% | 80% | 80% | `Multiplier` / `None` | `Player` | Aligné |
| `BlockChance` | 1% | 5% | 5% | `Multiplier` / `None` | `Player` | Aligné |
| `HealthRegen` | 1% | 4% | 4% | `Multiplier` / `None` | `Player` | Aligné |
| `LifeSteal` | 1% | 20% | 20% | `Multiplier` / `None` | `Player` | Aligné |
| `DoubleDamageChance` | 1% | 20% | 20% | `Multiplier` / `None` | `Player` | Aligné |
| **`DamageMulti`** | 1% | **15%** | Absent | `Multiplier` / `None` | `Player` + `ActiveSkill` | **Intégré** (Palier 1) |
| `MeleeDamageMulti` | 1% | 50% | 50% | `Multiplier` / **`GeneralCompounding`** (`Melee`) | `Player` | **Couche corrigée** (Palier 1) |
| `RangedDamageMulti` | 1% | 15% | 15% | `Multiplier` / **`GeneralCompounding`** (`Ranged`) | `Player` | **Couche corrigée** (Palier 1) |
| `AttackSpeed` | 1% | 40% | 40% | `Multiplier` / `None` | `Player` | Aligné |
| `SkillDamageMulti` | 1% | 30% | 30% | `Multiplier` / **`GeneralCompounding`** | `ActiveSkill` (**Damage + Health**) | **Intégré** (Palier 1) |
| **`SkillCooldownMulti`** | 1% | **7%** | 5% | `OneMinusMultiplier` / `None` (`TimerSpeed`) | `ActiveSkill` | **Intégré** (Palier 1) |
| `HealthMulti` | 1% | 15% | 15% | `Multiplier` / `None` | `Player` + **`ActiveSkill`** | **Intégré** (Palier 1) |

### Stats présentes dans `StatConfigLibrary.json` / `BaseConfig.json` mais ignorées
- `ReflectChance`, `CriticalDamageReduction`, `NthAttackDamage` (`NthAttackInterval = 5`), `FreebieChance` → **Ignoré terrain** (mécaniques saisonnières).

---

## 6. Armes, Timings & Projectiles

Sources : `V2/WeaponLibrary.json`, `V2/ProjectilesLibrary.json`, `V2/ItemBalancingConfig.json`.

| Paramètre | V4.0 Legacy | `V2/` | Décision |
| :--- | :--- | :--- | :--- |
| Catalogue d'armes joueur | Absent (profils moyens) | **78 armes jouables** (`Age 0..12` ; +1 entrée technique `Age 10000`) | **Intégré** (Palier 1–2) |
| `AttackDuration` | `1.0s` (CAC) / `1.1s` (DIST) + `0.2s` | **`1.5s`** pour toutes les armes | **Intégré** (Palier 1) |
| `WindupTime` CAC | `0.6s` | `0.317s` à `1.100s` (moy. `0.7406s`) | **Intégré** par arme (Palier 1–2) |
| `WindupTime` DIST | `0.7s` | `0.333s` à `1.083s` (moy. `0.7848s`) | **Intégré** par arme (Palier 1–2) |
| Portée de base (`AttackRange`) | `2.0` (CAC) / `11.5` (DIST) | **`0.3`** (CAC) / **`7.0`** (DIST), +`PlayerAttackRange` tech (max `+3`) | **Intégré** (Palier 1) |
| Projectiles (`ProjectilesLibrary`) | Instantané | **23 projectiles** (`Id 0..22`), vitesses **`15` à `30`** | **Intégré** en option (Palier 1–2) |
| `PlayerMeleeDamageMultiplier` | Absent | **`1.6`** | **Intégré** (Palier 1 / 5) |
| `PlayerBaseCritDamage` | `0.2` (soit `1.2 + dcc`) | **`0.2`** | Déjà aligné |
| `ItemBaseMaxLevel` / Scaling | Absent | `98` / `1.01^lvl`, base `10` ATK / `80` HP | **Référence** (Palier 5) |

---

## 7. Fées saisonnières (Niv. 20)

- **Source `V2/`** : `V2/FairyUpgradesLibrary.json` contient uniquement les coûts des niveaux `2` à `20` (par niveau : `465 000 Coins`, `4 000 SkillSummonTickets`, `2 000 Eggshells`, `2 300 TechPotions`, `1 000 ClockWinders`). `V2/AchievementLibrary.json` référence les 3 fées `Mira`, `Tira` et `Lora`.
- **Source terrain** : captures d'écran en jeu (Niv. 20, permanentes tant qu'équipées, 1 seule fée active à la fois, rotation tous les ~2 mois).

| Fée | Niveau | Effet passif permanent | Exemple vérifié en jeu |
| :--- | :---: | :--- | :--- |
| **Mira** | 20 | **`+6.86% Vol de vie`** pour chaque **`+5% Santé`** sur votre équipement | `+144% Vol de vie` (pour `105%` Santé → 21 paliers) |
| **Tira** | 20 | **`+4.45% Dégâts à distance`** pour chaque **`+10% Vitesse d'attaque`** sur votre équipement | — |
| **Lora** | 20 | **`+10% Double chance`** pour chaque **`+10% Vol de vie`** sur votre équipement | — |

- **Décision** : **Intégré** dès les Paliers 1–2 avec un modèle de données extensible (Mira, Tira, Lora + preset « Fée custom » pour anticiper les rotations saisonnières).
- **Règle de calcul validée** : compte l'ensemble des **24 slots** (équipement + pets + monture) et s'applique par **paliers entiers** (`Math.floor(stat / palier)`).

---

## 8. Systèmes `V2/` intégrés dans le Constructeur de Build (`V5.3`)

| Système | Fichier(s) `V2/` | Volume |
| :--- | :--- | :--- |
| Équipements (8 slots) | `ItemBalancingLibrary.json` | 296 entrées (`Weapon`, `Helmet`, `Armour`, `Gloves`, `Necklace`, `Ring`, `Shoes`, `Belt`), 13 âges |
| Pets | `PetLibrary.json`, `PetUpgradeLibrary.json`, `PetBalancingLibrary.json` | 34 pets (`Balanced` 1/1, `Damage` 1.5/0.5, `Health` 0.5/1.5) |
| Montures | `MountLibrary.json`, `MountUpgradeLibrary.json` | 21 montures sur 9 raretés (avec `ColliderRadius` `0.5`–`0.9`) |
| Skins & Sets | `SkinsLibrary.json`, `SetsLibrary.json`, `SkinUpgradeLibrary.json` | 125 skins, 33 sets (bonus `Damage`/`Health` `Multiplier` sur layer `Skins`) |
| Tech Tree Joueur | `TechNodesLibrary.json`, `PlayerTechTreeTierLibrary.json`, `PlayerTechTreeNodeValuesLibrary.json` | 93 nœuds (incl. `PlayerMoveSpeed`, `PlayerAttackRange`, `Damage`, `Health`, `TimerSpeed`) |
| Tech Tree Guilde | `GuildTechTreeUpgradeLibrary.json`, `GuildTechTreePositionLibrary.json` | 64 upgrades (incl. `ClanWarDamage`, `ClanWarHealth`, `PlayerMoveSpeed`, `PlayerAttackRange`) |
| Passifs de compétences | `SkillPassiveLibrary.json` | 9 raretés × niveaux |
