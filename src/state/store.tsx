import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { buildFoodCatalog } from '../domain/catalog';
import { todayISO } from '../domain/dates';
import { createDemoData, createEmptyData } from '../domain/demo';
import { evaluateDayBalance, type DayBalance } from '../domain/balance';
import {
  needsImportRepair,
  repairCorruptedImportData,
  resyncRecipesFromSylloge,
} from '../domain/importRepair';
import { rankRecipesByFridge, type RecipeCompatibility } from '../domain/recipes';
import { computeShoppingList, type AutoShoppingItem } from '../domain/shopping';
import { computeStock, rescueItems, type StockItem } from '../domain/stock';
import type { AppData, Food, ISODate } from '../domain/types';
import { readSyllogeRecipes } from './bridge';
import {
  saveAllCloudCollections,
  saveCloudCollection,
  signOutCloud,
  subscribeAuth,
  subscribeCloudData,
  type CloudUser,
} from './cloud';
import { isFirebaseConfigured } from './firebase';
import {
  appDataToCollections,
  isNative,
  loadLocalAppData,
  loadLocalRaw,
  normalizeRecipe,
  saveAllLocalCollections,
  saveLocalCollection,
  type CollectionName,
} from './storage';

export type NavTab = 'planning' | 'recipes' | 'fridge' | 'balance' | 'settings';
export type StorageMode = 'local' | 'cloud';
export type SyncStatus = 'local' | 'synced' | 'syncing' | 'offline' | 'error';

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
  /** Auth & synchronisation Firebase (optionnelle, 100 % local sinon). */
  cloudConfigured: boolean;
  authLoading: boolean;
  user: CloudUser | null;
  storageMode: StorageMode;
  syncStatus: SyncStatus;
  cloudIsEmpty: boolean;
  hasLocalDataToMigrate: boolean;
  pushLocalToCloud: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Données dérivées toujours synchronisées. */
  foods: Food[];
  foodMap: Map<string, Food>;
  stock: StockItem[];
  stockMap: Map<string, StockItem>;
  rescue: StockItem[];
  rankedRecipes: RecipeCompatibility[];
  todayBalance: DayBalance;
  shoppingList: AutoShoppingItem[];
  /** Mutations atomiques avec undo + sauvegarde disque/cloud automatique. */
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

const canReadLocalDisk = isNative || import.meta.env.DEV;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const today = useMemo(readToday, []);
  const [data, setData] = useState<AppData>(() => createDemoData(today));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tab, setTab] = useState<NavTab>('planning');
  const [recipeIngredientFilter, setRecipeIngredientFilter] = useState<string | null>(null);

  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured);
  const [user, setUser] = useState<CloudUser | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [snapshotMeta, setSnapshotMeta] = useState<{ fromCache: boolean; hasPendingWrites: boolean }>({
    fromCache: false,
    hasPendingWrites: false,
  });
  const [cloudIsEmpty, setCloudIsEmpty] = useState(false);
  const [hasLocalDataToMigrate, setHasLocalDataToMigrate] = useState(false);

  const [history, setHistory] = useState<AppData[]>([]);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimer = useRef<number | null>(null);
  const repairedScopeRef = useRef<string | null>(null);
  const dataRef = useRef<AppData>(data);
  dataRef.current = data;
  const userRef = useRef<CloudUser | null>(user);
  userRef.current = user;

  const storageMode: StorageMode = user ? 'cloud' : 'local';

  const syncStatus: SyncStatus = useMemo(() => {
    if (!user) return 'local';
    if (saveError) return 'error';
    if (!online) return 'offline';
    if (snapshotMeta.hasPendingWrites) return 'syncing';
    if (snapshotMeta.fromCache) return 'offline';
    return 'synced';
  }, [online, saveError, snapshotMeta.fromCache, snapshotMeta.hasPendingWrites, user]);

  const showToast = useCallback((message: string, canUndo = true) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, canUndo });
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  // Suivi de la connectivité réseau
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Suivi de la session Firebase Auth
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthLoading(false);
      return;
    }
    const unsubscribe = subscribeAuth((nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  // Chargement des données (cloud temps réel si connecté, disque local sinon)
  useEffect(() => {
    if (authLoading) return;

    let active = true;
    setError(null);
    setSaveError(null);

    if (user) {
      setLoading(true);
      const unsubscribe = subscribeCloudData(
        user.uid,
        today,
        (payload) => {
          if (!active) return;
          dataRef.current = payload.data;
          setData(payload.data);
          setCloudIsEmpty(payload.isEmpty);
          setSnapshotMeta({
            fromCache: payload.fromCache,
            hasPendingWrites: payload.hasPendingWrites,
          });
          setLoading(false);
        },
        (err) => {
          if (!active) return;
          setError(err.message || 'Erreur de synchronisation Firebase');
          setLoading(false);
        },
      );
      return () => {
        active = false;
        unsubscribe();
      };
    }

    setCloudIsEmpty(false);
    setHasLocalDataToMigrate(false);
    setSnapshotMeta({ fromCache: false, hasPendingWrites: false });

    // Sur le web déployé (sans serveur local /api/data), on affiche l'écran de connexion
    if (!canReadLocalDisk && isFirebaseConfigured) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    loadLocalAppData(today)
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
  }, [authLoading, today, user]);

  // Détecte en lecture seule si le disque local contient des données réelles à migrer vers un cloud vide
  useEffect(() => {
    if (!user || !cloudIsEmpty || !canReadLocalDisk) {
      setHasLocalDataToMigrate(false);
      return;
    }
    let active = true;
    loadLocalRaw()
      .then((raw) => {
        if (!active) return;
        const rawSettings = raw.settings as Partial<AppData['settings']> | undefined;
        setHasLocalDataToMigrate(Boolean(rawSettings && rawSettings.schemaVersion === 2 && !rawSettings.demoMode));
      })
      .catch(() => {
        if (active) setHasLocalDataToMigrate(false);
      });
    return () => {
      active = false;
    };
  }, [cloudIsEmpty, user]);

  const persist = useCallback((collections: CollectionName[], next: AppData) => {
    setSaveError(null);
    const map = appDataToCollections(next);
    const currentUser = userRef.current;
    const job = currentUser
      ? Promise.all(collections.map((c) => saveCloudCollection(currentUser.uid, c, map[c])))
      : Promise.all(collections.map((c) => saveLocalCollection(c, map[c])));

    job.catch((err) => {
      setSaveError(err instanceof Error ? err.message : 'Échec de la sauvegarde');
    });
  }, []);

  const persistAll = useCallback((next: AppData) => {
    setSaveError(null);
    const currentUser = userRef.current;
    const job = currentUser
      ? saveAllCloudCollections(currentUser.uid, next)
      : saveAllLocalCollections(next);
    job.catch((err) => {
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
      persistAll(previous);
      showToast('Modification annulée', false);
      return prevHistory.slice(0, -1);
    });
  }, [persistAll, showToast]);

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
    dataRef.current = empty;
    persistAll(empty);
    showToast('Application remise à zéro', true);
  }, [persistAll, showToast]);

  const loadDemo = useCallback(() => {
    const demo = createDemoData(today);
    setData((prev) => {
      setHistory((h) => [...h.slice(-29), prev]);
      return demo;
    });
    dataRef.current = demo;
    persistAll(demo);
    showToast('Données de démonstration chargées', true);
  }, [persistAll, showToast, today]);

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
      dataRef.current = normalized;
      persistAll(normalized);
      showToast('Sauvegarde importée avec succès', true);
    },
    [persistAll, showToast],
  );

  const pushLocalToCloud = useCallback(async () => {
    const currentUser = userRef.current;
    if (!currentUser) throw new Error('Connecte-toi d’abord à Firebase.');
    if (!canReadLocalDisk) throw new Error('Aucune donnée locale accessible depuis le navigateur.');
    setSaveError(null);
    const localData = await loadLocalAppData(today);
    await saveAllCloudCollections(currentUser.uid, localData);
    dataRef.current = localData;
    setData(localData);
    setHasLocalDataToMigrate(false);
    setCloudIsEmpty(false);
    showToast('Données locales envoyées sur Firebase', false);
  }, [showToast, today]);

  const signOut = useCallback(async () => {
    await signOutCloud();
    setHistory([]);
    showToast('Déconnecté de Firebase', false);
  }, [showToast]);

  // Données dérivées mémoïsées
  const { foods, foodMap } = useMemo(() => buildFoodCatalog(data.customFoods), [data.customFoods]);

  // Réparation automatique unique par session des anciennes recettes / fournées corrompues à l'import
  useEffect(() => {
    if (authLoading || loading || data.settings.demoMode || data.recipes.length === 0) return;
    const scopeKey = user?.uid ?? 'local';
    if (repairedScopeRef.current === scopeKey) return;
    if (!needsImportRepair(data)) return;

    repairedScopeRef.current = scopeKey;
    let active = true;

    const hasSylloge = data.recipes.some(
      (r) => r.externalId?.startsWith('sylloge:') || r.tags?.includes('sylloge'),
    );

    const runRepair = async () => {
      if (canReadLocalDisk && hasSylloge) {
        try {
          const rows = await readSyllogeRecipes();
          if (!active) return;
          const current = dataRef.current;
          const currentCatalog = buildFoodCatalog(current.customFoods);
          const resynced = resyncRecipesFromSylloge(
            current,
            rows,
            currentCatalog.foods,
            today,
            { onlyCorrupted: true },
          );
          const afterCatalog = buildFoodCatalog(resynced.data.customFoods);
          const fallback = repairCorruptedImportData(resynced.data, afterCatalog.foodMap);
          if (resynced.changed || fallback.changed) {
            const totalRecipes = resynced.updatedRecipes + fallback.repairedRecipes;
            const totalBatches = resynced.updatedBatches + fallback.repairedBatches;
            mutate(
              ['recipes', 'plan', 'foods'],
              () => fallback.data,
              totalRecipes > 0 || totalBatches > 0
                ? `${totalRecipes} recette${totalRecipes > 1 ? 's' : ''} et ${totalBatches} fournée${totalBatches > 1 ? 's' : ''} corrigées automatiquement`
                : 'Ingrédients importés nettoyés',
            );
          }
          return;
        } catch {
          // Sylloge indisponible ou illisible : repli vers la réparation autonome
        }
      }

      if (!active) return;
      const current = dataRef.current;
      const currentCatalog = buildFoodCatalog(current.customFoods);
      const repaired = repairCorruptedImportData(current, currentCatalog.foodMap);
      if (repaired.changed) {
        mutate(
          ['recipes', 'plan'],
          (prev) => {
            const cat = buildFoodCatalog(prev.customFoods);
            return repairCorruptedImportData(prev, cat.foodMap).data;
          },
          `${repaired.repairedRecipes} recette${repaired.repairedRecipes > 1 ? 's' : ''} et ${repaired.repairedBatches} fournée${repaired.repairedBatches > 1 ? 's' : ''} corrigées automatiquement`,
        );
      }
    };

    void runRepair();
    return () => {
      active = false;
    };
  }, [authLoading, data, loading, mutate, today, user]);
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
    cloudConfigured: isFirebaseConfigured,
    authLoading,
    user,
    storageMode,
    syncStatus,
    cloudIsEmpty,
    hasLocalDataToMigrate,
    pushLocalToCloud,
    signOut,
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
