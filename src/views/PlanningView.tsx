import { useMemo, useState } from 'react';
import {
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  SlidersHorizontal,
  UtensilsCrossed,
} from 'lucide-react';
import { useSitos } from '../data/store';
import { evaluateDayBalance } from '../domain/balance';
import {
  addDays,
  dayFullLabel,
  dayNumber,
  dayShortLabel,
  formatWeekRange,
  relativeDayLabel,
  startOfWeek,
  weekDays,
} from '../domain/dates';
import { nutrientsForSlot } from '../domain/nutrition';
import {
  addBatchToPlan,
  ingredientsForPortions,
  moveSlot,
  suggestWeekPlan,
  updateBatch,
  type WeekProposalItem,
} from '../domain/plan';
import { isBatchDeducted } from '../domain/stock';
import { slotNamesFor } from '../domain/targets';
import type { ISODate } from '../domain/types';
import { formatQuantity } from '../domain/units';
import { DishVisual, FoodChipVisual } from '../components/DishVisual';
import { MacroProgressBar } from '../components/MacroBars';
import { MealInspectorDrawer } from '../components/MealInspectorDrawer';
import { MealPlannerDrawer } from '../components/MealPlannerDrawer';
import { SideItemDrawer } from '../components/SideItemDrawer';
import { SlideOver } from '../components/SlideOver';

export function PlanningView({
  externalAddSideTrigger,
  onClearExternalAddSide,
}: {
  externalAddSideTrigger: boolean;
  onClearExternalAddSide: () => void;
}) {
  const { data, today, foodMap, rescue, setTab, setRecipeIngredientFilter, mutate } = useSitos();
  const [weekStart, setWeekStart] = useState<ISODate>(() => startOfWeek(today));
  const [selectedDate, setSelectedDate] = useState<ISODate>(today);
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);

  const [inspectSlotId, setInspectSlotId] = useState<string | null>(null);
  const [plannerTarget, setPlannerTarget] = useState<{ date: ISODate; slotIndex: number } | null>(null);
  const [sideDrawerDate, setSideDrawerDate] = useState<ISODate | null>(null);
  const [proposal, setProposal] = useState<WeekProposalItem[] | null>(null);
  const [dragSlotId, setDragSlotId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<ISODate | null>(null);

  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const batchMap = useMemo(() => new Map(data.plan.batches.map((b) => [b.id, b])), [data.plan.batches]);
  const slotLabels = useMemo(() => slotNamesFor(data.settings.mealsPerDay), [data.settings.mealsPerDay]);

  const effectiveSideDate = externalAddSideTrigger ? selectedDate : sideDrawerDate;

  const focusedSlots = useMemo(
    () =>
      data.plan.slots
        .filter((s) => s.date === selectedDate)
        .sort((a, b) => a.slotIndex - b.slotIndex),
    [data.plan.slots, selectedDate],
  );

  const visibleSlotCount = Math.max(
    data.settings.mealsPerDay,
    focusedSlots.reduce((m, s) => Math.max(m, s.slotIndex + 1), 1),
  );
  const safeSlotIdx = Math.min(activeSlotIdx, visibleSlotCount - 1);
  const focusedSlot = focusedSlots.find((s) => s.slotIndex === safeSlotIdx);
  const focusedBatch = focusedSlot?.batchId ? batchMap.get(focusedSlot.batchId) : undefined;
  const focusedRecipe = focusedBatch?.recipeId
    ? data.recipes.find((r) => r.id === focusedBatch.recipeId)
    : undefined;

  const focusedSides = useMemo(
    () => data.journal.sides.filter((s) => s.date === selectedDate),
    [data.journal.sides, selectedDate],
  );

  const focusedBalance = useMemo(
    () => evaluateDayBalance(data, foodMap, selectedDate),
    [data, foodMap, selectedDate],
  );

  const handleOpenProposal = () => {
    setProposal(suggestWeekPlan(data, foodMap, weekStart, today));
  };

  const applyProposal = () => {
    if (!proposal || proposal.length === 0) return;
    mutate(
      ['plan'],
      (prev) => {
        let nextPlan = prev.plan;
        for (const item of proposal) {
          nextPlan = addBatchToPlan(nextPlan, {
            title: item.recipe.name,
            recipeId: item.recipe.id,
            dishStyle: item.recipe.dishStyle,
            coverUrl: item.recipe.coverUrl,
            cookedDate: item.cookedDate,
            slotIndex: 0,
            totalPortions: item.portions,
            ingredients: ingredientsForPortions(item.recipe, item.portions),
            portionDates: item.dates.map((d) => ({ date: d, slotIndex: 0 })),
          }).plan;
        }
        return { ...prev, plan: nextPlan };
      },
      'Semaine planifiée',
    );
    setProposal(null);
  };

  const handleDropOnDay = (targetDate: ISODate) => {
    setDragOverDate(null);
    if (!dragSlotId) return;
    mutate(
      ['plan'],
      (prev) => ({ ...prev, plan: moveSlot(prev.plan, dragSlotId, targetDate, 0, false) }),
      `Repas déplacé au ${dayFullLabel(targetDate).toLowerCase()}`,
    );
    setDragSlotId(null);
  };

  const heroTitle =
    selectedDate === today
      ? `Aujourd’hui — ${dayFullLabel(today)}`
      : relativeDayLabel(selectedDate, today);

  const deducted = focusedBatch ? isBatchDeducted(focusedBatch, data.settings, today) : false;

  return (
    <div className="space-y-7 pb-8">
      {/* Clean top bar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-[28px] font-bold tracking-[-0.025em] text-[#12151D]">
            {heroTitle}
          </h1>
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => {
                setSelectedDate(today);
                setWeekStart(startOfWeek(today));
              }}
              className="px-3 py-1 rounded-full bg-white border border-black/[0.08] text-xs font-bold text-[#FF5A26] hover:bg-[#FFF5F1] shadow-2xs cursor-pointer"
            >
              Revenir à aujourd’hui
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleOpenProposal}
            className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
          >
            <CalendarRange size={14} className="text-[#FF5A26]" />
            Proposer la semaine
          </button>
          <button
            type="button"
            onClick={() => setPlannerTarget({ date: selectedDate, slotIndex: safeSlotIdx })}
            className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
          >
            <Plus size={15} strokeWidth={2.5} />
            Planifier
          </button>
        </div>
      </header>

      {/* HERO ROW — Studio Dish Photo + Nutrition + À sauver 3D Icons */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 8 cols: Plush Hero Meal Card */}
        <section className="lg:col-span-8 tactile-hero p-6 sm:p-7 flex flex-col justify-between gap-5">
          {/* Multi-meal rhythm switcher (1 / 2 / 3 meals) */}
          {visibleSlotCount > 1 && (
            <div className="flex items-center gap-1.5">
              {Array.from({ length: visibleSlotCount }, (_, idx) => {
                const label = slotLabels[idx] ?? `Repas ${idx + 1}`;
                const hasMeal = focusedSlots.some((s) => s.slotIndex === idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveSlotIdx(idx)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      safeSlotIdx === idx
                        ? 'bg-[#12151D] text-white shadow-sm'
                        : 'bg-[#F0F2F6] text-[#586070] hover:text-[#12151D]'
                    }`}
                  >
                    <span>{label}</span>
                    {hasMeal && <span className="w-1.5 h-1.5 rounded-full bg-[#22B573]" />}
                  </button>
                );
              })}
            </div>
          )}

          {focusedSlot && focusedSlot.kind === 'out' ? (
            <div className="flex flex-col sm:flex-row items-center gap-6 py-6">
              <div className="w-32 h-32 rounded-full bg-[#F3F5F9] flex items-center justify-center text-[#8E96A6]">
                <UtensilsCrossed size={40} />
              </div>
              <div className="space-y-2 text-center sm:text-left">
                <h2 className="font-display text-2xl font-bold text-[#12151D]">Repas pris dehors</h2>
                <p className="text-sm text-[#646C7D]">
                  Aucun ingrédient n’est déduit du frigo sur ce créneau.
                </p>
                <button
                  type="button"
                  onClick={() => setInspectSlotId(focusedSlot.id)}
                  className="text-xs font-bold text-[#FF5A26] hover:underline cursor-pointer"
                >
                  Modifier ce créneau
                </button>
              </div>
            </div>
          ) : focusedSlot && focusedBatch ? (
            <div className="flex flex-col sm:flex-row items-center gap-7 my-auto">
              {/* Studio Overhead Dish Photo */}
              <button
                type="button"
                onClick={() => setInspectSlotId(focusedSlot.id)}
                className="shrink-0 group cursor-pointer focus:outline-none"
                title="Cliquer pour ajuster ce repas"
              >
                <DishVisual
                  style={focusedBatch.dishStyle}
                  coverUrl={focusedBatch.coverUrl}
                  size={206}
                  alt={focusedBatch.title}
                  className="group-hover:scale-[1.035] transition-transform duration-300 ease-out"
                />
              </button>

              {/* Meal details */}
              <div className="flex-1 min-w-0 space-y-4 w-full">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-[26px] leading-[1.15] font-bold text-[#12151D]">
                      {focusedBatch.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setInspectSlotId(focusedSlot.id)}
                      className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-bold text-[#4B5262] flex items-center gap-1.5 shrink-0 tactile-btn cursor-pointer"
                    >
                      <SlidersHorizontal size={13} />
                      Ajuster
                    </button>
                  </div>

                  {/* Batch & status badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="text-xs font-bold px-3 py-1 rounded-full text-white"
                      style={{
                        background: 'linear-gradient(180deg, #32C97D 0%, #179D5D 100%)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.3), 0 3px 8px -2px rgba(23,157,93,0.4)',
                      }}
                    >
                      {focusedSlot.isLeftover
                        ? `Reste · fournée ${focusedBatch.totalPortions} portions`
                        : `Fournée · ${focusedBatch.totalPortions} portion${focusedBatch.totalPortions > 1 ? 's' : ''}`}
                    </span>

                    {focusedBatch.status === 'skipped' ? (
                      <button
                        type="button"
                        onClick={() =>
                          mutate(
                            ['plan'],
                            (prev) => ({
                              ...prev,
                              plan: updateBatch(prev.plan, focusedBatch.id, (b) => ({ ...b, status: 'planned' })),
                            }),
                            'Repas rétabli',
                          )
                        }
                        className="text-xs font-semibold px-3 py-1 rounded-full bg-[#F1F3F7] text-[#646C7D] hover:text-[#12151D] cursor-pointer"
                      >
                        Non fait · Rétablir
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          mutate(
                            ['plan'],
                            (prev) => ({
                              ...prev,
                              plan: updateBatch(prev.plan, focusedBatch.id, (b) => ({
                                ...b,
                                status: deducted ? 'skipped' : 'cooked',
                              })),
                            }),
                            deducted ? 'Fournée retirée du stock' : 'Fournée marquée cuisinée',
                          )
                        }
                        className={`text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1 transition-all cursor-pointer ${
                          deducted
                            ? 'bg-[#E8F3FE] text-[#1C6EC2] hover:bg-[#DAEBFD]'
                            : 'bg-[#F2F4F8] text-[#4C5364] hover:bg-[#E7F9F0] hover:text-[#0E7A48]'
                        }`}
                      >
                        <Check size={13} strokeWidth={2.5} />
                        {focusedBatch.status === 'planned' && deducted
                          ? 'Déduit auto'
                          : deducted
                            ? 'Cuisiné'
                            : 'Marquer cuisiné'}
                      </button>
                    )}

                    {focusedRecipe?.prepMinutes && (
                      <span className="text-xs font-semibold text-[#8E96A6] flex items-center gap-1 tabular">
                        <Clock size={13} />
                        {focusedRecipe.prepMinutes} min
                      </span>
                    )}
                  </div>
                </div>

                {/* Tactile ingredient pills */}
                <div className="flex flex-wrap gap-1.5">
                  {focusedBatch.ingredients.slice(0, 6).map((ing, idx) => {
                    const food = foodMap.get(ing.foodId);
                    return (
                      <button
                        key={`${ing.foodId}-${idx}`}
                        type="button"
                        onClick={() => setInspectSlotId(focusedSlot.id)}
                        className="px-3 py-1 rounded-full bg-white hover:bg-[#FFF7F4] border border-black/[0.075] hover:border-[#FF5A26]/35 shadow-[0_1px_2px_rgba(15,23,42,0.03)] text-[12px] font-semibold text-[#232834] transition-all cursor-pointer tabular"
                        title="Cliquer pour micro-éditer la quantité"
                      >
                        {food?.name ?? ing.foodId}
                        <span className="text-[#8E96A6] font-medium ml-1.5">
                          {formatQuantity(food, ing.amount, ing.unit)}
                        </span>
                      </button>
                    );
                  })}
                  {focusedBatch.ingredients.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setInspectSlotId(focusedSlot.id)}
                      className="px-2.5 py-1 rounded-full bg-[#F4F5F8] text-xs font-semibold text-[#767F90] cursor-pointer"
                    >
                      +{focusedBatch.ingredients.length - 6}
                    </button>
                  )}
                </div>

                {/* À-côtés with mini 3D icons */}
                <div className="pt-3 border-t border-black/[0.055] flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#8E96A6]">En-cas :</span>
                  {focusedSides.map((s) => {
                    const food = foodMap.get(s.foodId);
                    const isFruit = food?.category === 'fruits';
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSideDrawerDate(selectedDate)}
                        className={`pl-1.5 pr-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 transition-transform hover:scale-[1.03] cursor-pointer tabular ${
                          isFruit
                            ? 'bg-[#FFF5DC] text-[#945D00]'
                            : 'bg-[#EAF3FE] text-[#1A6AC0]'
                        }`}
                      >
                        {food && <FoodChipVisual category={food.category} foodId={food.id} size={17} naked />}
                        <span>
                          {food?.name ?? s.foodId} · {formatQuantity(food, s.amount, s.unit)}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSideDrawerDate(selectedDate)}
                    className="px-2.5 py-1 rounded-full bg-white hover:bg-[#FFF5F1] border border-dashed border-black/[0.14] hover:border-[#FF5A26]/50 text-xs font-semibold text-[#646C7D] hover:text-[#FF5A26] flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus size={12} />
                    Ajouter
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 py-6">
              <div className="flex items-center gap-6">
                <div className="w-32 h-32 rounded-full bg-[#F5F7FA] border-2 border-dashed border-black/[0.1] flex items-center justify-center text-[#98A0AE]">
                  <Plus size={34} />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-bold text-[#12151D]">
                    Rien de prévu pour {relativeDayLabel(selectedDate, today).toLowerCase()}
                  </h2>
                  <p className="text-sm text-[#646C7D] max-w-md">
                    Choisis une recette prête avec ton frigo, compose un plat maison ou place un reste.
                  </p>
                  <div className="flex items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setPlannerTarget({ date: selectedDate, slotIndex: safeSlotIdx })}
                      className="btn-primary px-4 py-2 rounded-xl text-xs font-bold tactile-btn cursor-pointer"
                    >
                      + Choisir un repas
                    </button>
                    <button
                      type="button"
                      onClick={() => setSideDrawerDate(selectedDate)}
                      className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold text-[#4C5364] cursor-pointer"
                    >
                      + En-cas ({focusedSides.length})
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right 4 cols: Clean Nutrition + Soft-3D "À sauver" */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <section
            onClick={() => setTab('balance')}
            className="tactile-card tactile-card-interactive p-6 space-y-4 cursor-pointer flex-1 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[18px] font-bold text-[#12151D]">Nutrition</h3>
              <span className="text-[11.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#E7F9F0] text-[#0E7A48] tabular">
                {focusedBalance.score} %
              </span>
            </div>
            <div className="space-y-3.5">
              {focusedBalance.essentialGauges.map((g) => (
                <MacroProgressBar key={g.id} metric={g} compact />
              ))}
            </div>
          </section>

          <section className="tactile-card p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[18px] font-bold text-[#12151D]">À sauver</h3>
              <button
                type="button"
                onClick={() => setTab('fridge')}
                className="text-xs font-bold text-[#2F86EB] hover:underline cursor-pointer"
              >
                Frigo →
              </button>
            </div>

            {rescue.length === 0 ? (
              <p className="text-xs text-[#767F90]">
                Rien d’urgent au frigo pour les 4 prochains jours.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {rescue.slice(0, 2).map((item) => (
                  <button
                    key={item.food.id}
                    type="button"
                    onClick={() => {
                      setRecipeIngredientFilter(item.food.id);
                      setTab('recipes');
                    }}
                    className="p-2.5 rounded-2xl bg-[#FAFBFD] hover:bg-[#FFF6F2] border border-black/[0.045] hover:border-[#FF5A26]/25 flex items-center gap-2.5 text-left transition-all cursor-pointer group"
                    title="Voir les recettes avec cet aliment"
                  >
                    <FoodChipVisual
                      category={item.food.category}
                      foodId={item.food.id}
                      size={44}
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-bold text-[#12151D] leading-tight line-clamp-2">
                        {item.food.name}
                      </div>
                      <div
                        className={`text-[11px] font-bold mt-0.5 tabular ${
                          item.daysLeft <= 1 ? 'text-[#E5484D]' : 'text-[#C27803]'
                        }`}
                      >
                        {item.daysLeft <= 0
                          ? 'Aujourd’hui'
                          : `${item.daysLeft} j restant${item.daysLeft > 1 ? 's' : ''}`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* CETTE SEMAINE — 7-Day Studio Photography Strip */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h2 className="font-display text-[21px] font-bold tracking-[-0.02em] text-[#12151D]">
              {weekStart === startOfWeek(today) ? 'Cette semaine' : `Semaine du ${formatWeekRange(weekStart)}`}
            </h2>
            <span className="text-xs font-semibold text-[#8E96A6]">{formatWeekRange(weekStart)}</span>
          </div>

          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-black/[0.075] shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <button
              type="button"
              onClick={() => setWeekStart((w) => addDays(w, -7))}
              aria-label="Semaine précédente"
              className="w-7 h-7 rounded-lg hover:bg-[#F3F5F9] flex items-center justify-center text-[#586070] cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekStart(startOfWeek(today));
                setSelectedDate(today);
              }}
              className="px-3 py-1 rounded-lg hover:bg-[#F3F5F9] text-xs font-bold text-[#12151D] cursor-pointer"
            >
              Aujourd’hui
            </button>
            <button
              type="button"
              onClick={() => setWeekStart((w) => addDays(w, 7))}
              aria-label="Semaine suivante"
              className="w-7 h-7 rounded-lg hover:bg-[#F3F5F9] flex items-center justify-center text-[#586070] cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3.5">
          {days.map((d) => {
            const daySlots = data.plan.slots
              .filter((s) => s.date === d)
              .sort((a, b) => a.slotIndex - b.slotIndex);
            const mainSlot = daySlots[0];
            const mainBatch = mainSlot?.batchId ? batchMap.get(mainSlot.batchId) : undefined;
            const isToday = d === today;
            const isSelected = d === selectedDate;
            const isDragTarget = dragOverDate === d;
            const kcal = mainSlot ? Math.round(nutrientsForSlot(mainSlot, batchMap, foodMap).kcal) : 0;

            return (
              <div
                key={d}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverDate !== d) setDragOverDate(d);
                }}
                onDragLeave={() => {
                  if (dragOverDate === d) setDragOverDate(null);
                }}
                onDrop={() => handleDropOnDay(d)}
                onClick={() => setSelectedDate(d)}
                className={`tactile-card-sm tactile-card-interactive p-3.5 flex flex-col justify-between min-h-[228px] cursor-pointer relative ${
                  isDragTarget
                    ? 'ring-2 ring-[#22B573] bg-[#F4FCF7]'
                    : isSelected
                      ? 'ring-2 ring-[#FF5A26] border-transparent'
                      : isToday
                        ? 'ring-1 ring-[#FF5A26]/35'
                        : ''
                }`}
              >
                {/* Day header */}
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[12.5px] font-bold ${
                      isToday ? 'text-[#FF5A26]' : 'text-[#586070]'
                    }`}
                  >
                    {dayShortLabel(d)}
                  </span>
                  <span
                    className={`w-6 h-6 rounded-full text-[11.5px] font-bold flex items-center justify-center tabular ${
                      isToday
                        ? 'bg-[#FF5A26] text-white shadow-[0_2px_6px_rgba(255,90,38,0.4)]'
                        : isSelected
                          ? 'bg-[#12151D] text-white'
                          : 'text-[#8E96A6]'
                    }`}
                  >
                    {dayNumber(d)}
                  </span>
                </div>

                {/* Dish visual + title */}
                {mainSlot && mainSlot.kind === 'out' ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectSlotId(mainSlot.id);
                    }}
                    className="my-auto py-4 flex flex-col items-center text-center gap-2.5"
                  >
                    <div className="w-16 h-16 rounded-full bg-[#F3F5F9] flex items-center justify-center text-[#8E96A6]">
                      <UtensilsCrossed size={24} />
                    </div>
                    <div className="text-xs font-bold text-[#586070]">Repas dehors</div>
                  </div>
                ) : mainSlot && mainBatch ? (
                  <div
                    draggable
                    onDragStart={() => setDragSlotId(mainSlot.id)}
                    onDragEnd={() => {
                      setDragSlotId(null);
                      setDragOverDate(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDate(d);
                      setInspectSlotId(mainSlot.id);
                    }}
                    className="my-2 flex flex-col items-center text-center gap-2.5 group"
                  >
                    <DishVisual
                      style={mainBatch.dishStyle}
                      coverUrl={mainBatch.coverUrl}
                      size={104}
                      alt={mainBatch.title}
                      className="group-hover:scale-105 transition-transform duration-200"
                    />
                    <div className="space-y-1 w-full">
                      <div className="text-[12.5px] font-bold leading-[1.25] text-[#12151D] line-clamp-2">
                        {mainBatch.title}
                      </div>
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        {mainSlot.isLeftover && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#E7F9F0] text-[#0E7A48]">
                            Reste
                          </span>
                        )}
                        {mainBatch.status === 'skipped' ? (
                          <span className="text-[10.5px] font-semibold text-[#98A0AE]">Non fait</span>
                        ) : (
                          <span className="text-[10.5px] font-semibold text-[#8E96A6] tabular">
                            {kcal} kcal
                          </span>
                        )}
                      </div>
                      {daySlots.length > 1 && (
                        <div className="text-[10px] font-bold text-[#2F86EB]">
                          +{daySlots.length - 1} autre{daySlots.length > 2 ? 's' : ''} repas
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDate(d);
                      setPlannerTarget({ date: d, slotIndex: 0 });
                    }}
                    className="my-2 flex-1 rounded-2xl border-2 border-dashed border-black/[0.08] hover:border-[#FF5A26]/45 hover:bg-[#FFF8F5] flex flex-col items-center justify-center gap-1.5 text-[#98A0AE] hover:text-[#FF5A26] transition-all cursor-pointer"
                  >
                    <Plus size={22} strokeWidth={2.2} />
                    <span className="text-xs font-bold">Planifier</span>
                  </button>
                )}

                {/* Tiny footer status */}
                <div className="flex items-center justify-between text-[10.5px] font-medium text-[#98A0AE] pt-1">
                  <span>
                    {data.journal.sides.filter((s) => s.date === d).length > 0
                      ? `+${data.journal.sides.filter((s) => s.date === d).length} en-cas`
                      : ''}
                  </span>
                  {mainBatch && isBatchDeducted(mainBatch, data.settings, today) && (
                    <span className="w-4 h-4 rounded-full bg-[#E7F9F0] text-[#179D5D] flex items-center justify-center">
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Drawers */}
      <MealInspectorDrawer slotId={inspectSlotId} onClose={() => setInspectSlotId(null)} />
      <MealPlannerDrawer target={plannerTarget} onClose={() => setPlannerTarget(null)} />
      <SideItemDrawer
        date={effectiveSideDate}
        onClose={() => {
          setSideDrawerDate(null);
          onClearExternalAddSide();
        }}
      />

      {/* Week Proposal Preview Drawer */}
      <SlideOver
        open={proposal !== null}
        onClose={() => setProposal(null)}
        title="Proposition pour la semaine"
        subtitle="Construit avec ton frigo et les produits à sauver — modifiable avant validation"
        footer={
          <>
            <button
              type="button"
              onClick={() => setProposal(null)}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold text-[#586070] cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={applyProposal}
              disabled={!proposal || proposal.length === 0}
              className="btn-primary px-5 py-2.5 rounded-xl disabled:opacity-40 text-xs font-bold tactile-btn cursor-pointer"
            >
              Appliquer cette semaine
            </button>
          </>
        }
      >
        {!proposal || proposal.length === 0 ? (
          <div className="p-6 text-center rounded-2xl bg-white border border-black/[0.07] text-sm text-[#646C7D]">
            Tous les jours à venir de cette semaine sont déjà remplis (ou ajoute d’abord des recettes dans ton carnet).
          </div>
        ) : (
          <div className="space-y-3">
            {proposal.map((item, idx) => (
              <div
                key={`${item.recipe.id}-${idx}`}
                className="p-4 rounded-2xl bg-white border border-black/[0.07] flex items-center gap-4"
              >
                <DishVisual style={item.recipe.dishStyle} coverUrl={item.recipe.coverUrl} size={64} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-[#12151D] truncate">{item.recipe.name}</div>
                  <div className="text-xs text-[#646C7D] mt-0.5">
                    {item.dates.map((d) => `${dayShortLabel(d)} ${dayNumber(d)}`).join(' + ')} · {item.portions} portion
                    {item.portions > 1 ? 's' : ''}
                  </div>
                  <div className="text-[11px] font-bold text-[#179D5D] mt-1">{item.reason}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </SlideOver>
    </div>
  );
}
