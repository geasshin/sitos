import { addDays } from './dates';
import { normalizeText, makeId } from './text';
import type { AppData, Food, FoodCategory, ISODate, Purchase, Unit } from './types';
import { computeStock, isBatchDeducted, isStapleFood } from './stock';
import { formatGramsSmart, fromGrams, roundDisplay, toGrams } from './units';

export interface AutoShoppingItem {
  key: string;
  food: Food;
  neededGrams: number;
  inStockGrams: number;
  missingGrams: number;
  displayQty: string;
  category: FoodCategory;
  source: 'plan' | 'recurring' | 'both';
  checked: boolean;
}

/**
 * Calcule automatiquement la liste de courses pour les `horizonDays` prochains jours :
 *   (Besoins des fournées planifiées sur la période + Indispensables récurrents)
 *   − (Stock actuel)
 *   en excluant les basiques du placard (`stapleFoodIds`).
 */
export function computeShoppingList(
  data: AppData,
  foodMap: Map<string, Food>,
  today: ISODate,
  horizonDays = data.settings.shoppingHorizonDays,
): AutoShoppingItem[] {
  const endDate = addDays(today, horizonDays);
  const stock = computeStock(data, foodMap, today);
  const stockMap = new Map(stock.map((s) => [s.food.id, s.grams]));

  const planNeed = new Map<string, number>();
  const recurringNeed = new Map<string, number>();

  for (const batch of data.plan.batches) {
    if (batch.status === 'skipped') continue;
    if (isBatchDeducted(batch, data.settings, today)) continue;
    if (batch.cookedDate > endDate) continue;
    for (const ing of batch.ingredients) {
      if (isStapleFood(ing.foodId, data.settings)) continue;
      const food = foodMap.get(ing.foodId);
      if (!food) continue;
      const g = toGrams(food, ing.amount, ing.unit);
      planNeed.set(ing.foodId, (planNeed.get(ing.foodId) ?? 0) + g);
    }
  }

  for (const rec of data.shopping.recurring) {
    const food = foodMap.get(rec.foodId);
    if (!food) continue;
    const g = toGrams(food, rec.amount, rec.unit);
    recurringNeed.set(rec.foodId, (recurringNeed.get(rec.foodId) ?? 0) + g);
  }

  const allIds = new Set([...planNeed.keys(), ...recurringNeed.keys()]);
  const checkedSet = new Set(data.shopping.checkedAutoKeys);
  const items: AutoShoppingItem[] = [];

  for (const foodId of allIds) {
    const food = foodMap.get(foodId);
    if (!food) continue;
    const fromPlan = planNeed.get(foodId) ?? 0;
    const fromRec = recurringNeed.get(foodId) ?? 0;
    const neededGrams = Math.max(fromPlan, fromRec) === fromRec && fromPlan === 0 ? fromRec : fromPlan + fromRec;
    const inStockGrams = stockMap.get(foodId) ?? 0;
    const missingGrams = Math.round(Math.max(0, neededGrams - inStockGrams) * 10) / 10;
    if (missingGrams <= 1) continue;

    const source: AutoShoppingItem['source'] =
      fromPlan > 0 && fromRec > 0 ? 'both' : fromPlan > 0 ? 'plan' : 'recurring';

    items.push({
      key: `auto:${foodId}`,
      food,
      neededGrams,
      inStockGrams,
      missingGrams,
      displayQty: formatGramsSmart(food, missingGrams),
      category: food.category,
      source,
      checked: checkedSet.has(`auto:${foodId}`),
    });
  }

  return items.sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category, 'fr');
    return a.food.name.localeCompare(b.food.name, 'fr');
  });
}

/** Transforme les articles cochés en achats prêts à entrer au frigo. */
export function checkedItemsToPurchases(
  autoItems: AutoShoppingItem[],
  manualItems: AppData['shopping']['manualItems'],
  today: ISODate,
): Purchase[] {
  const out: Purchase[] = [];
  for (const item of autoItems) {
    if (!item.checked) continue;
    const unit: Unit = item.food.unit;
    const amount = roundDisplay(fromGrams(item.food, item.missingGrams, unit), unit === 'piece' ? 1 : 0);
    out.push({
      id: makeId('buy'),
      foodId: item.food.id,
      amount: Math.max(unit === 'piece' ? 1 : 10, amount),
      unit,
      receivedAt: today,
      zone: item.food.storage,
    });
  }
  for (const m of manualItems) {
    if (!m.checked || !m.foodId) continue;
    out.push({
      id: makeId('buy'),
      foodId: m.foodId,
      amount: m.amount ?? 1,
      unit: m.unit ?? 'piece',
      receivedAt: today,
    });
  }
  return out;
}

/** Génère un texte propre prêt à être collé dans Apple Notes / Rappels. */
export function formatShoppingListAsText(
  autoItems: AutoShoppingItem[],
  manualItems: AppData['shopping']['manualItems'],
): string {
  const byCategory = new Map<string, string[]>();
  for (const item of autoItems) {
    if (item.checked) continue;
    const arr = byCategory.get(item.category) ?? [];
    arr.push(`- ${item.food.name} (${item.displayQty})`);
    byCategory.set(item.category, arr);
  }
  const manualOpen = manualItems.filter((m) => !m.checked);
  if (manualOpen.length > 0) {
    byCategory.set(
      'autres',
      manualOpen.map((m) => `- ${m.name}${m.amount ? ` (${m.amount} ${m.unit ?? ''})` : ''}`),
    );
  }
  if (byCategory.size === 0) return 'Liste de courses vide.';
  return Array.from(byCategory.entries())
    .map(([cat, lines]) => `${cat.toUpperCase()}\n${lines.join('\n')}`)
    .join('\n\n');
}

export interface ParsedOrderLine {
  id: string;
  raw: string;
  foodId: string | null;
  foodName: string;
  amount: number;
  unit: Unit;
  confidence: 'high' | 'medium' | 'none';
}

/**
 * Parse un texte collé (commande Drive, notes de courses, reçu) :
 * gère « 2 kg pommes de terre », « 8 pots de skyr », « 4 courgettes », « 500 g pâtes », « 1L lait ».
 */
export function parseOrderText(rawText: string, foods: Food[]): ParsedOrderLine[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^(?:[-•*▪︎]\s*|\d+[.)]\s+)/, '').trim())
    .filter((l) => l.length >= 2);

  // Index léger des noms normalisés (on privilégie les aliments de base courts)
  const indexed = foods.map((f) => ({
    food: f,
    norm: normalizeText(f.name),
    isCore: !f.id.startsWith('ciqual-'),
  }));

  return lines.map((raw) => {
    let amount = 1;
    let unit: Unit = 'piece';
    let namePart = raw;

    // 1. Motif quantité + unité en début ou fin : "1,5 kg de riz", "500g pâtes", "1 L lait", "4 courgettes"
    const leadingQty = raw.match(
      /^(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl|l|pots?|bo[iî]tes?|barquettes?|sachets?|tranches?|pi[eè]ces?|x)?\s*(?:de\s+|d['’])?(.*)$/i,
    );
    if (leadingQty && leadingQty[3].trim().length >= 2) {
      const n = parseFloat(leadingQty[1].replace(',', '.'));
      const rawUnit = (leadingQty[2] ?? '').toLowerCase();
      namePart = leadingQty[3].trim();
      if (rawUnit === 'kg') {
        amount = n * 1000;
        unit = 'g';
      } else if (rawUnit === 'g' || rawUnit === 'gr') {
        amount = n;
        unit = 'g';
      } else if (rawUnit === 'l') {
        amount = n * 1000;
        unit = 'ml';
      } else if (rawUnit === 'cl') {
        amount = n * 10;
        unit = 'ml';
      } else if (rawUnit === 'ml') {
        amount = n;
        unit = 'ml';
      } else {
        amount = n;
        unit = 'piece';
      }
    }

    const q = normalizeText(namePart);
    const tokens = q.split(' ').filter((t) => t.length >= 2);

    const tokenMatchesWord = (words: string[], tok: string): boolean =>
      words.some(
        (w) =>
          w === tok ||
          (tok.length >= 4 && w.startsWith(tok)) ||
          (w.length >= 4 && tok.startsWith(w) && w.length / tok.length >= 0.7),
      );

    let best: { food: Food; score: number } | null = null;
    for (const item of indexed) {
      const words = item.norm.split(' ').filter(Boolean);
      let score = 0;
      if (item.norm === q) score = 100;
      else if (item.norm.startsWith(q) || q.startsWith(item.norm)) score = 75;
      else if (tokens.length > 0 && tokens.every((t) => tokenMatchesWord(words, t))) {
        score = 55 - Math.min(20, Math.abs(item.norm.length - q.length) * 0.4);
      } else if (tokens.length > 0) {
        const hits = tokens.filter((t) => tokenMatchesWord(words, t)).length;
        if (hits > 0 && hits / tokens.length >= 0.5) {
          score = (hits / tokens.length) * 35;
        }
      }
      if (score > 0 && item.isCore) score += 18;
      if (score > (best?.score ?? 0)) {
        best = { food: item.food, score };
      }
    }

    const matched = best && best.score >= 38 ? best.food : null;
    // Si aucune unité explicite n'a été trouvée et que l'aliment est en grammes avec un pack connu
    if (matched && unit === 'piece' && matched.unit !== 'piece' && !leadingQty?.[2]) {
      if (matched.pack) {
        amount = amount * matched.pack.size;
        unit = matched.unit;
      } else if (amount <= 5) {
        amount = amount * 250;
        unit = matched.unit;
      }
    }

    return {
      id: makeId('ord'),
      raw,
      foodId: matched?.id ?? null,
      foodName: matched?.name ?? namePart,
      amount: roundDisplay(amount, 1),
      unit: matched && unit === 'piece' && matched.unit !== 'piece' && !matched.gramsPerUnit ? matched.unit : unit,
      confidence: !matched ? 'none' : best!.score >= 65 ? 'high' : 'medium',
    };
  });
}
