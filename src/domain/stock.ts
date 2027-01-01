import { addDays, diffDays } from './dates';
import type { AppData, Batch, Food, ISODate, Purchase, Settings, StorageZone } from './types';
import { toGrams } from './units';

export type FreshnessStatus = 'urgent' | 'soon' | 'fresh';

export interface StockItem {
  food: Food;
  /** Stock physique estimé actuellement chez toi (en grammes équivalents, jamais négatif). */
  grams: number;
  /** Quantité réservée par les fournées planifiées non encore cuisinées (en grammes). */
  reservedGrams: number;
  /** Quantité libre après réservations du planning (en grammes, jamais négatif). */
  availableGrams: number;
  zone: StorageZone;
  /** Date limite la plus proche parmi les achats actifs. */
  nearestExpiry: ISODate;
  daysLeft: number;
  freshness: FreshnessStatus;
  purchases: Purchase[];
  isStaple: boolean;
}

/**
 * Une fournée est considérée comme effectivement déduite du stock si :
 * - elle est explicitement marquée `cooked`, OU
 * - son statut est `planned`, le mode auto est actif, et sa date est strictement passée.
 * Une fournée `skipped` ne déduit JAMAIS le stock.
 */
export function isBatchDeducted(batch: Batch, settings: Settings, today: ISODate): boolean {
  if (batch.status === 'skipped') return false;
  if (batch.status === 'cooked') return true;
  return settings.stockDeductionMode === 'auto' && batch.cookedDate < today;
}

export function expiryOfPurchase(p: Purchase, food: Food): ISODate {
  if (p.expiresAt) return p.expiresAt;
  const baseDate = p.openedAt ?? p.receivedAt;
  const life = p.openedAt ? Math.min(food.shelfLifeDays, 5) : food.shelfLifeDays;
  return addDays(baseDate, Math.max(1, life));
}

export function isStapleFood(foodId: string, settings: Settings): boolean {
  if (foodId === 'core-eau') return true;
  return settings.stapleFoodIds.includes(foodId);
}

/**
 * Recalcule l'état complet du stock à partir de la vérité terrain :
 *   Achats − Fournées cuisinées/auto-déduites − Extras de portions mangées − À-côtés + Ajustements.
 *
 * Règle d'or : le stock ne devient jamais négatif (si on consomme un aliment non rentré en stock,
 * il reste proprement à 0 sans polluer le frigo).
 */
export function computeStock(
  data: AppData,
  foodMap: Map<string, Food>,
  today: ISODate,
): StockItem[] {
  const purchasedByFood = new Map<string, number>();
  const purchasesByFood = new Map<string, Purchase[]>();
  const consumedByFood = new Map<string, number>();
  const reservedByFood = new Map<string, number>();
  const adjustmentByFood = new Map<string, number>();

  const add = (map: Map<string, number>, id: string, g: number) => {
    if (g === 0) return;
    map.set(id, (map.get(id) ?? 0) + g);
  };

  // 1. Achats reçus jusqu'à aujourd'hui (ou planifiés)
  for (const p of data.stock.purchases) {
    const food = foodMap.get(p.foodId);
    if (!food) continue;
    const g = toGrams(food, p.amount, p.unit);
    if (g <= 0) continue;
    add(purchasedByFood, p.foodId, g);
    const list = purchasesByFood.get(p.foodId) ?? [];
    list.push(p);
    purchasesByFood.set(p.foodId, list);
  }

  // 2. Fournées (déduites une seule fois pour la cuisson, ou réservées si futures)
  const batchMap = new Map(data.plan.batches.map((b) => [b.id, b]));
  for (const batch of data.plan.batches) {
    if (batch.status === 'skipped') continue;
    const deducted = isBatchDeducted(batch, data.settings, today);
    const targetMap = deducted ? consumedByFood : reservedByFood;
    for (const ing of batch.ingredients) {
      const food = foodMap.get(ing.foodId);
      if (!food) continue;
      add(targetMap, ing.foodId, toGrams(food, ing.amount, ing.unit));
    }
  }

  // 3. Ingrédients supplémentaires locaux sur une portion (ex. +20 g emmental)
  for (const slot of data.plan.slots) {
    if (slot.kind !== 'portion' || slot.eatenStatus === 'skipped' || !slot.extraIngredients?.length) continue;
    const batch = slot.batchId ? batchMap.get(slot.batchId) : undefined;
    if (batch?.status === 'skipped') continue;
    const deducted =
      slot.eatenStatus === 'eaten' ||
      (data.settings.stockDeductionMode === 'auto' && slot.date < today);
    const targetMap = deducted ? consumedByFood : reservedByFood;
    for (const ing of slot.extraIngredients) {
      const food = foodMap.get(ing.foodId);
      if (!food) continue;
      add(targetMap, ing.foodId, toGrams(food, ing.amount, ing.unit));
    }
  }

  // 4. À-côtés saisis dans le journal (consommés immédiatement si date <= aujourd'hui, réservés si futurs)
  for (const side of data.journal.sides) {
    const food = foodMap.get(side.foodId);
    if (!food) continue;
    const g = toGrams(food, side.amount, side.unit);
    if (side.date <= today) {
      add(consumedByFood, side.foodId, g);
    } else {
      add(reservedByFood, side.foodId, g);
    }
  }

  // 5. Ajustements manuels (corrections d'inventaire, jeté, mangé hors plan)
  for (const adj of data.stock.adjustments) {
    add(adjustmentByFood, adj.foodId, adj.deltaGrams);
  }

  const allFoodIds = new Set<string>([
    ...purchasedByFood.keys(),
    ...adjustmentByFood.keys(),
  ]);

  const items: StockItem[] = [];

  for (const foodId of allFoodIds) {
    const food = foodMap.get(foodId);
    if (!food) continue;
    const purchased = purchasedByFood.get(foodId) ?? 0;
    const consumed = consumedByFood.get(foodId) ?? 0;
    const adj = adjustmentByFood.get(foodId) ?? 0;
    const grams = Math.max(0, Math.round((purchased - consumed + adj) * 10) / 10);

    // On n'affiche pas un aliment tombé à 0 g (sauf réservations calculées séparément)
    if (grams <= 0.5) continue;

    const reservedGrams = Math.round((reservedByFood.get(foodId) ?? 0) * 10) / 10;
    const availableGrams = Math.max(0, Math.round((grams - reservedGrams) * 10) / 10);

    const purchases = (purchasesByFood.get(foodId) ?? []).slice().sort((a, b) =>
      expiryOfPurchase(a, food).localeCompare(expiryOfPurchase(b, food)),
    );

    const nearestExpiry =
      purchases.length > 0
        ? expiryOfPurchase(purchases[0], food)
        : addDays(today, food.shelfLifeDays);

    const daysLeft = diffDays(nearestExpiry, today);
    const freshness: FreshnessStatus =
      daysLeft <= 2 ? 'urgent' : daysLeft <= 5 ? 'soon' : 'fresh';

    const zone = purchases[0]?.zone ?? food.storage;

    items.push({
      food,
      grams,
      reservedGrams,
      availableGrams,
      zone,
      nearestExpiry,
      daysLeft,
      freshness,
      purchases,
      isStaple: isStapleFood(foodId, data.settings),
    });
  }

  // Tri par urgence de péremption puis nom
  return items.sort((a, b) => {
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    return a.food.name.localeCompare(b.food.name, 'fr');
  });
}

/** Aliments à sauver en priorité (péremption <= 4 jours, hors basiques). */
export function rescueItems(stock: StockItem[]): StockItem[] {
  return stock
    .filter((item) => !item.isStaple && item.daysLeft <= 4 && item.grams > 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Crée un ajustement pour fixer exactement le stock physique d'un aliment à `targetGrams`. */
export function adjustmentDeltaForTarget(currentGrams: number, targetGrams: number): number {
  return Math.round((Math.max(0, targetGrams) - currentGrams) * 10) / 10;
}
