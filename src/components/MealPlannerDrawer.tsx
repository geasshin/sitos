import { useEffect, useMemo, useState } from 'react';
import { Check, ChefHat, Clock, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react';
import { useSitos } from '../state/store';
import { addDays, dayShortLabel, dayNumber, formatFullDate } from '../domain/dates';
import { nutrientsForLines, scaleSummary } from '../domain/nutrition';
import {
  addBatchToPlan,
  availableLeftoverBatches,
  ingredientsForPortions,
  markSlotOut,
  placeLeftover,
} from '../domain/plan';
import { filterRecipes } from '../domain/recipes';
import type { DishStyle, ISODate, QuantityLine, Recipe } from '../domain/types';
import { formatQuantity } from '../domain/units';
import { DishVisual } from './DishVisual';
import { FoodSearch } from './FoodSearch';
import { SlideOver } from './SlideOver';

type PlannerTab = 'recipes' | 'custom' | 'leftover';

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

export function MealPlannerDrawer({
  target,
  onClose,
}: {
  target: { date: ISODate; slotIndex: number } | null;
  onClose: () => void;
}) {
  const { data, foodMap, rankedRecipes, mutate } = useSitos();
  const [mode, setMode] = useState<PlannerTab>('recipes');
  const [query, setQuery] = useState('');
  const [portions, setPortions] = useState<number>(data.settings.defaultBatchPortions);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [extraDayOffsets, setExtraDayOffsets] = useState<number[]>(() =>
    Array.from({ length: Math.max(0, data.settings.defaultBatchPortions - 1) }, (_, idx) => idx + 1),
  );

  useEffect(() => {
    const def = data.settings.defaultBatchPortions;
    setPortions(def);
    setExtraDayOffsets(Array.from({ length: Math.max(0, def - 1) }, (_, idx) => idx + 1));
  }, [data.settings.defaultBatchPortions, target?.date, target?.slotIndex]);

  // Custom home dish
  const [customTitle, setCustomTitle] = useState('');
  const [customStyle, setCustomStyle] = useState<DishStyle>('bowl');
  const [customIngredients, setCustomIngredients] = useState<QuantityLine[]>([]);
  const [saveAsRecipe, setSaveAsRecipe] = useState(false);

  const filteredRecipes = useMemo(() => filterRecipes(rankedRecipes, query), [rankedRecipes, query]);
  const leftovers = useMemo(
    () => (target ? availableLeftoverBatches(data.plan, target.date) : []),
    [data.plan, target],
  );

  if (!target) return null;

  const updatePortions = (p: number) => {
    setPortions(p);
    setExtraDayOffsets(Array.from({ length: Math.max(0, p - 1) }, (_, idx) => idx + 1));
  };

  const toggleOffset = (offset: number) => {
    setExtraDayOffsets((prev) => {
      if (prev.includes(offset)) return prev.filter((x) => x !== offset);
      if (prev.length >= portions - 1) {
        return [...prev.slice(1), offset].sort((a, b) => a - b);
      }
      return [...prev, offset].sort((a, b) => a - b);
    });
  };

  const buildPlacements = () => [
    { date: target.date, slotIndex: target.slotIndex },
    ...extraDayOffsets.slice(0, Math.max(0, portions - 1)).map((off) => ({
      date: addDays(target.date, off),
      slotIndex: target.slotIndex,
    })),
  ];

  const handlePlanRecipe = (recipe: Recipe) => {
    const scaled = ingredientsForPortions(recipe, portions);
    const placements = buildPlacements();
    mutate(
      ['plan'],
      (prev) => ({
        ...prev,
        plan: addBatchToPlan(prev.plan, {
          title: recipe.name,
          recipeId: recipe.id,
          dishStyle: recipe.dishStyle,
          coverUrl: recipe.coverUrl,
          cookedDate: target.date,
          slotIndex: target.slotIndex,
          totalPortions: portions,
          ingredients: scaled,
          portionDates: placements,
        }).plan,
      }),
      `${recipe.name} planifié (${portions} portion${portions > 1 ? 's' : ''})`,
    );
    setSelectedRecipe(null);
    onClose();
  };

  const handlePlanCustom = () => {
    const title = customTitle.trim() || 'Plat maison';
    const placements = buildPlacements();
    mutate(
      saveAsRecipe ? ['plan', 'recipes'] : ['plan'],
      (prev) => {
        const nextRecipeId = saveAsRecipe ? `rec-${Date.now().toString(36)}` : undefined;
        const nextRecipes = saveAsRecipe
          ? [
              ...prev.recipes,
              {
                id: nextRecipeId!,
                name: title,
                dishType: 'Plat' as const,
                status: 'validee' as const,
                favorite: false,
                portions,
                fridgeDays: 3,
                dishStyle: customStyle,
                ingredients: customIngredients,
                steps: [],
                createdAt: target.date,
              },
            ]
          : prev.recipes;
        return {
          ...prev,
          recipes: nextRecipes,
          plan: addBatchToPlan(prev.plan, {
            title,
            recipeId: nextRecipeId,
            dishStyle: customStyle,
            cookedDate: target.date,
            slotIndex: target.slotIndex,
            totalPortions: portions,
            ingredients: customIngredients,
            portionDates: placements,
          }).plan,
        };
      },
      `${title} planifié`,
    );
    setCustomTitle('');
    setCustomIngredients([]);
    setSaveAsRecipe(false);
    onClose();
  };

  const handleMarkOut = () => {
    mutate(
      ['plan'],
      (prev) => ({
        ...prev,
        plan: markSlotOut(prev.plan, target.date, target.slotIndex),
      }),
      'Repas noté pris dehors',
    );
    onClose();
  };

  const customTotal = nutrientsForLines(customIngredients, foodMap);
  const customPerPortion = scaleSummary(customTotal, 1 / Math.max(1, portions));

  const PortionPicker = (
    <div className="p-3.5 rounded-2xl bg-white border border-black/[0.07] space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="text-xs font-bold text-[#14171F]">Portions pour cette fournée</div>
          <div className="text-[11px] text-[#7D8594]">
            Le stock est déduit 1 seule fois pour toute la fournée.
          </div>
        </div>
        <div className="mac-well w-full sm:w-auto grid grid-cols-4 sm:flex items-center gap-1 p-1 rounded-xl shrink-0">
          {[1, 2, 3, 4].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => updatePortions(p)}
              className={`h-9 sm:w-8 sm:h-7 rounded-lg text-xs font-bold transition-all cursor-pointer tabular ${
                portions === p ? 'bg-white text-[#14171F] shadow-sm' : 'text-[#646B7A] hover:text-[#14171F]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {portions > 1 && (
        <div className="pt-2.5 border-t border-black/[0.05] space-y-2">
          <div className="text-[11px] font-semibold text-[#646B7A]">
            Placer {portions - 1 === 1 ? 'le reste' : `les ${portions - 1} restes`} sur :
          </div>
          <div className="grid grid-cols-5 sm:flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((off) => {
              const d = addDays(target.date, off);
              const active = extraDayOffsets.includes(off);
              const busy = data.plan.slots.some((s) => s.date === d && s.slotIndex === target.slotIndex);
              return (
                <button
                  key={off}
                  type="button"
                  onClick={() => toggleOffset(off)}
                  title={busy ? 'Déjà occupé' : undefined}
                  className={`relative py-2 sm:py-1.5 px-1.5 sm:px-2.5 rounded-xl text-[11px] sm:text-[11.5px] font-bold transition-all cursor-pointer tabular flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-[#22B573] text-white shadow-sm'
                      : 'bg-[#F4F5F8] text-[#5A6170] hover:bg-[#EAECEF]'
                  }`}
                >
                  <span>
                    {dayShortLabel(d).slice(0, 3)} {dayNumber(d)}
                  </span>
                  {busy && !active && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <SlideOver
      open={Boolean(target)}
      onClose={onClose}
      title="Planifier un repas"
      subtitle={formatFullDate(target.date)}
      width="max-w-[560px]"
      footer={
        <div className="w-full flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={handleMarkOut}
            className={`${
              mode === 'leftover' || (mode === 'recipes' && !selectedRecipe) ? 'w-full sm:w-auto' : ''
            } justify-center px-3.5 py-2.5 rounded-xl bg-[#F2F4F8] hover:bg-[#E7EAF0] text-xs font-bold text-[#4B5262] flex items-center gap-1.5 cursor-pointer`}
          >
            <UtensilsCrossed size={14} />
            Repas pris dehors
          </button>
          {mode === 'recipes' && selectedRecipe && (
            <button
              type="button"
              onClick={() => handlePlanRecipe(selectedRecipe)}
              className="flex-1 sm:flex-none justify-center px-5 py-2.5 rounded-xl bg-[#FF5C28] hover:bg-[#EA4B19] text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_6px_16px_-4px_rgba(255,92,40,0.45)] tactile-btn cursor-pointer"
            >
              <Check size={15} />
              Planifier ({portions} p.)
            </button>
          )}
          {mode === 'custom' && (
            <button
              type="button"
              onClick={handlePlanCustom}
              disabled={!customTitle.trim() && customIngredients.length === 0}
              className="flex-1 sm:flex-none justify-center px-5 py-2.5 rounded-xl bg-[#FF5C28] hover:bg-[#EA4B19] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_6px_16px_-4px_rgba(255,92,40,0.45)] tactile-btn cursor-pointer"
            >
              <Check size={15} />
              Ajouter
            </button>
          )}
        </div>
      }
    >
      {/* Mode selector */}
      <div className="mac-well grid grid-cols-3 gap-1 p-1 rounded-2xl">
        {[
          { id: 'recipes' as const, label: 'Recettes' },
          { id: 'custom' as const, label: 'Plat maison' },
          { id: 'leftover' as const, label: `Reste (${leftovers.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMode(t.id)}
            className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              mode === t.id
                ? 'bg-white text-[#14171F] shadow-sm'
                : 'text-[#646B7A] hover:text-[#14171F]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {mode !== 'leftover' && PortionPicker}

      {/* TAB 1: RECIPES RANKED BY FRIDGE */}
      {mode === 'recipes' && (
        <div className="space-y-3">
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8F96A4]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer mes recettes…"
              className="w-full pl-9 pr-3 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-sm outline-none focus:border-[#FF5C28]"
            />
          </div>

          <div className="space-y-2">
            {filteredRecipes.map((item) => {
              const r = item.recipe;
              const isSelected = selectedRecipe?.id === r.id;
              const perPortion = scaleSummary(nutrientsForLines(r.ingredients, foodMap), 1 / Math.max(1, r.portions));
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedRecipe(r)}
                  onDoubleClick={() => handlePlanRecipe(r)}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${
                    isSelected
                      ? 'bg-[#FFF7F4] border-[#FF5C28] shadow-[0_6px_18px_-8px_rgba(255,92,40,0.3)]'
                      : 'bg-white border-black/[0.07] hover:border-black/[0.15]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <DishVisual style={r.dishStyle} coverUrl={r.coverUrl} size={56} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-bold text-[#14171F] truncate">{r.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {item.ready ? (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E7F9F0] text-[#0E7A48]">
                            ✓ Prête avec ton frigo
                          </span>
                        ) : item.almostReady ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
                            Manque : {item.missing.map((m) => m.foodName).join(', ')}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F2F4F8] text-[#646B7A]">
                            {item.coveredCount}/{item.trackedCount} en stock
                          </span>
                        )}
                        {item.rescuesCount > 0 && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0EC] text-[#C93B1E] flex items-center gap-1">
                            <Clock size={10} /> {item.rescuesCount} à finir
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 pl-[68px] sm:pl-0 shrink-0">
                    <div className="flex sm:block items-baseline gap-2 text-left sm:text-right">
                      <div className="text-xs font-bold text-[#14171F] tabular">{Math.round(perPortion.kcal)} kcal</div>
                      <div className="text-[11px] text-[#7D8594] tabular">{Math.round(perPortion.protein)} g prot.</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlanRecipe(r);
                      }}
                      className="sm:mt-1 text-xs sm:text-[11px] font-bold px-3.5 sm:px-2.5 py-2 sm:py-1 rounded-xl sm:rounded-lg bg-[#14171F] text-white hover:bg-[#FF5C28] transition-colors cursor-pointer"
                    >
                      Choisir
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredRecipes.length === 0 && (
              <div className="p-6 text-center rounded-2xl bg-white border border-dashed border-black/[0.12] text-sm text-[#7D8594]">
                Aucune recette trouvée. Passe sur « Plat maison » pour composer librement !
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CUSTOM HOME DISH */}
      {mode === 'custom' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#5A6170]">Nom du plat</label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Ex. Poêlée riz, œufs & brocolis"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-sm font-semibold outline-none focus:border-[#FF5C28]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
            {DISH_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setCustomStyle(st.id)}
                className={`px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  customStyle === st.id
                    ? 'bg-[#14171F] text-white'
                    : 'bg-white border border-black/[0.08] text-[#5A6170] hover:text-[#14171F]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {customIngredients.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-white border border-black/[0.07] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#14171F]">
                  Ingrédients (pour {portions} portion{portions > 1 ? 's' : ''})
                </span>
                <span className="font-semibold text-[#5A6170] tabular">
                  {Math.round(customPerPortion.kcal)} kcal · {Math.round(customPerPortion.protein)} g prot. / portion
                </span>
              </div>
              <div className="divide-y divide-black/[0.05]">
                {customIngredients.map((ing, idx) => {
                  const food = foodMap.get(ing.foodId);
                  return (
                    <div key={`${ing.foodId}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#14171F] truncate">
                        {food?.name ?? ing.foodId}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-bold text-[#5A6170] tabular">
                          {formatQuantity(food, ing.amount, ing.unit)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCustomIngredients((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#8F96A4] hover:text-[#D9304F] cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <FoodSearch
            ctaLabel="Ajouter au plat"
            placeholder="Ajouter un ingrédient pour la fournée entière…"
            onSelect={(line) => setCustomIngredients((prev) => [...prev, line])}
          />

          <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white border border-black/[0.07] cursor-pointer">
            <input
              type="checkbox"
              checked={saveAsRecipe}
              onChange={(e) => setSaveAsRecipe(e.target.checked)}
              className="accent-[#FF5C28] w-4 h-4 rounded"
            />
            <span className="text-xs font-semibold text-[#4B5262]">
              Enregistrer aussi ce plat dans mon carnet de recettes
            </span>
          </label>
        </div>
      )}

      {/* TAB 3: PLACE EXISTING LEFTOVER */}
      {mode === 'leftover' && (
        <div className="space-y-2.5">
          {leftovers.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-white border border-dashed border-black/[0.12] space-y-2">
              <ChefHat size={26} className="mx-auto text-[#98A0AE]" />
              <div className="text-sm font-bold text-[#14171F]">Aucune fournée récente à placer</div>
              <p className="text-xs text-[#7D8594]">
                Quand tu cuisines un plat pour 2 ou 3 portions, ses restes apparaissent ici pour être placés en 1 clic.
              </p>
            </div>
          ) : (
            leftovers.map(({ batch, placedCount, unplacedCount }) => (
              <div
                key={batch.id}
                className="p-3.5 rounded-2xl bg-white border border-black/[0.07] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <DishVisual style={batch.dishStyle} coverUrl={batch.coverUrl} size={44} />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#14171F] truncate">{batch.title}</div>
                    <div className="text-xs text-[#7D8594]">
                      Cuisiné le {formatFullDate(batch.cookedDate)} · {placedCount}/{batch.totalPortions} placées
                      {unplacedCount > 0 && (
                        <span className="ml-1.5 text-[#18B26B] font-semibold">
                          ({unplacedCount} libre{unplacedCount > 1 ? 's' : ''})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    mutate(
                      ['plan'],
                      (prev) => ({
                        ...prev,
                        plan: placeLeftover(prev.plan, batch.id, target.date, target.slotIndex),
                      }),
                      `Reste de « ${batch.title} » placé`,
                    );
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#22B573] hover:bg-[#199D61] text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus size={14} />
                  Placer
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </SlideOver>
  );
}
