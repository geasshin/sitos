export type ISODate = string; // 'YYYY-MM-DD', heure locale

export type Unit = 'g' | 'ml' | 'piece';

export type StorageZone = 'frigo' | 'fruitier' | 'placard' | 'congelateur';

export type FoodCategory =
  | 'légumes'
  | 'fruits'
  | 'féculents'
  | 'légumineuses'
  | 'viandes & œufs'
  | 'poissons'
  | 'laitiers'
  | 'matières grasses'
  | 'épicerie'
  | 'sucré'
  | 'boissons';

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  /** Sucres totaux (lactose compris). */
  sugars: number;
  /** Lactose, soustrait pour obtenir les sucres « hors lactose » (ANSES). */
  lactose: number;
  fat: number;
  /** Acides gras saturés. */
  satFat: number;
  fiber: number;
  /** Sel (NaCl). */
  salt: number;
}

export interface Food {
  id: string;
  name: string;
  category: FoodCategory;
  unit: Unit;
  /** Libellé d'une pièce au singulier et pluriel : ['pot de skyr', 'pots de skyr']. */
  piece?: [string, string];
  /** Poids moyen en grammes d'une pièce (utilisé quand unit === 'piece'). */
  gramsPerUnit?: number;
  /** Conditionnement usuel à l'achat. */
  pack?: { size: number; label: string };
  /** Valeurs nutritionnelles pour 100 g (ou 100 ml). */
  per100: Nutrients;
  storage: StorageZone;
  shelfLifeDays: number;
  source?: string;
  custom?: boolean;
}

/**
 * Une quantité explicite d'aliment, toujours accompagnée de son unité libre.
 * Permet de saisir 80 g de yaourt même si le pot standard fait 125 g.
 */
export interface QuantityLine {
  foodId: string;
  amount: number;
  unit: Unit;
  note?: string;
}

export interface Purchase {
  id: string;
  foodId: string;
  amount: number;
  unit: Unit;
  receivedAt: ISODate;
  expiresAt?: ISODate;
  zone?: StorageZone;
  openedAt?: ISODate;
  note?: string;
}

export interface StockAdjustment {
  id: string;
  date: ISODate;
  foodId: string;
  /** Positif = ajouté au stock, négatif = retiré du stock (en grammes équivalents). */
  deltaGrams: number;
  reason: 'correction' | 'jete' | 'hors-plan';
}

export interface StockState {
  purchases: Purchase[];
  adjustments: StockAdjustment[];
}

export type DishStyle =
  | 'pasta'
  | 'bowl'
  | 'curry'
  | 'gnocchi'
  | 'udon'
  | 'chili'
  | 'salad'
  | 'soup'
  | 'roast'
  | 'galette'
  | 'tacos'
  | 'breakfast'
  | 'dessert'
  | 'default';

export type DishType = 'Plat' | 'Entrée' | 'Accompagnement' | 'Petit-déjeuner' | 'Dessert' | 'Sauce' | 'Autre';

export type RecipeStatus = 'a-tester' | 'validee';

export interface Recipe {
  id: string;
  name: string;
  dishType: DishType;
  status: RecipeStatus;
  favorite: boolean;
  prepMinutes?: number;
  portions: number;
  fridgeDays: number;
  dishStyle?: DishStyle;
  coverUrl?: string;
  source?: string;
  externalId?: string;
  ingredients: QuantityLine[];
  steps: string[];
  note?: string;
  tags?: string[];
  createdAt: ISODate;
}

export type BatchStatus = 'planned' | 'cooked' | 'skipped';

/**
 * Une fournée : ce qui est cuisiné d'un coup.
 * Les quantités portent sur la fournée entière et sortent du stock une seule fois.
 */
export interface Batch {
  id: string;
  title: string;
  recipeId?: string;
  dishStyle?: DishStyle;
  coverUrl?: string;
  cookedDate: ISODate;
  totalPortions: number;
  ingredients: QuantityLine[];
  status: BatchStatus;
  note?: string;
}

export type SlotKind = 'portion' | 'out';
export type EatenStatus = 'planned' | 'eaten' | 'skipped';

/**
 * Un emplacement repas dans le calendrier.
 * Porte une portion de fournée (ou un repas pris dehors) + éventuels ajouts locaux.
 */
export interface MealSlot {
  id: string;
  date: ISODate;
  slotIndex: number;
  kind: SlotKind;
  batchId?: string;
  isLeftover?: boolean;
  eatenStatus: EatenStatus;
  /** Ingrédients ajoutés uniquement sur cette portion (ex. +20 g emmental sur un reste). */
  extraIngredients?: QuantityLine[];
  note?: string;
}

export interface PlanState {
  batches: Batch[];
  slots: MealSlot[];
}

/** À-côté / complément (yaourt, fruit, collation…), toujours disponible quel que soit le rythme. */
export interface SideEntry {
  id: string;
  date: ISODate;
  foodId: string;
  amount: number;
  unit: Unit;
  label?: string;
}

export interface WeightEntry {
  id: string;
  date: ISODate;
  kg: number;
}

export interface JournalState {
  sides: SideEntry[];
  weights: WeightEntry[];
}

export interface ManualShoppingItem {
  id: string;
  foodId?: string;
  name: string;
  amount?: number;
  unit?: Unit;
  checked: boolean;
}

export interface RecurringItem {
  id: string;
  foodId: string;
  amount: number;
  unit: Unit;
}

export interface ShoppingState {
  manualItems: ManualShoppingItem[];
  recurring: RecurringItem[];
  checkedAutoKeys: string[];
}

export type Sex = 'homme' | 'femme';
export type ActivityLevel = 'faible' | 'moderee' | 'elevee';
export type WeightGoal = 'maintenir' | 'doucement' | 'perdre' | 'prendre';
export type DietStyle = 'omnivore' | 'flexitarien' | 'vegetarien';

export interface UserProfile {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: WeightGoal;
  diet: DietStyle;
  updatedAt: ISODate;
}

export interface NutritionTargets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  plantG: number;
  satFatMaxG: number;
  sugarsMaxG: number;
  saltMaxG: number;
}

export interface Settings {
  schemaVersion: 2;
  mealsPerDay: 1 | 2 | 3;
  defaultBatchPortions: 1 | 2 | 3 | 4;
  stockDeductionMode: 'auto' | 'manual';
  shoppingHorizonDays: 7 | 14 | 30;
  nutritionMode: 'essential' | 'complete';
  stapleFoodIds: string[];
  profile?: UserProfile;
  targets: NutritionTargets;
  demoMode: boolean;
}

export interface AppData {
  customFoods: Food[];
  stock: StockState;
  recipes: Recipe[];
  plan: PlanState;
  journal: JournalState;
  shopping: ShoppingState;
  settings: Settings;
}
