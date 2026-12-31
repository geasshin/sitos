import { useState } from 'react';
import {
  BookOpen,
  Check,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useSitos } from '../state/store';
import { formatFullDate } from '../domain/dates';
import { nutrientsForBatchPortion, nutrientsForBatchTotal, nutrientsForSlot } from '../domain/nutrition';
import { moveSlot, removeBatch, removeSlot, updateBatch, updateSlot } from '../domain/plan';
import { isBatchDeducted } from '../domain/stock';
import type { QuantityLine, Unit } from '../domain/types';
import { availableUnits, formatNumber, roundDisplay } from '../domain/units';
import { DishVisual, FoodChipVisual } from './DishVisual';
import { FoodSearch } from './FoodSearch';
import { Select } from './Select';
import { SlideOver } from './SlideOver';

/**
 * Inspecteur latéral droit d'un repas :
 * - Micro-édition immédiate de chaque ingrédient (ex. 250 g → 300 g de pâtes en 1 clic)
 * - Ajout libre d'ingrédients (même absents du frigo !)
 * - Bascule Cuisiné / Auto-déduit / Non fait (y compris sur les jours passés)
 * - Ajouts propres à une seule portion (ex. +20 g d'emmental sur un reste)
 */
export function MealInspectorDrawer({
  slotId,
  onClose,
}: {
  slotId: string | null;
  onClose: () => void;
}) {
  const { data, today, foodMap, mutate } = useSitos();
  const [addingToBatch, setAddingToBatch] = useState(false);
  const [addingExtra, setAddingExtra] = useState(false);

  const slot = slotId ? data.plan.slots.find((s) => s.id === slotId) : undefined;
  const batch = slot?.batchId ? data.plan.batches.find((b) => b.id === slot.batchId) : undefined;

  if (!slot) return null;

  if (slot.kind === 'out') {
    return (
      <SlideOver
        open
        onClose={onClose}
        title="Repas pris dehors"
        subtitle={formatFullDate(slot.date)}
      >
        <div className="p-4 rounded-2xl bg-white border border-black/[0.07] space-y-3">
          <p className="text-sm text-[#5A6170]">
            Ce repas est marqué pris à l’extérieur : il ne sort rien du frigo et reste hors bilan.
          </p>
          <button
            type="button"
            onClick={() => {
              mutate(['plan'], (prev) => ({ ...prev, plan: removeSlot(prev.plan, slot.id) }), 'Créneau libéré');
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-[#FDECEF] text-[#C82E4D] text-xs font-bold cursor-pointer"
          >
            Retirer ce marqueur
          </button>
        </div>
      </SlideOver>
    );
  }

  if (!batch) return null;

  const batchMap = new Map([[batch.id, batch]]);
  const deducted = isBatchDeducted(batch, data.settings, today);
  const autoDeducted = batch.status === 'planned' && deducted;
  const totalNut = nutrientsForBatchTotal(batch, foodMap);
  const portionNut = nutrientsForBatchPortion(batch, foodMap);
  const slotNut = nutrientsForSlot(slot, batchMap, foodMap);
  const linkedSlots = data.plan.slots
    .filter((s) => s.batchId === batch.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  const setBatchStatus = (status: 'planned' | 'cooked' | 'skipped') => {
    mutate(
      ['plan'],
      (prev) => ({
        ...prev,
        plan: updateBatch(prev.plan, batch.id, (b) => ({ ...b, status })),
      }),
      status === 'cooked'
        ? 'Fournée marquée cuisinée (stock déduit)'
        : status === 'skipped'
          ? 'Fournée ignorée (stock préservé)'
          : 'Statut remis en planifié',
    );
  };

  const updateIngredient = (idx: number, patch: Partial<QuantityLine>) => {
    mutate(['plan'], (prev) => ({
      ...prev,
      plan: updateBatch(prev.plan, batch.id, (b) => ({
        ...b,
        ingredients: b.ingredients.map((ing, i) => (i === idx ? { ...ing, ...patch } : ing)),
      })),
    }));
  };

  const removeIngredient = (idx: number) => {
    mutate(
      ['plan'],
      (prev) => ({
        ...prev,
        plan: updateBatch(prev.plan, batch.id, (b) => ({
          ...b,
          ingredients: b.ingredients.filter((_, i) => i !== idx),
        })),
      }),
      'Ingrédient retiré de ce repas',
    );
  };

  const addBatchIngredient = (line: QuantityLine) => {
    mutate(
      ['plan'],
      (prev) => ({
        ...prev,
        plan: updateBatch(prev.plan, batch.id, (b) => ({
          ...b,
          ingredients: [...b.ingredients, line],
        })),
      }),
      'Ingrédient ajouté à cette fournée',
    );
    setAddingToBatch(false);
  };

  const addSlotExtra = (line: QuantityLine) => {
    mutate(
      ['plan'],
      (prev) => ({
        ...prev,
        plan: updateSlot(prev.plan, slot.id, (s) => ({
          ...s,
          extraIngredients: [...(s.extraIngredients ?? []), line],
        })),
      }),
      'Ajout enregistré sur cette portion',
    );
    setAddingExtra(false);
  };

  const removeSlotExtra = (idx: number) => {
    mutate(['plan'], (prev) => ({
      ...prev,
      plan: updateSlot(prev.plan, slot.id, (s) => ({
        ...s,
        extraIngredients: (s.extraIngredients ?? []).filter((_, i) => i !== idx),
      })),
    }));
  };

  const syncBackToRecipe = () => {
    if (!batch.recipeId) return;
    mutate(
      ['recipes'],
      (prev) => ({
        ...prev,
        recipes: prev.recipes.map((r) =>
          r.id === batch.recipeId
            ? { ...r, portions: batch.totalPortions, ingredients: batch.ingredients.map((i) => ({ ...i })) }
            : r,
        ),
      }),
      'Recette du carnet mise à jour',
    );
  };

  return (
    <SlideOver
      open
      onClose={onClose}
      title={batch.title}
      subtitle={`${formatFullDate(slot.date)} · ${slot.isLeftover ? 'Reste de fournée' : 'Jour de cuisson'}`}
      width="max-w-[540px]"
      footer={
        <div className="w-full flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              mutate(['plan'], (prev) => ({ ...prev, plan: removeSlot(prev.plan, slot.id) }), 'Portion supprimée');
              onClose();
            }}
            className="px-3.5 py-2.5 rounded-xl bg-[#FDECEF] hover:bg-[#FBD8DF] text-[#C82E4D] text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Trash2 size={14} />
            <span>Supprimer</span>
            <span className="hidden sm:inline">ce jour</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#14171F] text-white text-xs font-bold text-center cursor-pointer"
          >
            Terminé
          </button>
        </div>
      }
    >
      {/* Top summary card */}
      <div className="p-4 rounded-2xl bg-white border border-black/[0.07] flex items-center gap-4">
        <DishVisual style={batch.dishStyle} coverUrl={batch.coverUrl} size={68} />
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E7F9F0] text-[#0E7A48]">
              Fournée · {batch.totalPortions} portion{batch.totalPortions > 1 ? 's' : ''}
            </span>
            {batch.status === 'skipped' ? (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F2F4F8] text-[#646B7A]">
                Non fait · hors stock
              </span>
            ) : deducted ? (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E9F3FE] text-[#1D6FC2]">
                {autoDeducted ? 'Déduit auto du stock' : '✓ Cuisiné · stock déduit'}
              </span>
            ) : (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
                Réservé au frigo
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs tabular">
            <div className="whitespace-nowrap">
              <span className="text-[#8F96A4]">Cette portion : </span>
              <strong className="text-[#14171F]">{Math.round(slotNut.kcal)} kcal</strong>
              <span className="text-[#646B7A]"> · {Math.round(slotNut.protein)} g prot.</span>
            </div>
            <div className="whitespace-nowrap">
              <span className="text-[#8F96A4]">Fournée totale : </span>
              <strong className="text-[#14171F]">{Math.round(totalNut.kcal)} kcal</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Status + date quick controls */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setBatchStatus('cooked')}
            className={`py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
              batch.status === 'cooked' || autoDeducted
                ? 'bg-[#22B573] text-white border-transparent shadow-sm'
                : 'bg-white text-[#4B5262] border-black/[0.08] hover:border-[#22B573]'
            }`}
          >
            <Check size={14} />
            {autoDeducted ? 'Déduit auto' : 'Cuisiné'}
          </button>

          <button
            type="button"
            onClick={() => setBatchStatus('skipped')}
            className={`py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
              batch.status === 'skipped'
                ? 'bg-[#14171F] text-white border-transparent'
                : 'bg-white text-[#4B5262] border-black/[0.08] hover:border-[#F25444]'
            }`}
          >
            <XCircle size={14} />
            Non fait
          </button>
        </div>

        <label className="px-3.5 py-2.5 rounded-2xl bg-white border border-black/[0.07] flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-bold text-[#5A6170]">Date de ce repas</span>
          <input
            type="date"
            value={slot.date}
            onChange={(e) => {
              if (!e.target.value) return;
              mutate(
                ['plan'],
                (prev) => ({ ...prev, plan: moveSlot(prev.plan, slot.id, e.target.value, slot.slotIndex, false) }),
                'Date modifiée',
              );
            }}
            className="bg-[#F5F6F9] px-2.5 py-1 rounded-xl text-xs font-bold text-[#14171F] outline-none focus:ring-2 focus:ring-[#FF5A26]/20"
          />
        </label>
      </div>

      {/* Portions count selector */}
      <div className="p-3.5 rounded-2xl bg-white border border-black/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <div className="text-xs font-bold text-[#14171F]">Portions de cette fournée</div>
          <div className="text-[11px] text-[#7D8594] tabular">
            Divise le total en portions égales ({Math.round(portionNut.kcal)} kcal / p.)
          </div>
        </div>
        <div className="mac-well w-full sm:w-auto grid grid-cols-4 sm:flex items-center gap-1 p-1 rounded-xl shrink-0">
          {[1, 2, 3, 4].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() =>
                mutate(['plan'], (prev) => ({
                  ...prev,
                  plan: updateBatch(prev.plan, batch.id, (b) => ({ ...b, totalPortions: p })),
                }))
              }
              className={`h-9 sm:w-8 sm:h-7 rounded-lg text-xs font-bold cursor-pointer tabular transition-all ${
                batch.totalPortions === p ? 'bg-white text-[#14171F] shadow-sm' : 'text-[#646B7A]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Batch ingredients — 1-click micro-editing */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#8F96A4]">
              Ingrédients de la fournée ({batch.totalPortions} portions)
            </h3>
            <p className="text-[11px] text-[#8F96A4]">
              Ajuste librement ici : cela ne modifie jamais la recette d’origine.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddingToBatch((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl bg-[#FFF0EA] text-[#FF5C28] hover:bg-[#FFE3D7] text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus size={13} />
            Ingrédient
          </button>
        </div>

        {addingToBatch && (
          <FoodSearch
            autoFocus
            ctaLabel="Ajouter"
            placeholder="Ajouter un ingrédient (même hors stock)…"
            onSelect={addBatchIngredient}
          />
        )}

        <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
          {batch.ingredients.map((ing, idx) => {
            const food = foodMap.get(ing.foodId);
            const step = ing.unit === 'piece' ? 0.5 : 10;
            const units = availableUnits(food);
            return (
              <div
                key={`${ing.foodId}-${idx}`}
                className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FoodChipVisual category={food?.category ?? 'épicerie'} foodId={ing.foodId} size={30} />
                  <div className="text-[13px] font-semibold text-[#14171F] truncate">
                    {food?.name ?? ing.foodId}
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2 pl-[40px] sm:pl-0 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateIngredient(idx, { amount: Math.max(step, roundDisplay(ing.amount - step, 1)) })}
                      className="w-8 h-8 sm:w-6 sm:h-6 rounded-lg bg-[#F2F4F8] hover:bg-[#E6E9F0] flex items-center justify-center text-[#5A6170] cursor-pointer"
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
                        const val = parseFloat(e.target.value);
                        if (val >= 0) updateIngredient(idx, { amount: val });
                      }}
                      className="w-16 px-1.5 py-1.5 sm:py-1 rounded-lg bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold text-center tabular outline-none focus:border-[#FF5C28]"
                    />
                    <button
                      type="button"
                      onClick={() => updateIngredient(idx, { amount: roundDisplay(ing.amount + step, 1) })}
                      className="w-8 h-8 sm:w-6 sm:h-6 rounded-lg bg-[#F2F4F8] hover:bg-[#E6E9F0] flex items-center justify-center text-[#5A6170] cursor-pointer"
                      aria-label="Augmenter"
                    >
                      <Plus size={12} />
                    </button>

                    {units.length > 1 ? (
                      <Select
                        size="sm"
                        ariaLabel="Unité"
                        value={ing.unit}
                        onChange={(u) => updateIngredient(idx, { unit: u as Unit })}
                        options={units.map((u) => ({
                          value: u,
                          label: u === 'piece' ? 'pce' : u,
                        }))}
                        className="w-[66px] sm:w-[62px]"
                      />
                    ) : (
                      <span className="text-xs sm:text-[11px] font-semibold text-[#7D8594] px-1">
                        {ing.unit === 'piece' ? 'pce' : ing.unit}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => removeIngredient(idx)}
                    className="w-8 h-8 sm:w-6 sm:h-6 rounded-lg hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                    aria-label="Retirer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {batch.recipeId && (
          <button
            type="button"
            onClick={syncBackToRecipe}
            className="text-xs font-semibold text-[#5A6170] hover:text-[#FF5C28] flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen size={13} />
            Reporter ces quantités dans la recette du carnet
          </button>
        )}
      </section>

      {/* Local extras for THIS portion only */}
      <section className="space-y-2.5 pt-2 border-t border-black/[0.06]">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#8F96A4]">
              Ajouts uniquement sur cette portion
            </h3>
            <p className="text-[11px] text-[#8F96A4]">
              Ex. +20 g d’emmental râpé ou 1 œuf ajouté sur le reste du lendemain.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddingExtra((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl bg-[#EEF4FF] text-[#2F6FED] hover:bg-[#E1ECFF] text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus size={13} />
            Ajout local
          </button>
        </div>

        {addingExtra && (
          <FoodSearch
            autoFocus
            ctaLabel="Ajouter à cette portion"
            placeholder="Ex. Emmental râpé, œuf, parmesan…"
            onSelect={addSlotExtra}
          />
        )}

        {(slot.extraIngredients?.length ?? 0) > 0 && (
          <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
            {slot.extraIngredients!.map((ext, idx) => {
              const food = foodMap.get(ext.foodId);
              return (
                <div key={`${ext.foodId}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#14171F] truncate">{food?.name ?? ext.foodId}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold text-[#348CE8] tabular">
                      +{formatNumber(ext.amount, 1)} {ext.unit === 'piece' ? 'pce' : ext.unit}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSlotExtra(idx)}
                      aria-label="Retirer cet ajout"
                      className="w-8 h-8 rounded-lg hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {linkedSlots.length > 1 && (
        <div className="pt-2 border-t border-black/[0.06]">
          <button
            type="button"
            onClick={() => {
              mutate(
                ['plan'],
                (prev) => ({ ...prev, plan: removeBatch(prev.plan, batch.id) }),
                'Fournée complète supprimée',
              );
              onClose();
            }}
            className="w-full py-2.5 rounded-xl bg-white border border-black/[0.07] hover:border-[#F25444]/30 hover:bg-[#FFF5F6] text-xs font-semibold text-[#C82E4D] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Trash2 size={13} />
            Supprimer toute la fournée ({linkedSlots.length} jours)
          </button>
        </div>
      )}
    </SlideOver>
  );
}
