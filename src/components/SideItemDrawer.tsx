import { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useSitos } from '../state/store';
import { evaluateDayBalance, suggestSidesForDay } from '../domain/balance';
import { formatFullDate } from '../domain/dates';
import { nutrientsForLine } from '../domain/nutrition';
import { makeId } from '../domain/text';
import type { ISODate, QuantityLine, Unit } from '../domain/types';
import { formatNumber, formatQuantity } from '../domain/units';
import { FoodChipVisual } from './DishVisual';
import { FoodSearch } from './FoodSearch';
import { SlideOver } from './SlideOver';

export function SideItemDrawer({
  date,
  onClose,
}: {
  date: ISODate | null;
  onClose: () => void;
}) {
  const { data, foodMap, stock, mutate } = useSitos();

  const daySides = useMemo(
    () => (date ? data.journal.sides.filter((s) => s.date === date) : []),
    [data.journal.sides, date],
  );

  const suggestions = useMemo(() => {
    if (!date) return [];
    const bal = evaluateDayBalance(data, foodMap, date);
    return suggestSidesForDay(bal, stock, foodMap, data.settings.targets);
  }, [data, foodMap, stock, date]);

  if (!date) return null;

  const addSide = (line: QuantityLine) => {
    mutate(
      ['journal'],
      (prev) => ({
        ...prev,
        journal: {
          ...prev.journal,
          sides: [
            ...prev.journal.sides,
            {
              id: makeId('side'),
              date,
              foodId: line.foodId,
              amount: line.amount,
              unit: line.unit,
            },
          ],
        },
      }),
      'À-côté ajouté',
    );
  };

  const updateSideAmount = (id: string, amount: number, unit: Unit) => {
    if (amount <= 0) return;
    mutate(['journal'], (prev) => ({
      ...prev,
      journal: {
        ...prev.journal,
        sides: prev.journal.sides.map((s) => (s.id === id ? { ...s, amount, unit } : s)),
      },
    }));
  };

  const removeSide = (id: string) => {
    mutate(
      ['journal'],
      (prev) => ({
        ...prev,
        journal: {
          ...prev.journal,
          sides: prev.journal.sides.filter((s) => s.id !== id),
        },
      }),
      'À-côté retiré',
    );
  };

  return (
    <SlideOver
      open={Boolean(date)}
      onClose={onClose}
      title="À-côtés & compléments"
      subtitle={`${formatFullDate(date)} · déduits du stock et comptés au gramme près`}
    >
      {/* Already logged sides */}
      {daySides.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#8F96A4]">
            Notés ce jour ({daySides.length})
          </h3>
          <div className="space-y-2">
            {daySides.map((s) => {
              const food = foodMap.get(s.foodId);
              const n = nutrientsForLine({ foodId: s.foodId, amount: s.amount, unit: s.unit }, foodMap);
              return (
                <div
                  key={s.id}
                  className="p-3 rounded-2xl bg-white border border-black/[0.07] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {food && <FoodChipVisual category={food.category} foodId={food.id} size={38} />}
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#14171F] truncate">
                        {food?.name ?? s.foodId}
                      </div>
                      <div className="text-[11.5px] text-[#7D8594] tabular">
                        {Math.round(n.kcal)} kcal · {formatNumber(n.protein, 1)} g prot.
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min="1"
                      step={s.unit === 'piece' ? '0.5' : '10'}
                      value={s.amount}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (v > 0) updateSideAmount(s.id, v, s.unit);
                      }}
                      className="w-16 px-2 py-1.5 sm:py-1 rounded-lg bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold text-right tabular outline-none focus:border-[#FF5C28]"
                    />
                    <span className="text-xs font-semibold text-[#646B7A] w-8">
                      {s.unit === 'piece' ? 'pce' : s.unit}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSide(s.id)}
                      aria-label="Supprimer"
                      className="w-9 h-9 sm:w-7 sm:h-7 rounded-xl sm:rounded-lg hover:bg-[#FDECEF] text-[#8F96A4] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Smart fridge-backed suggestions */}
      {suggestions.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#8F96A4]">
            Suggestions pour équilibrer la journée
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {suggestions.map((sug) => (
              <button
                key={sug.food.id}
                type="button"
                onClick={() => addSide({ foodId: sug.food.id, amount: sug.amount, unit: sug.unit })}
                className="p-3 rounded-2xl bg-white border border-black/[0.07] hover:border-[#FF5C28]/40 hover:shadow-sm text-left transition-all cursor-pointer group flex sm:block items-center justify-between gap-3"
              >
                <div className="flex sm:block items-center gap-3 min-w-0 flex-1">
                  <div className="sm:flex sm:items-center sm:justify-between sm:gap-2 shrink-0">
                    <FoodChipVisual category={sug.food.category} foodId={sug.food.id} size={38} />
                    <span className="hidden sm:flex w-6 h-6 rounded-full bg-[#FFF0EA] text-[#FF5C28] items-center justify-center group-hover:scale-110 transition-transform">
                      <Plus size={13} />
                    </span>
                  </div>
                  <div className="min-w-0 sm:mt-2">
                    <div className="text-[13px] font-bold text-[#14171F] truncate">{sug.food.name}</div>
                    <div className="text-[11px] text-[#7D8594] tabular">
                      {formatQuantity(sug.food, sug.amount, sug.unit)} · {sug.kcal} kcal
                    </div>
                    <div className="text-[11px] font-semibold text-[#18B26B] mt-0.5">{sug.reason}</div>
                  </div>
                </div>
                <span className="sm:hidden w-9 h-9 rounded-full bg-[#FFF0EA] text-[#FF5C28] flex items-center justify-center shrink-0">
                  <Plus size={16} />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Universal Ciqual food picker */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#8F96A4]">
          Ajouter n’importe quel aliment (quantité exacte)
        </h3>
        <FoodSearch
          autoFocus
          ctaLabel="Ajouter"
          placeholder="Ex. Skyr, yaourt 80g, pomme, chocolat noir…"
          onSelect={(line) => addSide(line)}
        />
      </section>
    </SlideOver>
  );
}
