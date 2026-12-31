import type { Food, Recipe, Settings } from './types';
import type { StockItem } from './stock';
import { isStapleFood } from './stock';
import { toGrams } from './units';
import { normalizeText } from './text';

export interface MissingIngredient {
  foodId: string;
  foodName: string;
  neededGrams: number;
  haveGrams: number;
}

export interface RecipeCompatibility {
  recipe: Recipe;
  /** Nombre d'ingrédients non-basiques présents en quantité suffisante (ou partielle). */
  coveredCount: number;
  /** Nombre total d'ingrédients non-basiques dans la recette. */
  trackedCount: number;
  /** 0 à 1 : ratio d'ingrédients clés couverts par le frigo. */
  coverage: number;
  /** Prête à cuisiner : tous les ingrédients non-basiques sont couverts. */
  ready: boolean;
  /** Presque prête : 1 à 2 ingrédients manquants. */
  almostReady: boolean;
  /** Nombre d'ingrédients « à sauver » utilisés par cette recette. */
  rescuesCount: number;
  missing: MissingIngredient[];
}

/**
 * Évalue si une recette est faisable avec le frigo actuel :
 * - Les basiques du placard (`stapleFoodIds`) sont toujours considérés comme disponibles.
 * - On tolère une marge de 15 % sur une quantité (ex. il te reste 220 g de pâtes pour 250 g : ça passe !).
 * - Ne bloque jamais : retourne un classement clair (Prête / Presque prête / Autres).
 */
export function evaluateRecipe(
  recipe: Recipe,
  stockMap: Map<string, StockItem>,
  foodMap: Map<string, Food>,
  settings: Settings,
  useAvailable = false,
): RecipeCompatibility {
  const missing: MissingIngredient[] = [];
  let trackedCount = 0;
  let coveredCount = 0;
  let rescuesCount = 0;

  for (const ing of recipe.ingredients) {
    if (isStapleFood(ing.foodId, settings)) continue;
    trackedCount += 1;
    const food = foodMap.get(ing.foodId);
    const neededGrams = toGrams(food, ing.amount, ing.unit);
    const item = stockMap.get(ing.foodId);
    const haveGrams = item ? (useAvailable ? item.availableGrams : item.grams) : 0;

    if (haveGrams >= neededGrams * 0.85 && haveGrams > 0) {
      coveredCount += 1;
      if (item && item.daysLeft <= 4) rescuesCount += 1;
    } else {
      missing.push({
        foodId: ing.foodId,
        foodName: food?.name ?? ing.foodId,
        neededGrams,
        haveGrams,
      });
    }
  }

  const coverage = trackedCount === 0 ? 1 : coveredCount / trackedCount;
  const ready = missing.length === 0;
  const almostReady = !ready && missing.length <= 2 && coverage >= 0.45;

  return {
    recipe,
    coveredCount,
    trackedCount,
    coverage,
    ready,
    almostReady,
    rescuesCount,
    missing,
  };
}

export function rankRecipesByFridge(
  recipes: Recipe[],
  stock: StockItem[],
  foodMap: Map<string, Food>,
  settings: Settings,
): RecipeCompatibility[] {
  const stockMap = new Map(stock.map((s) => [s.food.id, s]));
  return recipes
    .map((r) => evaluateRecipe(r, stockMap, foodMap, settings, false))
    .sort((a, b) => {
      // 1. Prêtes d'abord, puis presque prêtes
      if (a.ready !== b.ready) return a.ready ? -1 : 1;
      // 2. Priorité aux recettes qui sauvent des produits proches de périmer
      if (a.rescuesCount !== b.rescuesCount) return b.rescuesCount - a.rescuesCount;
      // 3. Meilleur taux de couverture frigo
      if (Math.abs(a.coverage - b.coverage) > 0.01) return b.coverage - a.coverage;
      // 4. Favoris
      if (a.recipe.favorite !== b.recipe.favorite) return a.recipe.favorite ? -1 : 1;
      return a.recipe.name.localeCompare(b.recipe.name, 'fr');
    });
}

export function filterRecipes(
  ranked: RecipeCompatibility[],
  query: string,
  options: { onlyReady?: boolean; favoriteOnly?: boolean; dishType?: string; ingredientId?: string } = {},
): RecipeCompatibility[] {
  const q = normalizeText(query);
  return ranked.filter((item) => {
    if (options.onlyReady && !item.ready) return false;
    if (options.favoriteOnly && !item.recipe.favorite) return false;
    if (options.dishType && options.dishType !== 'Tous' && item.recipe.dishType !== options.dishType) return false;
    if (options.ingredientId && !item.recipe.ingredients.some((i) => i.foodId === options.ingredientId)) return false;
    if (!q) return true;
    const hay = normalizeText(
      [item.recipe.name, item.recipe.dishType, ...(item.recipe.tags ?? []), item.recipe.note ?? ''].join(' '),
    );
    return q.split(' ').every((tok) => hay.includes(tok));
  });
}
