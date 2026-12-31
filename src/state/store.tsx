import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { buildFoodCatalog } from '../domain/catalog';
import { todayISO } from '../domain/dates';
import { createDemoData, createEmptyData } from '../domain/demo';
import { evaluateDayBalance, type DayBalance } from '../domain/balance';
import { rankRecipesByFridge, type RecipeCompatibility } from '../domain/recipes';
import { computeShoppingList, type AutoShoppingItem } from '../domain/shopping';
import { computeStock, rescueItems, type StockItem } from '../domain/stock';
import type { AppData, Food, ISODate } from '../domain/types';
import { loadAppData, normalizeRecipe, saveAllCollections, saveCollection, type CollectionName } from './storage';

export type NavTab = 'planning' | 'recipes' | 'fridge' | 'balance' | 'settings';

export interface ToastNotice {
  id: number;
  message: string;
  canUndo?: boolean;
}

interface StoreContextValue {
  data: AppData;
  today: ISODate;
  loading: boolean;
  error: string | null;
  saveError: string | null;
  tab: NavTab;
  setTab: (tab: NavTab) => void;
  /** Filtre rapide envoyé vers Recettes depuis Frigo (« Cuisiner avec ça »). */
  recipeIngredientFilter: string | null;
  setRecipeIngredientFilter: (foodId: string | null) => void;
  /** Données dérivées toujours synchronisées. */
  foods: Food[];
  foodMap: Map<string, Food>;
  stock: StockItem[];
  stockMap: Map<string, StockItem>;
  rescue: StockItem[];
  rankedRecipes: RecipeCompatibility[];
  todayBalance: DayBalance;
  shoppingList: AutoShoppingItem[];
  /** Mutations atomiques avec undo + sauvegarde disque automatique. */
  mutate: (
    collections: CollectionName[],
    updater: (prev: AppData) => AppData,
    toastMessage?: string,
  ) => void;
  undo: () => void;
  canUndo: boolean;
  toast: ToastNotice | null;
  dismissToast: () => void;
  resetToEmpty: () => void;
  loadDemo: () => void;
  importFullJson: (next: AppData) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function readToday(): ISODate {
  if (typeof window === 'undefined') return todayISO();
  const q = new URLSearchParams(window.location.search).get('jour');
  return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : todayISO();
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const today = useMemo(readToday, []);
  const [data, setData] = useState<AppData>(() => createDemoData(today));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tab, setTab] = useState<NavTab>('planning');
  const [recipeIngredientFilter, setRecipeIngredientFilter] = useState<string | null>(null);

  const [history, setHistory] = useState<AppData[]>([]);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimer = useRef<number | null>(null);
  const dataRef = useRef<AppData>(data);
  dataRef.current = data;

  const showToast = useCallback((message: string, canUndo = true) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, canUndo });
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  useEffect(() => {
    let active = true;
    loadAppData(today)
      .then((loaded) => {
        if (!active) return;
        dataRef.current = loaded;
        setData(loaded);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erreur de chargement');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [today]);

  const persist = useCallback((collections: CollectionName[], next: AppData) => {
    setSaveError(null);
    const map: Record<CollectionName, unknown> = {
      foods: next.customFoods,
      stock: next.stock,
      recipes: next.recipes,
      plan: next.plan,
      journal: next.journal,
      shopping: next.shopping,
      settings: next.settings,
    };
    Promise.all(collections.map((c) => saveCollection(c, map[c]))).catch((err) => {
      setSaveError(err instanceof Error ? err.message : 'Échec de la sauvegarde');
    });
  }, []);

  const mutate = useCallback(
    (collections: CollectionName[], updater: (prev: AppData) => AppData, toastMessage?: string) => {
      const prev = dataRef.current;
      const next = updater(prev);
      dataRef.current = next;
      setHistory((h) => [...h.slice(-29), prev]);
      setData(next);
      persist(collections, next);
      if (toastMessage) showToast(toastMessage, true);
    },
    [persist, showToast],
  );

  const undo = useCallback(() => {
    setHistory((prevHistory) => {
      if (prevHistory.length === 0) return prevHistory;
      const previous = prevHistory[prevHistory.length - 1];
      dataRef.current = previous;
      setData(previous);
      saveAllCollections(previous).catch(() => {});
      showToast('Modification annulée', false);
      return prevHistory.slice(0, -1);
    });
  }, [showToast]);

  // Raccourci global ⌘Z
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isInput) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (history.length > 0) {
          e.preventDefault();
          undo();
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setTab('settings');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history.length, undo]);

  const resetToEmpty = useCallback(() => {
    const empty = createEmptyData();
    setData((prev) => {
      setHistory((h) => [...h.slice(-29), prev]);
      return empty;
    });
    saveAllCollections(empty).catch(() => {});
    showToast('Application remise à zéro', true);
  }, [showToast]);

  const loadDemo = useCallback(() => {
    const demo = createDemoData(today);
    setData((prev) => {
      setHistory((h) => [...h.slice(-29), prev]);
      return demo;
    });
    saveAllCollections(demo).catch(() => {});
    showToast('Données de démonstration chargées', true);
  }, [showToast, today]);

  const importFullJson = useCallback(
    (next: AppData) => {
      const normalized: AppData = {
        ...next,
        recipes: Array.isArray(next.recipes) ? next.recipes.map(normalizeRecipe) : [],
      };
      setData((prev) => {
        setHistory((h) => [...h.slice(-29), prev]);
        return normalized;
      });
      saveAllCollections(normalized).catch(() => {});
      showToast('Sauvegarde importée avec succès', true);
    },
    [showToast],
  );

  // Données dérivées mémoïsées
  const { foods, foodMap } = useMemo(() => buildFoodCatalog(data.customFoods), [data.customFoods]);
  const stock = useMemo(() => computeStock(data, foodMap, today), [data, foodMap, today]);
  const stockMap = useMemo(() => new Map(stock.map((s) => [s.food.id, s])), [stock]);
  const rescue = useMemo(() => rescueItems(stock), [stock]);
  const rankedRecipes = useMemo(
    () => rankRecipesByFridge(data.recipes, stock, foodMap, data.settings),
    [data.recipes, stock, foodMap, data.settings],
  );
  const todayBalance = useMemo(() => evaluateDayBalance(data, foodMap, today), [data, foodMap, today]);
  const shoppingList = useMemo(
    () => computeShoppingList(data, foodMap, today, data.settings.shoppingHorizonDays),
    [data, foodMap, today],
  );

  const value: StoreContextValue = {
    data,
    today,
    loading,
    error,
    saveError,
    tab,
    setTab,
    recipeIngredientFilter,
    setRecipeIngredientFilter,
    foods,
    foodMap,
    stock,
    stockMap,
    rescue,
    rankedRecipes,
    todayBalance,
    shoppingList,
    mutate,
    undo,
    canUndo: history.length > 0,
    toast,
    dismissToast,
    resetToEmpty,
    loadDemo,
    importFullJson,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useSitos(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useSitos doit être utilisé dans StoreProvider');
  return ctx;
}
