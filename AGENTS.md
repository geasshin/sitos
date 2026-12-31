# Consignes pour travailler sur Sitos

## Le produit

- Application personnelle macOS (Tauri 2, React 19, TypeScript, Tailwind CSS v4) : planning des repas, cuisson en lot,
  carnet de recettes, frigo & courses, bilan nutritionnel et suivi du poids.
- **Direction visuelle v2 (Tactile Pop macOS)** : mode clair unique, fond perle `#F5F6F9`, barre latérale macOS
  `#ECEEF3 → #E8EBF0` avec anneau calorique en bas, cartes blanches tactiles (`src/styles/app.css`), photos studio
  de plats (`src/assets/dishes/*.webp`), icônes vectorielles 2D éditoriales (`src/components/NavIcons.tsx`,
  `src/components/FoodIcons2D.tsx`) et logo **Bol Bauhaus** corail-mandarine (`brand/icone-source.svg`).
  Ne pas utiliser d'icônes 3D, d'émojis système ni d'icônes d'étoiles IA.
- **Quatre portes + Paramètres** : Planning (`PlanningView`), Recettes (`RecipesView`), Frigo & courses
  (`FridgeShoppingView`), Bilan (`BalanceView`), plus Paramètres (`SettingsView`) et une palette de commandes `⌘K`.
- **Rythme libre** : 1, 2 ou 3 repas par jour (`settings.mealsPerDay`) et en-cas / à-côtés toujours disponibles
  (`journal.sides`), sans jamais casser un planning existant lors d'un changement de réglage.
- **Cuisson en lot** : chaque fournée (`Batch`) porte ses propres ingrédients pour l'ensemble des portions
  (`totalPortions`), sans jamais modifier la recette de la bibliothèque. Un créneau (`MealSlot`) pointe vers une
  fournée et peut porter des ajouts locaux (`extraIngredients`).
- **Stock recalculé, jamais bloquant** : le stock est dérivé en continu (`achats − fournées déduites − en-cas + ajustements`,
  jamais négatif). Par défaut (`stockDeductionMode: 'auto'`), une fournée dont la date est passée est déduite
  automatiquement tout en restant modifiable ou annulable (`skipped`) en un clic ; le mode `manual` n'applique la
  déduction que sur les fournées marquées `cooked`. Les basiques du placard (`stapleFoodIds`) sont présumés
  disponibles dans le calcul de faisabilité des recettes.
- **Unités et nutrition** : conversion universelle `g` / `ml` / `piece` (`src/domain/units.ts`), catalogue Ciqual 2020
  embarqué (`starter/foods.json`, 3 000+ aliments), cibles calculées par `src/domain/targets.ts` (équations de Henry
  2005, repères ANSES/OMS), bilan quotidien et hebdomadaire dans `src/domain/balance.ts` (mode Essentiel ou Complet).

## Architecture

- `src/domain/` : logique métier pure et testée (`domain.test.ts`), aucune dépendance UI ou I/O.
- `src/state/` : persistance (`storage.ts`), store React + undo `⌘Z` (`store.tsx`) et mises à jour Tauri (`updater.ts`).
  Ne jamais nommer un dossier source `data/` (ignoré par `.gitignore` pour protéger les données locales).
- `src/components/` et `src/views/` : composants et écrans React.
- `src-tauri/src/` : commandes natives minimales (`data.rs`, `updater.rs`, `lib.rs`).
- `server/dataPlugin.ts` : persistance locale sur disque en développement navigateur (`npm run dev`).

## Données et sécurité

- Le dépôt est **public**. Aucune donnée personnelle (stock, plan, recettes, pesées) n'y entre : `data/` est ignoré,
  `starter/` ne contient que le catalogue d'aliments Ciqual (`starter/foods.json`).
- Les vraies données vivent dans `~/Library/Application Support/com.aurelientrouble.sitos/data/` (schéma v2,
  `schemaVersion: 2`). Ne pas les ouvrir pour un essai. `npm run tauri:dev` les utilise : pour un essai natif isolé,
  définir `HOME` (`HOME=<scratch> RUSTUP_HOME=$HOME/.rustup CARGO_HOME=$HOME/.cargo npm run tauri:dev`).
- L'identifiant `com.aurelientrouble.sitos` et la clé publique minisign de l'updater dans `src-tauri/tauri.conf.json`
  ne changent jamais. La clé privée et son mot de passe vivent dans `~/.tauri/` et dans les secrets GitHub : ne jamais
  les afficher.

## Commandes

| Besoin | Commande |
|---|---|
| Interface dans le navigateur | `npm run dev` |
| Application native | `npm run tauri:dev` |
| Contrôles complets | `npm run verify`, `npm run typecheck`, `npm test` |
| Build web | `npm run build` |
| Build natif | `npm run tauri:build` |
| Régénérer les icônes macOS | `python3 scripts/build-icons.py` |

Procédure de publication : `docs/RELEASE.md`. Sécurité : `SECURITY.md` et `docs/SECURITE.md`.

## Vérifier

```bash
npm run verify && npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
npm audit --omit=dev --audit-level=high
```

## Livrer

- Ne pas commit, pousser ou publier sans demande explicite d'Aurélien.
- Un push sur `main` ne publie rien. La release se déclenche via Actions › Release › Run workflow ou en poussant un
  tag `publish-*` (voir `docs/RELEASE.md`).
