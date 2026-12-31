/** Normalisation tolérante aux accents, ligatures (œ/æ) et à la casse pour la recherche instantanée. */
export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Racinisation française légère pour le singulier/pluriel des ingrédients :
 * « courgettes » → « courgette », « poireaux » → « poireau », « tomates » → « tomate ».
 */
export function stemFrToken(token: string): string {
  if (token.length < 4) return token;
  if (token.endsWith('aux') && token.length >= 5) return `${token.slice(0, -3)}al`;
  if (token.endsWith('x') && token.length >= 5 && (token.endsWith('eaux') || token.endsWith('oux'))) {
    return token.slice(0, -1);
  }
  if (token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
