import type { AppData, Batch, Food, ISODate, MealSlot, Nutrients, QuantityLine } from './types';
import { toGrams } from './units';

export const ZERO_NUTRIENTS: Nutrients = {
  kcal: 0,
  protein: 0,
  carbs: 0,
  sugars: 0,
  lactose: 0,
  fat: 0,
  satFat: 0,
  fiber: 0,
  salt: 0,
};

export interface NutritionSummary extends Nutrients {
  /** Sucres hors lactose (repère ANSES <= 100 g/j). */
  sugarsExLactose: number;
  /** Grammes de légumes et fruits (repère OMS/PNNS >= 400 g/j). */
  plantG: number;
}

export const ZERO_SUMMARY: NutritionSummary = {
  ...ZERO_NUTRIENTS,
  sugarsExLactose: 0,
  plantG: 0,
};

export function addSummary(a: NutritionSummary, b: NutritionSummary): NutritionSummary {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    sugars: a.sugars + b.sugars,
    lactose: a.lactose + b.lactose,
    fat: a.fat + b.fat,
    satFat: a.satFat + b.satFat,
    fiber: a.fiber + b.fiber,
    salt: a.salt + b.salt,
    sugarsExLactose: a.sugarsExLactose + b.sugarsExLactose,
    plantG: a.plantG + b.plantG,
  };
}

export function scaleSummary(s: NutritionSummary, factor: number): NutritionSummary {
  return {
    kcal: s.kcal * factor,
    protein: s.protein * factor,
    carbs: s.carbs * factor,
    sugars: s.sugars * factor,
    lactose: s.lactose * factor,
    fat: s.fat * factor,
    satFat: s.satFat * factor,
    fiber: s.fiber * factor,
    salt: s.salt * factor,
    sugarsExLactose: s.sugarsExLactose * factor,
    plantG: s.plantG * factor,
  };
}

export function nutrientsForLine(line: QuantityLine, foodMap: Map<string, Food>): NutritionSummary {
  const food = foodMap.get(line.foodId);
  if (!food) return ZERO_SUMMARY;
  const grams = toGrams(food, line.amount, line.unit);
  const f = grams / 100;
  const p = food.per100;
  const sugars = p.sugars * f;
  const lactose = p.lactose * f;
  const isPlant = food.category === 'légumes' || food.category === 'fruits';
  return {
    kcal: p.kcal * f,
    protein: p.protein * f,
    carbs: p.carbs * f,
    sugars,
    lactose,
    fat: p.fat * f,
    satFat: p.satFat * f,
    fiber: p.fiber * f,
    salt: p.salt * f,
    sugarsExLactose: Math.max(0, sugars - lactose),
    plantG: isPlant ? grams : 0,
  };
}

export function nutrientsForLines(lines: QuantityLine[], foodMap: Map<string, Food>): NutritionSummary {
  return lines.reduce((acc, line) => addSummary(acc, nutrientsForLine(line, foodMap)), ZERO_SUMMARY);
}

export function nutrientsForBatchTotal(batch: Batch, foodMap: Map<string, Food>): NutritionSummary {
  return nutrientsForLines(batch.ingredients, foodMap);
}

export function nutrientsForBatchPortion(batch: Batch, foodMap: Map<string, Food>): NutritionSummary {
  const raw = batch.totalPortions;
  const portions = Number.isFinite(raw) && raw > 0 ? raw : 1;
  return scaleSummary(nutrientsForBatchTotal(batch, foodMap), 1 / portions);
}

export function nutrientsForSlot(
  slot: MealSlot,
  batchMap: Map<string, Batch>,
  foodMap: Map<string, Food>,
): NutritionSummary {
  if (slot.kind !== 'portion' || slot.eatenStatus === 'skipped') return ZERO_SUMMARY;
  const batch = slot.batchId ? batchMap.get(slot.batchId) : undefined;
  if (!batch || batch.status === 'skipped') return ZERO_SUMMARY;
  const base = nutrientsForBatchPortion(batch, foodMap);
  if (!slot.extraIngredients?.length) return base;
  return addSummary(base, nutrientsForLines(slot.extraIngredients, foodMap));
}

export interface DayNutrition {
  date: ISODate;
  meals: NutritionSummary;
  sides: NutritionSummary;
  total: NutritionSummary;
  hasOutMeal: boolean;
  mealCount: number;
  sideCount: number;
}

export function dayNutrition(data: AppData, foodMap: Map<string, Food>, date: ISODate): DayNutrition {
  const batchMap = new Map(data.plan.batches.map((b) => [b.id, b]));
  const daySlots = data.plan.slots.filter((s) => s.date === date);
  const daySides = data.journal.sides.filter((s) => s.date === date);

  let meals = ZERO_SUMMARY;
  let hasOutMeal = false;
  let mealCount = 0;

  for (const slot of daySlots) {
    if (slot.kind === 'out') {
      hasOutMeal = true;
      continue;
    }
    const n = nutrientsForSlot(slot, batchMap, foodMap);
    if (n.kcal > 0 || (slot.eatenStatus !== 'skipped' && slot.batchId)) {
      meals = addSummary(meals, n);
      mealCount += 1;
    }
  }

  const sides = daySides.reduce(
    (acc, s) => addSummary(acc, nutrientsForLine({ foodId: s.foodId, amount: s.amount, unit: s.unit }, foodMap)),
    ZERO_SUMMARY,
  );

  return {
    date,
    meals,
    sides,
    total: addSummary(meals, sides),
    hasOutMeal,
    mealCount,
    sideCount: daySides.length,
  };
}

/** Part calorique des 3 macronutriments (en %). */
export function macroCalorieShares(n: NutritionSummary): { proteinPct: number; carbsPct: number; fatPct: number } {
  const pKcal = n.protein * 4;
  const cKcal = n.carbs * 4;
  const fKcal = n.fat * 9;
  const sum = pKcal + cKcal + fKcal;
  if (sum <= 0) return { proteinPct: 0, carbsPct: 0, fatPct: 0 };
  const proteinPct = Math.round((pKcal / sum) * 100);
  const fatPct = Math.round((fKcal / sum) * 100);
  const carbsPct = Math.max(0, 100 - proteinPct - fatPct);
  return { proteinPct, carbsPct, fatPct };
}
