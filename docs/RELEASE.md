# Publier une version

Une seule chaîne de publication, `.github/workflows/release.yml`, déclenchée soit à la main (`workflow_dispatch`), soit
en poussant un tag de déclenchement `publish-*`.

```bash
# Option 1 : déclenchement manuel via GitHub CLI ou l’onglet Actions
gh workflow run release.yml --repo geasshin/sitos -f mode=release   # construire et publier
gh workflow run release.yml --repo geasshin/sitos -f mode=build     # construire et vérifier, sans publier

# Option 2 : déclenchement par tag Git (publie directement la version calculée)
git tag publish-2.0.0 HEAD
git push origin publish-2.0.0
```

## Ce que fait chaque job

| Job | Rôle |
|---|---|
| `prepare` | calcule la version à partir de la version de base des manifestes et du plus haut tag `v*` (les tags `publish-*` sont ignorés), puis exige `docs/releases/<version>.md` non vide |
| `verify` | `npm ci`, `npm run verify` (`check:data`, TypeScript, Vitest, tests release), `npm run build`, `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, `npm audit --omit=dev --audit-level=high` |
| `macos` | construit l’app universelle (Apple Silicon et Intel), le dmg et l’archive `Sitos.app.tar.gz` signée minisign pour l’updater ; vérifie que le dmg et le bundle portent la bonne version |
| `publish` | crée un brouillon avec `docs/releases/<version>.md`, attache le dmg versionné, `Sitos-macOS.dmg`, `Sitos.app.tar.gz` et `.sig`, assemble et vérifie `latest.json` (`darwin-aarch64` et `darwin-x86_64`), puis publie la release `v<version>` |

## Les notes de version sont obligatoires

Une release sans notes ne se construit pas. Le fichier `docs/releases/<version>.md` doit exister, être non vide et
commité avant de lancer le workflow. `publish` le réutilise pour le corps de la release GitHub et le champ `notes` de
`latest.json`.

## Numérotation

La version de base est commitée dans les manifestes (`2.0.0` aujourd’hui). La CI la réécrit au moment du build dans
`package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` et `src-tauri/Cargo.lock`.

- Sans tag `v*` au niveau de la version de base ou au-dessus, la release porte la version de base (ex. `2.0.0` → tag `v2.0.0`).
- Dès qu’un tag `v2.0.0` existe, la release suivante incrémente le correctif (`2.0.1` → tag `v2.0.1`).
- Une release déjà publiée n’est jamais écrasée.

## Mises à jour

L’application interroge `https://github.com/geasshin/sitos/releases/latest/download/latest.json` deux secondes après
l’ouverture, puis toutes les six heures (`src/state/updater.ts` + `src-tauri/src/updater.rs`). Si une version plus
récente et signée existe, une bannière propose l’installation en un clic : l’archive est vérifiée contre la clé
publique minisign de `src-tauri/tauri.conf.json` avant écriture, puis l’application redémarre.

## Revenir à une version précédente

1. Télécharger le dmg versionné (`Sitos_<version>_universal.dmg`) depuis la release GitHub souhaitée.
2. Quitter Sitos, remplacer l’application dans `/Applications` et relancer.

Les données vivent hors du bundle, dans `~/Library/Application Support/com.aurelientrouble.sitos/data/`. Le schéma v2
porte `schemaVersion: 2` (`src/state/storage.ts`). Avant de revenir sur une ancienne version v1, restaurer un export
compatible depuis `data/.sauvegardes/`.

## Clé de signature

Paire minisign : `~/.tauri/sitos-updater.key` (privée), `.key.pub` (publique, recopiée dans
`src-tauri/tauri.conf.json`), mot de passe dans `~/.tauri/sitos-updater.password`. Secrets GitHub :
`TAURI_SIGNING_PRIVATE_KEY` et `TAURI_SIGNING_PASSWORD`. Ne jamais changer l’identifiant `com.aurelientrouble.sitos`
ni la clé publique sous peine de rompre les mises à jour automatiques.

## Signature Apple

Signature ad hoc (`signingIdentity: "-"`), sans notarisation Apple : le premier lancement d’un dmg téléchargé passe par
Réglages Système › Confidentialité et sécurité › « Ouvrir quand même ». Les mises à jour automatiques passent par la
signature minisign et ne déclenchent pas Gatekeeper.
