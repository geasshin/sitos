import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChefHat,
  Clock,
  Heart,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSitos } from '../state/store';
import { addDays } from '../domain/dates';
import { nutrientsForLines, scaleSummary } from '../domain/nutrition';
import { addBatchToPlan, ingredientsForPortions } from '../domain/plan';
import { filterRecipes } from '../domain/recipes';
import { isStapleFood } from '../domain/stock';
import { makeId } from '../domain/text';
import type { DishStyle, DishType, QuantityLine, Recipe, RecipeStatus } from '../domain/types';
import { formatQuantity } from '../domain/units';
import { DishVisual } from '../components/DishVisual';
import { FoodSearch } from '../components/FoodSearch';
import { SlideOver } from '../components/SlideOver';

const DISH_TYPES: ('Tous' | DishType)[] = ['Tous', 'Plat', 'Entrée', 'Accompagnement', 'Petit-déjeuner', 'Dessert'];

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

  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | 'new' | null>(null);
  const [cookRecipe, setCookRecipe] = useState<Recipe | null>(null);

  const effectiveDetailId = externalRecipeId ?? detailId;
  const activeCompat = useMemo(
    () => (effectiveDetailId ? rankedRecipes.find((r) => r.recipe.id === effectiveDetailId) : undefined),
    [effectiveDetailId, rankedRecipes],
  );

  const filtered = useMemo(
    () =>
      filterRecipes(rankedRecipes, query, {
        onlyReady,
        favoriteOnly,
        dishType,
        ingredientId: recipeIngredientFilter ?? undefined,
      }),
    [rankedRecipes, query, onlyReady, favoriteOnly, dishType, recipeIngredientFilter],
  );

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
            Classées automatiquement selon ton frigo (basiques du placard inclus)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEditingRecipe('new')}
          className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
        >
          <Plus size={15} strokeWidth={2.5} />
          Nouvelle recette
        </button>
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
          ✓ Prêtes avec mon frigo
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

        <div className="mac-well flex items-center gap-1 p-1 rounded-xl">
          {DISH_TYPES.map((dt) => (
            <button
              key={dt}
              type="button"
              onClick={() => setDishType(dt)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                dishType === dt ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D] hover:text-[#12151D]'
              }`}
            >
              {dt}
            </button>
          ))}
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
            Efface les filtres actifs ou ajoute une nouvelle recette à ton carnet.
          </p>
          <div className="flex items-center justify-center gap-2 pt-2">
            {(onlyReady || favoriteOnly || query || dishType !== 'Tous' || recipeIngredientFilter) && (
              <button
                type="button"
                onClick={() => {
                  setOnlyReady(false);
                  setFavoriteOnly(false);
                  setQuery('');
                  setDishType('Tous');
                  setRecipeIngredientFilter(null);
                }}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Réinitialiser les filtres
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingRecipe('new')}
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
                {/* Top visual pedestal with large floating studio bowl */}
                <div className="relative pt-5 pb-3 px-4 bg-gradient-to-b from-[#FAFBFD] to-[#FFFFFF] flex flex-col items-center">
                  {/* Top floating pills */}
                  <div className="w-full flex items-center justify-between gap-1.5 mb-2">
                    <div className="flex items-center gap-1 flex-wrap">
                      {item.ready ? (
                        <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#E6F8EE] text-[#0E7A48]">
                          ✓ Prête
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
                      {item.rescuesCount > 0 && (
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0EC] text-[#C93B1E] flex items-center gap-1">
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

                {/* Bottom info & macros */}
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

      {/* Recipe Detail Drawer */}
      {activeCompat && (
        <SlideOver
          open
          onClose={() => {
            setDetailId(null);
            onClearExternalRecipe();
          }}
          title={activeCompat.recipe.name}
          subtitle={`${activeCompat.recipe.dishType} · ${activeCompat.recipe.portions} portions · se garde ${activeCompat.recipe.fridgeDays} j au frigo`}
          width="max-w-[560px]"
          footer={
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingRecipe(activeCompat.recipe);
                    setDetailId(null);
                    onClearExternalRecipe();
                  }}
                  className="btn-secondary px-3 py-2 rounded-xl text-xs font-bold text-[#4C5364] flex items-center gap-1.5 cursor-pointer"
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
              <button
                type="button"
                onClick={() => quickPlanRecipe(activeCompat.recipe, today)}
                className="btn-primary px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
              >
                <CalendarPlus size={14} />
                Planifier aujourd’hui
              </button>
            </>
          }
        >
          {(() => {
            const r = activeCompat.recipe;
            const total = nutrientsForLines(r.ingredients, foodMap);
            const per = scaleSummary(total, 1 / Math.max(1, r.portions));
            return (
              <div className="space-y-5">
                <div className="p-5 rounded-2xl bg-white border border-black/[0.07] flex items-center gap-5">
                  <DishVisual style={r.dishStyle} coverUrl={r.coverUrl} size={118} />
                  <div className="flex-1 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-xl bg-[#FFF4EF]">
                        <div className="font-display text-base font-bold text-[#C4380C] tabular">
                          {Math.round(per.kcal)}
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#767F90]">kcal / portion</div>
                      </div>
                      <div className="p-2 rounded-xl bg-[#FDECEF]">
                        <div className="font-display text-base font-bold text-[#C8294A] tabular">
                          {Math.round(per.protein)} g
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#767F90]">protéines</div>
                      </div>
                      <div className="p-2 rounded-xl bg-[#E7F9F0]">
                        <div className="font-display text-base font-bold text-[#0E7A48] tabular">
                          {Math.round(per.plantG)} g
                        </div>
                        <div className="text-[10.5px] font-semibold text-[#767F90]">végétaux</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => quickPlanRecipe(r, addDays(today, 1))}
                      className="text-xs font-bold text-[#2F86EB] hover:underline cursor-pointer"
                    >
                      Planifier pour demain →
                    </button>
                  </div>
                </div>

                {/* Ingredients */}
                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#8E96A6]">
                    Ingrédients (pour {r.portions} portion{r.portions > 1 ? 's' : ''})
                  </h3>
                  <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
                    {r.ingredients.map((ing, idx) => {
                      const food = foodMap.get(ing.foodId);
                      const staple = isStapleFood(ing.foodId, data.settings);
                      const inStock = stockMap.has(ing.foodId);
                      return (
                        <div key={`${ing.foodId}-${idx}`} className="px-4 py-2.5 flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-semibold text-[#12151D]">
                            {food?.name ?? ing.foodId}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-[#586070] tabular">
                              {formatQuantity(food, ing.amount, ing.unit)}
                            </span>
                            {staple ? (
                              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#F3F5F9] text-[#767F90]">
                                Placard
                              </span>
                            ) : inStock ? (
                              <span className="w-5 h-5 rounded-full bg-[#E7F9F0] text-[#0E7A48] flex items-center justify-center">
                                <Check size={12} strokeWidth={2.8} />
                              </span>
                            ) : (
                              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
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
                {r.steps.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#8E96A6]">Étapes</h3>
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
                  </section>
                )}

                {r.note && (
                  <div className="p-3.5 rounded-2xl bg-[#FFF9E8] border border-[#F5D782]/60 text-xs text-[#6B4E08]">
                    <strong>Note :</strong> {r.note}
                  </div>
                )}

                <div className="pt-2">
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
        </SlideOver>
      )}

      {editingRecipe && (
        <RecipeEditorDrawer
          initial={editingRecipe === 'new' ? null : editingRecipe}
          onClose={() => setEditingRecipe(null)}
        />
      )}

      {cookRecipe && <CookModeModal recipe={cookRecipe} onClose={() => setCookRecipe(null)} />}
    </div>
  );
}

function RecipeEditorDrawer({
  initial,
  onClose,
}: {
  initial: Recipe | null;
  onClose: () => void;
}) {
  const { today, foodMap, mutate } = useSitos();
  const [name, setName] = useState(initial?.name ?? '');
  const [dishType, setDishType] = useState<DishType>(initial?.dishType ?? 'Plat');
  const [status, setStatus] = useState<RecipeStatus>(initial?.status ?? 'validee');
  const [portions, setPortions] = useState(initial?.portions ?? 2);
  const [fridgeDays, setFridgeDays] = useState(initial?.fridgeDays ?? 3);
  const [prepMinutes, setPrepMinutes] = useState(initial?.prepMinutes ?? 20);
  const [dishStyle, setDishStyle] = useState<DishStyle>(initial?.dishStyle ?? 'bowl');
  const [coverUrl, setCoverUrl] = useState(initial?.coverUrl ?? '');
  const [ingredients, setIngredients] = useState<QuantityLine[]>(initial?.ingredients ?? []);
  const [stepsText, setStepsText] = useState((initial?.steps ?? []).join('\n'));
  const [note, setNote] = useState(initial?.note ?? '');

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const steps = stepsText
      .split('\n')
      .map((s) => s.trim())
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
      ingredients,
      steps,
      note: note.trim() || undefined,
      tags: initial?.tags ?? [],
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
    <SlideOver
      open
      onClose={onClose}
      title={initial ? 'Modifier la recette' : 'Nouvelle recette'}
      subtitle="Les valeurs nutritionnelles se calculent automatiquement depuis Ciqual"
      width="max-w-[580px]"
      footer={
        <>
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
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <DishVisual style={dishStyle} coverUrl={coverUrl.trim() || undefined} size={86} />
          <div className="flex-1 space-y-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom de la recette"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-sm font-bold outline-none focus:border-[#FF5A26]"
            />
            <input
              type="url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder="Lien photo personnalisée (optionnel)"
              className="w-full px-3 py-1.5 rounded-xl bg-white border border-black/[0.07] text-xs outline-none focus:border-[#FF5A26]"
            />
          </div>
        </div>

        {/* Visual studio bowl picker */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#586070]">Visuel studio (si pas de photo perso)</div>
          <div className="grid grid-cols-4 gap-2">
            {DISH_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setDishStyle(st.id)}
                className={`p-2 rounded-2xl bg-white border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                  dishStyle === st.id
                    ? 'border-[#FF5A26] ring-2 ring-[#FF5A26]/20 shadow-xs'
                    : 'border-black/[0.07] hover:border-black/[0.15]'
                }`}
              >
                <DishVisual style={st.id} size={44} />
                <span className="text-[11px] font-bold text-[#232834]">{st.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <label className="space-y-1">
            <span className="text-[11px] font-bold text-[#767F90]">Type</span>
            <select
              value={dishType}
              onChange={(e) => setDishType(e.target.value as DishType)}
              className="w-full px-2.5 py-2 rounded-xl bg-white border border-black/[0.08] text-xs font-semibold outline-none"
            >
              {DISH_TYPES.filter((d) => d !== 'Tous').map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold text-[#767F90]">Portions</span>
            <input
              type="number"
              min="1"
              max="8"
              value={portions}
              onChange={(e) => setPortions(Number(e.target.value) || 1)}
              className="w-full px-2.5 py-2 rounded-xl bg-white border border-black/[0.08] text-xs font-bold tabular outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold text-[#767F90]">Prépa (min)</span>
            <input
              type="number"
              min="1"
              value={prepMinutes}
              onChange={(e) => setPrepMinutes(Number(e.target.value) || 10)}
              className="w-full px-2.5 py-2 rounded-xl bg-white border border-black/[0.08] text-xs font-bold tabular outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold text-[#767F90]">Frigo (j)</span>
            <input
              type="number"
              min="1"
              max="10"
              value={fridgeDays}
              onChange={(e) => setFridgeDays(Number(e.target.value) || 3)}
              className="w-full px-2.5 py-2 rounded-xl bg-white border border-black/[0.08] text-xs font-bold tabular outline-none"
            />
          </label>
        </div>

        <div className="flex items-center gap-2">
          {(
            [
              { id: 'a-tester', label: 'À tester' },
              { id: 'validee', label: 'Validée' },
              { id: 'maitrisee', label: 'Maîtrisée' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatus(s.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                status === s.id
                  ? 'bg-[#1FB36D] text-white'
                  : 'bg-white border border-black/[0.08] text-[#586070]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <section className="space-y-2.5">
          <div className="text-xs font-bold text-[#586070]">
            Ingrédients (pour {portions} portion{portions > 1 ? 's' : ''})
          </div>
          {ingredients.length > 0 && (
            <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
              {ingredients.map((ing, idx) => {
                const food = foodMap.get(ing.foodId);
                return (
                  <div key={`${ing.foodId}-${idx}`} className="px-3.5 py-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#12151D]">{food?.name ?? ing.foodId}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#586070] tabular">
                        {formatQuantity(food, ing.amount, ing.unit)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIngredients((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#98A0AE] hover:text-[#D9304F] cursor-pointer"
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
            placeholder="Chercher un ingrédient à ajouter…"
            onSelect={(line) => setIngredients((prev) => [...prev, line])}
          />
        </section>

        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-[#586070]">Étapes (une étape par ligne)</span>
          <textarea
            rows={5}
            value={stepsText}
            onChange={(e) => setStepsText(e.target.value)}
            placeholder={'Couper les légumes…\nFaire revenir 5 min…'}
            className="w-full p-3.5 rounded-2xl bg-white border border-black/[0.08] text-xs leading-relaxed outline-none focus:border-[#FF5A26]"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-[#586070]">Note personnelle</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Astuce de cuisson, conservation…"
            className="w-full px-3.5 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#FF5A26]"
          />
        </label>
      </div>
    </SlideOver>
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
