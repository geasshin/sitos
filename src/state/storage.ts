import { invoke } from '@tauri-apps/api/core';
import { createDemoData } from '../domain/demo';
import type { AppData, Recipe } from '../domain/types';

/** Convertit tout ancien statut de recette (ex. hérité v2) vers 'a-tester' ou 'validee'. */
export function normalizeRecipe(recipe: Recipe): Recipe {
  const status = recipe.status === 'a-tester' ? 'a-tester' : 'validee';
  return status === recipe.status ? recipe : { ...recipe, status };
}

export const COLLECTION_NAMES = [
  'foods',
  'stock',
  'recipes',
  'plan',
  'journal',
  'shopping',
  'settings',
] as const;

export type CollectionName = (typeof COLLECTION_NAMES)[number];

export const isNative = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export type RawDisk = Partial<Record<CollectionName, unknown>>;

/**
 * Supprime récursivement les propriétés valant `undefined` (Firestore les refuse
 * lors d'un `setDoc`) tout en préservant `null`, les booléens, nombres et dates.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function appDataToCollections(data: AppData): Record<CollectionName, unknown> {
  return {
    foods: data.customFoods,
    stock: data.stock,
    recipes: data.recipes,
    plan: data.plan,
    journal: data.journal,
    shopping: data.shopping,
    settings: data.settings,
  };
}

/**
 * Normalise un dictionnaire brut des 7 collections en `AppData` v2.
 * Retourne `isEmpty: true` si `settings.schemaVersion !== 2`.
 */
export function normalizeAppData(
  raw: RawDisk,
  today: string,
): { data: AppData; isEmpty: boolean } {
  const rawSettings = raw.settings as Partial<AppData['settings']> | undefined;

  if (!rawSettings || rawSettings.schemaVersion !== 2) {
    return {
      data: createDemoData(today),
      isEmpty: true,
    };
  }

  const fallback = createDemoData(today);
  return {
    isEmpty: false,
    data: {
      customFoods: Array.isArray(raw.foods) ? (raw.foods as AppData['customFoods']) : [],
      stock:
        raw.stock && typeof raw.stock === 'object' && 'purchases' in (raw.stock as object)
          ? (raw.stock as AppData['stock'])
          : { purchases: [], adjustments: [] },
      recipes: Array.isArray(raw.recipes) ? (raw.recipes as AppData['recipes']).map(normalizeRecipe) : [],
      plan:
        raw.plan && typeof raw.plan === 'object' && 'batches' in (raw.plan as object)
          ? (raw.plan as AppData['plan'])
          : { batches: [], slots: [] },
      journal:
        raw.journal && typeof raw.journal === 'object' && 'sides' in (raw.journal as object)
          ? (raw.journal as AppData['journal'])
          : { sides: [], weights: [] },
      shopping:
        raw.shopping && typeof raw.shopping === 'object' && 'manualItems' in (raw.shopping as object)
          ? (raw.shopping as AppData['shopping'])
          : { manualItems: [], recurring: [], checkedAutoKeys: [] },
      settings: {
        ...fallback.settings,
        ...rawSettings,
        schemaVersion: 2,
      },
    },
  };
}

export async function loadLocalRaw(): Promise<RawDisk> {
  if (isNative) {
    return (await invoke<RawDisk>('load_data')) ?? {};
  }
  const res = await fetch('/api/data');
  if (!res.ok) throw new Error(`Impossible de charger les données (${res.status})`);
  return (await res.json()) as RawDisk;
}

export async function saveLocalCollection(name: CollectionName, value: unknown): Promise<void> {
  if (isNative) {
    await invoke('save_collection', { name, value });
    return;
  }
  const res = await fetch(`/api/data/${name}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`Échec de l’enregistrement (${name})`);
}

export async function saveAllLocalCollections(data: AppData): Promise<void> {
  const map = appDataToCollections(data);
  await Promise.all(COLLECTION_NAMES.map((name) => saveLocalCollection(name, map[name])));
}

export async function openDataFolder(): Promise<void> {
  if (isNative) {
    await invoke('open_data_folder');
  }
}

/**
 * Charge les données v2 depuis le disque (natif ou serveur local dev).
 * Si le dossier est vide ou provient de l'ancien prototype v1 (sans `schemaVersion: 2`),
 * démarre proprement avec le jeu de découverte v2 (effaçable en 1 clic dans Paramètres).
 */
export async function loadLocalAppData(today: string): Promise<AppData> {
  const raw = await loadLocalRaw();
  return normalizeAppData(raw, today).data;
}

// Alias rétrocompatibles
export const loadAppData = loadLocalAppData;
export const saveCollection = saveLocalCollection;
export const saveAllCollections = saveAllLocalCollections;
