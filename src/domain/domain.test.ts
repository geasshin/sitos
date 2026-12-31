import { describe, expect, it } from 'vitest';
import { buildFoodCatalog } from './catalog';
import { createDemoData, createEmptyData } from './demo';
import { addDays } from './dates';
import { toGrams } from './units';
import { dayNutrition, nutrientsForLine } from './nutrition';
import { computeStock, isBatchDeducted } from './stock';
import { rankRecipesByFridge } from './recipes';
import { addBatchToPlan, moveSlot, updateBatch } from './plan';
import { computeShoppingList, parseOrderText } from './shopping';
import { analyzeWeights, evaluateDayBalance } from './balance';
import { computeTargets } from './targets';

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
