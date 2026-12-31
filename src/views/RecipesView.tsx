import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  Check,
  ChefHat,
  ChevronDown,
  Clock,
  Database,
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
  Upload,
  X,
} from 'lucide-react';
import { useSitos } from '../state/store';
import {
  extractRecipeWithAi,
  getAiConfig,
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
import { DishVisual } from '../components/DishVisual';
import { FoodSearch } from '../components/FoodSearch';
import { Modal } from '../components/Modal';
import { Select } from '../components/Select';
import { SyllogeImportModal } from '../components/SyllogeImportModal';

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

  const [query, setQuery] = useState('');
  const [onlyReady, setOnlyReady] = useState(false);
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [dishType, setDishType] = useState<'Tous' | DishType>('Tous');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingState, setEditingState] = useState<{
    recipe: Recipe | null;
    openAiPanel?: boolean;
  } | null>(null);
  const [cookRecipe, setCookRecipe] = useState<Recipe | null>(null);
  const [syllogeOpen, setSyllogeOpen] = useState(false);
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const importMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!importMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (importMenuRef.current && !importMenuRef.current.contains(e.target as Node)) {
        setImportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [importMenuOpen]);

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
    <div className="space-y-6 pb-8">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.025em] text-[#12151D]">
            Carnet de recettes
          </h1>
          <p className="text-xs font-medium text-[#767F90]">
            {data.recipes.length} recette{data.recipes.length > 1 ? 's' : ''} · classées automatiquement
            selon ton frigo (basiques du placard inclus)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Import menu */}
          <div ref={importMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setImportMenuOpen((v) => !v)}
              className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
            >
              <Upload size={14} className="text-[#2F86EB]" />
              Importer
              <ChevronDown
                size={13}
                className={`text-[#8E96A6] transition-transform ${importMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {importMenuOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[268px] p-1.5 rounded-2xl bg-white border border-black/[0.09] shadow-[0_18px_42px_-12px_rgba(15,23,42,0.24)] animate-pop-up">
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    setEditingState({ recipe: null, openAiPanel: true });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl flex items-start gap-2.5 text-left hover:bg-[#F3F5F9] transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#FFF0EA] text-[#FF5A26] flex items-center justify-center shrink-0 mt-0.5">
                    <Link2 size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#12151D]">Par lien / IA (Gemini)</div>
                    <div className="text-[11px] text-[#767F90]">YouTube, article web, texte ou photo</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    setSyllogeOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl flex items-start gap-2.5 text-left hover:bg-[#F3F5F9] transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#EDF5FF] text-[#2F86EB] flex items-center justify-center shrink-0 mt-0.5">
                    <Database size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#12151D]">Depuis Sylloge</div>
                    <div className="text-[11px] text-[#767F90]">App macOS ou fichier export JSON</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setEditingState({ recipe: null, openAiPanel: false })}
            className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
          >
            <Plus size={15} strokeWidth={2.5} />
            Nouvelle recette
          </button>
        </div>
      </header>

      {/* Filter bar */}
      <div className="tactile-card-sm p-3 flex flex-wrap items-center gap-2.5">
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
          className="min-w-[145px]"
        />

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
            Efface les filtres actifs, crée une nouvelle recette ou importe ton carnet Sylloge.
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
            <button
              type="button"
              onClick={() => setSyllogeOpen(true)}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              Importer depuis Sylloge
            </button>
            <button
              type="button"
              onClick={() => setEditingState({ recipe: null, openAiPanel: false })}
              className="btn-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              + Créer une recette
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                className="tactile-card tactile-card-interactive overflow-hidden flex flex-col justify-between cursor-pointer group"
              >
                <div className="relative pt-5 pb-3 px-4 bg-gradient-to-b from-[#FAFBFD] to-[#FFFFFF] flex flex-col items-center">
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

                <div className="px-4 pb-4 pt-1 flex-1 flex flex-col justify-between gap-3">
                  <div className="text-center space-y-1">
                    <h3 className="font-display text-[15.5px] font-bold leading-snug text-[#12151D] line-clamp-2">
                      {r.name}
                    </h3>
                    <div className="flex items-center justify-center gap-2 text-[11.5px] font-medium text-[#8E96A6] tabular">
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

                  <div className="grid grid-cols-3 gap-1.5 pt-2.5 border-t border-black/[0.05] text-center tabular">
                    <div className="py-1 rounded-xl bg-[#F8F9FB]">
                      <div className="text-xs font-bold text-[#12151D]">{Math.round(perPortion.kcal)}</div>
                      <div className="text-[10px] font-medium text-[#8E96A6]">kcal</div>
                    </div>
                    <div className="py-1 rounded-xl bg-[#F8F9FB]">
                      <div className="text-xs font-bold text-[#12151D]">{Math.round(perPortion.protein)} g</div>
                      <div className="text-[10px] font-medium text-[#8E96A6]">prot.</div>
                    </div>
                    <div className="py-1 rounded-xl bg-[#F8F9FB]">
                      <div className="text-xs font-bold text-[#12151D]">{Math.round(perPortion.plantG)} g</div>
                      <div className="text-[10px] font-medium text-[#8E96A6]">vég.</div>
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
          width="max-w-[760px]"
          headerExtra={
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                activeCompat.recipe.status === 'a-tester'
                  ? 'bg-[#FFF0EA] text-[#C4380C]'
                  : 'bg-[#E6F8EE] text-[#0E7A48]'
              }`}
            >
              {activeCompat.recipe.status === 'a-tester' ? 'À tester' : 'Validée'}
            </span>
          }
          footer={
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingState({ recipe: activeCompat.recipe, openAiPanel: false });
                    setDetailId(null);
                    onClearExternalRecipe();
                  }}
                  className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold text-[#4C5364] flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil size={13} />
                  Modifier
                </button>
                {activeCompat.recipe.steps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCookRecipe(activeCompat.recipe)}
                    className="px-3.5 py-2 rounded-xl bg-[#E7F9F0] hover:bg-[#D5F4E4] text-xs font-bold text-[#0E7A48] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play size={13} />
                    Mode cuisine
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => quickPlanRecipe(activeCompat.recipe, addDays(today, 1))}
                  className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold text-[#2F86EB] cursor-pointer"
                >
                  Demain
                </button>
                <button
                  type="button"
                  onClick={() => quickPlanRecipe(activeCompat.recipe, today)}
                  className="btn-primary px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
                >
                  <CalendarPlus size={14} />
                  Planifier aujourd’hui
                </button>
              </div>
            </>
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
                  {/* Ingredients */}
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
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-[#12151D] truncate">
                                {food?.name ?? ing.foodId}
                              </div>
                              {ing.note && (
                                <div className="text-[10.5px] text-[#8E96A6] truncate">{ing.note}</div>
                              )}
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
                      Étapes ({r.steps.length})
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

      {editingState && (
        <RecipeEditorModal
          initial={editingState.recipe}
          initialAiOpen={Boolean(editingState.openAiPanel)}
          onClose={() => setEditingState(null)}
          onOpenSettings={() => {
            setEditingState(null);
            setTab('settings');
          }}
        />
      )}

      <SyllogeImportModal open={syllogeOpen} onClose={() => setSyllogeOpen(false)} />

      {cookRecipe && <CookModeModal recipe={cookRecipe} onClose={() => setCookRecipe(null)} />}
    </div>
  );
}

type EditorTab = 'ingredients' | 'steps' | 'notes';
type AiMode = 'url' | 'text';

function RecipeEditorModal({
  initial,
  initialAiOpen,
  onClose,
  onOpenSettings,
}: {
  initial: Recipe | null;
  initialAiOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const { today, foods, foodMap, mutate } = useSitos();
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const aiImageInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(initial?.name ?? '');
  const [dishType, setDishType] = useState<DishType>(initial?.dishType ?? 'Plat');
  const [status, setStatus] = useState<RecipeStatus>(initial?.status ?? 'validee');
  const [portions, setPortions] = useState(initial?.portions ?? 2);
  const [fridgeDays, setFridgeDays] = useState(initial?.fridgeDays ?? 3);
  const [prepMinutes, setPrepMinutes] = useState(initial?.prepMinutes ?? 20);
  const [dishStyle, setDishStyle] = useState<DishStyle>(initial?.dishStyle ?? 'bowl');
  const [coverUrl, setCoverUrl] = useState(initial?.coverUrl ?? '');
  const [source, setSource] = useState(initial?.source ?? '');
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(', '));
  const [ingredients, setIngredients] = useState<QuantityLine[]>(initial?.ingredients ?? []);
  const [steps, setSteps] = useState<string[]>(initial?.steps ?? []);
  const [note, setNote] = useState(initial?.note ?? '');

  const [editorTab, setEditorTab] = useState<EditorTab>('ingredients');
  const [showPasteSteps, setShowPasteSteps] = useState(false);
  const [pasteStepsRaw, setPasteStepsRaw] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Assistant IA (Gemini)
  const [aiOpen, setAiOpen] = useState(initialAiOpen);
  const [aiMode, setAiMode] = useState<AiMode>('url');
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiUrl, setAiUrl] = useState('');
  const [aiText, setAiText] = useState('');
  const [aiImage, setAiImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [unmatchedAi, setUnmatchedAi] = useState<RawImportedIngredient[]>([]);

  useEffect(() => {
    getAiConfig()
      .then((cfg) => setAiConfigured(cfg.configured))
      .catch(() => setAiConfigured(false));
  }, []);

  const perPortion = useMemo(
    () => scaleSummary(nutrientsForLines(ingredients, foodMap), 1 / Math.max(1, portions)),
    [ingredients, foodMap, portions],
  );

  const handleLocalPhoto = async (file: File) => {
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const res = await compressImageFileToDataUrl(file, { maxDimension: 720, quality: 0.82 });
      setCoverUrl(res.dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Photo illisible.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePickAiImage = async (file: File) => {
    try {
      const res = await compressImageFileToDataUrl(file, {
        maxDimension: 1400,
        quality: 0.86,
        forceJpeg: true,
      });
      setAiImage({ base64: res.base64, mimeType: res.mimeType, name: file.name });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Image illisible.');
    }
  };

  const handleAnalyzeWithAi = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const draft = await extractRecipeWithAi(
        aiMode === 'url'
          ? { url: aiUrl.trim() }
          : {
              text: aiText.trim() || undefined,
              imageBase64: aiImage?.base64,
              imageMime: aiImage?.mimeType,
            },
      );
      if (draft.name) setName(draft.name);
      const dt = normalizeDishType(draft.dishType);
      setDishType(dt);
      setDishStyle(inferDishStyle(draft.name || name, dt));
      if (draft.portions && draft.portions >= 1) setPortions(Math.round(draft.portions));
      if (draft.prepMinutes && draft.prepMinutes >= 1) setPrepMinutes(Math.round(draft.prepMinutes));
      if (draft.fridgeDays && draft.fridgeDays >= 1) setFridgeDays(Math.round(draft.fridgeDays));
      if (draft.coverUrl) setCoverUrl(draft.coverUrl);
      if (draft.source) setSource(draft.source);
      if (draft.note) setNote(draft.note);
      if (draft.tags && draft.tags.length > 0) setTagsText(draft.tags.join(', '));
      if (Array.isArray(draft.steps) && draft.steps.length > 0) {
        setSteps(draft.steps.map((s) => s.trim()).filter(Boolean));
      }
      if (Array.isArray(draft.ingredients) && draft.ingredients.length > 0) {
        const res = matchRawIngredients(draft.ingredients, foods, false);
        setIngredients(res.matched);
        setUnmatchedAi(res.unmatched);
      }
      setAiOpen(false);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Échec de l'analyse Gemini.");
    } finally {
      setAiLoading(false);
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
        amount: raw.amount && raw.amount > 0 ? roundDisplay(raw.amount, unit === 'piece' ? 2 : 0) : unit === 'piece' ? 1 : 100,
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
        amount: raw.amount && raw.amount > 0 ? roundDisplay(raw.amount, unit === 'piece' ? 2 : 0) : unit === 'piece' ? 1 : 100,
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
      subtitle="Les valeurs nutritionnelles se calculent automatiquement depuis le catalogue"
      width="max-w-[780px]"
      headerExtra={
        !initial && (
          <button
            type="button"
            onClick={() => setAiOpen((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              aiOpen
                ? 'bg-[#2F86EB] text-white'
                : 'bg-[#EDF5FF] hover:bg-[#DCEBFF] text-[#1D6AD2]'
            }`}
          >
            <Link2 size={13} />
            Importer via lien / IA
          </button>
        )
      }
      footer={
        <>
          <div className="flex items-center gap-3 text-xs font-semibold text-[#5E6676] tabular">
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
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold text-[#586070] cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!name.trim()}
              className="btn-primary px-5 py-2.5 rounded-xl disabled:opacity-40 text-xs font-bold tactile-btn cursor-pointer"
            >
              Enregistrer la recette
            </button>
          </div>
        </>
      }
    >
      {/* AI Quick Import Panel */}
      {aiOpen && (
        <section className="p-4 rounded-2xl bg-[#F3F8FF] border border-[#2F86EB]/20 space-y-3 animate-pop-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#144DA3]">
                Import automatique avec Gemini
              </div>
              <div className="text-[11px] text-[#516A8E]">
                Colle un lien YouTube, un article recette, du texte ou une photo pour pré-remplir la fiche.
              </div>
            </div>
            <div className="flex items-center p-0.5 rounded-xl bg-white border border-black/[0.07] gap-0.5">
              {(
                [
                  { id: 'url', label: 'Lien web / YouTube' },
                  { id: 'text', label: 'Texte / Photo' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAiMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    aiMode === m.id ? 'bg-[#2F86EB] text-white' : 'text-[#586070]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {aiConfigured === false ? (
            <div className="p-3 rounded-xl bg-white border border-[#F59E0B]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#7C4D00] font-semibold">
                Configure ta clé API Gemini dans les paramètres pour activer l’analyse.
              </span>
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1.5 rounded-lg bg-[#12151D] text-white text-[11px] font-bold cursor-pointer"
              >
                Ouvrir les paramètres →
              </button>
            </div>
          ) : (
            <>
              {aiMode === 'url' ? (
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={aiUrl}
                    onChange={(e) => setAiUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=… ou URL d’un blog de recettes"
                    className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#2F86EB]"
                  />
                  <button
                    type="button"
                    disabled={aiLoading || !aiUrl.trim()}
                    onClick={() => void handleAnalyzeWithAi()}
                    className="px-4 py-2 rounded-xl bg-[#2F86EB] hover:bg-[#1D6AD2] disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {aiLoading ? <Loader2 size={13} className="animate-spin" /> : null}
                    {aiLoading ? 'Analyse…' : 'Analyser'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={aiText}
                    onChange={(e) => setAiText(e.target.value)}
                    placeholder="Colle ici le texte brut d’une recette (description Instagram/YouTube, blog, note…)"
                    className="w-full p-3 rounded-xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#2F86EB]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => aiImageInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-white border border-black/[0.09] text-xs font-bold text-[#3B4252] flex items-center gap-1.5 cursor-pointer"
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
                      disabled={aiLoading || (!aiText.trim() && !aiImage)}
                      onClick={() => void handleAnalyzeWithAi()}
                      className="px-4 py-2 rounded-xl bg-[#2F86EB] hover:bg-[#1D6AD2] disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {aiLoading ? <Loader2 size={13} className="animate-spin" /> : null}
                      {aiLoading ? 'Analyse…' : 'Analyser avec Gemini'}
                    </button>
                  </div>
                </div>
              )}
              {aiError && (
                <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#F24E42]/20 text-xs font-semibold text-[#C8294A] flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Visual & Core Identity */}
      <div className="p-4 rounded-2xl bg-white border border-black/[0.07] space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          {/* Clickable / drag-drop photo preview */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith('image/')) void handleLocalPhoto(file);
            }}
            onClick={() => photoInputRef.current?.click()}
            title="Clique ou dépose une photo depuis ton Mac"
            className="relative group cursor-pointer shrink-0"
          >
            <DishVisual
              style={dishStyle}
              coverUrl={coverUrl.trim() || undefined}
              size={104}
              alt={name || 'Aperçu'}
            />
            <div className="absolute inset-0 rounded-full bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
              {photoBusy ? (
                <Loader2 size={20} className="text-white animate-spin" />
              ) : (
                <ImagePlus size={20} className="text-white" />
              )}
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
          </div>

          <div className="flex-1 w-full space-y-2.5">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom de la recette"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F7FA] border border-black/[0.07] text-[15px] font-bold outline-none focus:border-[#FF5A26] focus:bg-white transition-all"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus size={13} className="text-[#FF5A26]" />
                Photo sur mon Mac
              </button>
              <input
                type="url"
                value={coverUrl.startsWith('data:') ? '' : coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder={
                  coverUrl.startsWith('data:')
                    ? 'Photo locale chargée (colle un lien pour remplacer)'
                    : 'Ou colle un lien photo (https://…)'
                }
                className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-[#F6F7FA] border border-black/[0.07] text-xs outline-none focus:border-[#FF5A26] focus:bg-white"
              />
              {coverUrl && (
                <button
                  type="button"
                  onClick={() => setCoverUrl('')}
                  className="text-xs font-semibold text-[#C8294A] hover:underline cursor-pointer"
                >
                  Retirer
                </button>
              )}
            </div>
            {photoError && <p className="text-[11px] font-semibold text-[#C8294A]">{photoError}</p>}
          </div>
        </div>

        {/* Metadata row (ZERO native select) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-black/[0.05]">
          <div className="space-y-1 col-span-2 sm:col-span-1">
            <span className="block text-[11px] font-bold text-[#767F90]">Type</span>
            <Select<DishType>
              ariaLabel="Type de plat"
              value={dishType}
              onChange={setDishType}
              options={DISH_TYPE_SELECT_OPTIONS}
              className="w-full"
            />
          </div>

          <div className="space-y-1 col-span-2 sm:col-span-1">
            <span className="block text-[11px] font-bold text-[#767F90]">Statut</span>
            <div className="mac-well p-0.5 rounded-xl grid grid-cols-2 gap-0.5 h-[34px]">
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
                  className={`rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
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

          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-[#767F90]">Portions</span>
            <input
              type="number"
              min="1"
              max="20"
              value={portions}
              onChange={(e) => setPortions(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-2.5 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold tabular outline-none focus:border-[#FF5A26]"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-[#767F90]">Prépa (min)</span>
            <input
              type="number"
              min="1"
              value={prepMinutes}
              onChange={(e) => setPrepMinutes(Math.max(1, Number(e.target.value) || 10))}
              className="w-full px-2.5 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold tabular outline-none focus:border-[#FF5A26]"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-[#767F90]">Frigo (j)</span>
            <input
              type="number"
              min="1"
              max="14"
              value={fridgeDays}
              onChange={(e) => setFridgeDays(Math.max(1, Number(e.target.value) || 3))}
              className="w-full px-2.5 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold tabular outline-none focus:border-[#FF5A26]"
            />
          </label>
        </div>

        {/* Compact studio dish style picker (when no custom photo) */}
        {!coverUrl && (
          <div className="space-y-1.5 pt-2 border-t border-black/[0.05]">
            <div className="text-[11px] font-bold text-[#767F90]">Visuel studio par défaut</div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {DISH_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDishStyle(st.id)}
                  className={`p-1.5 rounded-xl bg-[#FAFBFD] border flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
                    dishStyle === st.id
                      ? 'border-[#FF5A26] ring-2 ring-[#FF5A26]/20 bg-white'
                      : 'border-black/[0.06] hover:border-black/[0.15]'
                  }`}
                >
                  <DishVisual style={st.id} size={34} />
                  <span className="text-[9.5px] font-bold text-[#3B4252] truncate w-full text-center">
                    {st.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Section tabs */}
      <div className="mac-well p-1 rounded-2xl grid grid-cols-3 gap-1">
        {(
          [
            { id: 'ingredients', label: `Ingrédients (${ingredients.length})` },
            { id: 'steps', label: `Étapes (${steps.length})` },
            { id: 'notes', label: 'Notes & infos' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setEditorTab(t.id)}
            className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              editorTab === t.id ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#5E6676] hover:text-[#12151D]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Ingredients */}
      {editorTab === 'ingredients' && (
        <div className="space-y-4">
          {unmatchedAi.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[#FFF9E8] border border-[#F5D782]/70 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#6B4E08]">
                  {unmatchedAi.length} ingrédient{unmatchedAi.length > 1 ? 's' : ''} détecté
                  {unmatchedAi.length > 1 ? 's' : ''} par l’IA non trouvé{unmatchedAi.length > 1 ? 's' : ''} dans
                  le catalogue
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

          {ingredients.length > 0 && (
            <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
              {ingredients.map((ing, idx) => {
                const food = foodMap.get(ing.foodId);
                const units = food ? availableUnits(food) : (['g', 'ml', 'piece'] as Unit[]);
                const step = ing.unit === 'piece' ? 0.5 : 10;
                return (
                  <div
                    key={`${ing.foodId}-${idx}`}
                    className="px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-bold text-[#12151D] truncate">
                        {food?.name ?? ing.foodId}
                      </div>
                      <input
                        type="text"
                        value={ing.note ?? ''}
                        onChange={(e) => updateIngredient(idx, { note: e.target.value || undefined })}
                        placeholder="Précision (ex. râpé, coupé en dés…)"
                        className="w-full max-w-[240px] px-2 py-0.5 rounded-md bg-transparent hover:bg-[#F5F6F9] focus:bg-[#F5F6F9] text-[11px] text-[#646C7D] outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateIngredient(idx, {
                            amount: Math.max(step, roundDisplay(ing.amount - step, 2)),
                          })
                        }
                        className="w-6 h-6 rounded-lg bg-[#F2F4F8] hover:bg-[#E7EAF1] flex items-center justify-center text-[#5A6170] cursor-pointer"
                        aria-label="Diminuer"
                      >
                        <Minus size={11} />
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
                        className="w-16 px-1.5 py-1 rounded-lg bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold text-center tabular outline-none focus:border-[#FF5A26]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateIngredient(idx, { amount: roundDisplay(ing.amount + step, 2) })
                        }
                        className="w-6 h-6 rounded-lg bg-[#F2F4F8] hover:bg-[#E7EAF1] flex items-center justify-center text-[#5A6170] cursor-pointer"
                        aria-label="Augmenter"
                      >
                        <Plus size={11} />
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
                          className="w-[62px]"
                        />
                      ) : (
                        <span className="text-[11px] font-semibold text-[#767F90] w-8 text-center">
                          {ing.unit === 'piece' ? 'pce' : ing.unit}
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveIngredient(idx, -1)}
                        className="w-6 h-6 rounded-lg hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                        aria-label="Monter"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === ingredients.length - 1}
                        onClick={() => moveIngredient(idx, 1)}
                        className="w-6 h-6 rounded-lg hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                        aria-label="Descendre"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIngredients((prev) => prev.filter((_, i) => i !== idx))}
                        className="w-6 h-6 rounded-lg hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                        aria-label="Supprimer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <FoodSearch
            ctaLabel="Ajouter"
            placeholder="Chercher parmi 3 250+ aliments (saumon, tofu, ail, épices…)"
            onSelect={(line) => setIngredients((prev) => [...prev, line])}
          />
        </div>
      )}

      {/* Tab 2: Structured Steps */}
      {editorTab === 'steps' && (
        <div className="space-y-3">
          {steps.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white border border-black/[0.07] text-center space-y-2">
              <p className="text-xs font-medium text-[#767F90]">
                Aucune étape pour le moment. Ajoute-les une par une ou colle ta liste complète.
              </p>
            </div>
          ) : (
            <ol className="space-y-2.5">
              {steps.map((step, idx) => (
                <li
                  key={idx}
                  className="p-3 rounded-2xl bg-white border border-black/[0.07] flex items-start gap-3"
                >
                  <span className="w-7 h-7 rounded-full bg-[#FFF0EA] text-[#FF5A26] font-display font-bold text-xs flex items-center justify-center shrink-0 mt-1 tabular">
                    {idx + 1}
                  </span>
                  <textarea
                    rows={Math.max(2, Math.min(6, Math.ceil(step.length / 72)))}
                    value={step}
                    onChange={(e) =>
                      setSteps((prev) => prev.map((s, i) => (i === idx ? e.target.value : s)))
                    }
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        setSteps((prev) => [
                          ...prev.slice(0, idx + 1),
                          '',
                          ...prev.slice(idx + 1),
                        ]);
                      }
                    }}
                    placeholder={`Décris l'étape ${idx + 1}…`}
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-[#F8F9FB] border border-transparent focus:border-[#FF5A26] focus:bg-white text-[13px] leading-relaxed outline-none resize-y transition-all"
                  />
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveStep(idx, -1)}
                      className="w-6 h-6 rounded-lg hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                      aria-label="Monter l'étape"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === steps.length - 1}
                      onClick={() => moveStep(idx, 1)}
                      className="w-6 h-6 rounded-lg hover:bg-[#F2F4F8] disabled:opacity-25 flex items-center justify-center text-[#767F90] cursor-pointer"
                      aria-label="Descendre l'étape"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                      className="w-6 h-6 rounded-lg hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                      aria-label="Supprimer l'étape"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSteps((prev) => [...prev, ''])}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} className="text-[#FF5A26]" />
              Ajouter une étape
            </button>
            <button
              type="button"
              onClick={() => setShowPasteSteps((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-[#F2F4F8] hover:bg-[#E7EAF1] text-xs font-bold text-[#4C5364] cursor-pointer"
            >
              Coller une liste d’étapes
            </button>
            <span className="text-[11px] text-[#8E96A6] ml-auto">Astuce : ⌘↵ insère l’étape suivante</span>
          </div>

          {showPasteSteps && (
            <div className="p-3.5 rounded-2xl bg-white border border-black/[0.08] space-y-2 animate-pop-up">
              <textarea
                rows={5}
                value={pasteStepsRaw}
                onChange={(e) => setPasteStepsRaw(e.target.value)}
                placeholder={'1. Couper les légumes\n2. Faire revenir 5 min\n3. Ajouter la sauce et mijoter'}
                className="w-full p-3 rounded-xl bg-[#F6F7FA] border border-black/[0.07] text-xs leading-relaxed outline-none focus:border-[#FF5A26]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPasteSteps(false);
                    setPasteStepsRaw('');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#646C7D] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const parsed = splitStepsText(pasteStepsRaw);
                    if (parsed.length > 0) setSteps((prev) => [...prev, ...parsed]);
                    setPasteStepsRaw('');
                    setShowPasteSteps(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#12151D] text-white text-xs font-bold cursor-pointer"
                >
                  Découper et ajouter
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Notes & Info */}
      {editorTab === 'notes' && (
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#586070]">Notes personnelles</span>
            <textarea
              rows={5}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Variantes, astuces de cuisson, ce que tu ajusterais la prochaine fois, conservation…"
              className="w-full p-3.5 rounded-2xl bg-white border border-black/[0.08] text-xs leading-relaxed outline-none focus:border-[#FF5A26]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#586070]">Source ou lien d’origine (optionnel)</span>
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="https://youtube.com/… ou nom du livre / blog"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#FF5A26]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#586070]">Tags (séparés par des virgules)</span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="rapide, végé, batch, réconfort"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#FF5A26]"
            />
          </label>
        </div>
      )}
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
      <header className="px-8 py-5 bg-white border-b border-black/[0.07] flex items-center justify-between">
        <div className="flex items-center gap-4">
          <DishVisual style={recipe.dishStyle} coverUrl={recipe.coverUrl} size={58} />
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#1FB36D]">Mode cuisine</div>
            <h2 className="font-display text-2xl font-bold text-[#12151D]">{recipe.name}</h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl bg-[#12151D] text-white text-xs font-bold cursor-pointer"
        >
          Quitter
        </button>
      </header>

      <div className="flex-1 overflow-y-auto max-w-5xl w-full mx-auto px-8 py-8 grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-4 space-y-3">
          <h3 className="font-display text-lg font-bold text-[#12151D]">Ingrédients</h3>
          <div className="tactile-card p-4 space-y-2">
            {recipe.ingredients.map((ing, i) => {
              const food = foodMap.get(ing.foodId);
              const done = checkedIng.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => toggle(checkedIng, setCheckedIng, i)}
                  className={`w-full p-2.5 rounded-xl flex items-center justify-between text-left transition-all cursor-pointer ${
                    done ? 'bg-[#E7F9F0] text-[#0E7A48] line-through opacity-75' : 'hover:bg-[#F5F6F9]'
                  }`}
                >
                  <span className="text-sm font-semibold">{food?.name ?? ing.foodId}</span>
                  <span className="text-xs font-bold tabular">{formatQuantity(food, ing.amount, ing.unit)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="md:col-span-8 space-y-4">
          <h3 className="font-display text-lg font-bold text-[#12151D]">Étapes</h3>
          {recipe.steps.map((step, i) => {
            const done = doneSteps.includes(i);
            return (
              <button
                key={i}
                type="button"
                onClick={() => toggle(doneSteps, setDoneSteps, i)}
                className={`w-full tactile-card p-6 text-left flex gap-4 items-start transition-all cursor-pointer ${
                  done ? 'opacity-50' : ''
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-full font-display font-bold text-base flex items-center justify-center shrink-0 ${
                    done ? 'bg-[#1FB36D] text-white' : 'bg-[#FFF0EA] text-[#FF5A26]'
                  }`}
                >
                  {done ? <Check size={18} /> : i + 1}
                </span>
                <p className={`text-lg leading-relaxed font-medium text-[#12151D] ${done ? 'line-through' : ''}`}>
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
