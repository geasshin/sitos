import type { ActivityLevel, NutritionTargets, Settings, UserProfile, WeightGoal } from './types';

/**
 * Basiques du placard présumés disponibles par défaut :
 * ils ne bloquent jamais la faisabilité d'une recette et n'encombrent pas la liste de courses.
 * Totalement personnalisables par l'utilisateur.
 */
export const DEFAULT_STAPLE_FOOD_IDS: string[] = [
  'sel',
  'huile-olive',
  'beurre',
  'sucre',
  'cassonade',
  'farine',
  'moutarde',
  'soja-sale',
  'soja-sucre',
  'levure',
  'core-eau',
  'core-levure-boulangere',
  'core-bouillon-liquide',
];

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  faible: 1.4,
  moderee: 1.6,
  elevee: 1.8,
};

/**
 * Métabolisme de base selon Henry (2005), utilisé par l'EFSA et le SACN.
 * Poids en kg, taille en m.
 */
export function bmrHenry2005(profile: Pick<UserProfile, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  const w = Math.max(35, profile.weightKg);
  const h = Math.max(1.2, profile.heightCm / 100);
  const age = Math.max(18, profile.age);

  if (profile.sex === 'homme') {
    if (age < 30) return 14.4 * w + 313 * h + 113;
    if (age < 60) return 11.4 * w + 541 * h - 137;
    return 11.4 * w + 541 * h - 256;
  }
  if (age < 30) return 10.4 * w + 615 * h - 282;
  if (age < 60) return 8.18 * w + 502 * h - 11.6;
  return 8.52 * w + 421 * h + 10.7;
}

/**
 * Calcule des repères nutritionnels journaliers cohérents à partir du profil :
 * - Énergie : Henry (2005) × niveau d'activité EFSA, ajusté selon l'objectif
 * - Protéines : ANSES (0,83 g/kg maintien, 1,1 g/kg en perte ou prise)
 * - Lipides : ~35 % de l'énergie (ANSES 2016 : 35–40 %)
 * - Glucides : reste de l'énergie
 * - Fibres : 30 g/j (ANSES)
 * - Légumes & fruits : 400 g/j (OMS / PNNS)
 * - Plafonds : AG saturés <= 12 % kcal, sucres hors lactose <= 100 g, sel <= 5 g (ANSES / OMS)
 */
export function computeTargets(profile: UserProfile): NutritionTargets {
  const bmr = bmrHenry2005(profile);
  const tdee = bmr * ACTIVITY_FACTOR[profile.activity];

  const deltaByGoal: Record<WeightGoal, number> = {
    maintenir: 0,
    doucement: -275, // ~0.25 kg/semaine
    perdre: -500, // ~0.45 kg/semaine
    prendre: 250,
  };

  const rawKcal = tdee + deltaByGoal[profile.goal];
  // Plancher de sécurité : jamais sous le métabolisme de base ni déficit > 20 %
  const minSafe = Math.max(bmr, tdee * 0.8);
  const kcal = Math.round(Math.max(minSafe, rawKcal) / 10) * 10;

  const protPerKg = profile.goal === 'maintenir' ? 0.95 : 1.15;
  const proteinG = Math.round(Math.max(profile.weightKg * protPerKg, (kcal * 0.14) / 4));
  const fatG = Math.round((kcal * 0.34) / 9);
  const carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  const satFatMaxG = Math.round((kcal * 0.12) / 9);

  return {
    kcal,
    proteinG,
    carbsG,
    fatG,
    fiberG: 30,
    plantG: 400,
    satFatMaxG,
    sugarsMaxG: 100,
    saltMaxG: 5,
  };
}

export const DEFAULT_TARGETS: NutritionTargets = {
  kcal: 2100,
  proteinG: 90,
  carbsG: 245,
  fatG: 75,
  fiberG: 30,
  plantG: 400,
  satFatMaxG: 28,
  sugarsMaxG: 100,
  saltMaxG: 5,
};

export function createDefaultSettings(demoMode = false): Settings {
  return {
    schemaVersion: 2,
    mealsPerDay: 1,
    defaultBatchPortions: 2,
    stockDeductionMode: 'auto',
    shoppingHorizonDays: 30,
    nutritionMode: 'essential',
    stapleFoodIds: [...DEFAULT_STAPLE_FOOD_IDS],
    targets: { ...DEFAULT_TARGETS },
    demoMode,
  };
}

export function slotNamesFor(mealsPerDay: 1 | 2 | 3): string[] {
  if (mealsPerDay === 1) return ['Repas du jour'];
  if (mealsPerDay === 2) return ['Déjeuner', 'Dîner'];
  return ['Petit-déjeuner', 'Déjeuner', 'Dîner'];
}
