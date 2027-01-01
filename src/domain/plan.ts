import { addDays, weekDays } from './dates';
import { makeId } from './text';
import { scaleIngredients } from './units';
import type {
  AppData,
  Batch,
  DishStyle,
  Food,
  ISODate,
  MealSlot,
  PlanState,
  QuantityLine,
  Recipe,
} from './types';
import { computeStock } from './stock';
import { rankRecipesByFridge } from './recipes';

export interface CreateBatchInput {
  title: string;
  recipeId?: string;
  dishStyle?: DishStyle;
  coverUrl?: string;
  cookedDate: ISODate;
  slotIndex: number;
  totalPortions: number;
  ingredients: QuantityLine[];
  /** Dates sur lesquelles placer les portions (longueur <= totalPortions). Si absent, auto-placement sur jours consécutifs. */
  portionDates?: { date: ISODate; slotIndex: number }[];
  note?: string;
}

/**
 * Crée une fournée et place ses portions sur le calendrier sans jamais écraser
 * silencieusement un autre repas (sauf si on remplace explicitement un slot libre).
 */
export function addBatchToPlan(plan: PlanState, input: CreateBatchInput): { plan: PlanState; batch: Batch } {
  const safeInputPortions =
    Number.isFinite(input.totalPortions) && input.totalPortions > 0 ? input.totalPortions : 1;
  const portions = Math.max(1, Math.min(8, Math.round(safeInputPortions)));
  const batchId = makeId('batch');
  const batch: Batch = {
    id: batchId,
    title: input.title.trim() || 'Plat maison',
    recipeId: input.recipeId,
    dishStyle: input.dishStyle ?? 'default',
    coverUrl: input.coverUrl,
    cookedDate: input.cookedDate,
    totalPortions: portions,
    ingredients: input.ingredients.map((i) => ({ ...i })),
    status: 'planned',
    note: input.note,
  };

  const placements: { date: ISODate; slotIndex: number }[] =
    input.portionDates && input.portionDates.length > 0
      ? input.portionDates
      : Array.from({ length: portions }, (_, i) => ({
          date: addDays(input.cookedDate, i),
          slotIndex: input.slotIndex,
        }));

  const newSlots: MealSlot[] = placements.map((pos, idx) => ({
    id: makeId('slot'),
    date: pos.date,
    slotIndex: pos.slotIndex,
    kind: 'portion',
    batchId,
    isLeftover: idx > 0,
    eatenStatus: 'planned',
  }));

  return {
    batch,
    plan: {
      batches: [...plan.batches, batch],
      slots: [...plan.slots, ...newSlots],
    },
  };
}

/** Prépare les ingrédients d'une recette mis à l'échelle pour le nombre de portions demandé. */
export function ingredientsForPortions(recipe: Recipe, targetPortions: number): QuantityLine[] {
  const base = Number.isFinite(recipe.portions) && recipe.portions > 0 ? recipe.portions : 1;
  const target = Number.isFinite(targetPortions) && targetPortions > 0 ? targetPortions : 1;
  if (target === base) return recipe.ingredients.map((i) => ({ ...i }));
  return scaleIngredients(recipe.ingredients, target / base);
}

/** Met à jour une fournée (titre, ingrédients, nombre de portions, statut) sans toucher la recette source. */
export function updateBatch(
  plan: PlanState,
  batchId: string,
  updater: (batch: Batch) => Batch,
): PlanState {
  return {
    ...plan,
    batches: plan.batches.map((b) => (b.id === batchId ? updater(b) : b)),
  };
}

export function updateSlot(
  plan: PlanState,
  slotId: string,
  updater: (slot: MealSlot) => MealSlot,
): PlanState {
  return {
    ...plan,
    slots: plan.slots.map((s) => (s.id === slotId ? updater(s) : s)),
  };
}

/** Supprime une portion ; si c'était la dernière portion de la fournée, supprime aussi la fournée. */
export function removeSlot(plan: PlanState, slotId: string): PlanState {
  const target = plan.slots.find((s) => s.id === slotId);
  const remainingSlots = plan.slots.filter((s) => s.id !== slotId);
  if (!target?.batchId) {
    return { ...plan, slots: remainingSlots };
  }
  const stillUsed = remainingSlots.some((s) => s.batchId === target.batchId);
  if (!stillUsed) {
    return {
      batches: plan.batches.filter((b) => b.id !== target.batchId),
      slots: remainingSlots,
    };
  }
  // Si on a retiré la portion principale, la plus ancienne restante devient la portion principale
  const batchSlots = remainingSlots
    .filter((s) => s.batchId === target.batchId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const firstId = batchSlots[0]?.id;
  return {
    batches: plan.batches.map((b) =>
      b.id === target.batchId && batchSlots[0] ? { ...b, cookedDate: batchSlots[0].date } : b,
    ),
    slots: remainingSlots.map((s) =>
      s.batchId === target.batchId ? { ...s, isLeftover: s.id !== firstId } : s,
    ),
  };
}

/** Supprime toute une fournée et toutes ses portions liées. */
export function removeBatch(plan: PlanState, batchId: string): PlanState {
  return {
    batches: plan.batches.filter((b) => b.id !== batchId),
    slots: plan.slots.filter((s) => s.batchId !== batchId),
  };
}

/**
 * Déplace un slot vers une autre date / créneau.
 * Si `moveWholeBatch` est vrai, toute la fournée et ses restes se décalent ensemble du même nombre de jours.
 */
export function moveSlot(
  plan: PlanState,
  slotId: string,
  targetDate: ISODate,
  targetSlotIndex: number,
  moveWholeBatch = false,
): PlanState {
  const slot = plan.slots.find((s) => s.id === slotId);
  if (!slot) return plan;

  if (moveWholeBatch && slot.batchId) {
    const deltaMs = new Date(`${targetDate}T12:00:00`).getTime() - new Date(`${slot.date}T12:00:00`).getTime();
    const deltaDays = Math.round(deltaMs / 86_400_000);
    return {
      batches: plan.batches.map((b) =>
        b.id === slot.batchId ? { ...b, cookedDate: addDays(b.cookedDate, deltaDays) } : b,
      ),
      slots: plan.slots.map((s) =>
        s.batchId === slot.batchId
          ? {
              ...s,
              date: addDays(s.date, deltaDays),
              slotIndex: s.id === slotId ? targetSlotIndex : s.slotIndex,
            }
          : s,
      ),
    };
  }

  const nextSlots = plan.slots.map((s) =>
    s.id === slotId ? { ...s, date: targetDate, slotIndex: targetSlotIndex } : s,
  );

  // Recalcule la date de cuisson la plus tôt si la portion déplacée appartient à une fournée
  if (!slot.batchId) return { ...plan, slots: nextSlots };
  const batchSlots = nextSlots
    .filter((s) => s.batchId === slot.batchId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const earliest = batchSlots[0];
  return {
    batches: plan.batches.map((b) =>
      b.id === slot.batchId && earliest ? { ...b, cookedDate: earliest.date } : b,
    ),
    slots: nextSlots.map((s) =>
      s.batchId === slot.batchId ? { ...s, isLeftover: s.id !== earliest?.id } : s,
    ),
  };
}

/** Marque un créneau comme « Repas pris dehors » (hors bilan, hors stock). */
export function markSlotOut(plan: PlanState, date: ISODate, slotIndex: number): PlanState {
  const newSlot: MealSlot = {
    id: makeId('slot'),
    date,
    slotIndex,
    kind: 'out',
    eatenStatus: 'eaten',
  };
  return {
    ...plan,
    slots: [...plan.slots, newSlot],
  };
}

/** Ajoute une portion supplémentaire d'une fournée existante sur une date donnée. */
export function placeLeftover(
  plan: PlanState,
  batchId: string,
  date: ISODate,
  slotIndex: number,
): PlanState {
  const batch = plan.batches.find((b) => b.id === batchId);
  if (!batch) return plan;
  const newSlot: MealSlot = {
    id: makeId('slot'),
    date,
    slotIndex,
    kind: 'portion',
    batchId,
    isLeftover: true,
    eatenStatus: 'planned',
  };
  return {
    batches: plan.batches.map((b) =>
      b.id === batchId ? { ...b, totalPortions: Math.max(b.totalPortions, plan.slots.filter((s) => s.batchId === batchId).length + 1) } : b,
    ),
    slots: [...plan.slots, newSlot],
  };
}

/**
 * Trouve les fournées qui ont des portions encore non placées (ex. fournée de 3 portions,
 * seulement 2 placées dans le calendrier) ou récentes (<= 4 jours) pour proposer « Placer un reste ».
 */
export function availableLeftoverBatches(plan: PlanState, date: ISODate): { batch: Batch; placedCount: number; unplacedCount: number }[] {
  const placedMap = new Map<string, number>();
  for (const s of plan.slots) {
    if (s.batchId) placedMap.set(s.batchId, (placedMap.get(s.batchId) ?? 0) + 1);
  }
  return plan.batches
    .filter((b) => b.status !== 'skipped' && b.cookedDate <= date && addDays(b.cookedDate, 5) >= date)
    .map((batch) => {
      const placedCount = placedMap.get(batch.id) ?? 0;
      return { batch, placedCount, unplacedCount: Math.max(0, batch.totalPortions - placedCount) };
    })
    .sort((a, b) => b.unplacedCount - a.unplacedCount || b.batch.cookedDate.localeCompare(a.batch.cookedDate));
}

export interface WeekProposalItem {
  recipe: Recipe;
  cookedDate: ISODate;
  portions: number;
  dates: ISODate[];
  reason: string;
}

/**
 * Propose un planning pour les jours vides d'une semaine en priorisant :
 * 1. Les recettes qui sauvent des produits proches de périmer,
 * 2. Les recettes faisables avec le frigo actuel,
 * 3. La variété (ne répète pas la même recette deux fois dans la semaine).
 */
export function suggestWeekPlan(
  data: AppData,
  foodMap: Map<string, Food>,
  weekStart: ISODate,
  today: ISODate,
): WeekProposalItem[] {
  const days = weekDays(weekStart);
  const occupied = new Set(data.plan.slots.filter((s) => s.slotIndex === 0).map((s) => s.date));
  const emptyDays = days.filter((d) => !occupied.has(d) && d >= today);
  if (emptyDays.length === 0 || data.recipes.length === 0) return [];

  const stock = computeStock(data, foodMap, today);
  const ranked = rankRecipesByFridge(
    data.recipes.filter((r) => r.dishType === 'Plat' || r.dishType === 'Entrée' || r.dishType === 'Accompagnement'),
    stock,
    foodMap,
    data.settings,
  );
  const pool = ranked.length > 0 ? ranked : rankRecipesByFridge(data.recipes, stock, foodMap, data.settings);

  const proposals: WeekProposalItem[] = [];
  const usedRecipes = new Set<string>();
  const defaultPortions = data.settings.defaultBatchPortions;

  let i = 0;
  while (i < emptyDays.length) {
    const pick = pool.find((r) => !usedRecipes.has(r.recipe.id)) ?? pool[i % pool.length];
    if (!pick) break;
    usedRecipes.add(pick.recipe.id);

    const remaining = emptyDays.length - i;
    const count = Math.min(defaultPortions, remaining);
    const assignedDates = emptyDays.slice(i, i + count);
    const reason =
      pick.rescuesCount > 0
        ? `Utilise ${pick.rescuesCount} produit${pick.rescuesCount > 1 ? 's' : ''} à finir vite`
        : pick.ready
          ? 'Tous les ingrédients en stock'
          : pick.almostReady
            ? `Il manque juste : ${pick.missing.map((m) => m.foodName).join(', ')}`
            : 'Idée du carnet';

    proposals.push({
      recipe: pick.recipe,
      cookedDate: assignedDates[0],
      portions: count,
      dates: assignedDates,
      reason,
    });
    i += count;
  }

  return proposals;
}
