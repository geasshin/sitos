import type {
  DishStyle,
  DishType,
  Food,
  FoodCategory,
  ISODate,
  QuantityLine,
  Recipe,
  RecipeStatus,
  StorageZone,
  Unit,
} from './types';
import type { ParsedOrderLine } from './shopping';
import type { AiReceiptItem, RawImportedIngredient, SyllogeRecipeRow } from '../state/bridge';
import { makeId, normalizeText, stemFrToken } from './text';
import { roundDisplay } from './units';

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 0.25,
  '¾': 0.75,
  '⅛': 0.125,
};

const COOKING_UNIT_EQUIV: { re: RegExp; factor: number; unit: Unit }[] = [
  { re: /^(?:kg|kilogrammes?)$/i, factor: 1000, unit: 'g' },
  { re: /^(?:g|gr|grammes?)$/i, factor: 1, unit: 'g' },
  { re: /^(?:mg)$/i, factor: 0.001, unit: 'g' },
  { re: /^(?:l|litres?)$/i, factor: 1000, unit: 'ml' },
  { re: /^(?:dl|d[eé]cilitres?)$/i, factor: 100, unit: 'ml' },
  { re: /^(?:cl|centilitres?)$/i, factor: 10, unit: 'ml' },
  { re: /^(?:ml|millilitres?)$/i, factor: 1, unit: 'ml' },
  { re: /^(?:c\.?\s*[aà]\s*s\.?|cas|cs|cuill[eè]res?\s+[aà]\s+soupe)$/i, factor: 15, unit: 'g' },
  { re: /^(?:c\.?\s*[aà]\s*c\.?|cac|cc|cuill[eè]res?\s+[aà]\s+caf[eé])$/i, factor: 5, unit: 'g' },
  { re: /^(?:pinc[eé]es?)$/i, factor: 1, unit: 'g' },
  { re: /^(?:verres?)$/i, factor: 200, unit: 'ml' },
  { re: /^(?:tasses?)$/i, factor: 240, unit: 'ml' },
];

const LIQUID_HINT = /\b(lait|eau|bouillon|huile|vinaigre|sauce|creme|crème|vin|jus|sirop|mirin|sriracha|biere|bière|cafe|café|cidre|miel)\b/i;

function parseNumericPrefix(str: string): { value: number; rest: string } | null {
  const s = str.trim();
  if (!s) return null;

  const first = s[0];
  if (first in UNICODE_FRACTIONS) {
    return { value: UNICODE_FRACTIONS[first], rest: s.slice(1).trim() };
  }

  const frac = s.match(/^(\d+)\s*\/\s*(\d+)\b(.*)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den > 0) return { value: num / den, rest: frac[3].trim() };
  }

  const mixed = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:[-–à]|et)\s*(\d+(?:[.,]\d+)?)\b(.*)$/i);
  if (mixed) {
    const a = parseFloat(mixed[1].replace(',', '.'));
    const b = parseFloat(mixed[2].replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return { value: (a + b) / 2, rest: mixed[3].trim() };
    }
  }

  const num = s.match(/^(\d+(?:[.,]\d+)?)(.*)$/);
  if (num) {
    const val = parseFloat(num[1].replace(',', '.'));
    if (Number.isFinite(val)) return { value: val, rest: num[2].trim() };
  }

  return null;
}

export interface MatchedFoodCandidate {
  food: Food;
  score: number;
}

export function bestFoodMatch(query: string, foods: Food[]): MatchedFoodCandidate | null {
  const q = normalizeText(query);
  if (!q || q.length < 2) return null;
  const qTokens = q.split(' ').filter((t) => t.length >= 2 && !['de', 'du', 'la', 'le', 'les', 'des', 'un', 'une', 'en', 'au', 'aux', 'et', 'ou', 'bio', 'frais', 'fraiche', 'cru', 'crue', 'cuit', 'cuite'].includes(t));
  const tokens = qTokens.length > 0 ? qTokens : q.split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0) return null;
  const qStems = tokens.map(stemFrToken);

  let best: MatchedFoodCandidate | null = null;
  for (const food of foods) {
    const norm = normalizeText(food.name);
    const words = norm.split(' ').filter(Boolean);
    const wStems = words.map(stemFrToken);
    const isCore = !food.id.startsWith('ciqual-');

    let score = 0;
    if (norm === q) score = 120;
    else if (wStems.join(' ') === qStems.join(' ')) score = 110;
    else if (norm.startsWith(q) || q.startsWith(norm)) score = 82;
    else if (
      qStems.every((st) => wStems.some((ws) => ws === st || ws.startsWith(st) || (ws.length >= 4 && st.startsWith(ws))))
    ) {
      score = 68 - Math.min(24, Math.abs(norm.length - q.length) * 0.45);
    } else {
      const hits = qStems.filter((st) => wStems.some((ws) => ws === st || ws.includes(st))).length;
      if (hits > 0 && hits / qStems.length >= 0.5) {
        score = (hits / qStems.length) * 44;
      }
    }

    if (score > 0 && isCore) score += 20;
    if (score > (best?.score ?? 0)) {
      best = { food, score };
    }
  }

  return best && best.score >= 38 ? best : null;
}

export interface ParsedIngredientLine {
  raw: string;
  name: string;
  amount: number;
  unit: Unit;
  note?: string;
  matchedFood: Food | null;
  confidence: 'high' | 'medium' | 'none';
}

/**
 * Parse une ligne d'ingrédient française libre :
 * « 250 g de farine », « 2 c. à s. d'huile d'olive », « 1/2 citron », « 3 œufs », « 20 cl lait de coco ».
 */
export function parseIngredientLine(rawLine: string, foods: Food[]): ParsedIngredientLine {
  const raw = rawLine
    .replace(/^(?:[-•*▪︎]\s*|\d+[.)]\s+)/, '')
    .trim();

  // Sépare éventuelle parenthèse en fin de ligne pour la note
  let main = raw;
  let note: string | undefined;
  const paren = raw.match(/^(.*?)\s*\(([^)]{2,48})\)\s*$/);
  if (paren && paren[1].trim().length >= 2) {
    main = paren[1].trim();
    note = paren[2].trim();
  }

  let amount = 1;
  let unit: Unit = 'piece';
  let namePart = main;

  const parsedNum = parseNumericPrefix(main);
  if (parsedNum && parsedNum.value > 0) {
    amount = parsedNum.value;
    let rest = parsedNum.rest;
    let foundUnit = false;

    // Recherche d'unité culinaire en tête du reste
    const unitMatch = rest.match(
      /^(kg|kilogrammes?|g|gr|grammes?|mg|l|litres?|dl|d[eé]cilitres?|cl|centilitres?|ml|millilitres?|c\.?\s*[aà]\s*s\.?|cas|cs|cuill[eè]res?\s+[aà]\s+soupe|c\.?\s*[aà]\s*c\.?|cac|cc|cuill[eè]res?\s+[aà]\s+caf[eé]|pinc[eé]es?|verres?|tasses?)\b\.?\s*(?:de\s+|d['’])?(.*)$/i,
    );
    if (unitMatch) {
      const rawUnit = unitMatch[1].trim();
      const tail = unitMatch[2].trim();
      for (const eq of COOKING_UNIT_EQUIV) {
        if (eq.re.test(rawUnit)) {
          amount = parsedNum.value * eq.factor;
          unit = eq.unit;
          if (unit === 'g' && eq.factor >= 5 && eq.factor <= 15 && LIQUID_HINT.test(tail)) {
            unit = 'ml';
          }
          namePart = tail;
          foundUnit = true;
          break;
        }
      }
    }

    if (!foundUnit) {
      // Mots de conditionnement sans conversion stricte : gousse, tranche, boîte, bouquet…
      const pkgMatch = rest.match(
        /^(gousses?|tranches?|bo[iî]tes?|sachets?|pots?|brins?|feuilles?|tiges?|branches?|morceaux?|filets?|pav[eé]s?|escalopes?|bouquets?|bottes?|briques?|rouleaux?|paquets?|poign[eé]es?|x)\s+(?:de\s+|d['’])?(.*)$/i,
      );
      if (pkgMatch && pkgMatch[2].trim().length >= 2) {
        namePart = pkgMatch[2].trim();
        unit = 'piece';
      } else {
        namePart = rest.replace(/^(?:de\s+|d['’])/i, '').trim();
        unit = 'piece';
      }
    }
  } else {
    namePart = main.replace(/^(?:quelques?|un\s+peu\s+de|un\s+filet\s+d['’]|une\s+pinc[eé]e\s+de)\s+/i, '').trim();
    amount = /\b(sel|poivre|huile|epice|épice|herbe)\b/i.test(namePart) ? 5 : 1;
    unit = /\b(sel|poivre|huile|epice|épice|herbe)\b/i.test(namePart) ? 'g' : 'piece';
  }

  const candidate = bestFoodMatch(namePart || main, foods);
  const food = candidate?.food ?? null;

  // Si aucune unité explicite mais que l'aliment trouvé fonctionne en g/ml sans poids pièce connu
  if (food && unit === 'piece' && food.unit !== 'piece' && !food.gramsPerUnit) {
    unit = food.unit;
    if (amount <= 5) {
      amount = food.pack?.size ?? (food.category === 'épicerie' ? 10 : 100);
    }
  }

  return {
    raw,
    name: (namePart || main).trim(),
    amount: roundDisplay(Math.max(0.25, amount), unit === 'piece' ? 2 : 0),
    unit,
    note,
    matchedFood: food,
    confidence: !candidate ? 'none' : candidate.score >= 70 ? 'high' : 'medium',
  };
}

function guessCategoryAndZone(name: string): { category: FoodCategory; storage: StorageZone } {
  const n = normalizeText(name);
  if (/(saumon|thon|cabillaud|crevette|poisson|truite|sardine|moule|calamar)/.test(n)) {
    return { category: 'poissons', storage: 'frigo' };
  }
  if (/(poulet|boeuf|porc|dinde|jambon|lardon|viande|steak|saucisse|canard|oeuf)/.test(n)) {
    return { category: 'viandes & œufs', storage: 'frigo' };
  }
  if (/(lait|yaourt|skyr|fromage|creme|beurre|feta|mozza|parmesan|chevre|ricotta)/.test(n)) {
    return { category: 'laitiers', storage: 'frigo' };
  }
  if (/(huile|margarine|ghee)/.test(n)) return { category: 'matières grasses', storage: 'placard' };
  if (/(lentille|pois chiche|haricot|tofu|tempeh|edamame|soja)/.test(n)) {
    return { category: 'légumineuses', storage: 'placard' };
  }
  if (/(pate|riz|farine|pain|semoule|nouille|quinoa|avoine|gnocchi|boulgour|pomme de terre)/.test(n)) {
    return { category: 'féculents', storage: 'placard' };
  }
  if (/(pomme|banane|citron|orange|fraise|framboise|poire|mangue|avocat|fruit|baie|kiwi)/.test(n)) {
    return { category: 'fruits', storage: 'fruitier' };
  }
  if (/(tomate|courgette|carotte|oignon|poivron|brocoli|epinard|chou|salade|champignon|ail|gingembre|legume)/.test(n)) {
    return { category: 'légumes', storage: 'frigo' };
  }
  if (/(sucre|miel|chocolat|confiture|sirop|biscuit|gateau)/.test(n)) {
    return { category: 'sucré', storage: 'placard' };
  }
  if (/(eau|jus|the|cafe|boisson|vin|biere)/.test(n)) return { category: 'boissons', storage: 'placard' };
  return { category: 'épicerie', storage: 'placard' };
}

export function createPlaceholderFood(name: string, unit: Unit = 'g'): Food {
  const clean = name.trim();
  const { category, storage } = guessCategoryAndZone(clean);
  const slug = normalizeText(clean).replace(/\s+/g, '-').slice(0, 32) || makeId('ing');
  return {
    id: `custom-imp-${slug}`,
    name: clean.charAt(0).toUpperCase() + clean.slice(1),
    category,
    unit,
    gramsPerUnit: unit === 'piece' ? 100 : undefined,
    per100: {
      kcal: 0,
      protein: 0,
      carbs: 0,
      sugars: 0,
      lactose: 0,
      fat: 0,
      satFat: 0,
      fiber: 0,
      salt: 0,
    },
    storage,
    shelfLifeDays: storage === 'frigo' ? 7 : 180,
    source: 'Ingrédient importé (valeurs à compléter)',
    custom: true,
  };
}

export interface MatchIngredientsResult {
  matched: QuantityLine[];
  unmatched: RawImportedIngredient[];
  createdFoods: Food[];
}

export function matchRawIngredients(
  rawList: RawImportedIngredient[],
  foods: Food[],
  createFallbackFoods = false,
): MatchIngredientsResult {
  const matched: QuantityLine[] = [];
  const unmatched: RawImportedIngredient[] = [];
  const createdFoods: Food[] = [];
  const workingFoods = [...foods];

  for (const item of rawList) {
    const label = (item.name || item.raw || '').trim();
    if (!label) continue;

    const unit: Unit =
      item.unit === 'ml' || item.unit === 'g' || item.unit === 'piece' ? item.unit : 'g';
    const amount = item.amount && item.amount > 0 ? roundDisplay(item.amount, unit === 'piece' ? 2 : 0) : unit === 'piece' ? 1 : 100;

    const candidate = bestFoodMatch(label, workingFoods) ?? (item.raw ? bestFoodMatch(item.raw, workingFoods) : null);
    if (candidate) {
      matched.push({
        foodId: candidate.food.id,
        amount,
        unit: unit === 'piece' && candidate.food.unit !== 'piece' && !candidate.food.gramsPerUnit ? candidate.food.unit : unit,
        note: item.note?.trim() || undefined,
      });
    } else if (createFallbackFoods) {
      const placeholder = createPlaceholderFood(label, unit);
      if (!workingFoods.some((f) => f.id === placeholder.id)) {
        workingFoods.push(placeholder);
        createdFoods.push(placeholder);
      }
      matched.push({
        foodId: placeholder.id,
        amount,
        unit,
        note: item.note?.trim() || undefined,
      });
    } else {
      unmatched.push(item);
    }
  }

  return { matched, unmatched, createdFoods };
}

export function normalizeDishType(raw?: string | null): DishType {
  const n = normalizeText(raw ?? '');
  if (!n) return 'Plat';
  if (n.includes('entree')) return 'Entrée';
  if (n.includes('accompagnement')) return 'Accompagnement';
  if (n.includes('petit') || n.includes('dejeuner') || n.includes('breakfast')) return 'Petit-déjeuner';
  if (n.includes('dessert') || n.includes('sucre') || n.includes('gateau') || n.includes('tarte')) return 'Dessert';
  if (n.includes('sauce') || n.includes('condiment')) return 'Sauce';
  if (n.includes('plat')) return 'Plat';
  if (n.includes('boisson') || n.includes('aperitif') || n.includes('pain') || n.includes('autre')) return 'Autre';
  return 'Plat';
}

export function inferDishStyle(name: string, dishType: DishType): DishStyle {
  const n = normalizeText(name);
  if (/(pate|pasta|spaghetti|tagliatelle|lasagne|penne|carbonara|bolognaise|risotto|pesto)/.test(n)) return 'pasta';
  if (/(curry|dahl|dal|tikka|masala|butter chicken|korma)/.test(n)) return 'curry';
  if (/(gnocchi|ravioli|rotie|roti|gratin)/.test(n)) return 'gnocchi';
  if (/(soupe|veloute|potage|bouillon|ramen|pho|minestrone)/.test(n)) return 'soup';
  if (/(udon|nouille|soba|pad thai|wok)/.test(n)) return 'udon';
  if (/(chili|taco|burrito|fajita|mexicain|enchilada)/.test(n)) return 'chili';
  if (/(salade|taboule|poke|ceviche)/.test(n)) return 'salad';
  if (/(galette|crepe|pizza|tarte|quiche|focaccia|manakish|naan)/.test(n)) return 'galette';
  if (dishType === 'Dessert') return 'dessert';
  if (dishType === 'Petit-déjeuner') return 'breakfast';
  return 'bowl';
}

export function parseDurationMinutes(prep?: string | number | null, cook?: string | number | null): number | undefined {
  const parseOne = (val?: string | number | null): number => {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.round(val);
    if (typeof val !== 'string' || !val.trim()) return 0;
    const s = val.toLowerCase();
    let total = 0;
    const hm = s.match(/(\d+)\s*h\s*(\d{1,2})\b/);
    if (hm) {
      total = Number(hm[1]) * 60 + Number(hm[2]);
    } else {
      const h = s.match(/(\d+(?:[.,]\d+)?)\s*h/);
      if (h) total += Math.round(parseFloat(h[1].replace(',', '.')) * 60);
      const m = s.match(/(\d+)\s*(?:min|mn|m\b)/);
      if (m) total += Number(m[1]);
    }
    if (total === 0) {
      const bare = s.match(/(\d+)/);
      if (bare) total = Number(bare[1]);
    }
    return total;
  };
  const sum = parseOne(prep) + parseOne(cook);
  return sum > 0 ? sum : undefined;
}

export function parseServingsCount(raw?: string | number | null): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) return Math.round(raw);
  if (typeof raw === 'string') {
    const m = raw.match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 24) return n;
    }
  }
  return 2;
}

export function splitStepsText(raw: string): string[] {
  return raw
    .split(/\r?\n+/)
    .map((line) =>
      line
        .replace(/^(?:[eé]tape\s*\d+\s*[:.)\-–]|\d+\s*[:.)\-–]|[-•*▪︎])\s*/i, '')
        .trim(),
    )
    .filter((line) => line.length > 0);
}

export interface ConvertedSyllogeRecipe {
  recipe: Recipe;
  duplicateOf?: string;
  matchedCount: number;
  unmatchedCount: number;
  newCustomFoods: Food[];
}

export function convertSyllogeRowsToRecipes(
  rows: SyllogeRecipeRow[],
  foods: Food[],
  existingRecipes: Recipe[],
  today: ISODate,
  createMissingFoods = true,
): ConvertedSyllogeRecipe[] {
  const existingExternal = new Set(existingRecipes.map((r) => r.externalId).filter(Boolean));
  const existingNames = new Map(existingRecipes.map((r) => [normalizeText(r.name), r.name]));

  return rows.map((row) => {
    const externalId = `sylloge:${row.id}`;
    const normTitle = normalizeText(row.title);
    const duplicateOf = existingExternal.has(externalId)
      ? row.title
      : existingNames.get(normTitle);

    const d = row.details ?? {};
    const dishType = normalizeDishType(typeof d.dish === 'string' ? d.dish : undefined);
    const portions = parseServingsCount(typeof d.servings === 'string' || typeof d.servings === 'number' ? d.servings : undefined);
    const prepMinutes = parseDurationMinutes(
      typeof d.prepTime === 'string' ? d.prepTime : undefined,
      typeof d.cookTime === 'string' ? d.cookTime : undefined,
    );

    const rawIngText = typeof d.ingredients === 'string' ? d.ingredients : '';
    const ingLines = rawIngText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.endsWith(':'));

    const parsedIngs = ingLines.map((l) => parseIngredientLine(l, foods));
    const matchedCount = parsedIngs.filter((p) => p.matchedFood !== null).length;
    const unmatchedCount = parsedIngs.length - matchedCount;

    const ingredients: QuantityLine[] = [];
    const newCustomFoods: Food[] = [];
    const seenCustom = new Set<string>();

    for (const p of parsedIngs) {
      if (p.matchedFood) {
        ingredients.push({
          foodId: p.matchedFood.id,
          amount: p.amount,
          unit: p.unit,
          note: p.note,
        });
      } else if (createMissingFoods) {
        const placeholder = createPlaceholderFood(p.name, p.unit);
        if (!seenCustom.has(placeholder.id)) {
          seenCustom.add(placeholder.id);
          newCustomFoods.push(placeholder);
        }
        ingredients.push({
          foodId: placeholder.id,
          amount: p.amount,
          unit: p.unit,
          note: p.note,
        });
      }
    }

    const rawSteps = typeof d.steps === 'string' ? d.steps : '';
    const steps = splitStepsText(rawSteps);

    const status: RecipeStatus = normalizeText(row.status).includes('decouvrir') ? 'a-tester' : 'validee';
    const createdAt =
      row.createdAt && /^\d{4}-\d{2}-\d{2}/.test(row.createdAt) ? row.createdAt.slice(0, 10) : today;

    const recipe: Recipe = {
      id: makeId('rec'),
      name: row.title.trim(),
      dishType,
      status,
      favorite: Boolean(row.isFavorite),
      prepMinutes,
      portions,
      fridgeDays: 3,
      dishStyle: inferDishStyle(row.title, dishType),
      coverUrl: row.coverUrl?.trim() || undefined,
      source: row.creator?.trim() || undefined,
      externalId,
      ingredients,
      steps,
      note: row.personalNote?.trim() || undefined,
      tags: ['sylloge'],
      createdAt,
    };

    return {
      recipe,
      duplicateOf,
      matchedCount,
      unmatchedCount,
      newCustomFoods,
    };
  });
}

export function matchReceiptItemsToOrderLines(items: AiReceiptItem[], foods: Food[]): ParsedOrderLine[] {
  return items.map((item) => {
    const candidate = bestFoodMatch(item.name, foods) ?? bestFoodMatch(item.rawLabel, foods);
    const unit: Unit =
      item.unit === 'ml' || item.unit === 'g' || item.unit === 'piece' ? item.unit : 'g';
    const matched = candidate?.food ?? null;
    const normalizedUnit =
      matched && unit === 'piece' && matched.unit !== 'piece' && !matched.gramsPerUnit
        ? matched.unit
        : unit;
    return {
      id: makeId('ord'),
      raw: item.rawLabel || item.name,
      foodId: matched?.id ?? null,
      foodName: matched?.name ?? item.name,
      amount: roundDisplay(Math.max(0.5, Number(item.amount) || 1), normalizedUnit === 'piece' ? 1 : 0),
      unit: normalizedUnit,
      confidence: !candidate ? 'none' : candidate.score >= 70 ? 'high' : 'medium',
    };
  });
}
