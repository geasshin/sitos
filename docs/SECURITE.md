# Revue de sécurité de Sitos

Ce document complète `SECURITY.md` pour **Sitos 2.0** : il inventorie les sorties réseau, la politique de sécurité du
contenu (CSP), les données stockées sur disque et les 5 commandes natives Tauri exposées au front.

Le dépôt `geasshin/sitos` est public. Les données personnelles ne le sont pas.

## 1. Sorties réseau

Dans le bundle natif Tauri, le front ne réalise aucun `fetch`, `XMLHttpRequest`, WebSocket ni `sendBeacon`. Le seul
`fetch` de `src/state/storage.ts` sert au développement dans un navigateur (`/api/data`, plugin Vite) et n’est jamais
exécuté quand `__TAURI_INTERNALS__` est présent.

| Sortie | Appelant | Ce qui sort | Nécessaire ? |
|---|---|---|---|
| Manifeste de mise à jour (`https://github.com/geasshin/sitos/releases/latest/download/latest.json`) | `src-tauri/src/updater.rs` via `check_for_app_update` (2 s après l’ouverture, puis toutes les 6 h, ou en manuel dans Paramètres) | GET HTTPS vers GitHub. Version de l’app et plateforme uniquement ; ni compte, ni jeton, ni donnée personnelle | Oui, pour les mises à jour |
| Archive signée (`Sitos.app.tar.gz`) | `install_app_update` après clic explicite | GET HTTPS de l’archive du manifeste vérifié, puis contrôle de la signature minisign avant écriture et redémarrage | Oui, installation demandée |
| Image externe personnalisée (`coverUrl`, optionnelle) | Webview si l’utilisateur renseigne une URL `https://` sur une fiche recette | GET HTTPS vers l’hôte de l’image. Les visuels livrés par Sitos sont 100 % locaux dans le bundle (`src/assets/dishes/*.webp` et SVG inline) | Optionnel, saisi par l’utilisateur |
| `/api/data` | `src/state/storage.ts` uniquement hors Tauri (`npm run dev`) | Lecture/écriture locale sur le serveur Vite de développement | Développement seulement |
| API Gemini (`https://generativelanguage.googleapis.com`) | `src-tauri/src/ai.rs` (opt-in, uniquement si l’utilisateur renseigne sa propre clé) | Contenu soumis volontairement (URL recette, texte ou image de ticket/recette) avec en-tête `x-goog-api-key` | Optionnel |
| YouTube oEmbed / pages web recettes | `src-tauri/src/ai.rs` (opt-in lors d’un import par URL) | GET HTTPS vers des hôtes publics uniquement (adresses privées/locales refusées, taille bornée à 2 Mo) | Optionnel |
| Open Food Facts (`https://world.openfoodfacts.org`) | `src-tauri/src/ai.rs` (opt-in au clic sur « Chercher sur Open Food Facts ») | Terme de recherche alimentaire saisi par l’utilisateur | Optionnel |

## 2. Politique de sécurité du contenu (CSP)

Politique de production définie dans `src-tauri/tauri.conf.json` :

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: https:; font-src 'self';
connect-src 'self' ipc: http://ipc.localhost;
object-src 'none'; base-uri 'self'; form-action 'none';
frame-src 'none'; frame-ancestors 'none'
```

| Directive | Rôle |
|---|---|
| `default-src 'self'` | Tout ce qui n’est pas nommé reste local |
| `script-src 'self'` | Seul le bundle local s’exécute (ni `unsafe-eval`, ni `unsafe-inline`, ni CDN) |
| `style-src 'self' 'unsafe-inline'` | Styles en ligne dynamiques utilisés par React (barres, anneaux, couleurs de catégories) |
| `img-src 'self' data: https:` | Visuels locaux embarqués, data-URL (favicon/SVG) et éventuelles photos `https:` choisies par l’utilisateur |
| `font-src 'self'` | Polices système macOS uniquement, aucune police distante |
| `connect-src 'self' ipc: http://ipc.localhost` | IPC Tauri uniquement ; aucun appel réseau depuis le JavaScript |
| `object-src 'none'`, `frame-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'none'` | Bloque plugins, iframes, détournement de base et envois de formulaire |

`devCsp` ajoute uniquement les autorisations nécessaires au HMR Vite sur `localhost:5180` en développement.

## 3. Données locales

| Fichier | Contenu | Sensibilité |
|---|---|---|
| `foods.json` | Aliments personnalisés créés par l’utilisateur | Faible |
| `stock.json` | Achats, dates de réception/péremption et ajustements | Personnelle |
| `recipes.json` | Recettes, ingrédients, étapes et notes | Personnelle |
| `plan.json` | Fournées et créneaux repas du calendrier | Personnelle |
| `journal.json` | En-cas quotidiens et pesées | Personnelle (donnée de santé) |
| `shopping.json` | Liste de courses (manuelle, récurrents, cochés) | Personnelle |
| `settings.json` | Profil, objectifs, rythme, réglages et `schemaVersion: 2` | Personnelle |
| `ai-secrets.json` | Clé API Gemini optionnelle et modèle choisi (permissions `0600`, exclue des exports JSON et jamais renvoyée en clair au front) | Sensible (secret local) |

Emplacement : `~/Library/Application Support/com.aurelientrouble.sitos/data/`, avec 60 sauvegardes automatiques
roulantes par collection dans `data/.sauvegardes/`. Les écritures utilisent un fichier temporaire unique puis un
renommage atomique (`src-tauri/src/data.rs`).

Protection dépôt public : `.gitignore` exclut `data/` et les exports `sitos-export-*.json` / `sitos-recettes-*.json`.
Le script `npm run check:data` (exécuté en tête de `npm run verify` et dans la CI) vérifie `git ls-files` et bloque
tout commit contenant un fichier personnel.

## 4. Commandes Tauri et permissions

Commandes exposées par `src-tauri/src/lib.rs` :

| Commande | Rôle | Validation côté Rust |
|---|---|---|
| `load_data` | Lit les 7 collections JSON présentes | Dossier fixe de l’app ; un JSON corrompu renvoie une erreur explicite |
| `save_collection` | Écrit une collection | Nom restreint à la liste fermée `COLLECTIONS` (7 noms), sauvegarde préalable, écriture temporaire unique + renommage atomique |
| `open_data_folder` | Ouvre le dossier `data/` dans le Finder | Chemin fixe de l’app uniquement |
| `check_for_app_update` | Interroge le manifeste `latest.json` | URL fixe dans `tauri.conf.json`, sans paramètre utilisateur |
| `install_app_update` | Télécharge et installe la mise à jour vérifiée | Vérifie la correspondance de version et la signature minisign avant écriture |
| `get_ai_config` / `save_ai_config` / `clear_ai_key` / `test_ai_connection` | Gère la clé Gemini optionnelle | Stockée dans `data/ai-secrets.json` (`0600`), jamais renvoyée en clair au front |
| `gemini_extract_recipe` / `gemini_parse_receipt` | Analyse opt-in d’une recette (URL/texte/image) ou d’un ticket de caisse | Protection SSRF sur les URLs publiques, taille de réponse plafonnée à 2 Mo |
| `search_open_food_facts` | Recherche opt-in sur Open Food Facts | Requête directe HTTPS depuis Rust, sans donnée personnelle |
| `read_sylloge_recipes` | Import en lecture seule depuis la base locale de Sylloge | Copie temporaire avant ouverture `SQLITE_OPEN_READONLY` (ne verrouille ni ne modifie Sylloge) |

Permissions accordées au webview (`src-tauri/capabilities/default.json`) :

- `core:app:default` : lecture de la version installée (`getVersion`)
- `process:allow-restart` : redémarrage après installation d’une mise à jour (`relaunch`)

Aucune permission shell, filesystem générique, HTTP ou opener générique n’est accordée au front.

## 5. Limites connues et assumées

1. **Pas de chiffrement au repos** : les JSON restent lisibles pour la portabilité ; la protection repose sur FileVault
   et la session macOS.
2. **Signature ad hoc (sans notarisation Apple)** : la première installation passe par Réglages Système ; les mises à
   jour suivantes sont vérifiées cryptographiquement via minisign.
3. **`style-src 'unsafe-inline'`** : requis par les styles dynamiques inline de React.
4. **Contrôle des dépendances** : `npm audit --omit=dev --audit-level=high` tourne à chaque CI de release ;
   `package-lock.json` et `src-tauri/Cargo.lock` restent versionnés.
