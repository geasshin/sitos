import rawStarterFoods from '../../starter/foods.json';
import type { Food, FoodCategory, StorageZone, Unit } from './types';

interface RawStarterFood {
  id: string;
  name: string;
  category: string;
  unit: string;
  piece?: [string, string];
  gramsPerUnit?: number;
  pack?: { size: number; label: string };
  per100: {
    kcal: number;
    protein: number;
    carbs: number;
    sugars: number;
    lactose: number;
    fat: number;
    satFat: number;
    fiber: number;
    salt: number;
  };
  storage: string;
  shelfLifeDays: number;
  source?: string;
  dailyFruit?: boolean;
}

function normalizeUnit(u: string): Unit {
  if (u === 'ml') return 'ml';
  if (u === 'pièce' || u === 'piece') return 'piece';
  return 'g';
}

function normalizeStorage(s: string): StorageZone {
  if (s === 'frigo' || s === 'fruitier' || s === 'placard' || s === 'congelateur') return s;
  return 'placard';
}

export const STARTER_FOODS: Food[] = (rawStarterFoods as RawStarterFood[]).map((raw) => ({
  id: raw.id,
  name: raw.name,
  category: raw.category as FoodCategory,
  unit: normalizeUnit(raw.unit),
  piece: raw.piece,
  gramsPerUnit: raw.gramsPerUnit,
  pack: raw.pack,
  per100: raw.per100,
  storage: normalizeStorage(raw.storage),
  shelfLifeDays: raw.shelfLifeDays || 14,
  source: raw.source,
  dailyFruit: raw.dailyFruit,
}));

export function buildFoodCatalog(customFoods: Food[]): { foods: Food[]; foodMap: Map<string, Food> } {
  const map = new Map<string, Food>();
  for (const f of STARTER_FOODS) map.set(f.id, f);
  for (const f of customFoods) map.set(f.id, f);
  return { foods: Array.from(map.values()), foodMap: map };
}
