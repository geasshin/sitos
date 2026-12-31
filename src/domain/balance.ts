import { addDays } from './dates';
import { dayNutrition, type DayNutrition } from './nutrition';
import type { AppData, Food, ISODate, NutritionTargets, Unit, WeightEntry } from './types';
import type { StockItem } from './stock';
import { toGrams } from './units';

export interface GaugeMetric {
  id: 'kcal' | 'protein' | 'plant' | 'fiber' | 'carbs' | 'fat';
  label: string;
  value: number;
  target: number;
  unit: string;
  pct: number;
  color: 'orange' | 'coral' | 'green' | 'amber' | 'blue' | 'purple';
}

export interface CeilingMetric {
  id: 'satFat' | 'sugars' | 'salt';
  label: string;
  value: number;
  max: number;
  unit: string;
  pct: number;
  exceeded: boolean;
}

export interface DayBalance {
  date: ISODate;
  nutrition: DayNutrition;
  /** Score d'équilibre 0–100 (moyenne plafonnée des 4 repères clés : énergie, protéines, végétaux, fibres). */
  score: number;
  statusLabel: string;
  essentialGauges: GaugeMetric[];
  completeGauges: GaugeMetric[];
  ceilings: CeilingMetric[];
}

export function evaluateDayBalance(
  data: AppData,
  foodMap: Map<string, Food>,
  date: ISODate,
): DayBalance {
  const nutrition = dayNutrition(data, foodMap, date);
  const t: NutritionTargets = data.settings.targets;
  const n = nutrition.total;

  const pct = (val: number, tgt: number) => (tgt <= 0 ? 0 : Math.round((val / tgt) * 100));
  const capped = (val: number, tgt: number) => Math.min(100, pct(val, tgt));

  const score = Math.round(
    (capped(n.kcal, t.kcal) +
      capped(n.protein, t.proteinG) +
      capped(n.plantG, t.plantG) +
      capped(n.fiber, t.fiberG)) /
      4,
  );

  const statusLabel =
    nutrition.hasOutMeal && nutrition.mealCount === 0
      ? 'Repas pris dehors'
      : n.kcal === 0
        ? 'Journée vide'
        : score >= 82
          ? 'Très équilibré'
          : score >= 60
            ? 'En bonne voie'
            : 'À compléter';

  const kcalGauge: GaugeMetric = {
    id: 'kcal',
    label: 'Énergie',
    value: Math.round(n.kcal),
    target: t.kcal,
    unit: 'kcal',
    pct: pct(n.kcal, t.kcal),
    color: 'orange',
  };
  const proteinGauge: GaugeMetric = {
    id: 'protein',
    label: 'Protéines',
    value: Math.round(n.protein),
    target: t.proteinG,
    unit: 'g',
    pct: pct(n.protein, t.proteinG),
    color: 'coral',
  };
  const plantGauge: GaugeMetric = {
    id: 'plant',
    label: 'Végétaux',
    value: Math.round(n.plantG),
    target: t.plantG,
    unit: 'g',
    pct: pct(n.plantG, t.plantG),
    color: 'green',
  };
  const fiberGauge: GaugeMetric = {
    id: 'fiber',
    label: 'Fibres',
    value: Math.round(n.fiber),
    target: t.fiberG,
    unit: 'g',
    pct: pct(n.fiber, t.fiberG),
    color: 'amber',
  };
  const carbsGauge: GaugeMetric = {
    id: 'carbs',
    label: 'Glucides',
    value: Math.round(n.carbs),
    target: t.carbsG,
    unit: 'g',
    pct: pct(n.carbs, t.carbsG),
    color: 'blue',
  };
  const fatGauge: GaugeMetric = {
    id: 'fat',
    label: 'Lipides',
    value: Math.round(n.fat),
    target: t.fatG,
    unit: 'g',
    pct: pct(n.fat, t.fatG),
    color: 'purple',
  };

  const ceilings: CeilingMetric[] = [
    {
      id: 'satFat',
      label: 'Graisses saturées',
      value: Math.round(n.satFat * 10) / 10,
      max: t.satFatMaxG,
      unit: 'g',
      pct: pct(n.satFat, t.satFatMaxG),
      exceeded: n.satFat > t.satFatMaxG,
    },
    {
      id: 'sugars',
      label: 'Sucres hors lactose',
      value: Math.round(n.sugarsExLactose * 10) / 10,
      max: t.sugarsMaxG,
      unit: 'g',
      pct: pct(n.sugarsExLactose, t.sugarsMaxG),
      exceeded: n.sugarsExLactose > t.sugarsMaxG,
    },
    {
      id: 'salt',
      label: 'Sel',
      value: Math.round(n.salt * 10) / 10,
      max: t.saltMaxG,
      unit: 'g',
      pct: pct(n.salt, t.saltMaxG),
      exceeded: n.salt > t.saltMaxG,
    },
  ];

  return {
    date,
    nutrition,
    score,
    statusLabel,
    essentialGauges: [kcalGauge, proteinGauge, plantGauge],
    completeGauges: [kcalGauge, proteinGauge, plantGauge, fiberGauge, carbsGauge, fatGauge],
    ceilings,
  };
}

export interface SideSuggestion {
  food: Food;
  amount: number;
  unit: Unit;
  kcal: number;
  protein: number;
  plantG: number;
  reason: string;
  inStock: boolean;
}

const SNACKABLE_CATEGORIES = new Set(['fruits', 'laitiers', 'sucré', 'épicerie', 'légumes']);
const QUICK_SNACK_IDS = ['skyr', 'yaourt', 'fromage-blanc', 'banane', 'pomme', 'clementine', 'kiwi', 'amandes', 'noix', 'compote', 'oeuf', 'pain-complet', 'chocolat-noir', 'carottes-rapees', 'tomates-cerises'];

/**
 * Propose jusqu'à 4 à-côtés malins qui comblent précisément les manques du jour
 * (protéines, végétaux, fibres, énergie) en puisant en priorité dans le stock libre du frigo.
 */
export function suggestSidesForDay(
  balance: DayBalance,
  stock: StockItem[],
  foodMap: Map<string, Food>,
  targets: NutritionTargets,
): SideSuggestion[] {
  const n = balance.nutrition.total;
  const needProt = Math.max(0, targets.proteinG - n.protein);
  const needPlant = Math.max(0, targets.plantG - n.plantG);
  const needFiber = Math.max(0, targets.fiberG - n.fiber);
  const needKcal = Math.max(0, targets.kcal - n.kcal);

  const candidates = new Map<string, { food: Food; inStock: boolean; availableGrams: number }>();

  for (const s of stock) {
    if (s.availableGrams <= 0 || s.isStaple) continue;
    if (SNACKABLE_CATEGORIES.has(s.food.category) || QUICK_SNACK_IDS.includes(s.food.id)) {
      candidates.set(s.food.id, { food: s.food, inStock: true, availableGrams: s.availableGrams });
    }
  }
  for (const id of QUICK_SNACK_IDS) {
    if (candidates.has(id)) continue;
    const food = foodMap.get(id);
    if (food) candidates.set(id, { food, inStock: false, availableGrams: 0 });
  }

  const scored: { item: SideSuggestion; score: number }[] = [];

  for (const { food, inStock, availableGrams } of candidates.values()) {
    const unit: Unit = food.unit === 'piece' ? 'piece' : 'g';
    const amount = unit === 'piece' ? 1 : food.category === 'épicerie' || food.category === 'sucré' ? 30 : 100;
    const grams = toGrams(food, amount, unit);
    if (inStock && availableGrams < grams * 0.5) continue;

    const f = grams / 100;
    const kcal = Math.round(food.per100.kcal * f);
    const protein = Math.round(food.per100.protein * f * 10) / 10;
    const fiber = food.per100.fiber * f;
    const plantG = food.category === 'fruits' || food.category === 'légumes' ? grams : 0;

    let score = inStock ? 30 : 0;
    let reason = inStock ? 'Disponible au frigo' : 'Complément rapide';

    if (needProt >= 12 && protein >= 6) {
      score += protein * 3.5;
      reason = `+${Math.round(protein)} g protéines`;
    } else if (needPlant >= 80 && plantG >= 60) {
      score += plantG * 0.28;
      reason = `+${Math.round(plantG)} g de végétaux`;
    } else if (needFiber >= 5 && fiber >= 2) {
      score += fiber * 6;
      reason = `+${Math.round(fiber)} g de fibres`;
    } else if (needKcal >= 150 && kcal >= 80) {
      score += Math.min(20, kcal / 15);
      reason = `+${kcal} kcal`;
    }

    // Pénalise si calories presque pleines et aliment trop dense
    if (needKcal < 150 && kcal > 220) score -= 25;

    scored.push({
      score,
      item: { food, amount, unit, kcal, protein, plantG, reason, inStock },
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((s) => s.item);
}

export interface WeightPoint {
  date: ISODate;
  kg: number;
  smoothedKg: number;
}

/** Lisse la courbe de poids (moyenne exponentielle 7 j) et calcule la tendance hebdo. */
export function analyzeWeights(entries: WeightEntry[]): {
  points: WeightPoint[];
  latestKg?: number;
  weeklyDeltaKg?: number;
} {
  const sorted = entries.slice().sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return { points: [] };

  let ema = sorted[0].kg;
  const points: WeightPoint[] = sorted.map((e, idx) => {
    ema = idx === 0 ? e.kg : ema * 0.72 + e.kg * 0.28;
    return {
      date: e.date,
      kg: e.kg,
      smoothedKg: Math.round(ema * 10) / 10,
    };
  });

  const latest = points[points.length - 1];
  const weekAgoDate = addDays(latest.date, -7);
  const older = points.filter((p) => p.date <= weekAgoDate);
  const ref = older[older.length - 1] ?? (points.length >= 2 ? points[0] : undefined);
  const weeklyDeltaKg = ref ? Math.round((latest.smoothedKg - ref.smoothedKg) * 10) / 10 : undefined;

  return { points, latestKg: latest.kg, weeklyDeltaKg };
}

/** Retourne les bilans des N derniers jours (du plus ancien au plus récent). */
export function recentDaysBalance(
  data: AppData,
  foodMap: Map<string, Food>,
  today: ISODate,
  days = 7,
): DayBalance[] {
  return Array.from({ length: days }, (_, idx) => {
    const d = addDays(today, idx - (days - 1));
    return evaluateDayBalance(data, foodMap, d);
  });
}
