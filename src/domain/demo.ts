import { addDays, startOfWeek } from './dates';
import { createDefaultSettings, computeTargets } from './targets';
import type { AppData, Recipe, UserProfile } from './types';

export function createEmptyData(): AppData {
  return {
    customFoods: [],
    stock: { purchases: [], adjustments: [] },
    recipes: [],
    plan: { batches: [], slots: [] },
    journal: { sides: [], weights: [] },
    shopping: { manualItems: [], recurring: [], checkedAutoKeys: [] },
    settings: createDefaultSettings(false),
  };
}

/**
 * Jeu de données réaliste centré sur `today`, pour découvrir immédiatement
 * la boucle Planning (fournées 2 portions) ↔ Frigo ↔ Courses ↔ Bilan.
 * Effaçable en 1 clic dans Paramètres (« Repartir à zéro »).
 */
export function createDemoData(today: string): AppData {
  const weekStart = startOfWeek(today);

  const profile: UserProfile = {
    sex: 'homme',
    age: 29,
    heightCm: 178,
    weightKg: 74,
    activity: 'moderee',
    goal: 'maintenir',
    diet: 'flexitarien',
    updatedAt: today,
  };

  const settings = {
    ...createDefaultSettings(true),
    profile,
    targets: computeTargets(profile),
  };

  const recipes: Recipe[] = [
    {
      id: 'rec-pates-pesto',
      name: 'Pâtes pesto & poulet',
      dishType: 'Plat',
      status: 'maitrisee',
      favorite: true,
      prepMinutes: 20,
      portions: 2,
      fridgeDays: 3,
      dishStyle: 'pasta',
      tags: ['rapide', 'protéiné', 'batch'],
      ingredients: [
        { foodId: 'pates', amount: 240, unit: 'g' },
        { foodId: 'poulet', amount: 2, unit: 'piece' },
        { foodId: 'courgette', amount: 2, unit: 'piece' },
        { foodId: 'pesto', amount: 60, unit: 'g' },
        { foodId: 'huile-olive', amount: 15, unit: 'g' },
        { foodId: 'sel', amount: 2, unit: 'g' },
      ],
      steps: [
        'Couper les courgettes en demi-rondelles et les filets de poulet en dés.',
        'Faire cuire les pâtes al dente dans un grand volume d’eau salée.',
        'Saisir le poulet et les courgettes à feu vif avec un filet d’huile d’olive 8 min.',
        'Égoutter les pâtes en gardant une louche d’eau de cuisson, mélanger avec le pesto, le poulet et les courgettes.',
      ],
      note: 'Se réchauffe super bien le lendemain avec un trait d’eau.',
      createdAt: addDays(today, -30),
    },
    {
      id: 'rec-dahl-corail',
      name: 'Dahl lentilles corail',
      dishType: 'Plat',
      status: 'maitrisee',
      favorite: true,
      prepMinutes: 25,
      portions: 2,
      fridgeDays: 4,
      dishStyle: 'curry',
      tags: ['végé', 'fibres', 'économique'],
      ingredients: [
        { foodId: 'lentilles-corail', amount: 180, unit: 'g' },
        { foodId: 'riz', amount: 140, unit: 'g' },
        { foodId: 'lait-coco', amount: 200, unit: 'ml' },
        { foodId: 'puree-tomate', amount: 200, unit: 'g' },
        { foodId: 'oignon', amount: 1, unit: 'piece' },
        { foodId: 'carotte', amount: 200, unit: 'g' },
        { foodId: 'huile-olive', amount: 10, unit: 'g' },
      ],
      steps: [
        'Émincer l’oignon et détailler les carottes en petits dés.',
        'Faire revenir 5 min dans l’huile d’olive avec curry ou cumin.',
        'Ajouter les lentilles corail rincées, la purée de tomates, le lait de coco et 200 ml d’eau.',
        'Mijoter 18 min à feu doux pendant que le riz cuit à part.',
      ],
      createdAt: addDays(today, -28),
    },
    {
      id: 'rec-bowl-feta',
      name: 'Bowl feta & pois chiches',
      dishType: 'Plat',
      status: 'validee',
      favorite: true,
      prepMinutes: 15,
      portions: 2,
      fridgeDays: 3,
      dishStyle: 'bowl',
      tags: ['frais', 'méditerranéen'],
      ingredients: [
        { foodId: 'riz', amount: 180, unit: 'g' },
        { foodId: 'pois-chiches', amount: 2, unit: 'piece' },
        { foodId: 'feta', amount: 120, unit: 'g' },
        { foodId: 'tomates-cerises', amount: 250, unit: 'g' },
        { foodId: 'concombre', amount: 1, unit: 'piece' },
        { foodId: 'huile-olive', amount: 20, unit: 'g' },
      ],
      steps: [
        'Cuire le riz et le laisser tiédir.',
        'Rincer les pois chiches, couper le concombre et les tomates cerises.',
        'Assembler dans deux bols, émietter la feta et arroser d’huile d’olive et citron.',
      ],
      createdAt: addDays(today, -20),
    },
    {
      id: 'rec-gnocchis-poivron',
      name: 'Gnocchis poivron & mozza',
      dishType: 'Plat',
      status: 'validee',
      favorite: false,
      prepMinutes: 18,
      portions: 2,
      fridgeDays: 2,
      dishStyle: 'gnocchi',
      tags: ['réconfort', 'rapide'],
      ingredients: [
        { foodId: 'gnocchis', amount: 400, unit: 'g' },
        { foodId: 'poivron', amount: 2, unit: 'piece' },
        { foodId: 'puree-tomate', amount: 200, unit: 'g' },
        { foodId: 'mozzarella', amount: 1, unit: 'piece' },
        { foodId: 'huile-olive', amount: 15, unit: 'g' },
      ],
      steps: [
        'Faire dorer les gnocchis à la poêle dans un peu d’huile d’olive.',
        'Ajouter les lanières de poivron et cuire 8 min.',
        'Verser la purée de tomates, laisser réduire 5 min et déchirer la mozzarella dessus.',
      ],
      createdAt: addDays(today, -14),
    },
    {
      id: 'rec-veloute-potimarron',
      name: 'Velouté potimarron & œuf',
      dishType: 'Plat',
      status: 'validee',
      favorite: false,
      prepMinutes: 30,
      portions: 2,
      fridgeDays: 4,
      dishStyle: 'soup',
      tags: ['doux', 'légumes'],
      ingredients: [
        { foodId: 'potimarron', amount: 0.7, unit: 'piece' },
        { foodId: 'lentilles-corail', amount: 100, unit: 'g' },
        { foodId: 'oeuf', amount: 4, unit: 'piece' },
        { foodId: 'oignon', amount: 1, unit: 'piece' },
        { foodId: 'creme', amount: 80, unit: 'ml' },
        { foodId: 'pain-complet', amount: 4, unit: 'piece' },
      ],
      steps: [
        'Couper le potimarron en cubes (sans l’éplucher si bio) et émincer l’oignon.',
        'Cuire 22 min dans un bouillon avec les lentilles corail, puis mixer avec la crème.',
        'Servir chaud avec les œufs mollets (6 min) et le pain complet grillé.',
      ],
      createdAt: addDays(today, -12),
    },
    {
      id: 'rec-udon-cacahuete',
      name: 'Nouilles udon cacahuète',
      dishType: 'Plat',
      status: 'a-tester',
      favorite: true,
      prepMinutes: 15,
      portions: 2,
      fridgeDays: 3,
      dishStyle: 'udon',
      tags: ['asiatique', 'ultra-protéiné'],
      ingredients: [
        { foodId: 'udon', amount: 400, unit: 'g' },
        { foodId: 'soja-texture', amount: 80, unit: 'g' },
        { foodId: 'carottes-rapees', amount: 200, unit: 'g' },
        { foodId: 'beurre-cacahuete', amount: 40, unit: 'g' },
        { foodId: 'soja-sale', amount: 30, unit: 'ml' },
      ],
      steps: [
        'Réhydrater les protéines de soja 10 min dans de l’eau chaude avec un trait de sauce soja.',
        'Délayer le beurre de cacahuète avec la sauce soja et 4 c. à s. d’eau chaude.',
        'Sauter les nouilles udon, le soja égoutté et les carottes 4 min, napper de sauce.',
      ],
      createdAt: addDays(today, -7),
    },
    {
      id: 'rec-chili-haricots',
      name: 'Chili haricots rouges',
      dishType: 'Plat',
      status: 'maitrisee',
      favorite: false,
      prepMinutes: 25,
      portions: 2,
      fridgeDays: 4,
      dishStyle: 'chili',
      tags: ['complet', 'batch'],
      ingredients: [
        { foodId: 'haricots-rouges', amount: 1, unit: 'piece' },
        { foodId: 'riz', amount: 160, unit: 'g' },
        { foodId: 'puree-tomate', amount: 300, unit: 'g' },
        { foodId: 'poivron', amount: 1, unit: 'piece' },
        { foodId: 'oignon', amount: 1, unit: 'piece' },
        { foodId: 'cheddar', amount: 2, unit: 'piece' },
      ],
      steps: [
        'Faire revenir l’oignon et le poivron en dés.',
        'Ajouter les haricots rouges, la purée de tomates et les épices chili, mijoter 15 min.',
        'Servir avec le riz chaud et le cheddar fondant.',
      ],
      createdAt: addDays(today, -5),
    },
    {
      id: 'rec-salade-betterave',
      name: 'Salade betterave & feta',
      dishType: 'Entrée',
      status: 'validee',
      favorite: false,
      prepMinutes: 10,
      portions: 2,
      fridgeDays: 2,
      dishStyle: 'salad',
      tags: ['express', 'sans cuisson'],
      ingredients: [
        { foodId: 'betteraves', amount: 400, unit: 'g' },
        { foodId: 'oeuf', amount: 4, unit: 'piece' },
        { foodId: 'feta', amount: 100, unit: 'g' },
        { foodId: 'noix', amount: 40, unit: 'g' },
        { foodId: 'pain-complet', amount: 2, unit: 'piece' },
      ],
      steps: [
        'Cuire les œufs durs 9 min, couper les betteraves en dés.',
        'Mélanger avec la feta, les noix concassées et une vinaigrette à la moutarde.',
      ],
      createdAt: addDays(today, -3),
    },
  ];

  // Fournées placées sur la semaine en cours (fournées de 2 portions)
  const d0 = weekStart;
  const d1 = addDays(weekStart, 1);
  const d2 = addDays(weekStart, 2);
  const d3 = addDays(weekStart, 3);
  const d4 = addDays(weekStart, 4);
  const d5 = addDays(weekStart, 5);

  const batches = [
    {
      id: 'batch-demo-1',
      title: recipes[1].name,
      recipeId: recipes[1].id,
      dishStyle: 'curry' as const,
      cookedDate: d0,
      totalPortions: 2,
      ingredients: recipes[1].ingredients.map((i) => ({ ...i })),
      status: (d0 < today ? 'cooked' : 'planned') as 'cooked' | 'planned',
    },
    {
      id: 'batch-demo-2',
      title: recipes[0].name,
      recipeId: recipes[0].id,
      dishStyle: 'pasta' as const,
      cookedDate: d2,
      totalPortions: 2,
      ingredients: recipes[0].ingredients.map((i) => ({ ...i })),
      status: (d2 < today ? 'cooked' : 'planned') as 'cooked' | 'planned',
    },
    {
      id: 'batch-demo-3',
      title: recipes[2].name,
      recipeId: recipes[2].id,
      dishStyle: 'bowl' as const,
      cookedDate: d4,
      totalPortions: 2,
      ingredients: recipes[2].ingredients.map((i) => ({ ...i })),
      status: (d4 < today ? 'cooked' : 'planned') as 'cooked' | 'planned',
    },
  ];

  const slots = [
    { id: 'slot-d0', date: d0, slotIndex: 0, kind: 'portion' as const, batchId: 'batch-demo-1', isLeftover: false, eatenStatus: (d0 < today ? 'eaten' : 'planned') as 'eaten' | 'planned' },
    { id: 'slot-d1', date: d1, slotIndex: 0, kind: 'portion' as const, batchId: 'batch-demo-1', isLeftover: true, eatenStatus: (d1 < today ? 'eaten' : 'planned') as 'eaten' | 'planned' },
    { id: 'slot-d2', date: d2, slotIndex: 0, kind: 'portion' as const, batchId: 'batch-demo-2', isLeftover: false, eatenStatus: (d2 < today ? 'eaten' : 'planned') as 'eaten' | 'planned' },
    { id: 'slot-d3', date: d3, slotIndex: 0, kind: 'portion' as const, batchId: 'batch-demo-2', isLeftover: true, eatenStatus: (d3 < today ? 'eaten' : 'planned') as 'eaten' | 'planned' },
    { id: 'slot-d4', date: d4, slotIndex: 0, kind: 'portion' as const, batchId: 'batch-demo-3', isLeftover: false, eatenStatus: (d4 < today ? 'eaten' : 'planned') as 'eaten' | 'planned' },
    { id: 'slot-d5', date: d5, slotIndex: 0, kind: 'portion' as const, batchId: 'batch-demo-3', isLeftover: true, eatenStatus: (d5 < today ? 'eaten' : 'planned') as 'eaten' | 'planned' },
  ];

  const purchases = [
    // Produits frais / à sauver bientôt
    { id: 'p-carottes', foodId: 'carottes-rapees', amount: 250, unit: 'g' as const, receivedAt: addDays(today, -3), expiresAt: addDays(today, 1), zone: 'frigo' as const },
    { id: 'p-feta', foodId: 'feta', amount: 200, unit: 'g' as const, receivedAt: addDays(today, -5), expiresAt: addDays(today, 2), openedAt: addDays(today, -2), zone: 'frigo' as const },
    { id: 'p-poulet', foodId: 'poulet', amount: 4, unit: 'piece' as const, receivedAt: addDays(today, -1), expiresAt: addDays(today, 3), zone: 'frigo' as const },
    { id: 'p-courgette', foodId: 'courgette', amount: 4, unit: 'piece' as const, receivedAt: addDays(today, -2), expiresAt: addDays(today, 5), zone: 'frigo' as const },
    { id: 'p-tomates', foodId: 'tomates-cerises', amount: 500, unit: 'g' as const, receivedAt: addDays(today, -1), expiresAt: addDays(today, 6), zone: 'fruitier' as const },
    { id: 'p-concombre', foodId: 'concombre', amount: 2, unit: 'piece' as const, receivedAt: addDays(today, -1), expiresAt: addDays(today, 6), zone: 'frigo' as const },
    { id: 'p-skyr', foodId: 'skyr', amount: 8, unit: 'piece' as const, receivedAt: addDays(today, -2), expiresAt: addDays(today, 18), zone: 'frigo' as const },
    { id: 'p-oeuf', foodId: 'oeuf', amount: 12, unit: 'piece' as const, receivedAt: addDays(today, -4), expiresAt: addDays(today, 22), zone: 'frigo' as const },
    { id: 'p-banane', foodId: 'banane', amount: 6, unit: 'piece' as const, receivedAt: addDays(today, -2), expiresAt: addDays(today, 4), zone: 'fruitier' as const },
    { id: 'p-pomme', foodId: 'pomme', amount: 6, unit: 'piece' as const, receivedAt: addDays(today, -3), expiresAt: addDays(today, 20), zone: 'fruitier' as const },
    // Placard (grosses courses mensuelles)
    { id: 'p-pates', foodId: 'pates', amount: 1500, unit: 'g' as const, receivedAt: addDays(today, -10), zone: 'placard' as const },
    { id: 'p-riz', foodId: 'riz', amount: 2000, unit: 'g' as const, receivedAt: addDays(today, -10), zone: 'placard' as const },
    { id: 'p-lentilles', foodId: 'lentilles-corail', amount: 1000, unit: 'g' as const, receivedAt: addDays(today, -10), zone: 'placard' as const },
    { id: 'p-pesto', foodId: 'pesto', amount: 200, unit: 'g' as const, receivedAt: addDays(today, -5), zone: 'placard' as const },
    { id: 'p-pois-chiches', foodId: 'pois-chiches', amount: 3, unit: 'piece' as const, receivedAt: addDays(today, -10), zone: 'placard' as const },
    { id: 'p-puree-tomate', foodId: 'puree-tomate', amount: 800, unit: 'g' as const, receivedAt: addDays(today, -10), zone: 'placard' as const },
    { id: 'p-lait-coco', foodId: 'lait-coco', amount: 600, unit: 'ml' as const, receivedAt: addDays(today, -10), zone: 'placard' as const },
    { id: 'p-oignon', foodId: 'oignon', amount: 6, unit: 'piece' as const, receivedAt: addDays(today, -6), zone: 'placard' as const },
    { id: 'p-carotte', foodId: 'carotte', amount: 1000, unit: 'g' as const, receivedAt: addDays(today, -3), zone: 'frigo' as const },
    { id: 'p-amandes', foodId: 'amandes', amount: 250, unit: 'g' as const, receivedAt: addDays(today, -12), zone: 'placard' as const },
    { id: 'p-beurre-cacahuete', foodId: 'beurre-cacahuete', amount: 350, unit: 'g' as const, receivedAt: addDays(today, -12), zone: 'placard' as const },
    { id: 'p-soja-texture', foodId: 'soja-texture', amount: 500, unit: 'g' as const, receivedAt: addDays(today, -12), zone: 'placard' as const },
    { id: 'p-udon', foodId: 'udon', amount: 600, unit: 'g' as const, receivedAt: addDays(today, -12), zone: 'placard' as const },
  ];

  const sides = [
    // Montre exactement la saisie libre en grammes : 80 g de skyr au lieu de 100 g !
    { id: 'side-1', date: today, foodId: 'skyr', amount: 80, unit: 'g' as const },
    { id: 'side-2', date: today, foodId: 'banane', amount: 1, unit: 'piece' as const },
    { id: 'side-3', date: today, foodId: 'amandes', amount: 25, unit: 'g' as const },
    { id: 'side-4', date: addDays(today, -1), foodId: 'skyr', amount: 1, unit: 'piece' as const },
    { id: 'side-5', date: addDays(today, -1), foodId: 'pomme', amount: 1, unit: 'piece' as const },
    { id: 'side-6', date: addDays(today, -2), foodId: 'skyr', amount: 120, unit: 'g' as const },
  ];

  const weights = [
    { id: 'w-1', date: addDays(today, -21), kg: 75.1 },
    { id: 'w-2', date: addDays(today, -17), kg: 74.8 },
    { id: 'w-3', date: addDays(today, -13), kg: 74.9 },
    { id: 'w-4', date: addDays(today, -9), kg: 74.5 },
    { id: 'w-5', date: addDays(today, -5), kg: 74.3 },
    { id: 'w-6', date: addDays(today, -2), kg: 74.1 },
    { id: 'w-7', date: today, kg: 74.0 },
  ];

  return {
    customFoods: [],
    stock: { purchases, adjustments: [] },
    recipes,
    plan: { batches, slots },
    journal: { sides, weights },
    shopping: {
      manualItems: [
        { id: 'man-1', name: 'Papier cuisson', checked: false },
      ],
      recurring: [
        { id: 'rec-skyr', foodId: 'skyr', amount: 8, unit: 'piece' },
        { id: 'rec-banane', foodId: 'banane', amount: 6, unit: 'piece' },
        { id: 'rec-oeuf', foodId: 'oeuf', amount: 12, unit: 'piece' },
      ],
      checkedAutoKeys: [],
    },
    settings,
  };
}
