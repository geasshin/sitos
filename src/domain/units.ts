import type { Food, QuantityLine, Unit } from './types';

/**
 * Convertit n'importe quelle quantité (`g`, `ml` ou `piece`) en grammes équivalents
 * pour le calcul nutritionnel exact (Ciqual pour 100 g / 100 ml) et le stock.
 */
export function toGrams(food: Food | undefined, amount: number, unit: Unit): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (unit === 'g' || unit === 'ml') return amount;
  const weightPerPiece = food?.gramsPerUnit ?? 100;
  return amount * weightPerPiece;
}

/**
 * Convertit des grammes équivalents vers l'unité choisie.
 */
export function fromGrams(food: Food | undefined, grams: number, targetUnit: Unit): number {
  if (!Number.isFinite(grams) || grams <= 0) return 0;
  if (targetUnit === 'g' || targetUnit === 'ml') return grams;
  const weightPerPiece = food?.gramsPerUnit ?? 100;
  return grams / Math.max(1, weightPerPiece);
}

/**
 * Unités proposées pour un aliment donné : toujours `g` (ou `ml` pour liquides),
 * plus `piece` dès que l'aliment définit une pièce / un poids unitaire.
 */
export function availableUnits(food: Food | undefined): Unit[] {
  if (!food) return ['g', 'ml', 'piece'];
  const units: Unit[] = [];
  if (food.unit === 'piece' || food.gramsPerUnit) units.push('piece');
  if (food.unit === 'ml' || food.category === 'boissons') {
    units.push('ml');
    if (!units.includes('g')) units.push('g');
  } else {
    units.push('g');
  }
  return units;
}

/**
 * Valeur par défaut ergonomique quand on sélectionne un aliment pour la première fois.
 */
export function defaultQuantityFor(food: Food): { amount: number; unit: Unit } {
  if (food.unit === 'piece') return { amount: 1, unit: 'piece' };
  if (food.unit === 'ml') return { amount: 150, unit: 'ml' };
  if (food.category === 'matières grasses') return { amount: 15, unit: 'g' };
  if (food.category === 'épicerie') return { amount: 30, unit: 'g' };
  return { amount: 100, unit: 'g' };
}

/** Arrondi propre pour l'affichage (jamais de 124.9999999). */
export function roundDisplay(n: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function formatNumber(n: number, decimals = 0): string {
  const r = roundDisplay(n, decimals);
  return r.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

export function unitLabel(food: Food | undefined, unit: Unit, amount = 1): string {
  if (unit === 'g') return 'g';
  if (unit === 'ml') return 'ml';
  if (food?.piece) {
    return Math.abs(amount) > 1 ? food.piece[1] : food.piece[0];
  }
  return Math.abs(amount) > 1 ? 'pièces' : 'pièce';
}

export function formatQuantity(food: Food | undefined, amount: number, unit: Unit): string {
  if (unit === 'g') {
    if (amount >= 1000 && amount % 100 === 0) {
      return `${formatNumber(amount / 1000, 1)} kg`;
    }
    return `${formatNumber(amount, amount < 10 ? 1 : 0)} g`;
  }
  if (unit === 'ml') {
    if (amount >= 1000 && amount % 100 === 0) {
      return `${formatNumber(amount / 1000, 1)} L`;
    }
    return `${formatNumber(amount, 0)} ml`;
  }
  const qty = formatNumber(amount, amount % 1 === 0 ? 0 : 1);
  return `${qty} ${unitLabel(food, 'piece', amount)}`;
}

/** Affiche un stock exprimé en grammes dans l'unité la plus lisible pour l'aliment. */
export function formatGramsSmart(food: Food | undefined, grams: number): string {
  if (!food) return formatQuantity(undefined, grams, 'g');
  if (food.unit === 'piece' && food.gramsPerUnit) {
    const pieces = grams / food.gramsPerUnit;
    // Si c'est un compte propre (à 0.1 pièce près), on affiche en pièces, sinon en grammes !
    const nearHalf = Math.abs(pieces * 2 - Math.round(pieces * 2)) < 0.16;
    if (pieces >= 0.5 && nearHalf) {
      return formatQuantity(food, Math.round(pieces * 2) / 2, 'piece');
    }
    return `${formatQuantity(food, grams, 'g')}`;
  }
  if (food.unit === 'ml') {
    return formatQuantity(food, grams, 'ml');
  }
  return formatQuantity(food, grams, 'g');
}

export function scaleIngredients(lines: QuantityLine[], factor: number): QuantityLine[] {
  return lines.map((line) => ({
    ...line,
    amount: roundDisplay(line.amount * factor, line.unit === 'piece' ? 2 : 1),
  }));
}
