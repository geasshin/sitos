import { describe, expect, it } from 'vitest';
import { buildFoodCatalog } from './catalog';
import { createDemoData, createEmptyData } from './demo';
import { addDays } from './dates';
import { toGrams } from './units';
import { dayNutrition, nutrientsForLine } from './nutrition';
import { computeStock, isBatchDeducted } from './stock';
import { rankRecipesByFridge } from './recipes';
import { addBatchToPlan, ingredientsForPortions, moveSlot, placeLeftover, removeSlot, updateBatch } from './plan';
import { computeShoppingList, parseOrderText } from './shopping';
import { analyzeWeights, evaluateDayBalance } from './balance';
import { computeTargets } from './targets';
import { searchFoods } from './foodSearch';
import { normalizeText } from './text';
import {
  needsImportRepair,
  repairCorruptedImportData,
  resyncRecipesFromSylloge,
} from './importRepair';
import { isStapleFood } from './stock';
import {
  convertSyllogeRowsToRecipes,
  matchReceiptItemsToOrderLines,
  parseDurationMinutes,
  parseIngredientLine,
  splitStepsText,
} from './recipeImport';
import { nutrientsForBatchPortion, nutrientsForLines, scaleSummary } from './nutrition';

const { foods, foodMap } = buildFoodCatalog([]);
const TODAY = '2026-12-31';

describe('Unités flexibles & nutrition exacte', () => {
  it('calcule exactement 80 g de yaourt même quand l’unité par défaut est pièce (125 g)', () => {
    const yaourt = foodMap.get('yaourt')!;
    expect(yaourt.unit).toBe('piece');
    expect(yaourt.gramsPerUnit).toBe(125);

    expect(toGrams(yaourt, 1, 'piece')).toBe(125);
    expect(toGrams(yaourt, 80, 'g')).toBe(80);

    const n80 = nutrientsForLine({ foodId: 'yaourt', amount: 80, unit: 'g' }, foodMap);
    expect(n80.kcal).toBeCloseTo(yaourt.per100.kcal * 0.8, 2);
    expect(n80.protein).toBeCloseTo(yaourt.per100.protein * 0.8, 2);
  });

  it('déduit exactement 80 g d’un stock acheté en pots de 125 g', () => {
    const data = createEmptyData();
    data.stock.purchases.push({
      id: 'p1',
      foodId: 'yaourt',
      amount: 4, // 4 × 125 g = 500 g
      unit: 'piece',
      receivedAt: TODAY,
    });
    data.journal.sides.push({
      id: 's1',
      date: TODAY,
      foodId: 'yaourt',
      amount: 80,
      unit: 'g',
    });
    const stock = computeStock(data, foodMap, TODAY);
    const yaourtStock = stock.find((s) => s.food.id === 'yaourt')!;
    expect(yaourtStock.grams).toBeCloseTo(420, 1);
  });
});

describe('Stock intelligent, basiques du placard et jamais négatif', () => {
  it('les basiques (sel, huile) ne bloquent jamais une recette', () => {
    const data = createEmptyData();
    data.stock.purchases.push({ id: 'p1', foodId: 'pates', amount: 500, unit: 'g', receivedAt: TODAY });
    data.recipes.push({
      id: 'r1',
      name: 'Pâtes simples',
      dishType: 'Plat',
      status: 'validee',
      favorite: false,
      portions: 2,
      fridgeDays: 3,
      ingredients: [
        { foodId: 'pates', amount: 250, unit: 'g' },
        { foodId: 'sel', amount: 5, unit: 'g' },
        { foodId: 'huile-olive', amount: 15, unit: 'g' },
      ],
      steps: [],
      createdAt: TODAY,
    });

    const stock = computeStock(data, foodMap, TODAY);
    const ranked = rankRecipesByFridge(data.recipes, stock, foodMap, data.settings);
    expect(ranked[0].ready).toBe(true);
    expect(ranked[0].missing).toHaveLength(0);
  });

  it('ne produit jamais de stock négatif quand un ingrédient utilisé est absent du frigo', () => {
    const data = createEmptyData();
    data.stock.purchases.push({ id: 'p1', foodId: 'pates', amount: 100, unit: 'g', receivedAt: TODAY });
    const res = addBatchToPlan(data.plan, {
      title: 'Grosses pâtes',
      cookedDate: addDays(TODAY, -1),
      slotIndex: 0,
      totalPortions: 2,
      ingredients: [
        { foodId: 'pates', amount: 300, unit: 'g' },
        { foodId: 'feta', amount: 150, unit: 'g' }, // pas en stock du tout
      ],
    });
    data.plan = res.plan;
    const stock = computeStock(data, foodMap, TODAY);
    expect(stock.every((s) => s.grams > 0)).toBe(true);
    expect(stock.find((s) => s.food.id === 'pates')).toBeUndefined();
    expect(stock.find((s) => s.food.id === 'feta')).toBeUndefined();
  });
});

describe('Fournées (batch cooking), déduction auto et micro-édition', () => {
  it('déduit automatiquement une fournée passée en une seule fois mais répartit la nutrition sur 2 jours', () => {
    const data = createEmptyData();
    data.settings.stockDeductionMode = 'auto';
    data.stock.purchases.push({ id: 'p1', foodId: 'pates', amount: 1000, unit: 'g', receivedAt: addDays(TODAY, -5) });

    const yesterday = addDays(TODAY, -1);
    const { plan, batch } = addBatchToPlan(data.plan, {
      title: 'Pâtes batch',
      cookedDate: yesterday,
      slotIndex: 0,
      totalPortions: 2,
      ingredients: [{ foodId: 'pates', amount: 300, unit: 'g' }],
    });
    data.plan = plan;

    // Fournée passée → auto-déduite 1 fois (300 g, pas 600 g)
    expect(isBatchDeducted(batch, data.settings, TODAY)).toBe(true);
    const stock = computeStock(data, foodMap, TODAY);
    expect(stock.find((s) => s.food.id === 'pates')?.grams).toBeCloseTo(700, 1);

    // Nutrition : 150 g hier + 150 g aujourd'hui
    const nutYesterday = dayNutrition(data, foodMap, yesterday);
    const nutToday = dayNutrition(data, foodMap, TODAY);
    const expected150 = nutrientsForLine({ foodId: 'pates', amount: 150, unit: 'g' }, foodMap).kcal;
    expect(nutYesterday.total.kcal).toBeCloseTo(expected150, 1);
    expect(nutToday.total.kcal).toBeCloseTo(expected150, 1);

    // Annulation en 1 clic (`skipped`) → restitue le stock et retire la nutrition
    data.plan = updateBatch(data.plan, batch.id, (b) => ({ ...b, status: 'skipped' }));
    const restoredStock = computeStock(data, foodMap, TODAY);
    expect(restoredStock.find((s) => s.food.id === 'pates')?.grams).toBeCloseTo(1000, 1);
    expect(dayNutrition(data, foodMap, yesterday).total.kcal).toBe(0);
  });

  it('changer le nombre de repas par jour ne perd jamais les repas déjà planifiés', () => {
    const data = createEmptyData();
    data.settings.mealsPerDay = 2;
    let res = addBatchToPlan(data.plan, {
      title: 'Déjeuner',
      cookedDate: TODAY,
      slotIndex: 0,
      totalPortions: 1,
      ingredients: [{ foodId: 'riz', amount: 100, unit: 'g' }],
    });
    res = addBatchToPlan(res.plan, {
      title: 'Dîner',
      cookedDate: TODAY,
      slotIndex: 1,
      totalPortions: 1,
      ingredients: [{ foodId: 'poulet', amount: 1, unit: 'piece' }],
    });
    data.plan = res.plan;

    const kcalWith2 = dayNutrition(data, foodMap, TODAY).total.kcal;
    // Passage à 1 repas/jour : rien ne disparaît
    data.settings.mealsPerDay = 1;
    const kcalWith1 = dayNutrition(data, foodMap, TODAY).total.kcal;
    expect(kcalWith1).toBeCloseTo(kcalWith2, 1);
  });

  it('déplacer toute une fournée décale cuisson et restes ensemble', () => {
    const data = createEmptyData();
    const { plan } = addBatchToPlan(data.plan, {
      title: 'Dahl',
      cookedDate: TODAY,
      slotIndex: 0,
      totalPortions: 2,
      ingredients: [{ foodId: 'lentilles-corail', amount: 200, unit: 'g' }],
    });
    const moved = moveSlot(plan, plan.slots[0].id, addDays(TODAY, 2), 0, true);
    expect(moved.batches[0].cookedDate).toBe(addDays(TODAY, 2));
    expect(moved.slots.map((s) => s.date).sort()).toEqual([addDays(TODAY, 2), addDays(TODAY, 3)]);
  });
});

describe('Liste de courses, parseur de commande, objectifs et poids', () => {
  it('exclut les basiques du placard et soustrait le stock dans la liste de courses', () => {
    const data = createEmptyData();
    data.stock.purchases.push({ id: 'p1', foodId: 'pates', amount: 100, unit: 'g', receivedAt: TODAY });
    const { plan } = addBatchToPlan(data.plan, {
      title: 'Pâtes',
      cookedDate: addDays(TODAY, 2),
      slotIndex: 0,
      totalPortions: 2,
      ingredients: [
        { foodId: 'pates', amount: 300, unit: 'g' },
        { foodId: 'sel', amount: 5, unit: 'g' },
      ],
    });
    data.plan = plan;
    const list = computeShoppingList(data, foodMap, TODAY, 7);
    expect(list.find((i) => i.food.id === 'sel')).toBeUndefined();
    const pates = list.find((i) => i.food.id === 'pates')!;
    expect(pates.missingGrams).toBeCloseTo(200, 1);
  });

  it('reconnaît une commande Drive collée avec quantités et unités', () => {
    const parsed = parseOrderText('1,5 kg de riz\n4 courgettes\n8 pots de skyr\n1 L lait demi-écrémé', foods);
    expect(parsed).toHaveLength(4);
    expect(parsed[0].foodId).toBe('riz');
    expect(parsed[0].amount).toBe(1500);
    expect(parsed[0].unit).toBe('g');
    expect(parsed[1].foodId).toBe('courgette');
    expect(parsed[1].amount).toBe(4);
    expect(parsed[2].foodId).toBe('skyr');
    expect(parsed[2].amount).toBe(8);
    expect(parsed[3].unit).toBe('ml');
    expect(parsed[3].amount).toBe(1000);
  });

  it('calcule les objectifs Henry 2005 / ANSES et lisse le poids', () => {
    const targets = computeTargets({
      sex: 'homme',
      age: 30,
      heightCm: 178,
      weightKg: 75,
      activity: 'moderee',
      goal: 'maintenir',
      diet: 'omnivore',
      updatedAt: TODAY,
    });
    expect(targets.kcal).toBeGreaterThan(2200);
    expect(targets.kcal).toBeLessThan(3200);
    expect(targets.fiberG).toBe(30);
    expect(targets.plantG).toBe(400);
    expect(targets.saltMaxG).toBe(5);

    const demo = createDemoData(TODAY);
    const bal = evaluateDayBalance(demo, foodMap, TODAY);
    expect(bal.score).toBeGreaterThan(0);
    const wt = analyzeWeights(demo.journal.weights);
    expect(wt.latestKg).toBe(74.0);
    expect(wt.weeklyDeltaKg).toBeLessThan(0);
  });
});

describe('Catalogue enrichi, normalisation française & import Recettes / Sylloge / OCR', () => {
  it('normalise les ligatures françaises (œ, æ) et retrouve les pluriels', () => {
    expect(normalizeText('Œufs plein air')).toBe('oeufs plein air');
    expect(normalizeText('Pâtes fraîche')).toBe('pates fraiche');

    const oeufRes = searchFoods({ query: 'oeuf', foods });
    expect(oeufRes.some((f) => f.id === 'oeuf')).toBe(true);

    const courgetteRes = searchFoods({ query: 'courgettes', foods });
    expect(courgetteRes.some((f) => f.id === 'courgette')).toBe(true);

    const poireauRes = searchFoods({ query: 'poireaux', foods });
    expect(poireauRes.some((f) => f.name.toLowerCase().includes('poireau'))).toBe(true);
  });

  it('inclut les nouveaux ingrédients culinaires et la catégorie poissons', () => {
    expect(foods.some((f) => f.category === 'poissons')).toBe(true);
    for (const q of ['saumon', 'tofu', 'gingembre', 'parmesan', 'coriandre']) {
      const res = searchFoods({ query: q, foods });
      expect(res.length, `Résultat attendu pour "${q}"`).toBeGreaterThan(0);
    }
  });

  it('parse les lignes d’ingrédients françaises variées (kg, cl, c. à s., fractions)', () => {
    const l1 = parseIngredientLine('1/2 citron', foods);
    expect(l1.amount).toBeCloseTo(0.5, 2);
    expect(l1.unit).toBe('piece');
    expect(l1.matchedFood).not.toBeNull();

    const l2 = parseIngredientLine("2 c. à s. d'huile d'olive", foods);
    expect(l2.amount).toBe(30);
    expect(l2.unit).toBe('ml');
    expect(l2.matchedFood?.id).toBe('huile-olive');

    const l3 = parseIngredientLine('20 cl de lait de coco', foods);
    expect(l3.amount).toBe(200);
    expect(l3.unit).toBe('ml');
    expect(l3.matchedFood?.id).toBe('lait-coco');

    const l4 = parseIngredientLine('1,5 kg de pommes de terre', foods);
    expect(l4.amount).toBe(1500);
    expect(l4.unit).toBe('g');
  });

  it('convertit les recettes Sylloge avec bons statuts, temps, étapes et déduplication', () => {
    expect(parseDurationMinutes('20 min', '1h15')).toBe(95);
    expect(splitStepsText('1. Couper les légumes\n2) Faire revenir\n- Servir chaud')).toEqual([
      'Couper les légumes',
      'Faire revenir',
      'Servir chaud',
    ]);

    const converted = convertSyllogeRowsToRecipes(
      [
        {
          id: 's1',
          title: 'Ramen miso express',
          creator: 'https://example.com/ramen',
          status: 'maîtrisée',
          isFavorite: true,
          coverUrl: 'https://example.com/ramen.jpg',
          personalNote: 'Ajouter un œuf mollet',
          details: {
            dish: 'Plat',
            servings: '4 personnes',
            prepTime: '15 min',
            cookTime: '20 min',
            ingredients: '200 g de nouilles ramen\n2 œufs\n1 c. à s. de pâte de miso',
            steps: '1. Chauffer le bouillon\n2. Ajouter les nouilles',
          },
          createdAt: '2026-11-10T10:00:00Z',
        },
        {
          id: 's2',
          title: 'Salade fraîche',
          creator: null,
          status: 'à découvrir',
          isFavorite: false,
          coverUrl: null,
          personalNote: null,
          details: {
            dish: 'Entrée',
            servings: '2',
            ingredients: '1 concombre\n100 g de feta',
            steps: 'Couper\nMélanger',
          },
          createdAt: '2026-11-12T10:00:00Z',
        },
      ],
      foods,
      [
        {
          id: 'existing-1',
          name: 'Salade fraîche',
          dishType: 'Entrée',
          status: 'validee',
          favorite: false,
          portions: 2,
          fridgeDays: 2,
          ingredients: [],
          steps: [],
          createdAt: TODAY,
        },
      ],
      TODAY,
      true,
    );

    expect(converted[0].recipe.status).toBe('validee');
    expect(converted[0].recipe.portions).toBe(4);
    expect(converted[0].recipe.prepMinutes).toBe(35);
    expect(converted[0].recipe.favorite).toBe(true);
    expect(converted[0].recipe.externalId).toBe('sylloge:s1');
    expect(converted[0].recipe.ingredients).toHaveLength(3);
    expect(converted[0].recipe.steps).toHaveLength(2);
    expect(converted[0].duplicateOf).toBeUndefined();

    expect(converted[1].recipe.status).toBe('a-tester');
    expect(converted[1].duplicateOf).toBe('Salade fraîche');
  });

  it('associe les lignes OCR de ticket de caisse au catalogue', () => {
    const lines = matchReceiptItemsToOrderLines(
      [
        { rawLabel: 'CRGTTE BIO VRAC', name: 'courgette', amount: 3, unit: 'piece' },
        { rawLabel: 'SKYR NAT 4X100G', name: 'skyr nature', amount: 400, unit: 'g' },
      ],
      foods,
    );
    expect(lines).toHaveLength(2);
    expect(lines[0].foodId).toBe('courgette');
    expect(lines[1].foodId).toBe('skyr');
    expect(lines[1].amount).toBe(400);
  });
});

describe('Logique calories, portions, scaling & garde-fous', () => {
  it('divise exactement les calories et protéines pour 1, 2, 3, 4 et 6 portions', () => {
    const ingredients = [
      { foodId: 'riz', amount: 300, unit: 'g' as const },
      { foodId: 'lentilles-vertes', amount: 300, unit: 'g' as const },
    ];
    const total = nutrientsForLines(ingredients, foodMap);
    for (const p of [1, 2, 3, 4, 6]) {
      const data = createEmptyData();
      const { plan, batch } = addBatchToPlan(data.plan, {
        title: `Batch ${p}`,
        cookedDate: TODAY,
        slotIndex: 0,
        totalPortions: p,
        ingredients,
      });
      data.plan = plan;
      const perPortion = nutrientsForBatchPortion(batch, foodMap);
      expect(perPortion.kcal).toBeCloseTo(total.kcal / p, 2);
      expect(perPortion.protein).toBeCloseTo(total.protein / p, 2);

      // Chaque jour planifié compte exactement 1 portion (somme = total)
      const daySum = plan.slots.reduce((acc, s) => acc + dayNutrition(data, foodMap, s.date).total.kcal, 0);
      expect(daySum).toBeCloseTo(total.kcal, 1);
    }
  });

  it('met à l’échelle une recette 4 portions vers une fournée 2 portions sans modifier la recette', () => {
    const recipe = {
      id: 'rec-4',
      name: 'Riz lentilles',
      dishType: 'Plat' as const,
      status: 'validee' as const,
      favorite: false,
      portions: 4,
      fridgeDays: 3,
      ingredients: [
        { foodId: 'riz', amount: 400, unit: 'g' as const },
        { foodId: 'lentilles-vertes', amount: 200, unit: 'g' as const },
      ],
      steps: [],
      createdAt: TODAY,
    };
    const scaled = ingredientsForPortions(recipe, 2);
    expect(scaled[0].amount).toBe(200);
    expect(scaled[1].amount).toBe(100);
    // La recette source reste intacte
    expect(recipe.ingredients[0].amount).toBe(400);

    const data = createEmptyData();
    data.stock.purchases.push({
      id: 'p-riz',
      foodId: 'riz',
      amount: 1000,
      unit: 'g',
      receivedAt: addDays(TODAY, -2),
    });
    const { plan, batch } = addBatchToPlan(data.plan, {
      title: recipe.name,
      recipeId: recipe.id,
      cookedDate: addDays(TODAY, -1),
      slotIndex: 0,
      totalPortions: 2,
      ingredients: scaled,
    });
    data.plan = plan;

    // Stock déduit une seule fois (200 g)
    const stock = computeStock(data, foodMap, TODAY);
    expect(stock.find((s) => s.food.id === 'riz')?.grams).toBeCloseTo(800, 1);
    // Chaque jour compte 100 g de riz + 50 g de lentilles
    const expected = nutrientsForLines(
      [
        { foodId: 'riz', amount: 100, unit: 'g' },
        { foodId: 'lentilles-vertes', amount: 50, unit: 'g' },
      ],
      foodMap,
    );
    expect(dayNutrition(data, foodMap, addDays(TODAY, -1)).total.kcal).toBeCloseTo(expected.kcal, 1);
    expect(dayNutrition(data, foodMap, TODAY).total.kcal).toBeCloseTo(expected.kcal, 1);

    // Changer totalPortions à 4 redivise instantanément par 4
    data.plan = updateBatch(data.plan, batch.id, (b) => ({ ...b, totalPortions: 4 }));
    expect(dayNutrition(data, foodMap, TODAY).total.kcal).toBeCloseTo(expected.kcal / 2, 1);
  });

  it('gère les extras locaux, placeLeftover, removeSlot et les en-cas sans fuite', () => {
    const data = createEmptyData();
    const { plan, batch } = addBatchToPlan(data.plan, {
      title: 'Dahl',
      cookedDate: TODAY,
      slotIndex: 0,
      totalPortions: 2,
      ingredients: [{ foodId: 'lentilles-corail', amount: 200, unit: 'g' }],
    });
    const tomorrow = addDays(TODAY, 1);
    const dayAfter = addDays(TODAY, 2);
    data.plan = placeLeftover(plan, batch.id, dayAfter, 0);
    // placeLeftover a incrémenté totalPortions à 3
    expect(data.plan.batches[0].totalPortions).toBe(3);

    const slotTomorrow = data.plan.slots.find((s) => s.date === tomorrow)!;
    data.plan.slots = data.plan.slots.map((s) =>
      s.id === slotTomorrow.id
        ? { ...s, extraIngredients: [{ foodId: 'emmental', amount: 30, unit: 'g' }] }
        : s,
    );
    data.journal.sides.push({ id: 'side-1', date: TODAY, foodId: 'banane', amount: 1, unit: 'piece' });

    const onePortion = nutrientsForLine({ foodId: 'lentilles-corail', amount: 200 / 3, unit: 'g' }, foodMap).kcal;
    const emmental = nutrientsForLine({ foodId: 'emmental', amount: 30, unit: 'g' }, foodMap).kcal;
    const banane = nutrientsForLine({ foodId: 'banane', amount: 1, unit: 'piece' }, foodMap).kcal;

    expect(dayNutrition(data, foodMap, TODAY).total.kcal).toBeCloseTo(onePortion + banane, 1);
    expect(dayNutrition(data, foodMap, tomorrow).total.kcal).toBeCloseTo(onePortion + emmental, 1);
    expect(dayNutrition(data, foodMap, dayAfter).total.kcal).toBeCloseTo(onePortion, 1);

    // removeSlot retire uniquement le jour ciblé
    data.plan = removeSlot(data.plan, slotTomorrow.id);
    expect(dayNutrition(data, foodMap, tomorrow).total.kcal).toBe(0);
    expect(data.plan.batches).toHaveLength(1);
  });

  it('protège contre totalPortions = 0 ou NaN sans produire Infinity ni NaN', () => {
    const recipe = {
      id: 'rec-bad',
      name: 'Test garde-fou',
      dishType: 'Plat' as const,
      status: 'validee' as const,
      favorite: false,
      portions: 0,
      fridgeDays: 3,
      ingredients: [{ foodId: 'riz', amount: 200, unit: 'g' as const }],
      steps: [],
      createdAt: TODAY,
    };
    const scaled = ingredientsForPortions(recipe, Number.NaN);
    expect(Number.isFinite(scaled[0].amount)).toBe(true);
    expect(scaled[0].amount).toBe(200);

    const nut = nutrientsForBatchPortion(
      { id: 'b', title: 'X', cookedDate: TODAY, totalPortions: 0, ingredients: recipe.ingredients, status: 'planned' },
      foodMap,
    );
    expect(Number.isFinite(nut.kcal)).toBe(true);
    expect(nut.kcal).toBeCloseTo(nutrientsForLine(recipe.ingredients[0], foodMap).kcal, 1);

    const added = addBatchToPlan({ batches: [], slots: [] }, {
      title: 'NaN batch',
      cookedDate: TODAY,
      slotIndex: 0,
      totalPortions: Number.NaN,
      ingredients: recipe.ingredients,
    });
    expect(added.batch.totalPortions).toBe(1);
  });
});

describe('Parsing & matching d’ingrédients sans faux positifs', () => {
  it('résout correctement tous les cas critiques issus des recettes réelles', () => {
    const cases: { line: string; foodId: string; amount: number; unit: 'g' | 'ml' | 'piece' }[] = [
      { line: '800g d’eau + bouillon', foodId: 'core-bouillon-liquide', amount: 800, unit: 'ml' },
      { line: "150 ml d'eau tiède", foodId: 'core-eau', amount: 150, unit: 'ml' },
      { line: '2 c. à soupe d’huile', foodId: 'huile-olive', amount: 30, unit: 'ml' },
      { line: '1 c. à soupe de farine', foodId: 'farine', amount: 15, unit: 'g' },
      { line: '1 c. à café de moutarde', foodId: 'moutarde', amount: 5, unit: 'g' },
      { line: "1 c. à s. de fleur d'oranger (facultatif)", foodId: 'core-eau-fleur-oranger', amount: 15, unit: 'ml' },
      { line: "1 c. à café de sucre (facultatif, pour corriger l’acidité)", foodId: 'sucre', amount: 5, unit: 'g' },
      { line: '130 g de pépites de chocolat', foodId: 'core-pepites-chocolat', amount: 130, unit: 'g' },
      { line: '40cl de bouillon', foodId: 'core-bouillon-liquide', amount: 400, unit: 'ml' },
      { line: '1 cube de bouillon de légumes', foodId: 'core-bouillon-legumes', amount: 1, unit: 'piece' },
      { line: 'Concentré de tomates', foodId: 'concentre-tomate', amount: 30, unit: 'g' },
      { line: '1 boîte de lait de coco (400 ml)', foodId: 'lait-coco', amount: 400, unit: 'ml' },
      { line: '1 sachet de sucre vanillé', foodId: 'core-sucre-vanille', amount: 1, unit: 'piece' },
      { line: '1 sachet de levure boulangère sèche (7 g)', foodId: 'core-levure-boulangere', amount: 7, unit: 'g' },
      { line: "1 jaune d'œuf", foodId: 'core-jaune-oeuf', amount: 1, unit: 'piece' },
      { line: '250 de lentilles', foodId: 'lentilles-vertes', amount: 250, unit: 'g' },
      { line: '90g de poids chiche pour 4 galettes', foodId: 'pois-chiches', amount: 90, unit: 'g' },
      { line: "1 filet d'huile d'olive", foodId: 'huile-olive', amount: 10, unit: 'ml' },
      { line: '2 filets de poulet', foodId: 'poulet', amount: 2, unit: 'piece' },
      { line: '1 demi bloc de feta', foodId: 'feta', amount: 100, unit: 'g' },
      { line: "Sucre, 60 à 80 g selon l'accompagnement", foodId: 'sucre', amount: 70, unit: 'g' },
      { line: '1 cas Vinaigre de riz (Acidité essentielle)', foodId: 'core-vinaigre-riz', amount: 15, unit: 'ml' },
      { line: 'Farine jusqu’à obtenir une pâte malléable à la main', foodId: 'farine', amount: 150, unit: 'g' },
    ];

    for (const tc of cases) {
      const parsed = parseIngredientLine(tc.line, foods);
      expect(parsed.matchedFood?.id, `foodId pour "${tc.line}"`).toBe(tc.foodId);
      expect(parsed.amount, `amount pour "${tc.line}"`).toBe(tc.amount);
      expect(parsed.unit, `unit pour "${tc.line}"`).toBe(tc.unit);
    }
  });

  it('importe Riz Mujaddara avec des calories et protéines réalistes (~928 kcal, ~44 g prot. / portion)', () => {
    const [conv] = convertSyllogeRowsToRecipes(
      [
        {
          id: 'muj',
          title: 'Riz Mujaddara',
          creator: null,
          status: 'maîtrisée',
          isFavorite: false,
          coverUrl: null,
          personalNote: null,
          details: {
            dish: 'Plat',
            prepTime: '50 minutes',
            ingredients: '250g de riz\n250 de lentilles\n800g d’eau + bouillon\n2 oignons\nConcentré de tomates',
            steps: 'Cuire le tout',
          },
          createdAt: '2026-10-25T08:19:13.591Z',
        },
        {
          id: 'em',
          title: 'English muffins maison pour 4',
          creator: null,
          status: 'à découvrir',
          isFavorite: false,
          coverUrl: null,
          personalNote: null,
          details: {
            dish: 'Pain',
            ingredients: '250 g de farine T55\n140 ml de lait tiède',
            steps: 'Cuire',
          },
          createdAt: '2026-10-25T08:19:13.591Z',
        },
      ],
      foods,
      [],
      TODAY,
      true,
    );
    expect(conv.recipe.portions).toBe(2);
    expect(conv.unmatchedCount).toBe(0);
    expect(conv.recipe.ingredients.some((i) => i.foodId === 'core-maquereau')).toBe(false);

    const per = scaleSummary(nutrientsForLines(conv.recipe.ingredients, foodMap), 1 / conv.recipe.portions);
    expect(per.kcal).toBeGreaterThan(850);
    expect(per.kcal).toBeLessThan(1000);
    expect(per.protein).toBeGreaterThan(38);
    expect(per.protein).toBeLessThan(52);
  });

  it('parse "pour 4" en fin de titre dans English muffins maison pour 4', () => {
    const [conv] = convertSyllogeRowsToRecipes(
      [
        {
          id: 'em',
          title: 'English muffins maison pour 4',
          creator: null,
          status: 'à découvrir',
          isFavorite: false,
          coverUrl: null,
          personalNote: null,
          details: { dish: 'Pain', ingredients: '250 g de farine T55', steps: '' },
          createdAt: '2026-10-25T08:19:13.591Z',
        },
      ],
      foods,
      [],
      TODAY,
      true,
    );
    expect(conv.recipe.portions).toBe(4);
  });

  it('l’eau est toujours considérée comme disponible dans le placard', () => {
    const data = createEmptyData();
    data.settings.stapleFoodIds = [];
    expect(isStapleFood('core-eau', data.settings)).toBe(true);
  });

  it('parseOrderText ne matche jamais "eau" sur "maquereau"', () => {
    const parsed = parseOrderText("1 L d'eau", foods);
    expect(parsed[0].foodId).not.toBe('core-maquereau');
    expect(parsed[0].foodId).toBe('core-eau');
  });
});

describe('Réparation automatique des recettes & fournées importées', () => {
  it('détecte et répare de façon autonome et idempotente (sans toucher un vrai plat au maquereau)', () => {
    const data = createEmptyData();
    data.recipes.push(
      {
        id: 'r-muj',
        name: 'Riz Mujaddara',
        dishType: 'Plat',
        status: 'validee',
        favorite: true,
        portions: 2,
        fridgeDays: 3,
        externalId: 'sylloge:muj',
        tags: ['sylloge'],
        ingredients: [
          { foodId: 'riz', amount: 250, unit: 'g' },
          { foodId: 'lentilles-vertes', amount: 250, unit: 'g' },
          { foodId: 'core-maquereau', amount: 800, unit: 'g' },
          { foodId: 'concentre-tomate', amount: 150, unit: 'g' },
          { foodId: 'huile-olive', amount: 690, unit: 'g' },
        ],
        steps: [],
        createdAt: TODAY,
      },
      {
        id: 'r-real-fish',
        name: 'Filet de maquereau rôti',
        dishType: 'Plat',
        status: 'validee',
        favorite: false,
        portions: 2,
        fridgeDays: 2,
        ingredients: [{ foodId: 'core-maquereau', amount: 300, unit: 'g' }],
        steps: [],
        createdAt: TODAY,
      },
    );
    data.plan.batches.push({
      id: 'b-muj',
      title: 'Riz Mujaddara',
      recipeId: 'r-muj',
      cookedDate: TODAY,
      totalPortions: 2,
      ingredients: data.recipes[0].ingredients.map((i) => ({ ...i })),
      status: 'planned',
    });

    expect(needsImportRepair(data)).toBe(true);
    const repaired = repairCorruptedImportData(data, foodMap);
    expect(repaired.changed).toBe(true);
    expect(repaired.repairedRecipes).toBe(1);
    expect(repaired.repairedBatches).toBe(1);
    expect(needsImportRepair(repaired.data)).toBe(false);

    // Le Riz Mujaddara et sa fournée sont réparés
    const muj = repaired.data.recipes.find((r) => r.id === 'r-muj')!;
    expect(muj.ingredients.find((i) => i.foodId === 'core-bouillon-liquide')?.amount).toBe(800);
    expect(muj.ingredients.find((i) => i.foodId === 'concentre-tomate')?.amount).toBe(30);
    expect(muj.ingredients.find((i) => i.foodId === 'huile-olive')?.amount).toBe(15);
    expect(repaired.data.plan.batches[0].ingredients.some((i) => i.foodId === 'core-maquereau')).toBe(false);

    // La vraie recette au maquereau n'est pas touchée
    const fish = repaired.data.recipes.find((r) => r.id === 'r-real-fish')!;
    expect(fish.ingredients[0].foodId).toBe('core-maquereau');

    // Idempotent
    const second = repairCorruptedImportData(repaired.data, foodMap);
    expect(second.changed).toBe(false);
  });

  it('resyncRecipesFromSylloge met à jour en place, préserve les métadonnées, rescale les fournées et purge les orphelins', () => {
    const data = createEmptyData();
    data.customFoods.push({
      id: 'custom-imp-c-a-cafe-de-sucre-roux',
      name: 'C a cafe de sucre roux',
      category: 'épicerie',
      unit: 'piece',
      per100: { kcal: 0, protein: 0, carbs: 0, sugars: 0, lactose: 0, fat: 0, satFat: 0, fiber: 0, salt: 0 },
      storage: 'placard',
      shelfLifeDays: 180,
      custom: true,
    });
    data.recipes.push({
      id: 'existing-muj',
      name: 'Riz Mujaddara',
      dishType: 'Plat',
      status: 'validee',
      favorite: true,
      portions: 2,
      fridgeDays: 3,
      externalId: 'sylloge:muj',
      note: 'Ma note perso',
      coverUrl: 'https://example.com/custom.jpg',
      tags: ['sylloge'],
      ingredients: [
        { foodId: 'core-maquereau', amount: 800, unit: 'g' },
        { foodId: 'custom-imp-c-a-cafe-de-sucre-roux', amount: 1, unit: 'piece' },
      ],
      steps: ['Étape'],
      createdAt: '2026-10-01',
    });
    data.plan.batches.push({
      id: 'batch-muj-4',
      title: 'Riz Mujaddara',
      recipeId: 'existing-muj',
      cookedDate: TODAY,
      totalPortions: 4,
      ingredients: [{ foodId: 'core-maquereau', amount: 1600, unit: 'g' }],
      status: 'planned',
    });

    const rows = [
      {
        id: 'muj',
        title: 'Riz Mujaddara',
        creator: null,
        status: 'à découvrir',
        isFavorite: false,
        coverUrl: null,
        personalNote: null,
        details: {
          dish: 'Plat',
          ingredients: '250g de riz\n250 de lentilles\n800g d’eau + bouillon\n2 oignons\nConcentré de tomates',
          steps: 'Cuire',
        },
        createdAt: '2026-10-25T08:19:13.591Z',
      },
    ];

    const res = resyncRecipesFromSylloge(data, rows, [...foods, ...data.customFoods], TODAY, {
      onlyCorrupted: true,
    });
    expect(res.changed).toBe(true);
    expect(res.updatedRecipes).toBe(1);
    expect(res.updatedBatches).toBe(1);
    expect(res.removedOrphanFoods).toBe(1);

    const updated = res.data.recipes[0];
    expect(updated.id).toBe('existing-muj');
    expect(updated.favorite).toBe(true);
    expect(updated.status).toBe('validee');
    expect(updated.note).toBe('Ma note perso');
    expect(updated.coverUrl).toBe('https://example.com/custom.jpg');
    expect(updated.createdAt).toBe('2026-10-01');
    expect(updated.ingredients.find((i) => i.foodId === 'core-bouillon-liquide')?.amount).toBe(800);

    // La fournée de 4 portions a bien été recalculée (×2 vs recette 2 portions)
    const updatedBatch = res.data.plan.batches[0];
    expect(updatedBatch.ingredients.find((i) => i.foodId === 'riz')?.amount).toBe(500);
    expect(updatedBatch.ingredients.find((i) => i.foodId === 'core-bouillon-liquide')?.amount).toBe(1600);
    expect(res.data.customFoods).toHaveLength(0);

    // Idempotent au 2e passage
    const res2 = resyncRecipesFromSylloge(res.data, rows, foods, TODAY, { onlyCorrupted: true });
    expect(res2.changed).toBe(false);
  });
});
