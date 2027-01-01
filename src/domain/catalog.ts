import rawStarterFoods from '../../starter/foods.json';
import { EXTRA_FOODS } from './extraFoods';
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

const FISH_RE = /\b(saumon|cabillaud|thon|truite|sardine|maquereau|colin|lieu|merlu|dorade|bar|sole|flétan|fletan|espadon|crevette|gambas|crabe|homard|langoustine|moule|huître|huitre|calamar|poulpe|seiche|coquille saint|saint-jacques|anchois|hareng|pangasius|tilapia|morue|rouget|lotte|raie|sashimi|poisson)\b/i;

const RAW_STARTER_MAPPED: Food[] = (rawStarterFoods as RawStarterFood[]).map((raw) => {
  let category = raw.category as FoodCategory;
  if (category === 'viandes & œufs' && FISH_RE.test(raw.name)) {
    category = 'poissons';
  }
  const isYeastWithoutWeight = raw.id === 'levure' && !raw.gramsPerUnit;
  return {
    id: raw.id,
    name: raw.name,
    category,
    unit: normalizeUnit(raw.unit),
    piece: isYeastWithoutWeight
      ? ['sachet de levure boulangère', 'sachets de levure boulangère']
      : raw.piece,
    gramsPerUnit: isYeastWithoutWeight ? 7 : raw.gramsPerUnit,
    pack: raw.pack,
    per100: raw.per100,
    storage: normalizeStorage(raw.storage),
    shelfLifeDays: raw.shelfLifeDays || 14,
    source: raw.source,
  };
});

export const STARTER_FOODS: Food[] = (() => {
  const existing = new Set(RAW_STARTER_MAPPED.map((f) => f.id));
  return [...RAW_STARTER_MAPPED, ...EXTRA_FOODS.filter((f) => !existing.has(f.id))];
})();

export function buildFoodCatalog(customFoods: Food[]): { foods: Food[]; foodMap: Map<string, Food> } {
  const map = new Map<string, Food>();
  for (const f of STARTER_FOODS) map.set(f.id, f);
  for (const f of customFoods) map.set(f.id, f);
  return { foods: Array.from(map.values()), foodMap: map };
}
