import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  Clock,
  ExternalLink,
  Heart,
  ImagePlus,
  Link2,
  Loader2,
  Minus,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSitos } from '../state/store';
import { isNative } from '../state/storage';
import {
  extractRecipeWithAi,
  getAiConfig,
  type AiRecipeDraft,
  type RawImportedIngredient,
} from '../state/bridge';
import { addDays } from '../domain/dates';
import { compressImageFileToDataUrl } from '../domain/imageUtils';
import { nutrientsForLines, scaleSummary } from '../domain/nutrition';
import { addBatchToPlan, ingredientsForPortions } from '../domain/plan';
import {
  createPlaceholderFood,
  inferDishStyle,
  matchRawIngredients,
  normalizeDishType,
  splitStepsText,
} from '../domain/recipeImport';
import { filterRecipes } from '../domain/recipes';
import { isStapleFood } from '../domain/stock';
import { makeId } from '../domain/text';
import type { DishStyle, DishType, QuantityLine, Recipe, RecipeStatus, Unit } from '../domain/types';
import { availableUnits, formatQuantity, roundDisplay } from '../domain/units';
import { DishVisual, FoodChipVisual } from '../components/DishVisual';
import { FoodSearch } from '../components/FoodSearch';
import { Modal } from '../components/Modal';
import { Select } from '../components/Select';

const DISH_TYPES: ('Tous' | DishType)[] = [
  'Tous',
  'Plat',
  'Entrée',
  'Accompagnement',
  'Petit-déjeuner',
  'Dessert',
  'Sauce',
  'Autre',
];

const DISH_TYPE_SELECT_OPTIONS: { value: DishType; label: string }[] = DISH_TYPES.filter(
  (d): d is DishType => d !== 'Tous',
).map((d) => ({ value: d, label: d }));

const DISH_STYLES: { id: DishStyle; label: string }[] = [
  { id: 'pasta', label: 'Pâtes' },
  { id: 'curry', label: 'Dahl / Curry' },
  { id: 'bowl', label: 'Bowl' },
  { id: 'gnocchi', label: 'Gnocchis' },
  { id: 'soup', label: 'Velouté' },
  { id: 'udon', label: 'Nouilles' },
  { id: 'chili', label: 'Chili' },
  { id: 'salad', label: 'Salade' },
];

type StatusFilter = 'all' | RecipeStatus;

export function RecipesView({
  externalRecipeId,
  onClearExternalRecipe,
}: {
  externalRecipeId: string | null;
  onClearExternalRecipe: () => void;
}) {
  const {
    data,
    today,
    foodMap,
    stockMap,
    rankedRecipes,
    recipeIngredientFilter,
    setRecipeIngredientFilter,
    setTab,
    mutate,
  } = useSitos();
  const hasLocalBridge = isNative || import.meta.env.DEV;

  const [query, setQuery] = useState('');
  const [onlyReady, setOnlyReady] = useState(false);
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [dishType, setDishType] = useState<'Tous' | DishType>('Tous');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingState, setEditingState] = useState<{
    recipe: Recipe | null;
    prefillDraft?: AiRecipeDraft | null;
  } | null>(null);
  const [linkImportOpen, setLinkImportOpen] = useState(false);
  const [cookRecipe, setCookRecipe] = useState<Recipe | null>(null);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!newMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [newMenuOpen]);

  const effectiveDetailId = externalRecipeId ?? detailId;
  const activeCompat = useMemo(
    () => (effectiveDetailId ? rankedRecipes.find((r) => r.recipe.id === effectiveDetailId) : undefined),
    [effectiveDetailId, rankedRecipes],
  );

  const filtered = useMemo(() => {
    const base = filterRecipes(rankedRecipes, query, {
      onlyReady,
      favoriteOnly,
      dishType,
      ingredientId: recipeIngredientFilter ?? undefined,
    });
    if (statusFilter === 'all') return base;
    return base.filter((item) => item.recipe.status === statusFilter);
  }, [rankedRecipes, query, onlyReady, favoriteOnly, dishType, recipeIngredientFilter, statusFilter]);

  const toggleFavorite = (recipeId: string) => {
    mutate(['recipes'], (prev) => ({
      ...prev,
      recipes: prev.recipes.map((r) => (r.id === recipeId ? { ...r, favorite: !r.favorite } : r)),
    }));
  };

  const quickPlanRecipe = (recipe: Recipe, date: string) => {
    const portions = data.settings.defaultBatchPortions;
    mutate(
      ['plan'],
      (prev) => ({
        ...prev,
        plan: addBatchToPlan(prev.plan, {
          title: recipe.name,
          recipeId: recipe.id,
          dishStyle: recipe.dishStyle,
          coverUrl: recipe.coverUrl,
          cookedDate: date,
          slotIndex: 0,
          totalPortions: portions,
          ingredients: ingredientsForPortions(recipe, portions),
        }).plan,
      }),
      `« ${recipe.name} » ajouté au planning (${portions} portions)`,
    );
    setDetailId(null);
    onClearExternalRecipe();
    setTab('planning');
  };

  const filterFoodName = recipeIngredientFilter ? foodMap.get(recipeIngredientFilter)?.name : null;

  return (
    <div className="space-y-4 sm:space-y-6 pb-6 sm:pb-8">
      {/* Header: single-row on mobile & desktop */}
      <header className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] sm:text-[28px] font-bold tracking-[-0.025em] leading-tight text-[#12151D] truncate">
            <span className="sm:hidden">Recettes</span>
            <span className="hidden sm:inline">Carnet de recettes</span>
          </h1>
          <p className="text-[11.5px] sm:text-xs font-medium text-[#767F90] truncate">
            {data.recipes.length} recette{data.recipes.length > 1 ? 's' : ''} · classées selon ton frigo
          </p>
        </div>

        {/* Single primary CTA: dropdown on macOS/dev (Manual or By link), direct Manual on web PWA */}
        {hasLocalBridge ? (
          <div ref={newMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNewMenuOpen((v) => !v)}
              className="btn-primary h-10 sm:h-auto px-3.5 sm:px-4 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span className="sm:hidden">Nouvelle</span>
              <span className="hidden sm:inline">Nouvelle recette</span>
              <ChevronDown
                size={13}
                className={`opacity-85 transition-transform ${newMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {newMenuOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[248px] max-w-[calc(100vw-2rem)] p-1.5 rounded-2xl bg-white border border-black/[0.09] shadow-[0_18px_42px_-12px_rgba(15,23,42,0.24)] animate-pop-up">
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setEditingState({ recipe: null });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl flex items-start gap-2.5 text-left hover:bg-[#F3F5F9] transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#FFF0EA] text-[#FF5A26] flex items-center justify-center shrink-0 mt-0.5">
                    <Pencil size={14} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#12151D]">Créer manuellement</div>
                    <div className="text-[11px] text-[#767F90]">Partir d’une fiche vierge</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setLinkImportOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl flex items-start gap-2.5 text-left hover:bg-[#F3F5F9] transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#EDF5FF] text-[#2F86EB] flex items-center justify-center shrink-0 mt-0.5">
                    <Link2 size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#12151D]">Par lien</div>
                    <div className="text-[11px] text-[#767F90]">YouTube, article, texte ou photo</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditingState({ recipe: null })}
            className="btn-primary h-10 sm:h-auto shrink-0 justify-center px-3.5 sm:px-4 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span className="sm:hidden">Nouvelle</span>
            <span className="hidden sm:inline">Nouvelle recette</span>
          </button>
        )}
      </header>

      {/* Mobile compact search + single horizontal filter rail */}
      <div className="sm:hidden space-y-2.5">
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E96A6]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chercher une recette, un tag…"
            className={`w-full pl-9 ${query ? 'pr-9' : 'pr-3.5'} py-2.5 rounded-2xl bg-white border border-black/[0.08] shadow-[0_1px_3px_rgba(15,23,42,0.03)] text-sm outline-none focus:border-[#FF5A26] transition-all`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Effacer la recherche"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/[0.06] text-[#646C7D] flex items-center justify-center cursor-pointer"
            >
              <X size={12} strokeWidth={2.5} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-0.5">
          <button
            type="button"
            onClick={() => setOnlyReady((v) => !v)}
            className={`h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              onlyReady
                ? 'bg-[#1FB36D] text-white shadow-sm'
                : 'bg-white border border-black/[0.08] text-[#4C5364]'
            }`}
          >
            Prêtes
          </button>

          <button
            type="button"
            onClick={() => setFavoriteOnly((v) => !v)}
            className={`h-9 px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              favoriteOnly
                ? 'bg-[#F24E42] text-white shadow-sm'
                : 'bg-white border border-black/[0.08] text-[#4C5364]'
            }`}
          >
            <Heart size={13} className={favoriteOnly ? 'fill-white' : ''} />
            Favoris
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === 'a-tester' ? 'all' : 'a-tester'))}
            className={`h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              statusFilter === 'a-tester'
                ? 'bg-[#FF5A26] text-white shadow-sm'
                : 'bg-white border border-black/[0.08] text-[#4C5364]'
            }`}
          >
            À tester
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === 'validee' ? 'all' : 'validee'))}
            className={`h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              statusFilter === 'validee'
                ? 'bg-[#12151D] text-white shadow-sm'
                : 'bg-white border border-black/[0.08] text-[#4C5364]'
            }`}
          >
            Validées
          </button>

          <span className="w-px h-5 bg-black/[0.1] shrink-0 mx-0.5" aria-hidden="true" />

          {DISH_TYPES.filter((dt): dt is DishType => dt !== 'Tous').map((dt) => {
            const active = dishType === dt;
            return (
              <button
                key={dt}
                type="button"
                onClick={() => setDishType(active ? 'Tous' : dt)}
                className={`h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#12151D] text-white shadow-sm'
                    : 'bg-white border border-black/[0.08] text-[#586070]'
                }`}
              >
                {dt}
              </button>
            );
          })}
        </div>

        {filterFoodName && (
          <div className="flex">
            <span className="px-3 py-1.5 rounded-full bg-[#FFF0EA] text-[#C4380C] text-xs font-bold flex items-center gap-1.5">
              Avec : {filterFoodName}
              <button
                type="button"
                onClick={() => setRecipeIngredientFilter(null)}
                className="hover:opacity-70 cursor-pointer"
              >
                <X size={13} />
              </button>
            </span>
          </div>
        )}
      </div>

      {/* Desktop filter bar */}
      <div className="hidden sm:flex tactile-card-sm p-3 flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E96A6]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chercher une recette, un tag…"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F5F6F9] border border-transparent focus:border-[#FF5A26] focus:bg-white text-sm outline-none transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyReady((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              onlyReady
                ? 'bg-[#1FB36D] text-white shadow-sm'
                : 'bg-[#F2F4F8] text-[#4C5364] hover:bg-[#E7EAF1]'
            }`}
          >
            Prêtes avec mon frigo
          </button>

          <button
            type="button"
            onClick={() => setFavoriteOnly((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              favoriteOnly
                ? 'bg-[#F24E42] text-white shadow-sm'
                : 'bg-[#F2F4F8] text-[#4C5364] hover:bg-[#E7EAF1]'
            }`}
          >
            <Heart size={13} className={favoriteOnly ? 'fill-white' : ''} />
            Favoris
          </button>

          {/* Status filter */}
          <div className="mac-well flex items-center gap-1 p-1 rounded-xl">
            {(
              [
                { id: 'all', label: 'Toutes' },
                { id: 'a-tester', label: 'À tester' },
                { id: 'validee', label: 'Validées' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === s.id
                    ? 'bg-white text-[#12151D] shadow-xs'
                    : 'text-[#646C7D] hover:text-[#12151D]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Dish type filter (custom Select) */}
          <Select<'Tous' | DishType>
            ariaLabel="Filtrer par type de plat"
            value={dishType}
            onChange={setDishType}
            options={DISH_TYPES.map((dt) => ({ value: dt, label: dt === 'Tous' ? 'Tous les types' : dt }))}
            className="min-w-[140px]"
          />
        </div>

        {filterFoodName && (
          <span className="px-3 py-1.5 rounded-full bg-[#FFF0EA] text-[#C4380C] text-xs font-bold flex items-center gap-1.5">
            Avec : {filterFoodName}
            <button
              type="button"
              onClick={() => setRecipeIngredientFilter(null)}
              className="hover:opacity-70 cursor-pointer"
            >
              <X size={13} />
            </button>
          </span>
        )}
      </div>

      {/* Editorial Studio Showcase Grid */}
      {filtered.length === 0 ? (
        <div className="tactile-card p-12 text-center space-y-3">
          <ChefHat size={34} className="mx-auto text-[#98A0AE]" />
          <h2 className="font-display text-lg font-bold text-[#12151D]">Aucune recette ne correspond</h2>
          <p className="text-sm text-[#767F90]">
            Efface les filtres actifs ou ajoute une nouvelle recette.
          </p>
          <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
            {(onlyReady ||
              favoriteOnly ||
              query ||
              dishType !== 'Tous' ||
              statusFilter !== 'all' ||
              recipeIngredientFilter) && (
              <button
                type="button"
                onClick={() => {
                  setOnlyReady(false);
                  setFavoriteOnly(false);
                  setQuery('');
                  setDishType('Tous');
                  setStatusFilter('all');
                  setRecipeIngredientFilter(null);
                }}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Réinitialiser les filtres
              </button>
            )}
            {hasLocalBridge && (
              <button
                type="button"
                onClick={() => setLinkImportOpen(true)}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 size={13} className="text-[#2F86EB]" />
                Par lien
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingState({ recipe: null })}
              className="btn-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              + Nouvelle recette
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {filtered.map((item) => {
            const r = item.recipe;
            const perPortion = scaleSummary(
              nutrientsForLines(r.ingredients, foodMap),
              1 / Math.max(1, r.portions),
            );

            return (
              <article
                key={r.id}
                onClick={() => setDetailId(r.id)}
                className="tactile-card tactile-card-interactive overflow-hidden flex flex-row sm:flex-col items-center sm:items-stretch justify-between gap-3 sm:gap-0 p-3 sm:p-0 cursor-pointer group"
              >
                {/* Mobile compact photo */}
                <div className="sm:hidden shrink-0">
                  <DishVisual style={r.dishStyle} coverUrl={r.coverUrl} size={82} alt={r.name} />
                </div>

                {/* Desktop studio showcase top */}
                <div className="hidden sm:flex relative pt-5 pb-3 px-4 bg-gradient-to-b from-[#FAFBFD] to-[#FFFFFF] flex-col items-center">
                  <div className="w-full flex items-center justify-between gap-1.5 mb-2">
                    <div className="flex items-center gap-1 flex-wrap">
                      {item.ready ? (
                        <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#E6F8EE] text-[#0E7A48]">
                          Prête
                        </span>
                      ) : item.almostReady ? (
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
                          Presque prête
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#F1F3F7] text-[#646C7D]">
                          {item.coveredCount}/{item.trackedCount} en stock
                        </span>
                      )}
                      {r.status === 'a-tester' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0EA] text-[#C4380C]">
                          À tester
                        </span>
                      )}
                      {item.rescuesCount > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0EC] text-[#C93B1E] flex items-center gap-1">
                          <Clock size={10} /> À finir vite
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(r.id);
                      }}
                      aria-label="Favori"
                      className="w-7 h-7 rounded-full bg-white/90 hover:bg-white shadow-xs border border-black/[0.06] flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90"
                    >
                      <Heart
                        size={13.5}
                        className={r.favorite ? 'fill-[#F24E42] text-[#F24E42]' : 'text-[#A8B0BE]'}
                      />
                    </button>
                  </div>

                  <DishVisual
                    style={r.dishStyle}
                    coverUrl={r.coverUrl}
                    size={144}
                    alt={r.name}
                    className="group-hover:scale-105 transition-transform duration-300 ease-out"
                  />
                </div>

                <div className="sm:px-4 sm:pb-4 sm:pt-1 flex-1 min-w-0 flex flex-col justify-between gap-2 sm:gap-3">
                  <div className="text-left sm:text-center space-y-1">
                    <div className="flex sm:block items-start justify-between gap-2">
                      <h3 className="font-display text-[15px] sm:text-[15.5px] font-bold leading-snug text-[#12151D] line-clamp-2">
                        {r.name}
                      </h3>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(r.id);
                        }}
                        aria-label="Favori"
                        className="sm:hidden w-9 h-9 -mr-1 -mt-1 rounded-full bg-[#F5F6F9] active:bg-[#EAECEF] flex items-center justify-center shrink-0 cursor-pointer active:scale-90"
                      >
                        <Heart
                          size={15}
                          className={r.favorite ? 'fill-[#F24E42] text-[#F24E42]' : 'text-[#A8B0BE]'}
                        />
                      </button>
                    </div>
                    <div className="flex sm:hidden items-center gap-1 flex-wrap">
                      {item.ready ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E6F8EE] text-[#0E7A48]">
                          Prête
                        </span>
                      ) : item.almostReady ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
                          Presque prête
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F1F3F7] text-[#646C7D]">
                          {item.coveredCount}/{item.trackedCount}
                        </span>
                      )}
                      {r.status === 'a-tester' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0EA] text-[#C4380C]">
                          À tester
                        </span>
                      )}
                      {item.rescuesCount > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0EC] text-[#C93B1E]">
                          À finir
                        </span>
                      )}
                      <span className="text-[11px] font-medium text-[#8E96A6] tabular ml-0.5">
                        {r.portions} p.{r.prepMinutes ? ` · ${r.prepMinutes} min` : ''}
                      </span>
                    </div>
                    <div className="hidden sm:flex items-center justify-center gap-2 text-[11.5px] font-medium text-[#8E96A6] tabular">
                      <span>{r.portions} portions</span>
                      {r.prepMinutes && (
                        <>
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            <Clock size={11.5} /> {r.prepMinutes} min
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-2 sm:pt-2.5 border-t border-black/[0.05] text-center tabular">
                    <div className="py-1 rounded-xl bg-[#F8F9FB]">
                      <div className="text-[11.5px] sm:text-xs font-bold text-[#12151D]">{Math.round(perPortion.kcal)}</div>
                      <div className="text-[9.5px] sm:text-[10px] font-medium text-[#8E96A6]">kcal</div>
                    </div>
                    <div className="py-1 rounded-xl bg-[#F8F9FB]">
                      <div className="text-[11.5px] sm:text-xs font-bold text-[#12151D]">{Math.round(perPortion.protein)} g</div>
                      <div className="text-[9.5px] sm:text-[10px] font-medium text-[#8E96A6]">prot.</div>
                    </div>
                    <div className="py-1 rounded-xl bg-[#F8F9FB]">
                      <div className="text-[11.5px] sm:text-xs font-bold text-[#12151D]">{Math.round(perPortion.plantG)} g</div>
                      <div className="text-[9.5px] sm:text-[10px] font-medium text-[#8E96A6]">vég.</div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recipe Detail — Central Modal */}
      {activeCompat && (
        <Modal
          open
          onClose={() => {
            setDetailId(null);
            onClearExternalRecipe();
          }}
          title={activeCompat.recipe.name}
          subtitle={`${activeCompat.recipe.dishType} · ${activeCompat.recipe.portions} portions · se garde ${activeCompat.recipe.fridgeDays} j au frigo`}
          width="max-w-[780px]"
          headerExtra={
            <>
              <span
                className={`hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full ${
                  activeCompat.recipe.status === 'a-tester'
                    ? 'bg-[#FFF0EA] text-[#C4380C]'
                    : 'bg-[#E6F8EE] text-[#0E7A48]'
                }`}
              >
                {activeCompat.recipe.status === 'a-tester' ? 'À tester' : 'Validée'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingState({ recipe: activeCompat.recipe });
                  setDetailId(null);
                  onClearExternalRecipe();
                }}
                aria-label="Modifier la recette"
                className="sm:hidden w-9 h-9 rounded-full bg-black/[0.05] active:bg-black/[0.1] text-[#4C5364] flex items-center justify-center cursor-pointer"
              >
                <Pencil size={15} />
              </button>
            </>
          }
          footer={
            <div className="w-full flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingState({ recipe: activeCompat.recipe });
                    setDetailId(null);
                    onClearExternalRecipe();
                  }}
                  className="hidden sm:flex btn-secondary justify-center px-3.5 py-2 rounded-xl text-xs font-bold text-[#4C5364] items-center gap-1.5 cursor-pointer"
                >
                  <Pencil size={13} />
                  Modifier
                </button>
                {activeCompat.recipe.steps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCookRecipe(activeCompat.recipe)}
                    className="h-10 sm:h-auto justify-center px-3 sm:px-3.5 sm:py-2 rounded-xl bg-[#E7F9F0] hover:bg-[#D5F4E4] text-xs font-bold text-[#0E7A48] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play size={13} />
                    <span className="sm:hidden">Cuisiner</span>
                    <span className="hidden sm:inline">Mode cuisine</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end">
                <button
                  type="button"
                  onClick={() => quickPlanRecipe(activeCompat.recipe, addDays(today, 1))}
                  className="btn-secondary h-10 sm:h-auto px-3 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold text-[#2F86EB] cursor-pointer shrink-0"
                >
                  Demain
                </button>
                <button
                  type="button"
                  onClick={() => quickPlanRecipe(activeCompat.recipe, today)}
                  className="btn-primary h-10 sm:h-auto flex-1 sm:flex-none justify-center px-3.5 sm:px-4 sm:py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
                >
                  <CalendarPlus size={14} />
                  <span className="sm:hidden">Aujourd’hui</span>
                  <span className="hidden sm:inline">Planifier aujourd’hui</span>
                </button>
              </div>
            </div>
          }
        >
          {(() => {
            const r = activeCompat.recipe;
            const total = nutrientsForLines(r.ingredients, foodMap);
            const per = scaleSummary(total, 1 / Math.max(1, r.portions));
            return (
              <div className="space-y-5">
                <div className="p-5 rounded-2xl bg-white border border-black/[0.07] flex flex-col sm:flex-row items-center gap-5">
                  <DishVisual style={r.dishStyle} coverUrl={r.coverUrl} size={132} alt={r.name} />
                  <div className="flex-1 w-full space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2.5 rounded-xl bg-[#FFF4EF]">
                        <div className="font-display text-lg font-bold text-[#C4380C] tabular">
                          {Math.round(per.kcal)}
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#767F90]">kcal / portion</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#FDECEF]">
                        <div className="font-display text-lg font-bold text-[#C8294A] tabular">
                          {Math.round(per.protein)} g
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#767F90]">protéines</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#E7F9F0]">
                        <div className="font-display text-lg font-bold text-[#0E7A48] tabular">
                          {Math.round(per.plantG)} g
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#767F90]">végétaux</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#767F90]">
                      {r.prepMinutes && (
                        <span className="flex items-center gap-1 font-semibold">
                          <Clock size={12} /> {r.prepMinutes} min
                        </span>
                      )}
                      {r.source && (
                        <span className="flex items-center gap-1 font-semibold truncate max-w-[300px]">
                          <ExternalLink size={12} />
                          {r.source.startsWith('http') ? (
                            <a
                              href={r.source}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[#2F86EB] hover:underline truncate"
                            >
                              {r.source}
                            </a>
                          ) : (
                            r.source
                          )}
                        </span>
                      )}
                      {r.tags && r.tags.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap">
                          {r.tags.map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-full bg-[#F2F4F8] text-[#586070] text-[10.5px] font-semibold"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                  {/* Ingredients with FoodChipVisual icons */}
                  <section className="md:col-span-5 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#8E96A6]">
                      Ingrédients ({r.portions} p.)
                    </h3>
                    <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
                      {r.ingredients.map((ing, idx) => {
                        const food = foodMap.get(ing.foodId);
                        const staple = isStapleFood(ing.foodId, data.settings);
                        const inStock = stockMap.has(ing.foodId);
                        return (
                          <div
                            key={`${ing.foodId}-${idx}`}
                            className="px-3 py-2 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FoodChipVisual
                                category={food?.category ?? 'épicerie'}
                                foodId={ing.foodId}
                                size={30}
                              />
                              <div className="min-w-0">
                                <div className="text-[13px] font-semibold text-[#12151D] truncate">
                                  {food?.name ?? ing.foodId}
                                </div>
                                {ing.note && (
                                  <div className="text-[10.5px] text-[#8E96A6] truncate">{ing.note}</div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-xs font-bold text-[#586070] tabular">
                                {formatQuantity(food, ing.amount, ing.unit)}
                              </span>
                              {staple ? (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#F3F5F9] text-[#767F90]">
                                  Placard
                                </span>
                              ) : inStock ? (
                                <span className="w-4 h-4 rounded-full bg-[#E7F9F0] text-[#0E7A48] flex items-center justify-center">
                                  <Check size={10} strokeWidth={3} />
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
                                  À acheter
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Steps */}
                  <section className="md:col-span-7 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#8E96A6]">
                      Préparation ({r.steps.length})
                    </h3>
                    {r.steps.length === 0 ? (
                      <div className="p-4 rounded-2xl bg-white border border-black/[0.07] text-xs text-[#8E96A6]">
                        Aucune étape renseignée.
                      </div>
                    ) : (
                      <ol className="space-y-2">
                        {r.steps.map((step, i) => (
                          <li
                            key={i}
                            className="p-3.5 rounded-2xl bg-white border border-black/[0.07] flex gap-3 text-[13.5px] leading-relaxed text-[#232834]"
                          >
                            <span className="w-6 h-6 rounded-full bg-[#FFF0EA] text-[#FF5A26] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular">
                              {i + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </div>

                {r.note && (
                  <div className="p-4 rounded-2xl bg-[#FFF9E8] border border-[#F5D782]/60 text-xs leading-relaxed text-[#6B4E08] whitespace-pre-line">
                    <strong className="block mb-1">Notes personnelles</strong>
                    {r.note}
                  </div>
                )}

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      mutate(
                        ['recipes'],
                        (prev) => ({ ...prev, recipes: prev.recipes.filter((x) => x.id !== r.id) }),
                        'Recette supprimée',
                      );
                      setDetailId(null);
                      onClearExternalRecipe();
                    }}
                    className="text-xs font-semibold text-[#C8294A] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    Supprimer cette recette
                  </button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {linkImportOpen && (
        <ImportRecipeFromLinkModal
          onClose={() => setLinkImportOpen(false)}
          onOpenSettings={() => {
            setLinkImportOpen(false);
            setTab('settings');
          }}
          onExtracted={(draft) => {
            setLinkImportOpen(false);
            setEditingState({ recipe: null, prefillDraft: draft });
          }}
        />
      )}

      {editingState && (
        <RecipeEditorModal
          initial={editingState.recipe}
          prefillDraft={editingState.prefillDraft ?? null}
          onClose={() => setEditingState(null)}
        />
      )}

      {cookRecipe && <CookModeModal recipe={cookRecipe} onClose={() => setCookRecipe(null)} />}
    </div>
  );
}

/**
 * Mini fenêtre dédiée pour créer une recette à partir d'un lien (YouTube, article),
 * ou en option d'un texte / photo via Gemini.
 */
function ImportRecipeFromLinkModal({
  onClose,
  onOpenSettings,
  onExtracted,
}: {
  onClose: () => void;
  onOpenSettings: () => void;
  onExtracted: (draft: AiRecipeDraft) => void;
}) {
  const aiImageInputRef = useRef<HTMLInputElement | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiUrl, setAiUrl] = useState('');
  const [showAlt, setShowAlt] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiImage, setAiImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAiConfig()
      .then((cfg) => setAiConfigured(cfg.configured))
      .catch(() => setAiConfigured(false));
  }, []);

  const handlePickAiImage = async (file: File) => {
    setError(null);
    try {
      const res = await compressImageFileToDataUrl(file, {
        maxDimension: 1400,
        quality: 0.86,
        forceJpeg: true,
      });
      setAiImage({ base64: res.base64, mimeType: res.mimeType, name: file.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image illisible.');
    }
  };

  const canAnalyze = showAlt ? Boolean(aiText.trim() || aiImage) : Boolean(aiUrl.trim());

  const handleAnalyze = async () => {
    if (!canAnalyze || loading) return;
    setLoading(true);
    setError(null);
    try {
      const draft = await extractRecipeWithAi(
        showAlt
          ? {
              text: aiText.trim() || undefined,
              imageBase64: aiImage?.base64,
              imageMime: aiImage?.mimeType,
            }
          : { url: aiUrl.trim() },
      );
      onExtracted(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l’analyse Gemini.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Nouvelle recette par lien"
      width="max-w-[540px]"
    >
      <div className="space-y-4">
        {aiConfigured === false ? (
          <div className="p-4 rounded-2xl bg-[#FFF9E8] border border-[#F5D782]/70 space-y-3">
            <p className="text-xs font-semibold text-[#6B4E08] leading-relaxed">
              Pour récupérer automatiquement une recette depuis un lien, une description ou une photo,
              ajoute d’abord ta clé API Gemini dans les paramètres.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="btn-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              Configurer ma clé Gemini →
            </button>
          </div>
        ) : (
          <>
            {!showAlt ? (
              <div className="space-y-2.5">
                <p className="text-xs text-[#646C7D]">
                  Colle le lien d’une vidéo YouTube ou d’un article de recette. L’IA prépare la fiche que
                  tu pourras ajuster juste après.
                </p>
                <div className="flex gap-2">
                  <input
                    type="url"
                    autoFocus
                    value={aiUrl}
                    onChange={(e) => setAiUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAnalyze();
                      }
                    }}
                    placeholder="https://youtube.com/watch?v=… ou lien d’un article"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-black/[0.09] text-sm outline-none focus:border-[#2F86EB] focus:ring-2 focus:ring-[#2F86EB]/15 transition-all"
                  />
                  <button
                    type="button"
                    disabled={loading || !aiUrl.trim()}
                    onClick={() => void handleAnalyze()}
                    className="btn-primary px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 shrink-0 tactile-btn cursor-pointer"
                  >
                    {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                    {loading ? 'Analyse…' : 'Analyser'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  rows={5}
                  autoFocus
                  value={aiText}
                  onChange={(e) => setAiText(e.target.value)}
                  placeholder="Colle ici le texte d’une recette (description Instagram/YouTube, note, blog…)"
                  className="w-full p-3.5 rounded-2xl bg-white border border-black/[0.09] text-xs leading-relaxed outline-none focus:border-[#2F86EB] focus:ring-2 focus:ring-[#2F86EB]/15"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => aiImageInputRef.current?.click()}
                      className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus size={13} />
                      {aiImage ? aiImage.name : 'Ajouter une photo'}
                    </button>
                    {aiImage && (
                      <button
                        type="button"
                        onClick={() => setAiImage(null)}
                        className="text-xs text-[#C8294A] font-semibold cursor-pointer"
                      >
                        Retirer
                      </button>
                    )}
                    <input
                      ref={aiImageInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handlePickAiImage(file);
                        e.target.value = '';
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={loading || !canAnalyze}
                    onClick={() => void handleAnalyze()}
                    className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 tactile-btn cursor-pointer"
                  >
                    {loading ? <Loader2 size={14} className="animate-spin" /> : null}
                    {loading ? 'Analyse…' : 'Analyser'}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#F24E42]/20 text-xs font-semibold text-[#C8294A] flex items-start gap-2">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="pt-2 border-t border-black/[0.06] flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setShowAlt((v) => !v);
                  setError(null);
                }}
                className="text-xs font-semibold text-[#646C7D] hover:text-[#12151D] transition-colors cursor-pointer"
              >
                {showAlt ? '← Revenir au lien YouTube / article' : 'Ou coller du texte / une photo'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function RecipeEditorModal({
  initial,
  prefillDraft,
  onClose,
}: {
  initial: Recipe | null;
  prefillDraft: AiRecipeDraft | null;
  onClose: () => void;
}) {
  const { today, foods, foodMap, mutate } = useSitos();
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const photoPopoverRef = useRef<HTMLDivElement | null>(null);
  const stepRefs = useRef<(HTMLTextAreaElement | null)[]>([]);

  const initialMatched = useMemo(() => {
    if (!prefillDraft || !Array.isArray(prefillDraft.ingredients) || prefillDraft.ingredients.length === 0) {
      return { matched: [] as QuantityLine[], unmatched: [] as RawImportedIngredient[] };
    }
    return matchRawIngredients(prefillDraft.ingredients, foods, false);
    // Calculé une seule fois à l'ouverture depuis le brouillon importé
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initialDishType = prefillDraft ? normalizeDishType(prefillDraft.dishType) : (initial?.dishType ?? 'Plat');
  const initialName = prefillDraft?.name ?? initial?.name ?? '';

  const [name, setName] = useState(initialName);
  const [dishType, setDishType] = useState<DishType>(initialDishType);
  const [status, setStatus] = useState<RecipeStatus>(initial?.status ?? 'validee');
  const [portions, setPortions] = useState(
    prefillDraft?.portions && prefillDraft.portions >= 1
      ? Math.round(prefillDraft.portions)
      : (initial?.portions ?? 2),
  );
  const [fridgeDays, setFridgeDays] = useState(
    prefillDraft?.fridgeDays && prefillDraft.fridgeDays >= 1
      ? Math.round(prefillDraft.fridgeDays)
      : (initial?.fridgeDays ?? 3),
  );
  const [prepMinutes, setPrepMinutes] = useState(
    prefillDraft?.prepMinutes && prefillDraft.prepMinutes >= 1
      ? Math.round(prefillDraft.prepMinutes)
      : (initial?.prepMinutes ?? 20),
  );
  const [dishStyle, setDishStyle] = useState<DishStyle>(
    prefillDraft ? inferDishStyle(initialName, initialDishType) : (initial?.dishStyle ?? 'bowl'),
  );
  const [coverUrl, setCoverUrl] = useState(prefillDraft?.coverUrl ?? initial?.coverUrl ?? '');
  const [source, setSource] = useState(prefillDraft?.source ?? initial?.source ?? '');
  const [tagsText, setTagsText] = useState(
    prefillDraft?.tags && prefillDraft.tags.length > 0
      ? prefillDraft.tags.join(', ')
      : (initial?.tags ?? []).join(', '),
  );
  const [ingredients, setIngredients] = useState<QuantityLine[]>(
    prefillDraft ? initialMatched.matched : (initial?.ingredients ?? []),
  );
  const [unmatchedAi, setUnmatchedAi] = useState<RawImportedIngredient[]>(initialMatched.unmatched);
  const [steps, setSteps] = useState<string[]>(() => {
    const raw =
      prefillDraft && Array.isArray(prefillDraft.steps) && prefillDraft.steps.length > 0
        ? prefillDraft.steps.map((s) => s.trim()).filter(Boolean)
        : (initial?.steps ?? []);
    return raw.length > 0 ? raw : [''];
  });
  const [note, setNote] = useState(prefillDraft?.note ?? initial?.note ?? '');

  // Photo popover state
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [showPhotoUrlInput, setShowPhotoUrlInput] = useState(false);
  const [photoUrlDraft, setPhotoUrlDraft] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Paste steps & collapsible notes
  const [showPasteSteps, setShowPasteSteps] = useState(false);
  const [pasteStepsRaw, setPasteStepsRaw] = useState('');
  const [showNotes, setShowNotes] = useState(
    Boolean(
      (prefillDraft?.note ?? initial?.note ?? '').trim() ||
        (prefillDraft?.source ?? initial?.source ?? '').trim() ||
        ((prefillDraft?.tags?.length ?? 0) > 0 || (initial?.tags?.length ?? 0) > 0),
    ),
  );

  useEffect(() => {
    if (!photoMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (photoPopoverRef.current && !photoPopoverRef.current.contains(e.target as Node)) {
        setPhotoMenuOpen(false);
        setShowPhotoUrlInput(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [photoMenuOpen]);

  const perPortion = useMemo(
    () => scaleSummary(nutrientsForLines(ingredients, foodMap), 1 / Math.max(1, portions)),
    [ingredients, foodMap, portions],
  );

  const addedFoodIds = useMemo(() => new Set(ingredients.map((i) => i.foodId)), [ingredients]);

  const handleLocalPhoto = async (file: File) => {
    setPhotoBusy(true);
    setPhotoError(null);
    setPhotoMenuOpen(false);
    try {
      const res = await compressImageFileToDataUrl(file, { maxDimension: 720, quality: 0.82 });
      setCoverUrl(res.dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Photo illisible.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const addPlaceholderIngredient = (raw: RawImportedIngredient) => {
    const unit: Unit = raw.unit === 'ml' || raw.unit === 'g' || raw.unit === 'piece' ? raw.unit : 'g';
    const placeholder = createPlaceholderFood(raw.name || raw.raw || 'Ingrédient', unit);
    mutate(['foods'], (prev) => ({
      ...prev,
      customFoods: prev.customFoods.some((f) => f.id === placeholder.id)
        ? prev.customFoods
        : [...prev.customFoods, placeholder],
    }));
    setIngredients((prev) => [
      ...prev,
      {
        foodId: placeholder.id,
        amount:
          raw.amount && raw.amount > 0
            ? roundDisplay(raw.amount, unit === 'piece' ? 2 : 0)
            : unit === 'piece'
              ? 1
              : 100,
        unit,
        note: raw.note ?? undefined,
      },
    ]);
    setUnmatchedAi((prev) => prev.filter((u) => u !== raw));
  };

  const createAllUnmatched = () => {
    if (unmatchedAi.length === 0) return;
    const toAddFoods: ReturnType<typeof createPlaceholderFood>[] = [];
    const toAddLines: QuantityLine[] = [];
    for (const raw of unmatchedAi) {
      const unit: Unit = raw.unit === 'ml' || raw.unit === 'g' || raw.unit === 'piece' ? raw.unit : 'g';
      const placeholder = createPlaceholderFood(raw.name || raw.raw || 'Ingrédient', unit);
      if (!foods.some((f) => f.id === placeholder.id) && !toAddFoods.some((f) => f.id === placeholder.id)) {
        toAddFoods.push(placeholder);
      }
      toAddLines.push({
        foodId: placeholder.id,
        amount:
          raw.amount && raw.amount > 0
            ? roundDisplay(raw.amount, unit === 'piece' ? 2 : 0)
            : unit === 'piece'
              ? 1
              : 100,
        unit,
        note: raw.note ?? undefined,
      });
    }
    if (toAddFoods.length > 0) {
      mutate(['foods'], (prev) => ({
        ...prev,
        customFoods: [...prev.customFoods, ...toAddFoods],
      }));
    }
    setIngredients((prev) => [...prev, ...toAddLines]);
    setUnmatchedAi([]);
  };

  const updateIngredient = (idx: number, patch: Partial<QuantityLine>) => {
    setIngredients((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)));
  };

  const moveIngredient = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= ingredients.length) return;
    setIngredients((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    setSteps((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const insertStepAfter = (idx: number) => {
    setSteps((prev) => [...prev.slice(0, idx + 1), '', ...prev.slice(idx + 1)]);
    window.setTimeout(() => stepRefs.current[idx + 1]?.focus(), 20);
  };

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const cleanSteps = steps.map((s) => s.trim()).filter(Boolean);
    const cleanTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const recipe: Recipe = {
      id: initial?.id ?? makeId('rec'),
      name: cleanName,
      dishType,
      status,
      favorite: initial?.favorite ?? false,
      prepMinutes: Math.max(1, prepMinutes),
      portions: Math.max(1, portions),
      fridgeDays: Math.max(1, fridgeDays),
      dishStyle,
      coverUrl: coverUrl.trim() || undefined,
      source: source.trim() || undefined,
      externalId: initial?.externalId,
      ingredients,
      steps: cleanSteps,
      note: note.trim() || undefined,
      tags: cleanTags,
      createdAt: initial?.createdAt ?? today,
    };

    mutate(
      ['recipes'],
      (prev) => ({
        ...prev,
        recipes: initial
          ? prev.recipes.map((r) => (r.id === initial.id ? recipe : r))
          : [recipe, ...prev.recipes],
      }),
      initial ? 'Recette mise à jour' : 'Recette ajoutée au carnet',
    );
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? 'Modifier la recette' : 'Nouvelle recette'}
      width="max-w-[920px]"
      footer={
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center justify-center sm:justify-start gap-2.5 text-xs font-semibold text-[#5E6676] tabular">
            <span>
              <strong className="text-[#12151D]">{Math.round(perPortion.kcal)}</strong> kcal / p.
            </span>
            <span>·</span>
            <span>
              <strong className="text-[#12151D]">{Math.round(perPortion.protein)} g</strong> prot.
            </span>
            <span>·</span>
            <span>
              <strong className="text-[#12151D]">{Math.round(perPortion.plantG)} g</strong> vég.
            </span>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary justify-center px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold text-[#586070] cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!name.trim()}
              className="btn-primary justify-center px-5 py-2.5 rounded-xl disabled:opacity-40 text-xs font-bold tactile-btn cursor-pointer"
            >
              Enregistrer
            </button>
          </div>
        </div>
      }
    >
      {/* Compact Identity Card with clickable photo popover */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-black/[0.07] space-y-3.5 sm:space-y-0 sm:flex sm:flex-row sm:items-center sm:gap-4">
        <div className="flex items-center gap-3.5 sm:block">
          <div ref={photoPopoverRef} className="relative shrink-0">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith('image/')) void handleLocalPhoto(file);
              }}
              onClick={() => {
                setPhotoMenuOpen((v) => !v);
                setShowPhotoUrlInput(false);
                setPhotoUrlDraft(coverUrl.startsWith('data:') ? '' : coverUrl);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setPhotoMenuOpen((v) => !v);
                }
              }}
              title="Changer la photo ou le visuel"
              className="relative group cursor-pointer rounded-full focus:outline-none focus:ring-2 focus:ring-[#FF5A26]/40"
            >
              <span className="sm:hidden">
                <DishVisual
                  style={dishStyle}
                  coverUrl={coverUrl.trim() || undefined}
                  size={72}
                  alt={name || 'Aperçu'}
                />
              </span>
              <span className="hidden sm:block">
                <DishVisual
                  style={dishStyle}
                  coverUrl={coverUrl.trim() || undefined}
                  size={92}
                  alt={name || 'Aperçu'}
                />
              </span>
              <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-white border border-black/[0.1] shadow-sm flex items-center justify-center text-[#4C5364] group-hover:text-[#FF5A26] group-hover:scale-105 transition-all">
                {photoBusy ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
              </span>
            </div>

            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleLocalPhoto(file);
                e.target.value = '';
              }}
            />

            {/* Photo picker popover */}
            {photoMenuOpen && (
              <div className="absolute left-0 top-[calc(100%+10px)] z-50 w-[268px] max-w-[calc(100vw-2.5rem)] p-2 rounded-2xl bg-white border border-black/[0.09] shadow-[0_20px_48px_-12px_rgba(15,23,42,0.28)] space-y-1.5 animate-pop-up">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl flex items-center gap-2.5 text-xs font-bold text-[#12151D] hover:bg-[#F3F5F9] transition-colors cursor-pointer"
                >
                  <ImagePlus size={14} className="text-[#FF5A26]" />
                  {isNative ? 'Photo sur mon Mac' : 'Choisir une photo'}
                </button>

                {!showPhotoUrlInput ? (
                  <button
                    type="button"
                    onClick={() => setShowPhotoUrlInput(true)}
                    className="w-full px-3 py-2.5 sm:py-2 rounded-xl flex items-center gap-2.5 text-xs font-bold text-[#12151D] hover:bg-[#F3F5F9] transition-colors cursor-pointer"
                  >
                    <Link2 size={14} className="text-[#2F86EB]" />
                    Coller un lien photo
                  </button>
                ) : (
                  <div className="px-2 py-1.5 flex items-center gap-1.5">
                    <input
                      type="url"
                      autoFocus
                      value={photoUrlDraft}
                      onChange={(e) => setPhotoUrlDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (photoUrlDraft.trim()) setCoverUrl(photoUrlDraft.trim());
                          setPhotoMenuOpen(false);
                          setShowPhotoUrlInput(false);
                        }
                      }}
                      placeholder="https://…"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#F6F7FA] border border-black/[0.08] text-xs outline-none focus:border-[#2F86EB]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (photoUrlDraft.trim()) setCoverUrl(photoUrlDraft.trim());
                        setPhotoMenuOpen(false);
                        setShowPhotoUrlInput(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#12151D] text-white text-[11px] font-bold cursor-pointer"
                    >
                      OK
                    </button>
                  </div>
                )}

                <div className="pt-1.5 border-t border-black/[0.06] px-1.5 space-y-1.5">
                  <div className="text-[10.5px] font-bold text-[#8E96A6] px-1">Visuel studio</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {DISH_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setDishStyle(st.id);
                          setCoverUrl('');
                          setPhotoMenuOpen(false);
                        }}
                        title={st.label}
                        className={`p-1 rounded-xl flex flex-col items-center gap-0.5 border transition-all cursor-pointer ${
                          !coverUrl && dishStyle === st.id
                            ? 'border-[#FF5A26] bg-[#FFF7F4]'
                            : 'border-transparent hover:bg-[#F5F6F9]'
                        }`}
                      >
                        <DishVisual style={st.id} size={32} />
                      </button>
                    ))}
                  </div>
                </div>

                {coverUrl && (
                  <div className="pt-1 border-t border-black/[0.06]">
                    <button
                      type="button"
                      onClick={() => {
                        setCoverUrl('');
                        setPhotoMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 sm:py-1.5 rounded-xl flex items-center gap-2 text-xs font-semibold text-[#C8294A] hover:bg-[#FDECEF] transition-colors cursor-pointer"
                    >
                      <Trash2 size={13} />
                      Retirer la photo
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mobile Name Input right next to photo */}
          <div className="sm:hidden flex-1 min-w-0 space-y-1">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom de la recette"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F6F7FA] border border-transparent focus:border-[#FF5A26] focus:bg-white font-display text-[17px] font-bold tracking-tight text-[#12151D] placeholder:text-[#A0A7B4] outline-none transition-all"
            />
            {photoError && <p className="text-[11px] font-semibold text-[#C8294A] px-1">{photoError}</p>}
          </div>
        </div>

        <div className="flex-1 w-full space-y-3">
          {/* Desktop Name Input */}
          <div className="hidden sm:block space-y-1">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom de la recette"
              className="w-full px-3.5 py-2 rounded-xl bg-[#F6F7FA] border border-transparent focus:border-[#FF5A26] focus:bg-white font-display text-[19px] font-bold tracking-tight text-[#12151D] placeholder:text-[#A0A7B4] outline-none transition-all"
            />
            {photoError && <p className="text-[11px] font-semibold text-[#C8294A] px-1">{photoError}</p>}
          </div>

          {/* Mobile: 2 rows (Type + Statut, then 3 equal numeric inputs). Desktop: 5-col single row */}
          <div className="grid grid-cols-6 sm:grid-cols-5 gap-2">
            <div className="col-span-3 sm:col-span-1 space-y-1">
              <span className="block text-[10.5px] font-bold text-[#8E96A6]">Type</span>
              <Select<DishType>
                size="sm"
                ariaLabel="Type de plat"
                value={dishType}
                onChange={setDishType}
                options={DISH_TYPE_SELECT_OPTIONS}
                className="w-full"
              />
            </div>

            <div className="col-span-3 sm:col-span-1 space-y-1">
              <span className="block text-[10.5px] font-bold text-[#8E96A6]">Statut</span>
              <div className="mac-well p-0.5 rounded-xl grid grid-cols-2 gap-0.5 h-[38px] sm:h-[32px]">
                {(
                  [
                    { id: 'a-tester', label: 'À tester' },
                    { id: 'validee', label: 'Validée' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStatus(s.id)}
                    className={`rounded-lg text-[11px] sm:text-[10.5px] font-bold transition-all cursor-pointer ${
                      status === s.id
                        ? s.id === 'validee'
                          ? 'bg-[#1FB36D] text-white shadow-xs'
                          : 'bg-[#FF5A26] text-white shadow-xs'
                        : 'text-[#5E6676] hover:text-[#12151D]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="col-span-2 sm:col-span-1 space-y-1">
              <span className="block text-[10.5px] font-bold text-[#8E96A6]">Portions</span>
              <input
                type="number"
                min="1"
                max="20"
                value={portions}
                onChange={(e) => setPortions(Math.max(1, Number(e.target.value) || 1))}
                className="w-full h-[38px] sm:h-[32px] px-2.5 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold tabular outline-none focus:border-[#FF5A26]"
              />
            </label>
            <label className="col-span-2 sm:col-span-1 space-y-1">
              <span className="block text-[10.5px] font-bold text-[#8E96A6]">Prépa (min)</span>
              <input
                type="number"
                min="1"
                value={prepMinutes}
                onChange={(e) => setPrepMinutes(Math.max(1, Number(e.target.value) || 10))}
                className="w-full h-[38px] sm:h-[32px] px-2.5 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold tabular outline-none focus:border-[#FF5A26]"
              />
            </label>
            <label className="col-span-2 sm:col-span-1 space-y-1">
              <span className="block text-[10.5px] font-bold text-[#8E96A6]">Frigo (j)</span>
              <input
                type="number"
                min="1"
                max="14"
                value={fridgeDays}
                onChange={(e) => setFridgeDays(Math.max(1, Number(e.target.value) || 3))}
                className="w-full h-[38px] sm:h-[32px] px-2.5 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold tabular outline-none focus:border-[#FF5A26]"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Unmatched AI ingredients banner (only when prefilled from link/AI) */}
      {unmatchedAi.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-[#FFF9E8] border border-[#F5D782]/70 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#6B4E08]">
              {unmatchedAi.length} ingrédient{unmatchedAi.length > 1 ? 's' : ''} non trouvé
              {unmatchedAi.length > 1 ? 's' : ''} dans le catalogue
            </span>
            <button
              type="button"
              onClick={createAllUnmatched}
              className="px-2.5 py-1 rounded-lg bg-[#6B4E08] text-white text-[11px] font-bold cursor-pointer"
            >
              Tout créer &amp; ajouter
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {unmatchedAi.map((u, i) => (
              <button
                key={`${u.name}-${i}`}
                type="button"
                onClick={() => addPlaceholderIngredient(u)}
                className="px-2.5 py-1 rounded-full bg-white border border-[#E5C15E] text-[11px] font-semibold text-[#5C4103] hover:bg-[#FFF3CC] cursor-pointer"
              >
                + {u.raw || u.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2-Column Editorial Composition: Ingredients | Preparation */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* Left: Ingredients with persistent icons + 1-click quickAdd */}
        <section className="md:col-span-6 space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="font-display text-[15px] font-bold text-[#12151D]">Ingrédients</h3>
            <span className="text-xs font-semibold text-[#8E96A6] tabular">{ingredients.length}</span>
          </div>

          {ingredients.length > 0 && (
            <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
              {ingredients.map((ing, idx) => {
                const food = foodMap.get(ing.foodId);
                const units = food ? availableUnits(food) : (['g', 'ml', 'piece'] as Unit[]);
                const step = ing.unit === 'piece' ? 0.5 : 10;
                return (
                  <div
                    key={`${ing.foodId}-${idx}`}
                    className="group px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0 flex-1">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <FoodChipVisual
                          category={food?.category ?? 'épicerie'}
                          foodId={ing.foodId}
                          size={32}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[12.5px] font-semibold text-[#12151D] truncate">
                            {food?.name ?? ing.foodId}
                          </div>
                          <input
                            type="text"
                            value={ing.note ?? ''}
                            onChange={(e) => updateIngredient(idx, { note: e.target.value || undefined })}
                            placeholder="Précision…"
                            className="w-full px-1 -ml-1 py-0.5 rounded bg-transparent hover:bg-[#F5F6F9] focus:bg-[#F5F6F9] text-[10.5px] text-[#767F90] placeholder:text-[#B4BAC6] outline-none"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIngredients((prev) => prev.filter((_, i) => i !== idx))}
                        className="sm:hidden w-9 h-9 -mr-1 rounded-xl hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label="Supprimer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-1.5 pl-[42px] sm:pl-0 shrink-0">
                      <div className="flex items-center gap-1.5 sm:gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateIngredient(idx, {
                              amount: Math.max(step, roundDisplay(ing.amount - step, 2)),
                            })
                          }
                          className="w-8 h-8 sm:w-6 sm:h-6 rounded-lg bg-[#F2F4F8] hover:bg-[#E7EAF1] flex items-center justify-center text-[#5A6170] cursor-pointer"
                          aria-label="Diminuer"
                        >
                          <Minus size={12} />
                        </button>
                        <input
                          type="number"
                          min="0"
                          step={step}
                          value={ing.amount}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v) && v >= 0) updateIngredient(idx, { amount: v });
                          }}
                          className="w-16 sm:w-12 px-1 py-1.5 sm:py-1 rounded-lg bg-[#F6F7FA] border border-black/[0.08] text-xs sm:text-[11.5px] font-bold text-center tabular outline-none focus:border-[#FF5A26]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateIngredient(idx, { amount: roundDisplay(ing.amount + step, 2) })
                          }
                          className="w-8 h-8 sm:w-6 sm:h-6 rounded-lg bg-[#F2F4F8] hover:bg-[#E7EAF1] flex items-center justify-center text-[#5A6170] cursor-pointer"
                          aria-label="Augmenter"
                        >
                          <Plus size={12} />
                        </button>

                        {units.length > 1 ? (
                          <Select<Unit>
                            size="sm"
                            ariaLabel="Unité"
                            value={ing.unit}
                            onChange={(u) => updateIngredient(idx, { unit: u })}
                            options={units.map((u) => ({
                              value: u,
                              label: u === 'piece' ? 'pce' : u,
                            }))}
                            className="w-[66px] sm:w-[58px]"
                          />
                        ) : (
                          <span className="text-xs sm:text-[11px] font-semibold text-[#767F90] px-1">
                            {ing.unit === 'piece' ? 'pce' : ing.unit}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 opacity-80 sm:opacity-60 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveIngredient(idx, -1)}
                          className="w-8 h-8 sm:w-5 sm:h-5 rounded-lg sm:rounded hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                          aria-label="Monter"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === ingredients.length - 1}
                          onClick={() => moveIngredient(idx, 1)}
                          className="w-8 h-8 sm:w-5 sm:h-5 rounded-lg sm:rounded hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                          aria-label="Descendre"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIngredients((prev) => prev.filter((_, i) => i !== idx))}
                          className="hidden sm:flex w-5 h-5 rounded hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] items-center justify-center cursor-pointer"
                          aria-label="Supprimer"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <FoodSearch
            quickAdd
            addedFoodIds={addedFoodIds}
            placeholder="Ajouter un ingrédient…"
            onSelect={(line) => setIngredients((prev) => [...prev, line])}
          />
        </section>

        {/* Right: Preparation steps */}
        <section className="md:col-span-6 space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="font-display text-[15px] font-bold text-[#12151D]">Préparation</h3>
            <button
              type="button"
              onClick={() => setShowPasteSteps((v) => !v)}
              className="text-[11px] font-semibold text-[#646C7D] hover:text-[#12151D] transition-colors cursor-pointer"
            >
              {showPasteSteps ? 'Fermer' : 'Coller une liste'}
            </button>
          </div>

          {showPasteSteps && (
            <div className="p-3 rounded-2xl bg-white border border-black/[0.08] space-y-2 animate-pop-up">
              <textarea
                rows={4}
                value={pasteStepsRaw}
                onChange={(e) => setPasteStepsRaw(e.target.value)}
                placeholder={'1. Couper les légumes\n2. Faire revenir 5 min\n3. Ajouter la sauce'}
                className="w-full p-2.5 rounded-xl bg-[#F6F7FA] border border-black/[0.07] text-xs leading-relaxed outline-none focus:border-[#FF5A26]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPasteSteps(false);
                    setPasteStepsRaw('');
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold text-[#646C7D] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const parsed = splitStepsText(pasteStepsRaw);
                    if (parsed.length > 0) {
                      setSteps((prev) => {
                        const existing = prev.filter((s) => s.trim().length > 0);
                        return [...existing, ...parsed];
                      });
                    }
                    setPasteStepsRaw('');
                    setShowPasteSteps(false);
                  }}
                  className="px-3 py-1 rounded-lg bg-[#12151D] text-white text-xs font-bold cursor-pointer"
                >
                  Découper et ajouter
                </button>
              </div>
            </div>
          )}

          <ol className="space-y-2">
            {steps.map((step, idx) => (
              <li
                key={idx}
                className="group p-2.5 rounded-2xl bg-white border border-black/[0.07] flex items-start gap-2.5 focus-within:border-[#FF5A26]/40 transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-[#FFF0EA] text-[#FF5A26] font-display font-bold text-[11.5px] flex items-center justify-center shrink-0 mt-1 tabular">
                  {idx + 1}
                </span>
                <textarea
                  ref={(el) => {
                    stepRefs.current[idx] = el;
                  }}
                  rows={Math.max(2, Math.min(6, Math.ceil((step.length || 1) / 48)))}
                  value={step}
                  onChange={(e) =>
                    setSteps((prev) => prev.map((s, i) => (i === idx ? e.target.value : s)))
                  }
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      insertStepAfter(idx);
                    }
                  }}
                  placeholder={idx === 0 ? 'Décris la première étape…' : `Étape ${idx + 1}…`}
                  className="flex-1 px-2 py-1 rounded-xl bg-transparent focus:bg-[#F8F9FB] text-[13px] leading-relaxed text-[#12151D] placeholder:text-[#A0A7B4] outline-none resize-none transition-all"
                />
                <div className="flex flex-col gap-0.5 shrink-0 opacity-35 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveStep(idx, -1)}
                    className="w-5 h-5 rounded hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                    aria-label="Monter l'étape"
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === steps.length - 1}
                    onClick={() => moveStep(idx, 1)}
                    className="w-5 h-5 rounded hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                    aria-label="Descendre l'étape"
                  >
                    <ArrowDown size={11} />
                  </button>
                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                      className="w-5 h-5 rounded hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                      aria-label="Supprimer l'étape"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>

          <div className="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onClick={() => insertStepAfter(steps.length - 1)}
              className="btn-secondary px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={13} className="text-[#FF5A26]" />
              Ajouter une étape
            </button>
            <span className="hidden sm:inline text-[10.5px] text-[#98A0AE]">⌘↵ étape suivante</span>
          </div>
        </section>
      </div>

      {/* Collapsible Notes, source & tags */}
      <div className="pt-2 border-t border-black/[0.06] space-y-3">
        <button
          type="button"
          onClick={() => setShowNotes((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-bold text-[#646C7D] hover:text-[#12151D] transition-colors cursor-pointer"
        >
          <ChevronDown
            size={14}
            className={`transition-transform ${showNotes ? 'rotate-180' : ''}`}
          />
          Notes, source &amp; tags
        </button>

        {showNotes && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 animate-pop-up">
            <label className="md:col-span-7 block space-y-1">
              <span className="text-[11px] font-bold text-[#767F90]">Notes personnelles</span>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Variantes, astuces de cuisson, conservation…"
                className="w-full p-3 rounded-2xl bg-white border border-black/[0.08] text-xs leading-relaxed outline-none focus:border-[#FF5A26]"
              />
            </label>

            <div className="md:col-span-5 space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-[#767F90]">Source (optionnel)</span>
                <input
                  type="text"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder="https://… ou livre / blog"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#FF5A26]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-[#767F90]">Tags (virgules)</span>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="rapide, végé, batch"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#FF5A26]"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function CookModeModal({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const { foodMap } = useSitos();
  const [checkedIng, setCheckedIng] = useState<number[]>([]);
  const [doneSteps, setDoneSteps] = useState<number[]>([]);

  const toggle = (list: number[], set: (v: number[]) => void, i: number) =>
    set(list.includes(i) ? list.filter((x) => x !== i) : [...list, i]);

  return (
    <div className="fixed inset-0 z-50 bg-[#F5F6F9] flex flex-col animate-fade-in">
      <header className="px-4 sm:px-8 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 sm:py-5 bg-white border-b border-black/[0.07] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <span className="sm:hidden shrink-0">
            <DishVisual style={recipe.dishStyle} coverUrl={recipe.coverUrl} size={44} />
          </span>
          <span className="hidden sm:block shrink-0">
            <DishVisual style={recipe.dishStyle} coverUrl={recipe.coverUrl} size={58} />
          </span>
          <div className="min-w-0">
            <div className="text-[10.5px] sm:text-xs font-bold uppercase tracking-wider text-[#1FB36D] tabular">
              Mode cuisine · {doneSteps.length}/{recipe.steps.length} étape{recipe.steps.length > 1 ? 's' : ''}
            </div>
            <h2 className="font-display text-lg sm:text-2xl font-bold text-[#12151D] truncate">{recipe.name}</h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-10 sm:h-auto px-4 sm:py-2 rounded-xl bg-[#12151D] text-white text-xs font-bold shrink-0 cursor-pointer"
        >
          Quitter
        </button>
      </header>

      <div className="flex-1 overflow-y-auto max-w-5xl w-full mx-auto px-4 sm:px-8 py-4 sm:py-8 pb-[max(2rem,env(safe-area-inset-bottom))] grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-8">
        <div className="md:col-span-4 space-y-2.5 sm:space-y-3">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#12151D]">Ingrédients</h3>
          <div className="tactile-card p-2.5 sm:p-3 space-y-1.5">
            {recipe.ingredients.map((ing, i) => {
              const food = foodMap.get(ing.foodId);
              const done = checkedIng.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => toggle(checkedIng, setCheckedIng, i)}
                  className={`w-full p-2.5 sm:p-2 rounded-xl flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                    done ? 'bg-[#E7F9F0] text-[#0E7A48] line-through opacity-75' : 'hover:bg-[#F5F6F9]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <FoodChipVisual category={food?.category ?? 'épicerie'} foodId={ing.foodId} size={28} />
                    <span className="text-sm font-semibold truncate">{food?.name ?? ing.foodId}</span>
                  </span>
                  <span className="text-xs font-bold tabular shrink-0">
                    {formatQuantity(food, ing.amount, ing.unit)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="md:col-span-8 space-y-3 sm:space-y-4">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#12151D]">Préparation</h3>
          {recipe.steps.map((step, i) => {
            const done = doneSteps.includes(i);
            return (
              <button
                key={i}
                type="button"
                onClick={() => toggle(doneSteps, setDoneSteps, i)}
                className={`w-full tactile-card p-4 sm:p-6 text-left flex gap-3 sm:gap-4 items-start transition-all cursor-pointer ${
                  done ? 'opacity-50' : ''
                }`}
              >
                <span
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full font-display font-bold text-sm sm:text-base flex items-center justify-center shrink-0 ${
                    done ? 'bg-[#1FB36D] text-white' : 'bg-[#FFF0EA] text-[#FF5A26]'
                  }`}
                >
                  {done ? <Check size={16} /> : i + 1}
                </span>
                <p className={`text-[15px] sm:text-lg leading-relaxed font-medium text-[#12151D] ${done ? 'line-through' : ''}`}>
                  {step}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
