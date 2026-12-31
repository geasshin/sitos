import { invoke } from '@tauri-apps/api/core';
import { createDemoData } from '../domain/demo';
import type { AppData, Recipe } from '../domain/types';

/** Convertit tout ancien statut de recette (ex. hérité v2) vers 'a-tester' ou 'validee'. */
export function normalizeRecipe(recipe: Recipe): Recipe {
  const status = recipe.status === 'a-tester' ? 'a-tester' : 'validee';
  return status === recipe.status ? recipe : { ...recipe, status };
}

export type CollectionName = 'foods' | 'stock' | 'recipes' | 'plan' | 'journal' | 'shopping' | 'settings';

export const isNative = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

type RawDisk = Partial<Record<CollectionName, unknown>>;

async function loadRaw(): Promise<RawDisk> {
  if (isNative) {
    return (await invoke<RawDisk>('load_data')) ?? {};
  }
  const res = await fetch('/api/data');
  if (!res.ok) throw new Error(`Impossible de charger les données (${res.status})`);
  return (await res.json()) as RawDisk;
}

export async function saveCollection(name: CollectionName, value: unknown): Promise<void> {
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

export async function saveAllCollections(data: AppData): Promise<void> {
  await Promise.all([
    saveCollection('foods', data.customFoods),
    saveCollection('stock', data.stock),
    saveCollection('recipes', data.recipes),
    saveCollection('plan', data.plan),
    saveCollection('journal', data.journal),
    saveCollection('shopping', data.shopping),
    saveCollection('settings', data.settings),
  ]);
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
export async function loadAppData(today: string): Promise<AppData> {
  const raw = await loadRaw();
  const rawSettings = raw.settings as Partial<AppData['settings']> | undefined;

  if (!rawSettings || rawSettings.schemaVersion !== 2) {
    const fresh = createDemoData(today);
    // On n'écrase pas le disque tant que l'utilisateur n'a pas agi, sauf en mode propre
    return fresh;
  }

  const fallback = createDemoData(today);
  return {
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
  };
}
