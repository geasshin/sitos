# Le catalogue d’aliments

Le catalogue par défaut de Sitos (`starter/foods.json`). Une seule liste, qui sert partout : les ingrédients d’une
recette, les en-cas d’une journée, les achats du frigo et le calcul de la liste de courses.

Il contient plus de 3 000 aliments pour permettre de saisir aussi bien des produits bruts que des aliments du quotidien
(« chips », « brownie », « kebab », « banane », « skyr ») et obtenir directement leur composition nutritionnelle.

## La source

**ANSES, Table de composition nutritionnelle Ciqual 2020**, licence CC BY 4.0 (réutilisation libre,
attribution obligatoire).

- Miroir utilisé : <https://zenodo.org/records/4770600>, qui porte les fichiers publiés par l’ANSES.
  Le site `ciqual.anses.fr` répond 503 aux requêtes automatisées et n’est pas utilisable par un script.
- Table complète : 3 185 aliments. **3 022** rejoignent le catalogue ; 105 sont écartés faute d’énergie et de
  macronutriments exploitables.

## Régénérer

```sh
curl -sL -o /tmp/ciqual.zip "https://zenodo.org/api/records/4770600/files/XML_2020_07_07.zip/content"
unzip -o /tmp/ciqual.zip -d /tmp/ciqual_xml
node scripts/import-ciqual.mjs /tmp/ciqual_xml
npm test
```

Le script est déterministe : à fichier source égal, il produit le même `starter/foods.json`. Il conserve en tête les
aliments écrits à la main, avec leurs conditionnements et leurs poids de pièce, et ne réimporte jamais un code déjà
cité dans un `source`.

**Piège de la source.** Les fichiers XML de l’ANSES contiennent des `&` et des `<` bruts dans les noms
(« Panaché préemballé (<1° alc.) », « elle & Vire »). Le script les échappe avant la lecture.

## Ce que l’import décide

| Champ | Règle |
|---|---|
| `id` | `ciqual-<code>`, jamais réutilisé, jamais dérivé du nom |
| `name` | le nom de la table, espaces normalisés |
| `category` | famille de la table, corrigée par la sous-famille pour légumes, fruits, légumineuses, oléagineux, pommes de terre et biscuits apéritifs |
| `unit` | `ml` pour les boissons, `g` partout ailleurs (`piece` pour les aliments manuels vendus à la pièce) |
| `per100` | énergie (UE 1169/2011), protéines N × 6.25, glucides, sucres, lactose, lipides, AG saturés, fibres, sel |
| `storage`, `shelfLifeDays` | valeurs de travail par famille pour le rangement et l’alerte péremption |
| `source` | `Ciqual 2020 <code>` |

Deux règles de cohérence sont appliquées à l’import : **un total ne peut pas être plus petit que son composant**.
Quand la table ne donne pas les lipides mais donne les acides gras saturés, le total reprend la valeur des saturés.
Même chose pour les glucides et les sucres.

**L’énergie manquante se calcule.** L’ANSES ne chiffre pas l’énergie de 723 aliments alors qu’elle donne leurs
macronutriments. Le script applique la formule du règlement UE 1169/2011, annexe XIV : 4 kcal/g pour glucides et
protéines, 9 kcal/g pour lipides, 2 kcal/g pour fibres. Le calcul est noté dans `source`
(« Ciqual 2020 1006 · énergie calculée »).

## Ce que le catalogue ne couvre pas

- **Les marques.** L’ANSES ne décrit pas les produits de marque. L’application permet toutefois de créer un aliment
  personnalisé en quelques secondes directement depuis la recherche d’aliments (enregistré dans `foods.json`).
- **Quelques produits absents de la table 2020** et les entrées sans énergie ni macronutriments (105 cas).

## Vérifier

`src/domain/catalog.ts` normalise les unités (`g`, `ml`, `piece`) et fusionne `starter/foods.json` avec les aliments
personnalisés (`foods.json`). La suite Vitest (`src/domain/domain.test.ts`) vérifie les calculs d’unités, de nutrition,
de stock et de recherche.
