# Sitos

<img src="src-tauri/icons/128x128@2x.png" width="96" alt="" align="right">

Application macOS locale pour organiser sa cuisine au quotidien : planning de la semaine et cuisson en lot, carnet de
recettes, frigo et liste de courses automatique, bilan nutritionnel et suivi du poids. Tout reste sur le Mac : ni
compte, ni serveur Sitos, ni télémétrie (seule la vérification de mise à jour contacte GitHub).

σῖτος (*sitos*) : les vivres, ce qu’on met en réserve pour se nourrir.

## Installation

Télécharger **Sitos-macOS.dmg** depuis la [dernière release](https://github.com/geasshin/sitos/releases/latest),
puis glisser Sitos dans Applications. L’application n’est pas notariée par Apple : le premier lancement demande une
autorisation dans les Réglages Système, détaillée pas à pas dans [docs/INSTALLATION.md](docs/INSTALLATION.md).
Ensuite, les mises à jour signées s’annoncent directement dans l’application et s’installent en un clic.

## Ce qu’elle fait

- **Planning** : bande hebdomadaire interactive, vue détaillée du jour et proposition de semaine automatique. Le rythme
  s’adapte librement (1, 2 ou 3 repas par jour) avec des en-cas toujours accessibles sans jamais casser un planning
  existant. Chaque fournée peut couvrir plusieurs portions (cuisson en lot) et ses quantités se micro-éditent en un clic
  pour ce repas uniquement, sans modifier la recette d’origine.
- **Recettes** : carnet filtrable par faisabilité avec le frigo actuel, statut (À tester, Validée, Maîtrisée), type de
  plat et favoris. Les basiques du placard (sel, huile, épices…) sont pris en compte pour éviter les faux bloquants.
  Édition complète des ingrédients, des étapes et des valeurs nutritionnelles calculées en direct.
- **Frigo & courses** : stock recalculé automatiquement à partir des achats, des fournées déduites, des en-cas et des
  ajustements (sans jamais bloquer la planification). Import rapide d’une commande par collage de texte (« 1,5 kg de
  riz », « 4 yaourts »), suivi des produits à consommer vite et liste de courses générée sur 7, 14 ou 30 jours avec
  articles récurrents et ajouts manuels.
- **Bilan** : suivi nutritionnel en mode Essentiel (énergie, protéines, glucides, lipides) ou Complet (fibres,
  végétaux, plafonds graisses saturées, sucres hors lactose et sel), questionnaire d’objectifs personnalisés, courbe
  hebdomadaire cliquable et suivi du poids avec tendance lissée.
- **Paramètres & confort macOS** : palette de commandes rapide (`⌘K`), annulation (`⌘Z`), choix du mode de déduction
  du stock (automatique après la date du repas par défaut, ou manuel), export / import JSON complet, réinitialisation
  du jeu de découverte et gestion des mises à jour signées.

## Données

Un fichier JSON lisible par collection, dans `~/Library/Application Support/com.aurelientrouble.sitos/data/` :

| Fichier | Contenu |
|---|---|
| `foods.json` | aliments personnalisés ajoutés en complément du catalogue Ciqual 2020 embarqué (3 000+ entrées, voir [docs/CATALOGUE.md](docs/CATALOGUE.md)) |
| `stock.json` | achats (`purchases`) avec quantité, réception et date limite, et ajustements manuels (`adjustments`) |
| `recipes.json` | carnet de recettes : ingrédients en unités libres (`g`, `ml`, `piece`), portions, conservation, étapes |
| `plan.json` | fournées (`batches`) et créneaux du calendrier (`slots`), y compris restes, ajouts locaux et repas dehors |
| `journal.json` | en-cas du jour (`sides`) et pesées (`weights`) |
| `shopping.json` | articles manuels, produits récurrents et cases cochées de la liste de courses |
| `settings.json` | rythme de repas, cuisson en lot, déduction du stock, horizon des courses, basiques du placard, profil, objectifs et `schemaVersion: 2` |

Le stock affiché n’est jamais écrit tel quel : il est recalculé en continu. Chaque écriture passe par un fichier
temporaire unique puis un renommage atomique, et la version précédente est archivée dans `data/.sauvegardes/`
(60 copies conservées par collection).

## Développer

```bash
npm ci
npm run dev          # interface dans le navigateur (http://localhost:5180, lit/écrit ./data ignoré par Git)
npm run tauri:dev    # fenêtre native macOS (utilise les vraies données de l’app)
npm run verify       # contrôle absence de données suivies, TypeScript, Vitest, tests des scripts de release
npm run build        # build Vite de production
cargo test --manifest-path src-tauri/Cargo.toml
```

Architecture du code : logique pure dans `src/domain/`, état et persistance dans `src/state/`, écrans dans `src/views/`,
composants dans `src/components/`, commandes natives minimales dans `src-tauri/src/`.

Publier une version : [docs/RELEASE.md](docs/RELEASE.md). Sécurité : [SECURITY.md](SECURITY.md) et [docs/SECURITE.md](docs/SECURITE.md).

## Repères nutritionnels

Calcul des objectifs dans `src/domain/targets.ts`, bilan quotidien et hebdomadaire dans `src/domain/balance.ts`.

| Objectif | Valeur | Source |
|---|---|---|
| Métabolisme de base | équations de Henry (2005), poids et taille | EFSA, SACN |
| Dépense | métabolisme × niveau d’activité 1,4 / 1,6 / 1,8 | EFSA |
| Perte de poids | 0,25 ou 0,5 kg/semaine (7 700 kcal/kg), déficit plafonné à 20 % et jamais sous le métabolisme de base | |
| Protéines | référence 0,83 g/kg ; 1 g/kg en perte de poids ; 10 à 20 % de l’énergie | ANSES |
| Lipides, glucides | 35 à 40 %, 40 à 55 % de l’énergie | ANSES 2016 |
| Graisses saturées | au plus 12 % de l’énergie | ANSES 2016 |
| Sucres hors lactose | au plus 100 g/j | ANSES 2016 |
| Fibres | 30 g/j | ANSES |
| Sel | moins de 5 g/j (sel ajouté non compté) | OMS |
| Légumes et fruits | au moins 400 g/j | OMS, PNNS |

Ce sont des repères pour une personne adulte en bonne santé, pas un avis médical.

## Sources

Les valeurs nutritionnelles viennent de la **table Ciqual 2020 de l’ANSES**, publiée sous licence CC BY 4.0. Voir
[docs/CATALOGUE.md](docs/CATALOGUE.md) pour l’import, la licence et la régénération du catalogue.
