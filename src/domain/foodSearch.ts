import { normalizeText, stemFrToken } from './text';
import type { Food, FoodCategory } from './types';

export interface SearchFoodsOptions {
  query: string;
  foods: Food[];
  inStockIds?: Set<string>;
  category?: FoodCategory | 'Tous';
  limit?: number;
}

/** Synonymes culinaires français usuels pour élargir la recherche d'ingrédients. */
const SYNONYMS: Record<string, string[]> = {
  patate: ['pomme de terre'],
  pdt: ['pomme de terre'],
  maizena: ['fecule', 'mais'],
  creme: ['creme'],
  yaourt: ['yogourt', 'yaourt'],
  yogourt: ['yaourt'],
  cacahuete: ['cacahuete', 'arachide'],
  arachide: ['cacahuete', 'arachide'],
  courge: ['courge', 'potimarron', 'butternut'],
  spaghetti: ['spaghetti', 'pate'],
  tagliatelle: ['tagliatelle', 'pate'],
  penne: ['pate', 'penne'],
  cebette: ['oignon nouveau', 'cebette'],
  echalote: ['echalote'],
  nuoc: ['nuoc', 'sauce poisson'],
  soja: ['soja'],
  emmental: ['emmental', 'gruyere', 'comte'],
  fromage: ['fromage', 'cheddar', 'feta', 'emmental', 'parmesan', 'comte', 'mozza', 'chevre'],
  piment: ['piment', 'sriracha', 'harissa'],
  salade: ['salade', 'laitue', 'roquette', 'mache'],
  herbe: ['herbe', 'persil', 'basilic', 'coriandre', 'ciboulette', 'menthe', 'thym', 'origan'],
  oeuf: ['oeuf'],
};

function expandQueryTokens(q: string): string[][] {
  const rawTokens = q.split(' ').filter(Boolean);
  return rawTokens.map((t) => {
    const stem = stemFrToken(t);
    const alts = new Set<string>([t, stem]);
    const syn = SYNONYMS[t] ?? SYNONYMS[stem];
    if (syn) {
      for (const s of syn) alts.add(s);
    }
    return Array.from(alts);
  });
}

/**
 * Recherche instantanée dans les ~3 250 aliments (Sitos culinaire + Ciqual 2020 + personnalisés).
 * Privilégie :
 * 1. Correspondance exacte / début de mot (tolérante aux pluriels, accents, œ/æ et synonymes)
 * 2. Aliments actuellement en stock dans le frigo
 * 3. Aliments du quotidien (curated core) avant les entrées Ciqual très spécifiques
 */
export function searchFoods({
  query,
  foods,
  inStockIds,
  category,
  limit = 60,
}: SearchFoodsOptions): Food[] {
  const q = normalizeText(query);
  const hasCategory = Boolean(category && category !== 'Tous');
  const tokenGroups = q ? expandQueryTokens(q) : [];

  const scored: { food: Food; score: number }[] = [];

  for (const food of foods) {
    if (hasCategory && food.category !== category) continue;

    const inStock = inStockIds?.has(food.id) ?? false;
    const isCore = !food.id.startsWith('ciqual-');

    if (tokenGroups.length === 0) {
      const score = (inStock ? 200 : 0) + (food.custom ? 120 : 0) + (isCore ? 80 : hasCategory ? 10 : 0);
      if (score > 0) scored.push({ food, score });
      continue;
    }

    const norm = normalizeText(food.name);
    const normWords = norm.split(' ').filter(Boolean);
    const stemmedWords = normWords.map(stemFrToken);

    const allMatch = tokenGroups.every((alts) =>
      alts.some((alt) => norm.includes(alt) || stemmedWords.some((sw) => sw.includes(alt))),
    );
    if (!allMatch) continue;

    const firstStem = stemFrToken(tokenGroups[0][0]);
    let score = 10;
    if (norm === q || stemmedWords.join(' ') === tokenGroups.map((g) => g[1] ?? g[0]).join(' ')) score += 160;
    else if (norm.startsWith(q) || norm.startsWith(firstStem)) score += 95;
    else if (normWords.some((w, i) => w.startsWith(tokenGroups[0][0]) || stemmedWords[i].startsWith(firstStem))) {
      score += 55;
    }

    if (inStock) score += 45;
    if (food.custom) score += 35;
    if (isCore) score += 32;
    score -= Math.min(25, norm.length * 0.35);

    scored.push({ food, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, 'fr'))
    .slice(0, limit)
    .map((s) => s.food);
}
