import { normalizeText } from './text';
import type { Food, FoodCategory } from './types';

export interface SearchFoodsOptions {
  query: string;
  foods: Food[];
  inStockIds?: Set<string>;
  category?: FoodCategory | 'Tous';
  limit?: number;
}

/**
 * Recherche instantanée dans les ~3 100 aliments Ciqual + personnalisés.
 * Privilégie :
 * 1. Correspondance exacte / début de mot
 * 2. Aliments actuellement en stock dans le frigo
 * 3. Aliments du quotidien (curated core) avant les entrées Ciqual très spécifiques
 */
export function searchFoods({
  query,
  foods,
  inStockIds,
  category,
  limit = 40,
}: SearchFoodsOptions): Food[] {
  const q = normalizeText(query);
  const tokens = q ? q.split(' ').filter(Boolean) : [];

  const scored: { food: Food; score: number }[] = [];

  for (const food of foods) {
    if (category && category !== 'Tous' && food.category !== category) continue;

    const inStock = inStockIds?.has(food.id) ?? false;
    const isCore = !food.id.startsWith('ciqual-');

    if (tokens.length === 0) {
      const score = (inStock ? 200 : 0) + (food.custom ? 120 : 0) + (isCore ? 80 : 0);
      if (score > 0) scored.push({ food, score });
      continue;
    }

    const norm = normalizeText(food.name);
    if (!tokens.every((t) => norm.includes(t))) continue;

    let score = 10;
    if (norm === q) score += 150;
    else if (norm.startsWith(q)) score += 90;
    else if (norm.split(' ').some((w) => w.startsWith(tokens[0]))) score += 50;

    if (inStock) score += 45;
    if (food.custom) score += 35;
    if (isCore) score += 30;
    score -= Math.min(25, norm.length * 0.35);

    scored.push({ food, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, 'fr'))
    .slice(0, limit)
    .map((s) => s.food);
}
