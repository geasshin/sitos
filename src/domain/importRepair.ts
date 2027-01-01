import type { SyllogeRecipeRow } from '../state/bridge';
import { ingredientsForPortions } from './plan';
import { convertSyllogeRowsToRecipes } from './recipeImport';
import { normalizeText } from './text';
import type { AppData, Batch, DishType, Food, ISODate, QuantityLine, Recipe } from './types';

const LEGACY_CUSTOM_PREFIXES = [
  'custom-imp-c-a-',
  'custom-imp-eau-',
  'custom-imp-levure-',
  'custom-imp-petit-',
  'custom-imp-recette-',
  'custom-imp-dorure-',
  'custom-imp-un-peu-',
  'custom-imp-optionnel-',
  'custom-imp-epices-',
  'custom-imp-assaisonnement-',
  'custom-imp-tous-tes-',
  'custom-imp-farine-jusqu-a-',
];

const FISH_TITLE_RE = /\b(maquereau|poisson|fish|mackerel|filet de maquereau)\b/;
const BREAD_OR_DESSERT_TITLE_RE =
  /\b(brioche|pain|gateau|biscuit|beignet|cookie|sable|pancake|muffin|pita|naan|fougasse|focaccia|matlouh|batbout|sada|roti|tortilla|pizza|galette|mouhalabieh|fondant)\b/;
const COLA_TITLE_RE = /\b(cola|coca)\b/;
const COOKIE_OR_CHIP_TITLE_RE = /\b(cookie|pepite|pepites|chocolat)\b/;
const SAVORY_NON_BREAD_RE = /\b(goulash|sauce|dahl|curry|rajma|mujaddara|risotto|salade|soupe|veloute|steak|poulet|chili|poireau|udon|chou)\b/;

function isSyllogeRecipe(recipe: Recipe | undefined): boolean {
  if (!recipe) return false;
  return Boolean(
    recipe.externalId?.startsWith('sylloge:') || recipe.tags?.includes('sylloge'),
  );
}

function isLegacyCustomFoodId(foodId: string): boolean {
  return LEGACY_CUSTOM_PREFIXES.some((prefix) => foodId.startsWith(prefix));
}

function isLiquidWaterOrBrothTitle(normTitle: string, dishType?: DishType): boolean {
  if (
    /\b(pain|brioche|pita|naan|fougasse|focaccia|matlouh|batbout|sada|roti|tortilla|pizza|galette|muffin|bun|beignet|cookie|sable|biscuit|pancake|fondant)\b/.test(
      normTitle,
    ) ||
    dishType === 'Dessert'
  ) {
    return false;
  }
  return true;
}

function isIngredientLineCorrupted(
  ing: QuantityLine,
  title: string,
  dishType: DishType | undefined,
  sylloge: boolean,
): boolean {
  const normTitle = normalizeText(title);

  // 1. Eau ou eau + bouillon mal associée à Filet de maquereau
  if (ing.foodId === 'core-maquereau' && !FISH_TITLE_RE.test(normTitle)) {
    if (
      ing.unit === 'ml' ||
      sylloge ||
      ing.amount >= 400 ||
      /\b(riz|pain|brioche|pita|sada|patate|soupe|bouillon|dahl|curry|mujad|pizza|fougasse|focaccia|matlouh|batbout|naan|tortilla|muffin|bun|beignet)\b/.test(
        normTitle,
      )
    ) {
      return true;
    }
  }

  // 2. Pack complet d'huile d'olive (690 g) suite à "c. à soupe" / "filet" non reconnu
  if (ing.foodId === 'huile-olive' && (ing.amount === 690 || (ing.amount >= 600 && ing.amount % 690 === 0))) {
    return true;
  }
  if (sylloge && ing.foodId === 'huile-olive' && ing.amount >= 300) {
    return true;
  }

  // 3. Cube de bouillon déshydraté utilisé en ml ou >= 100 g
  if (
    (ing.foodId === 'core-bouillon-legumes' || ing.foodId === 'core-bouillon-volaille') &&
    (ing.unit === 'ml' || ing.amount >= 100)
  ) {
    return true;
  }

  // 4. Pot entier de moutarde (355 g)
  if (ing.foodId === 'moutarde' && (ing.amount === 355 || (sylloge && ing.amount >= 150))) {
    return true;
  }

  // 5. Paquet entier de farine (1000 g) dans un plat salé ou une sauce
  if (
    ing.foodId === 'farine' &&
    ing.amount === 1000 &&
    ((dishType && ['Plat', 'Sauce', 'Entrée', 'Accompagnement'].includes(dishType)) ||
      SAVORY_NON_BREAD_RE.test(normTitle))
  ) {
    return true;
  }

  // 6. Fleur d'oranger associée à Chou-fleur
  if (
    ing.foodId === 'core-chou-fleur' &&
    ing.amount <= 30 &&
    (BREAD_OR_DESSERT_TITLE_RE.test(normTitle) || dishType === 'Dessert')
  ) {
    return true;
  }

  // 7. Sucre associé à Cola sans caféine (ciqual-18067)
  if (ing.foodId === 'ciqual-18067' && !COLA_TITLE_RE.test(normTitle)) {
    return true;
  }

  // 8. Pépites de chocolat associées à Cookie aux pépites de chocolat (ciqual-24684)
  if (ing.foodId === 'ciqual-24684' && COOKIE_OR_CHIP_TITLE_RE.test(normTitle)) {
    return true;
  }

  // 9. Jaune d'œuf à 100 g (ciqual-22002)
  if (ing.foodId === 'ciqual-22002' && (ing.amount === 100 || (sylloge && ing.amount >= 80))) {
    return true;
  }

  // 10. Sucre vanillé à 100 g
  if (
    (ing.foodId === 'ciqual-31044' || ing.foodId === 'sucre-vanille') &&
    (ing.amount === 100 || (sylloge && ing.amount >= 50))
  ) {
    return true;
  }

  // 11. Tube entier de concentré de tomates (150 g) dans une recette Sylloge
  if (sylloge && ing.foodId === 'concentre-tomate' && ing.amount === 150) {
    return true;
  }

  // 12. Bouteille entière de sauce soja (150 ml) dans une recette Sylloge
  if (sylloge && ing.foodId === 'soja-sale' && ing.amount === 150 && ing.unit === 'ml') {
    return true;
  }

  // 13. Anciens placeholders custom-imp-* générés par les bugs de parsing
  if (isLegacyCustomFoodId(ing.foodId)) {
    return true;
  }

  return false;
}

export function isRecipeImportCorrupted(recipe: Recipe): boolean {
  const sylloge = isSyllogeRecipe(recipe);
  return recipe.ingredients.some((ing) =>
    isIngredientLineCorrupted(ing, recipe.name, recipe.dishType, sylloge),
  );
}

export function isBatchImportCorrupted(batch: Batch, recipeById: Map<string, Recipe>): boolean {
  const linked = batch.recipeId ? recipeById.get(batch.recipeId) : undefined;
  const sylloge = isSyllogeRecipe(linked);
  return batch.ingredients.some((ing) =>
    isIngredientLineCorrupted(ing, batch.title, linked?.dishType, sylloge),
  );
}

/** Indique si les données contiennent au moins une recette ou fournée touchée par les anciens bugs d'import. */
export function needsImportRepair(data: AppData): boolean {
  const recipeById = new Map(data.recipes.map((r) => [r.id, r]));
  if (data.recipes.some(isRecipeImportCorrupted)) return true;
  if (data.plan.batches.some((b) => isBatchImportCorrupted(b, recipeById))) return true;
  return false;
}

function repairLineStandalone(
  ing: QuantityLine,
  title: string,
  dishType: DishType | undefined,
  sylloge: boolean,
  foodMap: Map<string, Food>,
): QuantityLine | null {
  if (!isIngredientLineCorrupted(ing, title, dishType, sylloge)) return ing;
  const normTitle = normalizeText(title);
  const has = (id: string) => foodMap.has(id);

  // 1. Maquereau → bouillon liquide (plat/soupe/riz) ou eau (pain/brioche/dessert)
  if (ing.foodId === 'core-maquereau' && !FISH_TITLE_RE.test(normTitle)) {
    const preferBroth =
      isLiquidWaterOrBrothTitle(normTitle, dishType) &&
      /\b(riz|mujad|soupe|veloute|dahl|curry|rajma|goulash|bouillon|sauce)\b/.test(normTitle);
    const targetId = preferBroth && has('core-bouillon-liquide')
      ? 'core-bouillon-liquide'
      : has('core-eau')
        ? 'core-eau'
        : has('core-bouillon-liquide')
          ? 'core-bouillon-liquide'
          : null;
    if (targetId) {
      return { ...ing, foodId: targetId, unit: 'ml' };
    }
    return ing;
  }

  // 2. Huile d'olive 690 g → 15 ml
  if (ing.foodId === 'huile-olive' && (ing.amount === 690 || (ing.amount >= 600 && ing.amount % 690 === 0) || (sylloge && ing.amount >= 300))) {
    return { ...ing, amount: 15, unit: 'ml' };
  }

  // 3. Cube de bouillon liquide → bouillon liquide
  if (
    (ing.foodId === 'core-bouillon-legumes' || ing.foodId === 'core-bouillon-volaille') &&
    (ing.unit === 'ml' || ing.amount >= 100)
  ) {
    if (has('core-bouillon-liquide')) {
      return { ...ing, foodId: 'core-bouillon-liquide', unit: 'ml' };
    }
    return ing;
  }

  // 4. Moutarde 355 g → 10 g
  if (ing.foodId === 'moutarde' && (ing.amount === 355 || (sylloge && ing.amount >= 150))) {
    return { ...ing, amount: 10, unit: 'g' };
  }

  // 5. Farine 1000 g dans plat salé / sauce → 15 g
  if (
    ing.foodId === 'farine' &&
    ing.amount === 1000 &&
    ((dishType && ['Plat', 'Sauce', 'Entrée', 'Accompagnement'].includes(dishType)) ||
      SAVORY_NON_BREAD_RE.test(normTitle))
  ) {
    return { ...ing, amount: 15, unit: 'g' };
  }

  // 6. Chou-fleur <= 30 g dans pain/dessert → eau de fleur d'oranger 15 ml
  if (
    ing.foodId === 'core-chou-fleur' &&
    ing.amount <= 30 &&
    (BREAD_OR_DESSERT_TITLE_RE.test(normTitle) || dishType === 'Dessert')
  ) {
    if (has('core-eau-fleur-oranger')) {
      return { ...ing, foodId: 'core-eau-fleur-oranger', amount: 15, unit: 'ml' };
    }
    return ing;
  }

  // 7. Cola sans caféine → sucre 5 g
  if (ing.foodId === 'ciqual-18067' && !COLA_TITLE_RE.test(normTitle)) {
    if (has('sucre')) {
      return { ...ing, foodId: 'sucre', amount: 5, unit: 'g' };
    }
    return ing;
  }

  // 8. Cookie aux pépites de chocolat → pépites de chocolat noir
  if (ing.foodId === 'ciqual-24684' && COOKIE_OR_CHIP_TITLE_RE.test(normTitle)) {
    if (has('core-pepites-chocolat')) {
      return { ...ing, foodId: 'core-pepites-chocolat' };
    }
    return ing;
  }

  // 9. Jaune d'œuf 100 g → 1 jaune d'œuf
  if (ing.foodId === 'ciqual-22002' && (ing.amount === 100 || (sylloge && ing.amount >= 80))) {
    if (has('core-jaune-oeuf')) {
      return { ...ing, foodId: 'core-jaune-oeuf', amount: 1, unit: 'piece' };
    }
    return ing;
  }

  // 10. Sucre vanillé 100 g → 1 sachet
  if (
    (ing.foodId === 'ciqual-31044' || ing.foodId === 'sucre-vanille') &&
    (ing.amount === 100 || (sylloge && ing.amount >= 50))
  ) {
    if (has('core-sucre-vanille')) {
      return { ...ing, foodId: 'core-sucre-vanille', amount: 1, unit: 'piece' };
    }
    return ing;
  }

  // 11. Concentré de tomates 150 g (Sylloge) → 30 g
  if (sylloge && ing.foodId === 'concentre-tomate' && ing.amount === 150) {
    return { ...ing, amount: 30, unit: 'g' };
  }

  // 12. Sauce soja 150 ml (Sylloge) → 15 ml
  if (sylloge && ing.foodId === 'soja-sale' && ing.amount === 150 && ing.unit === 'ml') {
    return { ...ing, amount: 15, unit: 'ml' };
  }

  return ing;
}

function sameIngredients(a: QuantityLine[], b: QuantityLine[]): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (line, i) =>
      line.foodId === b[i].foodId &&
      line.amount === b[i].amount &&
      line.unit === b[i].unit &&
      (line.note ?? undefined) === (b[i].note ?? undefined),
  );
}

function collectReferencedFoodIds(data: AppData): Set<string> {
  const ids = new Set<string>();
  for (const r of data.recipes) for (const i of r.ingredients) ids.add(i.foodId);
  for (const b of data.plan.batches) for (const i of b.ingredients) ids.add(i.foodId);
  for (const s of data.plan.slots) {
    if (s.extraIngredients) for (const i of s.extraIngredients) ids.add(i.foodId);
  }
  for (const p of data.stock.purchases) ids.add(p.foodId);
  for (const a of data.stock.adjustments) ids.add(a.foodId);
  for (const s of data.journal.sides) ids.add(s.foodId);
  for (const m of data.shopping.manualItems) if (m.foodId) ids.add(m.foodId);
  for (const rec of data.shopping.recurring) ids.add(rec.foodId);
  return ids;
}

/**
 * Filet de sécurité autonome (fonctionne hors Mac / iPhone PWA sans `sylloge.db`) :
 * répare en place les lignes corrompues indubitables sur les recettes et les fournées liées.
 */
export function repairCorruptedImportData(
  data: AppData,
  foodMap: Map<string, Food>,
): {
  data: AppData;
  repairedRecipes: number;
  repairedBatches: number;
  changed: boolean;
} {
  let repairedRecipes = 0;
  const nextRecipes = data.recipes.map((recipe) => {
    const sylloge = isSyllogeRecipe(recipe);
    const nextIngs = recipe.ingredients
      .map((ing) => repairLineStandalone(ing, recipe.name, recipe.dishType, sylloge, foodMap))
      .filter((ing): ing is QuantityLine => ing !== null);
    if (!sameIngredients(recipe.ingredients, nextIngs)) {
      repairedRecipes += 1;
      return { ...recipe, ingredients: nextIngs };
    }
    return recipe;
  });

  const recipeById = new Map(nextRecipes.map((r) => [r.id, r]));
  let repairedBatches = 0;
  const nextBatches = data.plan.batches.map((batch) => {
    const linked = batch.recipeId ? recipeById.get(batch.recipeId) : undefined;
    const sylloge = isSyllogeRecipe(linked);
    const nextIngs = batch.ingredients
      .map((ing) => repairLineStandalone(ing, batch.title, linked?.dishType, sylloge, foodMap))
      .filter((ing): ing is QuantityLine => ing !== null);
    if (!sameIngredients(batch.ingredients, nextIngs)) {
      repairedBatches += 1;
      return { ...batch, ingredients: nextIngs };
    }
    return batch;
  });

  const changed = repairedRecipes > 0 || repairedBatches > 0;
  return {
    changed,
    repairedRecipes,
    repairedBatches,
    data: changed
      ? {
          ...data,
          recipes: nextRecipes,
          plan: { ...data.plan, batches: nextBatches },
        }
      : data,
  };
}

export interface ResyncSyllogeOptions {
  onlyCorrupted?: boolean;
  selectedRowIds?: Set<string>;
  createMissingFoods?: boolean;
}

/**
 * Ré-analyse les recettes depuis les lignes brutes de Sylloge et les met à jour EN PLACE
 * (en préservant `id`, `favorite`, `status`, `note`, `coverUrl` et `createdAt`).
 * Met aussi automatiquement à jour les fournées (`plan.batches`) liées aux recettes modifiées,
 * puis nettoie les anciens `custom-imp-*` devenus orphelins.
 */
export function resyncRecipesFromSylloge(
  data: AppData,
  rows: SyllogeRecipeRow[],
  allFoods: Food[],
  today: ISODate,
  options: ResyncSyllogeOptions = {},
): {
  data: AppData;
  updatedRecipes: number;
  updatedBatches: number;
  addedRecipes: number;
  removedOrphanFoods: number;
  changed: boolean;
} {
  const onlyCorrupted = Boolean(options.onlyCorrupted);
  const createMissingFoods = options.createMissingFoods ?? true;
  const activeRows = options.selectedRowIds
    ? rows.filter((row) => options.selectedRowIds!.has(row.id))
    : rows;

  const converted = convertSyllogeRowsToRecipes(
    activeRows,
    allFoods,
    data.recipes,
    today,
    createMissingFoods,
  );

  const existingById = new Map(data.recipes.map((r) => [r.id, r]));
  const updatedRecipeMap = new Map<string, Recipe>();
  const addedRecipesList: Recipe[] = [];
  const customFoodsToAdd = new Map<string, Food>();
  const existingFoodIds = new Set(allFoods.map((f) => f.id));

  for (const item of converted) {
    const existing = item.matchedExistingId ? existingById.get(item.matchedExistingId) : undefined;
    if (existing) {
      if (onlyCorrupted && !isRecipeImportCorrupted(existing)) {
        // On peut tout de même repérer si une fournée liée est corrompue plus bas
        continue;
      }
      const merged: Recipe = {
        ...existing,
        externalId: existing.externalId ?? item.recipe.externalId,
        portions: existing.portions || item.recipe.portions,
        ingredients: item.recipe.ingredients.map((i) => ({ ...i })),
      };
      // Si l'ancien portait des ingrédients différents (ou n'avait pas d'externalId Sylloge), on met à jour
      const hasDiff =
        !sameIngredients(existing.ingredients, merged.ingredients) ||
        existing.externalId !== merged.externalId;
      if (hasDiff) {
        updatedRecipeMap.set(existing.id, merged);
        for (const cf of item.newCustomFoods) {
          if (!existingFoodIds.has(cf.id) && !customFoodsToAdd.has(cf.id)) {
            customFoodsToAdd.set(cf.id, cf);
          }
        }
      }
    } else if (!onlyCorrupted) {
      addedRecipesList.push(item.recipe);
      for (const cf of item.newCustomFoods) {
        if (!existingFoodIds.has(cf.id) && !customFoodsToAdd.has(cf.id)) {
          customFoodsToAdd.set(cf.id, cf);
        }
      }
    }
  }

  const nextRecipes = [
    ...addedRecipesList,
    ...data.recipes.map((r) => updatedRecipeMap.get(r.id) ?? r),
  ];

  // Met à jour automatiquement les fournées liées aux recettes modifiées (ou celles corrompues)
  const freshRecipeById = new Map(nextRecipes.map((r) => [r.id, r]));
  const convertedByExternalId = new Map(
    converted.map((c) => [c.recipe.externalId, c.recipe]),
  );

  let updatedBatches = 0;
  const nextBatches = data.plan.batches.map((batch) => {
    const linked = batch.recipeId ? freshRecipeById.get(batch.recipeId) : undefined;
    if (!linked) return batch;

    const wasRecipeUpdated = updatedRecipeMap.has(linked.id);
    const batchCorrupted = isBatchImportCorrupted(batch, existingById);
    if (!wasRecipeUpdated && !batchCorrupted) return batch;

    // Si la recette existe aussi dans `converted` (et même si elle n'a pas été touchée),
    // on recalcule les ingrédients de la fournée pour `batch.totalPortions`.
    const sourceRecipe =
      updatedRecipeMap.get(linked.id) ??
      (linked.externalId ? convertedByExternalId.get(linked.externalId) : undefined) ??
      linked;
    const rescaled = ingredientsForPortions(sourceRecipe, batch.totalPortions);
    if (!sameIngredients(batch.ingredients, rescaled)) {
      updatedBatches += 1;
      return { ...batch, ingredients: rescaled };
    }
    return batch;
  });

  const preliminaryData: AppData = {
    ...data,
    recipes: nextRecipes,
    plan: { ...data.plan, batches: nextBatches },
  };

  // Nettoie les anciens `custom-imp-*` devenus orphelins + ajoute les nouveaux nécessaires
  const referenced = collectReferencedFoodIds(preliminaryData);
  const keptCustomFoods = data.customFoods.filter(
    (f) => !(f.id.startsWith('custom-imp-') && !referenced.has(f.id)),
  );
  const removedOrphanFoods = data.customFoods.length - keptCustomFoods.length;
  const keptIds = new Set(keptCustomFoods.map((f) => f.id));
  const addedFoods = Array.from(customFoodsToAdd.values()).filter((f) => !keptIds.has(f.id));
  const nextCustomFoods = [...keptCustomFoods, ...addedFoods];

  const updatedRecipes = updatedRecipeMap.size;
  const addedRecipes = addedRecipesList.length;
  const changed =
    updatedRecipes > 0 || updatedBatches > 0 || addedRecipes > 0 || removedOrphanFoods > 0 || addedFoods.length > 0;

  return {
    data: changed
      ? {
          ...preliminaryData,
          customFoods: nextCustomFoods,
        }
      : data,
    updatedRecipes,
    updatedBatches,
    addedRecipes,
    removedOrphanFoods,
    changed,
  };
}
