import { invoke } from '@tauri-apps/api/core';
import { isNative } from './storage';

const hasLocalBridge = isNative || import.meta.env.DEV;

export interface AiConfigStatus {
  configured: boolean;
  maskedKey: string | null;
  model: string;
}

export interface AiTestResult {
  ok: boolean;
  model: string;
}

export interface AiModelOption {
  id: string;
  displayName: string;
  description?: string | null;
}

export interface RawImportedIngredient {
  name: string;
  amount?: number | null;
  unit?: string | null;
  raw?: string | null;
  note?: string | null;
}

export interface AiRecipeDraft {
  name: string;
  dishType?: string | null;
  portions?: number | null;
  prepMinutes?: number | null;
  fridgeDays?: number | null;
  coverUrl?: string | null;
  source?: string | null;
  note?: string | null;
  tags?: string[];
  ingredients: RawImportedIngredient[];
  steps: string[];
}

export interface AiReceiptItem {
  rawLabel: string;
  name: string;
  amount: number;
  unit: string;
}

export interface OffProduct {
  code: string;
  name: string;
  brand?: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  sugars: number;
  fat: number;
  satFat: number;
  fiber: number;
  salt: number;
}

export interface SyllogeRecipeRow {
  id: string;
  title: string;
  creator?: string | null;
  status: string;
  isFavorite: boolean;
  coverUrl?: string | null;
  personalNote?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (!hasLocalBridge) {
    throw new Error('Cette fonction locale est disponible uniquement sur l’application macOS.');
  }
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Réponse inattendue (${res.status}).`);
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Erreur HTTP ${res.status}`);
  return body as T;
}

export async function getAiConfig(): Promise<AiConfigStatus> {
  if (isNative) return invoke<AiConfigStatus>('get_ai_config');
  if (!hasLocalBridge) {
    return { configured: false, maskedKey: null, model: 'gemini-2.5-flash' };
  }
  return fetchJson<AiConfigStatus>('/api/ai/config');
}

export async function saveAiConfig(payload: { apiKey?: string; model?: string }): Promise<AiConfigStatus> {
  if (isNative) {
    return invoke<AiConfigStatus>('save_ai_config', {
      apiKey: payload.apiKey ?? null,
      model: payload.model ?? null,
    });
  }
  return fetchJson<AiConfigStatus>('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function clearAiKey(): Promise<AiConfigStatus> {
  if (isNative) return invoke<AiConfigStatus>('clear_ai_key');
  return fetchJson<AiConfigStatus>('/api/ai/key', { method: 'DELETE' });
}

export async function listAiModels(): Promise<AiModelOption[]> {
  if (isNative) return invoke<AiModelOption[]>('list_ai_models');
  if (!hasLocalBridge) return [];
  return fetchJson<AiModelOption[]>('/api/ai/models');
}

export async function testAiConnection(): Promise<AiTestResult> {
  if (isNative) return invoke<AiTestResult>('test_ai_connection');
  return fetchJson<AiTestResult>('/api/ai/test', { method: 'POST' });
}

export async function extractRecipeWithAi(payload: {
  url?: string;
  text?: string;
  imageBase64?: string;
  imageMime?: string;
}): Promise<AiRecipeDraft> {
  if (isNative) {
    return invoke<AiRecipeDraft>('gemini_extract_recipe', {
      url: payload.url ?? null,
      text: payload.text ?? null,
      imageBase64: payload.imageBase64 ?? null,
      imageMime: payload.imageMime ?? null,
    });
  }
  return fetchJson<AiRecipeDraft>('/api/ai/extract-recipe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function parseReceiptWithAi(payload: {
  imageBase64: string;
  imageMime: string;
}): Promise<AiReceiptItem[]> {
  if (isNative) {
    return invoke<AiReceiptItem[]>('gemini_parse_receipt', {
      imageBase64: payload.imageBase64,
      imageMime: payload.imageMime,
    });
  }
  return fetchJson<AiReceiptItem[]>('/api/ai/parse-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function searchOpenFoodFacts(query: string): Promise<OffProduct[]> {
  if (isNative) return invoke<OffProduct[]>('search_open_food_facts', { query });
  return fetchJson<OffProduct[]>(`/api/foods/off?q=${encodeURIComponent(query)}`);
}

export async function readSyllogeRecipes(customPath?: string): Promise<SyllogeRecipeRow[]> {
  if (isNative) return invoke<SyllogeRecipeRow[]>('read_sylloge_recipes', { customPath: customPath ?? null });
  return fetchJson<SyllogeRecipeRow[]>('/api/sylloge/recipes');
}
