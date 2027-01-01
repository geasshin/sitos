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

const COOKING_UNIT_EQUIV: { re: RegExp; factor: number; unit: Unit; vague?: boolean }[] = [
  { re: /^(?:kg|kilogrammes?|kh)$/i, factor: 1000, unit: 'g' },
  { re: /^(?:g|gr|grammes?)$/i, factor: 1, unit: 'g' },
  { re: /^(?:mg)$/i, factor: 0.001, unit: 'g' },
  { re: /^(?:l|litres?)$/i, factor: 1000, unit: 'ml' },
  { re: /^(?:dl|d[eé]cilitres?)$/i, factor: 100, unit: 'ml' },
  { re: /^(?:cl|centilitres?)$/i, factor: 10, unit: 'ml' },
  { re: /^(?:ml|millilitres?)$/i, factor: 1, unit: 'ml' },
  {
    re: /^(?:c\.?\s*[aà]\s*(?:s\.?|soupe)|cas|cs|cuill[eè]res?\s+[aà]\s+soupe)(?:\s+(?:rases?|bomb[eé]es?|pleines?))?$/i,
    factor: 15,
    unit: 'g',
  },
  {
    re: /^(?:c\.?\s*[aà]\s*(?:c\.?|caf[eé])|cac|cc|cuill[eè]res?\s+[aà]\s+caf[eé])(?:\s+(?:rases?|bomb[eé]es?|pleines?))?$/i,
    factor: 5,
    unit: 'g',
  },
  { re: /^(?:pinc[eé]es?)$/i, factor: 1, unit: 'g' },
  { re: /^(?:noix)$/i, factor: 10, unit: 'g' },
  { re: /^(?:petits?\s+verres?)$/i, factor: 100, unit: 'ml', vague: true },
  { re: /^(?:verres?)$/i, factor: 200, unit: 'ml', vague: true },
  { re: /^(?:tasses?)$/i, factor: 240, unit: 'ml', vague: true },
];

const LIQUID_HINT =
  /\b(lait|eau|bouillon|huile|vinaigre|sauce|creme|crème|vin|jus|sirop|mirin|sriracha|biere|bière|cafe|café|cidre|miel|fleur\s+d['’]oranger|extrait\s+de\s+vanille|ar[oô]me\s+de\s+vanille|citron)\b/i;

const QUERY_STOP_WORDS = new Set([
  'de',
  'du',
  'la',
  'le',
  'les',
  'des',
  'un',
  'une',
  'd',
  'l',
  'en',
  'au',
  'aux',
  'et',
  'ou',
  'a',
  'par',
  'sur',
  'pour',
  'avec',
  'sans',
  'dans',
  'qui',
  'est',
  'bio',
  'frais',
  'fraiche',
  'cru',
  'crue',
  'cuit',
  'cuite',
  'cuits',
  'cuites',
  'tiede',
  'tiedes',
  'chaud',
  'chaude',
  'froid',
  'froide',
  'mou',
  'molle',
  'fondu',
  'fondue',
  'pommade',
  'rase',
  'rases',
  'bombe',
  'bombee',
  'pleine',
  'facultatif',
  'facultative',
  'optionnel',
  'optionnelle',
  'environ',
  'finement',
  'emince',
  'emincee',
  'eminces',
  'emincees',
  'hache',
  'hachee',
  'rape',
  'rapee',
  'rapees',
  'battu',
  'battue',
  'coupe',
  'coupee',
  'coupes',
  'ecrase',
  'ecrasee',
  'ecrases',
  'concasse',
  'concasses',
  'concassees',
  'denoyaute',
  'denoyautee',
  'denoyautees',
  'petit',
  'petite',
  'petits',
  'petites',
  'gros',
  'grosse',
  'grand',
  'grande',
  'poele',
  'poelee',
  'tres',
  'non',
  'bouillante',
  'extra',
  'pre',
  'grille',
  'grillee',
  'presses',
  'presse',
  'doux',
  'douce',
  'fin',
  'fine',
  'long',
  'type',
  'standard',
  'peu',
  'tous',
  'tes',
  'variable',
  'quantite',
  'plaque',
  'dessus',
  'pate',
  'garniture',
  'finition',
]);

function hasWord(norm: string, word: string): boolean {
  return new RegExp(`(?:^|\\s)${word}(?:\\s|$)`).test(norm);
}

function hasPhrase(norm: string, phrase: string): boolean {
  return new RegExp(`(?:^|\\s)${phrase}(?:\\s|$)`).test(norm);
}

function toBaseMetric(value: number, rawUnit: string): { amount: number; unit: Unit } {
  const u = rawUnit.toLowerCase();
  if (u === 'kg' || u === 'kh' || u.startsWith('kilogram')) return { amount: value * 1000, unit: 'g' };
  if (u === 'mg') return { amount: value * 0.001, unit: 'g' };
  if (u === 'g' || u === 'gr' || u.startsWith('gram')) return { amount: value, unit: 'g' };
  if (u === 'l' || u.startsWith('litr')) return { amount: value * 1000, unit: 'ml' };
  if (u === 'dl' || u.startsWith('d')) return { amount: value * 100, unit: 'ml' };
  if (u === 'cl' || u.startsWith('centilitr')) return { amount: value * 10, unit: 'ml' };
  return { amount: value, unit: 'ml' };
}

function extractMetricFromText(text: string): { amount: number; unit: Unit } | null {
  const s = text.trim();
  if (!s) return null;

  // Plage avec unité sur les deux bornes : "750g-1kg"
  const dualRange = s.match(
    /(?:~|≈|environ\s+)?(\d+(?:[.,]\d+)?)\s*(kg|kh|g|gr|l|dl|cl|ml)\s*(?:[-–]|à|a|ou)\s*(\d+(?:[.,]\d+)?)\s*(kg|kh|g|gr|l|dl|cl|ml)\b/i,
  );
  if (dualRange) {
    const a = toBaseMetric(parseFloat(dualRange[1].replace(',', '.')), dualRange[2]);
    const b = toBaseMetric(parseFloat(dualRange[3].replace(',', '.')), dualRange[4]);
    if (a.unit === b.unit && Number.isFinite(a.amount) && Number.isFinite(b.amount)) {
      return { amount: (a.amount + b.amount) / 2, unit: a.unit };
    }
  }

  // Plage avec unité en fin : "60 à 80 g", "5–10 cl", "~60-80 ml"
  const singleRange = s.match(
    /(?:~|≈|environ\s+)?(\d+(?:[.,]\d+)?)\s*(?:[-–]|à|a|ou)\s*(\d+(?:[.,]\d+)?)\s*(kg|kh|g|gr|l|dl|cl|ml)\b/i,
  );
  if (singleRange) {
    const a = parseFloat(singleRange[1].replace(',', '.'));
    const b = parseFloat(singleRange[2].replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return toBaseMetric((a + b) / 2, singleRange[3]);
    }
  }

  // Valeur simple explicite : "400 ml", "~125 g", "≈ 4 g", "7 g"
  const simple = s.match(/(?:^|[\s(,;~≈])(\d+(?:[.,]\d+)?)\s*(kg|kh|g|gr|l|dl|cl|ml)\b/i);
  if (simple) {
    const v = parseFloat(simple[1].replace(',', '.'));
    if (Number.isFinite(v) && v > 0) {
      return toBaseMetric(v, simple[2]);
    }
  }

  return null;
}

function parseNumericPrefix(str: string): { value: number; unitOverride?: Unit; rest: string } | null {
  const s = str.trim();
  if (!s) return null;

  const first = s[0];
  if (first in UNICODE_FRACTIONS) {
    return { value: UNICODE_FRACTIONS[first], rest: s.slice(1).trim() };
  }

  // "1 demi bloc", "un demi citron", "une demi gousse"
  const halfWord = s.match(/^(?:1|un|une)\s+demi(?:e)?[-\s]+(.*)$/i);
  if (halfWord) {
    return { value: 0.5, rest: halfWord[1].trim() };
  }

  // Plage avec unité sur chaque borne : "750g-1kg de carottes" ou "750g-1kh de carottes"
  const dualRange = s.match(
    /^(\d+(?:[.,]\d+)?)\s*(kg|kh|g|gr|l|dl|cl|ml)\s*(?:[-–]|à|a|ou)\s*(\d+(?:[.,]\d+)?)\s*(kg|kh|g|gr|l|dl|cl|ml)\b\s*(?:de\s+|d['’])?(.*)$/i,
  );
  if (dualRange) {
    const a = toBaseMetric(parseFloat(dualRange[1].replace(',', '.')), dualRange[2]);
    const b = toBaseMetric(parseFloat(dualRange[3].replace(',', '.')), dualRange[4]);
    if (a.unit === b.unit && Number.isFinite(a.amount) && Number.isFinite(b.amount)) {
      return { value: (a.amount + b.amount) / 2, unitOverride: a.unit, rest: dualRange[5].trim() };
    }
  }

  const frac = s.match(/^(\d+)\s*\/\s*(\d+)\b(.*)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den > 0) return { value: num / den, rest: frac[3].trim() };
  }

  const mixed = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:[-–à]|ou|et)\s*(\d+(?:[.,]\d+)?)\b(.*)$/i);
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

export interface MatchFoodContext {
  unit?: Unit;
  amount?: number;
  raw?: string;
}

export interface MatchedFoodCandidate {
  food: Food;
  score: number;
}

function resolveCulinaryAlias(
  norm: string,
  foodsById: Map<string, Food>,
  context?: MatchFoodContext,
): Food | null {
  const rawNorm = context?.raw ? normalizeText(context.raw) : '';
  const pick = (...ids: string[]): Food | null => {
    for (const id of ids) {
      const found = foodsById.get(id);
      if (found) return found;
    }
    return null;
  };

  // Eau de fleur d'oranger (avant eau & fleur)
  if (hasWord(norm, 'fleur') && hasWord(norm, 'oranger')) {
    return pick('core-eau-fleur-oranger');
  }

  // Bouillon : liquide par défaut, cube si mentionné ou unité pièce (<= 6)
  if (hasWord(norm, 'bouillon')) {
    const isCube =
      hasWord(norm, 'cube') ||
      hasWord(rawNorm, 'cube') ||
      (context?.unit === 'piece' && (context.amount ?? 1) <= 6);
    if (isCube) {
      if (hasWord(norm, 'volaille') || hasWord(norm, 'poulet')) {
        return pick('core-bouillon-volaille', 'core-bouillon-legumes');
      }
      return pick('core-bouillon-legumes', 'core-bouillon-volaille');
    }
    return pick('core-bouillon-liquide', 'ciqual-25948');
  }

  // Eau seule / eau tiède / eau chaude / eau de cuisson
  if (
    hasWord(norm, 'eau') &&
    !hasWord(norm, 'vie') &&
    !hasWord(norm, 'fleur') &&
    !hasWord(norm, 'oranger') &&
    !hasWord(norm, 'bouillon') &&
    !hasWord(norm, 'vin')
  ) {
    const meaningful = norm
      .split(' ')
      .filter(
        (t) =>
          t.length >= 2 &&
          !QUERY_STOP_WORDS.has(t) &&
          !['cuisson', 'robinet', 'minerale', 'filtree', 'glacee', 'temperature', 'ambiante', 'liant', 'indispensable', 'fraiche'].includes(t),
      );
    if (meaningful.length === 1 && meaningful[0] === 'eau') {
      return pick('core-eau');
    }
  }

  // Beurre de cacahuète avant beurre
  if (hasPhrase(norm, 'beurre de cacahuete') || hasPhrase(norm, 'beurre cacahuete')) {
    return pick('beurre-cacahuete');
  }

  // Sauces soja
  if (hasPhrase(norm, 'sauce soja') && (hasWord(norm, 'sucree') || hasWord(norm, 'sucre'))) {
    return pick('soja-sucre');
  }
  if (hasPhrase(norm, 'sauce soja')) {
    return pick('soja-sale');
  }

  // Sucres
  if (hasPhrase(norm, 'sucre vanille')) return pick('core-sucre-vanille');
  if (hasPhrase(norm, 'sucre glace')) return pick('core-sucre-glace');
  if (hasPhrase(norm, 'sucre roux') || hasWord(norm, 'cassonade')) return pick('cassonade');

  // Chocolat & cacao
  if (hasWord(norm, 'pepite') || hasWord(norm, 'pepites')) {
    if (hasWord(norm, 'chocolat')) return pick('core-pepites-chocolat');
  }
  if (hasPhrase(norm, 'chocolat en poudre')) return pick('chocolat-poudre', 'cacao');
  if (hasWord(norm, 'cacao')) return pick('cacao', 'chocolat-poudre');

  // Vanille
  if (hasWord(norm, 'vanille') && !hasWord(norm, 'sucre')) {
    return pick('core-extrait-vanille');
  }

  // Jaune d'œuf (avant œuf)
  if (hasWord(norm, 'jaune') && (hasWord(norm, 'oeuf') || hasWord(norm, 'oeufs'))) {
    return pick('core-jaune-oeuf');
  }

  // Farines
  if (hasWord(norm, 'farine')) {
    if (hasWord(norm, 'complete')) return pick('core-farine-complete', 'farine');
    if (hasWord(norm, 'sarrasin')) return pick('core-farine-sarrasin', 'farine');
    return pick('farine');
  }

  // Huiles
  if (hasWord(norm, 'huile')) {
    if (hasWord(norm, 'sesame')) return pick('core-huile-sesame', 'huile-olive');
    if (hasWord(norm, 'colza')) return pick('core-huile-colza', 'huile-olive');
    if (hasWord(norm, 'tournesol')) return pick('core-huile-tournesol', 'huile-olive');
    if (hasWord(norm, 'coco')) return pick('core-huile-coco', 'huile-olive');
    return pick('huile-olive');
  }

  // Levures & bicarbonate
  if (hasWord(norm, 'bicarbonate')) return pick('core-bicarbonate');
  if (hasWord(norm, 'levure')) {
    if (hasWord(norm, 'chimique')) return pick('core-levure-chimique');
    if (
      hasWord(norm, 'boulangere') ||
      hasWord(norm, 'boulanger') ||
      hasWord(norm, 'seche') ||
      hasWord(norm, 'fraiche')
    ) {
      return pick('core-levure-boulangere', 'levure');
    }
  }

  // Tomates
  if (hasWord(norm, 'concentre') && (hasWord(norm, 'tomate') || hasWord(norm, 'tomates'))) {
    return pick('concentre-tomate');
  }
  if (
    (hasWord(norm, 'pulpe') || hasWord(norm, 'coulis') || hasWord(norm, 'puree')) &&
    (hasWord(norm, 'tomate') || hasWord(norm, 'tomates'))
  ) {
    return pick('puree-tomate');
  }
  if ((hasWord(norm, 'tomate') || hasWord(norm, 'tomates')) && (hasWord(norm, 'cerise') || hasWord(norm, 'cerises'))) {
    return pick('tomates-cerises');
  }
  if ((hasWord(norm, 'tomate') || hasWord(norm, 'tomates')) && (hasWord(norm, 'sechee') || hasWord(norm, 'sechees'))) {
    return pick('core-tomates-sechees');
  }
  if ((hasWord(norm, 'tomate') || hasWord(norm, 'tomates')) && (hasWord(norm, 'pelee') || hasWord(norm, 'pelees'))) {
    return pick('core-tomates-pelees');
  }
  if (
    (hasWord(norm, 'tomate') || hasWord(norm, 'tomates')) &&
    !hasWord(norm, 'sauce')
  ) {
    return pick('core-tomate');
  }

  // Légumineuses & protéines végétales
  if ((hasWord(norm, 'pois') || hasWord(norm, 'poids')) && (hasWord(norm, 'chiche') || hasWord(norm, 'chiches'))) {
    return pick('pois-chiches');
  }
  if ((hasWord(norm, 'haricot') || hasWord(norm, 'haricots')) && (hasWord(norm, 'rouge') || hasWord(norm, 'rouges'))) {
    return pick('haricots-rouges');
  }
  if (hasPhrase(norm, 'proteines de soja') || hasPhrase(norm, 'soja texture')) {
    return pick('soja-texture');
  }
  if (hasWord(norm, 'lentille') || hasWord(norm, 'lentilles')) {
    if (hasWord(norm, 'corail')) return pick('lentilles-corail');
    if (hasWord(norm, 'beluga')) return pick('core-lentilles-beluga');
    return pick('lentilles-vertes');
  }

  // Lait & crème
  if (hasPhrase(norm, 'lait de coco') || hasPhrase(norm, 'lait coco')) return pick('lait-coco');
  if (hasPhrase(norm, 'lait avoine') || hasPhrase(norm, 'lait d avoine')) return pick('core-lait-avoine');
  if (hasPhrase(norm, 'lait amande') || hasPhrase(norm, 'lait d amande')) return pick('core-lait-amande');
  if (hasPhrase(norm, 'lait entier')) return pick('core-lait-entier', 'lait');
  if (hasPhrase(norm, 'lait concentre')) return pick('core-lait-concentre');
  if (hasWord(norm, 'lait')) return pick('lait');
  if (hasPhrase(norm, 'creme liquide') || hasPhrase(norm, 'creme entiere')) return pick('creme');
  if (hasPhrase(norm, 'creme fraiche')) return pick('core-creme-fraiche-epaisse', 'creme');
  if (hasWord(norm, 'creme') && !hasWord(norm, 'soja')) return pick('creme');

  // Fromages & yaourt
  if (hasPhrase(norm, 'vache qui rit') || hasPhrase(norm, 'fromage fondu')) {
    return pick('core-fromage-fondu');
  }
  if (hasWord(norm, 'yaourt') && hasWord(norm, 'grec')) return pick('core-yaourt-grec', 'yaourt');
  if (hasWord(norm, 'yaourt')) return pick('yaourt');
  if (hasWord(norm, 'feta')) return pick('feta');
  if (hasWord(norm, 'mozzarella') || hasWord(norm, 'mozza')) return pick('mozzarella');
  if (hasWord(norm, 'parmesan')) return pick('core-parmesan');

  // Vinaigres (AVANT riz, cidre, etc.)
  if (hasPhrase(norm, 'vinaigre de riz') || hasPhrase(norm, 'vinaigre riz')) return pick('core-vinaigre-riz');
  if (hasWord(norm, 'balsamique')) return pick('core-vinaigre-balsamique');
  if (hasPhrase(norm, 'vinaigre de cidre') || hasPhrase(norm, 'vinaigre cidre')) return pick('core-vinaigre-cidre');

  // Riz, semoule & pâtes
  if (hasWord(norm, 'riz')) {
    if (hasWord(norm, 'rond') || hasWord(norm, 'sushi') || hasWord(norm, 'dessert')) {
      return pick('core-riz-sushi', 'riz');
    }
    if (hasWord(norm, 'basmati')) return pick('core-riz-basmati', 'riz');
    if (hasWord(norm, 'complet')) return pick('core-riz-complet', 'riz');
    return pick('riz');
  }
  if (hasWord(norm, 'semoule')) return pick('semoule');
  if (hasWord(norm, 'udon')) return pick('udon');
  if (hasWord(norm, 'maizena') || hasPhrase(norm, 'fecule de mais') || hasWord(norm, 'fecule')) {
    return pick('core-maizena');
  }
  if (hasWord(norm, 'chapelure')) return pick('chapelure');
  if (hasPhrase(norm, 'pain blanc') || hasWord(norm, 'baguette')) return pick('core-baguette');

  // Pommes de terre vs pomme
  if (hasPhrase(norm, 'pomme de terre') || hasPhrase(norm, 'pommes de terre')) {
    return pick('pommes-de-terre');
  }
  if (hasWord(norm, 'pomme') || hasWord(norm, 'pommes')) return pick('pomme');

  // Légumes usuels
  if (hasWord(norm, 'poireau') || hasWord(norm, 'poireaux')) return pick('poireau');
  if (hasWord(norm, 'oignons') && hasWord(norm, 'frits')) return pick('oignons-frits');
  if (hasWord(norm, 'oignon') && hasWord(norm, 'rouge')) return pick('core-oignon-rouge', 'oignon');
  if (hasWord(norm, 'oignon') && hasWord(norm, 'nouveau')) return pick('core-oignon-nouveau', 'oignon');
  if (hasWord(norm, 'oignon') || hasWord(norm, 'oignons')) return pick('oignon');
  if (hasWord(norm, 'echalote') || hasWord(norm, 'echalotes')) return pick('echalote');
  if (hasWord(norm, 'ail')) return pick('core-ail');
  if (hasWord(norm, 'poivron') && hasWord(norm, 'jaune')) return pick('core-poivron-jaune', 'poivron');
  if (hasWord(norm, 'poivron') && hasWord(norm, 'vert')) return pick('core-poivron-vert', 'poivron');
  if (hasWord(norm, 'poivron') || hasWord(norm, 'poivrons')) return pick('poivron');
  if (hasWord(norm, 'courgette') || hasWord(norm, 'courgettes')) return pick('courgette');
  if (hasWord(norm, 'concombre') || hasWord(norm, 'concombres')) return pick('concombre');
  if (hasWord(norm, 'carotte') || hasWord(norm, 'carottes')) return pick('carotte');
  if (hasWord(norm, 'potimarron')) return pick('potimarron');
  if (hasWord(norm, 'chou') && hasWord(norm, 'rouge')) return pick('chou-rouge');
  if (hasWord(norm, 'salade') || hasWord(norm, 'laitue')) return pick('core-laitue');
  if (hasWord(norm, 'olive') || hasWord(norm, 'olives')) {
    if (hasWord(norm, 'noire') || hasWord(norm, 'noires')) return pick('core-olives-noires', 'olives');
    return pick('olives');
  }

  // Fruits & noix
  if (hasWord(norm, 'citron') && hasWord(norm, 'vert')) return pick('core-citron-vert', 'citron');
  if (hasWord(norm, 'citron')) return pick('citron');
  if (hasWord(norm, 'pistache') || hasWord(norm, 'pistaches')) return pick('core-pistaches');
  if (hasWord(norm, 'amande') || hasWord(norm, 'amandes')) return pick('amandes');

  // Viandes / œufs
  if (hasWord(norm, 'poulet')) return pick('poulet');
  if (hasWord(norm, 'oeuf') || hasWord(norm, 'oeufs')) return pick('oeuf');

  // Condiments, épices, herbes & autres essentiels
  if (hasWord(norm, 'gelatine')) return pick('core-gelatine');
  if (hasWord(norm, 'zaatar')) return pick('core-zaatar');
  if (hasPhrase(norm, 'vin rouge')) return pick('core-vin-rouge');
  if (hasWord(norm, 'marjolaine')) return pick('core-marjolaine');
  if (hasWord(norm, 'glutamate')) return pick('core-glutamate');
  if (hasWord(norm, 'moutarde')) return pick('moutarde');
  if (hasPhrase(norm, 'herbes seches') || hasPhrase(norm, 'herbes de provence')) return pick('core-herbes-provence');
  if (hasWord(norm, 'persil')) return pick('core-persil-frais');
  if (hasWord(norm, 'thym')) return pick('core-thym');
  if (hasWord(norm, 'romarin')) return pick('core-romarin');
  if (hasPhrase(norm, 'graines de sesame') || hasWord(norm, 'sesame')) return pick('core-graines-sesame');
  if (hasWord(norm, 'gingembre')) return pick('core-gingembre-frais');
  if (hasWord(norm, 'curry') && !hasWord(norm, 'pate')) return pick('core-curry-poudre');
  if (hasWord(norm, 'curcuma')) return pick('core-curcuma');
  if (hasWord(norm, 'cumin')) return pick('core-cumin');
  if (hasWord(norm, 'paprika')) return pick('core-paprika');
  if (hasWord(norm, 'piment')) return pick('core-piment-espelette');
  if (hasWord(norm, 'sel') && !hasWord(norm, 'sans')) return pick('sel');
  if (hasWord(norm, 'poivre')) return pick('core-poivre-noir');
  if (hasWord(norm, 'sucre') && !hasWord(norm, 'sans') && !hasWord(norm, 'non')) return pick('sucre');
  if (hasWord(norm, 'beurre') && !hasWord(norm, 'cacahuete')) return pick('beurre');

  return null;
}

function tokenMatches(wordStem: string, queryStem: string): boolean {
  if (wordStem === queryStem) return true;
  if (queryStem.length >= 4 && wordStem.startsWith(queryStem)) return true;
  if (wordStem.length >= 4 && queryStem.startsWith(wordStem) && wordStem.length / queryStem.length >= 0.7) {
    return true;
  }
  return false;
}

export function bestFoodMatch(
  query: string,
  foods: Food[],
  context?: MatchFoodContext,
): MatchedFoodCandidate | null {
  const q = normalizeText(query);
  if (!q || q.length < 2) return null;

  const foodsById = new Map(foods.map((f) => [f.id, f]));
  const aliasFood = resolveCulinaryAlias(q, foodsById, context);
  if (aliasFood) {
    return { food: aliasFood, score: 130 };
  }

  const filteredTokens = q
    .split(' ')
    .filter((t) => t.length >= 2 && !QUERY_STOP_WORDS.has(t));
  const tokens = filteredTokens.length > 0 ? filteredTokens : q.split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0) return null;
  const qStems = tokens.map(stemFrToken);

  let best: MatchedFoodCandidate | null = null;
  for (const food of foods) {
    const norm = normalizeText(food.name);
    const allWords = norm.split(' ').filter(Boolean);
    const sigWords = allWords.filter((w) => w.length >= 2 && !QUERY_STOP_WORDS.has(w));
    const wStems = (sigWords.length > 0 ? sigWords : allWords).map(stemFrToken);
    const isCore = !food.id.startsWith('ciqual-');

    let score = 0;
    if (norm === q) {
      score = 120;
    } else if (wStems.length === qStems.length && wStems.every((ws, idx) => ws === qStems[idx])) {
      score = 112;
    } else if (norm.startsWith(q) && (norm.length === q.length || norm[q.length] === ' ')) {
      score = 88 - Math.min(20, (norm.length - q.length) * 0.4);
    } else {
      const qHits = qStems.filter((qs) => wStems.some((ws) => tokenMatches(ws, qs))).length;
      if (qHits === 0) continue;

      const fHits = wStems.filter((ws) => qStems.some((qs) => tokenMatches(ws, qs))).length;
      const recall = qHits / qStems.length;
      const precision = fHits / Math.max(1, wStems.length);

      // Le mot principal de l'aliment (premier mot significatif) doit matcher si la requête n'est pas exacte
      const primaryMatches = qStems.some((qs) => tokenMatches(wStems[0], qs));

      if (qHits === qStems.length) {
        score = 62 + precision * 26 - Math.min(18, Math.abs(norm.length - q.length) * 0.25);
        if (!primaryMatches) score -= 22;
      } else if (recall >= 0.5 && precision >= 0.5 && primaryMatches) {
        score = (recall * 0.55 + precision * 0.45) * 62;
      }
    }

    if (score > 0 && isCore) score += 16;
    if (score > (best?.score ?? 0)) {
      best = { food, score };
    }
  }

  return best && best.score >= 52 ? best : null;
}

type PackageKind =
  | 'boite'
  | 'brique'
  | 'pot'
  | 'bouteille'
  | 'sachet'
  | 'poignee'
  | 'tranche'
  | 'bloc'
  | 'boule'
  | 'paquet'
  | 'other';

function detectPackageKind(rawUnit: string): PackageKind {
  const u = normalizeText(rawUnit);
  if (u.startsWith('boit')) return 'boite';
  if (u.startsWith('briqu')) return 'brique';
  if (u.startsWith('pot')) return 'pot';
  if (u.startsWith('bouteill')) return 'bouteille';
  if (u.startsWith('sachet')) return 'sachet';
  if (u.startsWith('poign')) return 'poignee';
  if (u.startsWith('tranch')) return 'tranche';
  if (u.startsWith('bloc')) return 'bloc';
  if (u.startsWith('boul')) return 'boule';
  if (u.startsWith('paquet')) return 'paquet';
  return 'other';
}

const SPECIFIC_DEFAULT_AMOUNTS: Record<string, { amount: number; unit?: Unit }> = {
  'core-eau': { amount: 100, unit: 'ml' },
  'core-bouillon-liquide': { amount: 250, unit: 'ml' },
  'lait-coco': { amount: 200, unit: 'ml' },
  'beurre-cacahuete': { amount: 30, unit: 'g' },
  'concentre-tomate': { amount: 30, unit: 'g' },
  'puree-tomate': { amount: 200, unit: 'g' },
  'pesto': { amount: 30, unit: 'g' },
  'huile-olive': { amount: 15, unit: 'g' },
  'moutarde': { amount: 15, unit: 'g' },
  'soja-sale': { amount: 15, unit: 'ml' },
  'soja-sucre': { amount: 15, unit: 'ml' },
  'sel': { amount: 5, unit: 'g' },
  'core-poivre-noir': { amount: 2, unit: 'g' },
  'core-ail': { amount: 5, unit: 'g' },
  'core-herbes-provence': { amount: 5, unit: 'g' },
};

const SPICE_HINT_IDS = new Set([
  'sel',
  'core-poivre-noir',
  'core-curcuma',
  'core-cumin',
  'core-paprika',
  'core-paprika-fume',
  'core-curry-poudre',
  'core-piment-espelette',
  'core-cannelle',
  'core-muscade',
  'core-thym',
  'core-romarin',
  'core-origan',
  'core-herbes-provence',
  'core-marjolaine',
  'core-zaatar',
  'core-glutamate',
  'core-bicarbonate',
]);

/**
 * Quantité réaliste pour une ligne de recette sans unité métrique explicite.
 * Ne se base JAMAIS sur `food.pack.size` (format d'achat au supermarché),
 * sauf pour un contenant explicite (`boîte`, `brique`, `pot`, `bouteille`, `bloc`).
 */
export function defaultRecipeAmount(
  food: Food,
  amount: number,
  pkgKind?: PackageKind,
  hadExplicitNumber = false,
): { amount: number; unit: Unit } {
  const targetUnit: Unit = food.unit === 'ml' ? 'ml' : 'g';

  // Grand nombre nu saisi sans unité : ex. "250 de lentilles" -> 250 g
  if (hadExplicitNumber && amount >= 15) {
    return { amount: roundDisplay(amount, 0), unit: targetUnit };
  }

  const mult = hadExplicitNumber && amount > 0 ? amount : 1;

  if (pkgKind === 'boite' || pkgKind === 'brique' || pkgKind === 'pot' || pkgKind === 'bouteille') {
    const containerSize = Math.min(food.pack?.size ?? 200, 400);
    return { amount: roundDisplay(containerSize * mult, 0), unit: targetUnit };
  }
  if (pkgKind === 'bloc') {
    const blockSize = Math.min(food.pack?.size ?? 200, 400);
    return { amount: roundDisplay(blockSize * mult, 0), unit: targetUnit };
  }
  if (pkgKind === 'sachet') {
    return { amount: roundDisplay(10 * mult, 0), unit: 'g' };
  }
  if (pkgKind === 'poignee' || pkgKind === 'tranche') {
    return { amount: roundDisplay(30 * mult, 0), unit: 'g' };
  }

  const specific = SPECIFIC_DEFAULT_AMOUNTS[food.id];
  if (specific) {
    return {
      amount: roundDisplay(specific.amount * mult, 0),
      unit: specific.unit ?? targetUnit,
    };
  }
  if (SPICE_HINT_IDS.has(food.id)) {
    return { amount: roundDisplay(5 * mult, 0), unit: 'g' };
  }
  if (food.category === 'matières grasses') {
    return { amount: roundDisplay(15 * mult, 0), unit: targetUnit };
  }
  if (food.category === 'épicerie') {
    return { amount: roundDisplay(15 * mult, 0), unit: targetUnit };
  }
  if (food.category === 'sucré') {
    return { amount: roundDisplay(20 * mult, 0), unit: 'g' };
  }
  if (food.category === 'féculents' || food.category === 'légumineuses') {
    return { amount: roundDisplay(150 * mult, 0), unit: 'g' };
  }
  if (food.category === 'laitiers') {
    return { amount: roundDisplay(100 * mult, 0), unit: targetUnit };
  }
  if (food.category === 'boissons') {
    return { amount: roundDisplay(150 * mult, 0), unit: 'ml' };
  }
  // légumes / fruits / autres
  return { amount: roundDisplay(150 * mult, 0), unit: 'g' };
}

function cleanIngredientForMatching(rawName: string): { cleanName: string; extraNote?: string } {
  let s = rawName.trim();
  const notes: string[] = [];

  // Coupe après ". " explicatif
  const dotIdx = s.search(/\.\s+[A-ZÉÈÊÀÂÎÏÔÙÛÇ]/);
  if (dotIdx >= 3) {
    notes.push(s.slice(dotIdx + 2).trim());
    s = s.slice(0, dotIdx).trim();
  }

  // Coupe après " : " explicatif (sauf "Assaisonnement ... : ¼ c. à café de glutamate")
  const colonIdx = s.indexOf(' : ');
  if (colonIdx >= 3) {
    const before = s.slice(0, colonIdx).trim();
    const after = s.slice(colonIdx + 3).trim();
    if (/assaisonnement/i.test(before) && after.length >= 3) {
      s = after;
    } else {
      notes.push(after);
      s = before;
    }
  }

  // Coupe les clauses secondaires fréquentes
  const clauseMatch = s.match(
    /^(.*?)(?:,\s*(?:facultatif|optionnel|pour\s+|soit\s+|pas\s+|selon\s+|afin\s+|ajout[eé]|coup[eé]|r[aâ]p[eé]|press[eé]|finement|essuy[eé]|non\s+|moiti[eé])|\s+(?:ou|soit|jusqu['’][aà])\s+)(.+)$/i,
  );
  if (clauseMatch && clauseMatch[1].trim().length >= 3) {
    notes.push(clauseMatch[2].trim());
    s = clauseMatch[1].trim();
  }

  // Coupe un adjectif seul en fin après virgule (ex. ", facultatif")
  s = s.replace(/,\s*$/, '').trim();
  return {
    cleanName: s,
    extraNote: notes.length > 0 ? notes.join(' · ') : undefined,
  };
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
 * « 250 g de farine », « 2 c. à soupe d'huile d'olive », « 1/2 citron », « 3 œufs »,
 * « 20 cl lait de coco », « 1 boîte de lait de coco (400 ml) », « 1 filet d'huile d'olive ».
 */
export function parseIngredientLine(rawLine: string, foods: Food[]): ParsedIngredientLine {
  const raw = rawLine
    .replace(/^(?:[-•*▪︎+]\s*|\d+[.)]\s+)/, '')
    .trim();

  // Retire les préfixes optionnels en tête de ligne
  let main = raw
    .replace(/^(?:facultatif|optionnel)\s*[:\-–]\s*/i, '')
    .replace(/^\((?:facultatif|optionnel)\)\s*/i, '')
    .replace(/^dorure\s*:\s*/i, '')
    .replace(/^le\s+(?:jus|zeste)\s+d['’]/i, '')
    .trim();

  // Extraction d'éventuelles parenthèses explicatives et détection de poids/volume explicite dedans
  let note: string | undefined;
  let parenMetric: { amount: number; unit: Unit } | null = null;
  const parenMatches = Array.from(main.matchAll(/\(([^)]{2,80})\)/g));
  if (parenMatches.length > 0) {
    const notes: string[] = [];
    for (const pm of parenMatches) {
      const inner = pm[1].trim();
      const foundMetric = extractMetricFromText(inner);
      if (foundMetric && !parenMetric) parenMetric = foundMetric;
      notes.push(inner);
    }
    const withoutParens = main.replace(/\([^)]{2,80}\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (withoutParens.length >= 2) {
      main = withoutParens;
      note = notes.join(' · ');
    }
  }

  let amount = 1;
  let unit: Unit = 'piece';
  let namePart = main;
  let hadExplicitNumber = false;
  let foundUnit = false;
  let hasVagueUnit = false;
  let pkgKind: PackageKind | undefined;

  const parsedNum = parseNumericPrefix(main);
  if (parsedNum && parsedNum.value > 0) {
    hadExplicitNumber = true;
    amount = parsedNum.value;
    const rest = parsedNum.rest;

    if (parsedNum.unitOverride) {
      unit = parsedNum.unitOverride;
      namePart = rest.replace(/^(?:de\s+|d['’])/i, '').trim();
      foundUnit = true;
    } else {
      // Recherche d'unité culinaire en tête du reste (sans `\b` final qui échoue sur `é`)
      const unitMatch = rest.match(
        /^(kg|kilogrammes?|kh|g|gr|grammes?|mg|l|litres?|dl|d[eé]cilitres?|cl|centilitres?|ml|millilitres?|(?:c\.?\s*[aà]\s*(?:s\.?|soupe)|cas|cs|cuill[eè]res?\s+[aà]\s+soupe)(?:\s+(?:rases?|bomb[eé]es?|pleines?))?|(?:c\.?\s*[aà]\s*(?:c\.?|caf[eé])|cac|cc|cuill[eè]res?\s+[aà]\s+caf[eé])(?:\s+(?:rases?|bomb[eé]es?|pleines?))?|pinc[eé]es?|noix|petits?\s+verres?|verres?|tasses?)(?=[\s.,;:]|$)\.?\s*(?:de\s+|d['’])?(.*)$/i,
      );
      if (unitMatch) {
        const rawUnit = unitMatch[1].trim();
        const tail = unitMatch[2].trim();
        for (const eq of COOKING_UNIT_EQUIV) {
          if (eq.re.test(rawUnit)) {
            amount = parsedNum.value * eq.factor;
            unit = eq.unit;
            if (eq.vague) hasVagueUnit = true;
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
        // Cas particulier : "filet d'huile" (liquide ~10 ml) vs "2 filets de poulet" (pièces)
        const filetMatch = rest.match(/^filets?\s+(?:de\s+|d['’])?(.*)$/i);
        if (filetMatch && LIQUID_HINT.test(filetMatch[1])) {
          amount = parsedNum.value * 10;
          unit = 'ml';
          namePart = filetMatch[1].trim();
          foundUnit = true;
        }
      }

      if (!foundUnit) {
        // Conditionnements sans conversion stricte (gousse, boule, bloc, boîte, sachet…)
        const pkgMatch = rest.match(
          /^(?:(?:petits?|petites?|gros|grosses?|grands?|grandes?)\s+)?(gousses?|tranches?|bo[iî]tes?|sachets?|pots?|brins?|feuilles?|tiges?|branches?|morceaux?|filets?|pav[eé]s?|escalopes?|bouquets?|bottes?|briques?|bouteilles?|rouleaux?|paquets?|poign[eé]es?|boules?|blocs?|portions?|x)\s+(?:de\s+|d['’])?(.*)$/i,
        );
        if (pkgMatch && pkgMatch[2].trim().length >= 2) {
          pkgKind = detectPackageKind(pkgMatch[1]);
          namePart = pkgMatch[2].trim();
          unit = 'piece';
        } else {
          namePart = rest.replace(/^(?:de\s+|d['’])/i, '').trim();
          unit = 'piece';
        }
      }
    }
  } else {
    // Cas : "Sucre, 60 à 80 g selon l'accompagnement"
    const commaMetric = main.match(/^([^,]{2,40}),\s*(.+)$/);
    if (commaMetric) {
      const m = extractMetricFromText(commaMetric[2]);
      if (m) {
        amount = m.amount;
        unit = m.unit;
        hadExplicitNumber = true;
        foundUnit = true;
        namePart = commaMetric[1].trim();
        note = [commaMetric[2].trim(), note].filter(Boolean).join(' · ');
      }
    }

    if (!foundUnit) {
      const stripped = main
        .replace(/^(?:quelques?|un\s+peu\s+de|un\s+filet\s+d['’]|une\s+pinc[eé]e\s+de)\s+/i, '')
        .trim();
      if (/^un\s+filet\s+d['’]/i.test(main) && LIQUID_HINT.test(stripped)) {
        amount = 10;
        unit = 'ml';
        foundUnit = true;
        hadExplicitNumber = true;
      } else {
        amount = 1;
        unit = 'piece';
      }
      namePart = stripped;
    }
  }

  // Si une parenthèse précise le poids/volume exact et que la ligne avait une unité floue ou aucune unité
  if (parenMetric && (!foundUnit || hasVagueUnit)) {
    amount = parenMetric.amount;
    unit = parenMetric.unit;
    foundUnit = true;
    hadExplicitNumber = true;
  }

  const { cleanName, extraNote } = cleanIngredientForMatching(namePart || main);
  const finalNote = [note, extraNote].filter(Boolean).join(' · ') || undefined;

  const candidate =
    bestFoodMatch(cleanName, foods, { unit, amount, raw }) ??
    bestFoodMatch(namePart || main, foods, { unit, amount, raw });
  const food = candidate?.food ?? null;

  // Normalisation cohérente de l'unité et des quantités par défaut avec l'aliment trouvé
  if (food) {
    if (food.unit === 'ml' && unit === 'g' && foundUnit) {
      unit = 'ml';
    } else if (unit === 'piece' && !foundUnit) {
      const keepAsPiece =
        Boolean(food.gramsPerUnit) &&
        hadExplicitNumber &&
        amount < 15 &&
        (!pkgKind || pkgKind === 'sachet' || pkgKind === 'tranche' || pkgKind === 'other');

      if (!keepAsPiece) {
        const def = defaultRecipeAmount(food, amount, pkgKind, hadExplicitNumber);
        amount = def.amount;
        unit = def.unit;
      }
    }
  }

  return {
    raw,
    name: (cleanName || namePart || main).trim(),
    amount: roundDisplay(Math.max(0.25, amount), unit === 'piece' ? 2 : 0),
    unit,
    note: finalNote,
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

    const hasExplicitAmount = typeof item.amount === 'number' && Number.isFinite(item.amount) && item.amount > 0;
    let unit: Unit =
      item.unit === 'ml' || item.unit === 'g' || item.unit === 'piece' ? item.unit : 'g';
    let amount = hasExplicitAmount
      ? roundDisplay(item.amount!, unit === 'piece' ? 2 : 0)
      : unit === 'piece'
        ? 1
        : 100;

    const candidate =
      bestFoodMatch(label, workingFoods, { unit, amount, raw: item.raw ?? undefined }) ??
      (item.raw ? bestFoodMatch(item.raw, workingFoods, { unit, amount, raw: item.raw }) : null);

    if (candidate) {
      const food = candidate.food;
      if (food.unit === 'ml' && unit === 'g') {
        unit = 'ml';
      } else if (unit === 'piece' && !food.gramsPerUnit) {
        const def = defaultRecipeAmount(food, amount, undefined, hasExplicitAmount);
        amount = def.amount;
        unit = def.unit;
      } else if (!hasExplicitAmount && food.unit !== 'piece') {
        const def = defaultRecipeAmount(food, 1, undefined, false);
        amount = def.amount;
        unit = def.unit;
      }
      matched.push({
        foodId: food.id,
        amount,
        unit,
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

export function parseServingsCount(
  raw?: string | number | null,
  fallbackText?: string,
): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) return Math.round(raw);
  if (typeof raw === 'string') {
    const m = raw.match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 24) return n;
    }
  }
  if (fallbackText) {
    const m = fallbackText.match(
      /\bpour\s+(\d+)(?=\s*(?:personnes?|portions?|repas|buns?|galettes?|manakish|parts?|pers\.?)?(?:$|[\n,\-–(]))/i,
    );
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

function isNonIngredientLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.endsWith(':')) return true;
  const norm = normalizeText(trimmed);
  if (/^(?:assaisonner|assaissoner|optionnel|facultatif|epices)$/.test(norm)) return true;
  // Phrase descriptive longue sans quantité initiale (ex. "Recette simple et crémeuse... Pour 2 repas...")
  if (trimmed.length > 80 && trimmed.includes('. ') && /^recette\b/i.test(trimmed)) return true;
  if (trimmed.length > 90 && !/^\d/.test(trimmed) && trimmed.includes('. ')) return true;
  return false;
}

export interface ConvertedSyllogeRecipe {
  recipe: Recipe;
  duplicateOf?: string;
  matchedExistingId?: string;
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
  const existingByExternal = new Map(
    existingRecipes
      .filter((r) => Boolean(r.externalId))
      .map((r) => [r.externalId!, r]),
  );
  const existingByName = new Map(existingRecipes.map((r) => [normalizeText(r.name), r]));

  return rows.map((row) => {
    const externalId = `sylloge:${row.id}`;
    const normTitle = normalizeText(row.title);
    const existingMatch = existingByExternal.get(externalId) ?? existingByName.get(normTitle);
    const duplicateOf = existingMatch?.name;
    const matchedExistingId = existingMatch?.id;

    const d = row.details ?? {};
    const rawIngText = typeof d.ingredients === 'string' ? d.ingredients : '';
    const dishType = normalizeDishType(typeof d.dish === 'string' ? d.dish : undefined);
    const portions = parseServingsCount(
      typeof d.servings === 'string' || typeof d.servings === 'number' ? d.servings : undefined,
      `${row.title}\n${rawIngText}`,
    );
    const prepMinutes = parseDurationMinutes(
      typeof d.prepTime === 'string' ? d.prepTime : undefined,
      typeof d.cookTime === 'string' ? d.cookTime : undefined,
    );

    const ingLines = rawIngText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => !isNonIngredientLine(l));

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
      matchedExistingId,
      matchedCount,
      unmatchedCount,
      newCustomFoods,
    };
  });
}

export function matchReceiptItemsToOrderLines(items: AiReceiptItem[], foods: Food[]): ParsedOrderLine[] {
  return items.map((item) => {
    const candidate =
      bestFoodMatch(item.name, foods, { unit: item.unit as Unit | undefined, amount: item.amount, raw: item.rawLabel }) ??
      bestFoodMatch(item.rawLabel, foods, { unit: item.unit as Unit | undefined, amount: item.amount, raw: item.rawLabel });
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
