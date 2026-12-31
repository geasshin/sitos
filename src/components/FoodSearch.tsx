import { useMemo, useState } from 'react';
import { Check, Plus, Search } from 'lucide-react';
import { useSitos } from '../state/store';
import { searchFoods } from '../domain/foodSearch';
import { nutrientsForLine } from '../domain/nutrition';
import { makeId } from '../domain/text';
import type { Food, FoodCategory, QuantityLine, StorageZone, Unit } from '../domain/types';
import { availableUnits, defaultQuantityFor, formatGramsSmart, formatNumber, unitLabel } from '../domain/units';
import { FoodChipVisual } from './DishVisual';

const CATEGORIES: FoodCategory[] = [
  'légumes',
  'fruits',
  'féculents',
  'légumineuses',
  'viandes & œufs',
  'poissons',
  'laitiers',
  'matières grasses',
  'épicerie',
  'sucré',
  'boissons',
];

/**
 * Sélecteur d'aliment universel (3 100 aliments Ciqual + personnalisés).
 * Permet de choisir n'importe quel aliment, de saisir librement sa quantité
 * en grammes, millilitres ou pièces (ex. 80 g de yaourt), de voir les valeurs
 * nutritionnelles en direct, ou de créer un nouvel aliment sans quitter l'écran.
 */
export function FoodSearch({
  onSelect,
  ctaLabel = 'Ajouter',
  placeholder = 'Chercher parmi 3 100 aliments (ex. skyr, pâtes, poulet…)',
  autoFocus = false,
}: {
  onSelect: (line: QuantityLine, food: Food) => void;
  ctaLabel?: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { foods, foodMap, stockMap, mutate } = useSitos();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Food | null>(null);
  const [amount, setAmount] = useState<string>('100');
  const [unit, setUnit] = useState<Unit>('g');

  // Création rapide inline
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<FoodCategory>('épicerie');
  const [newKcal, setNewKcal] = useState('150');
  const [newProt, setNewProt] = useState('5');
  const [newCarbs, setNewCarbs] = useState('15');
  const [newFat, setNewFat] = useState('5');
  const [newZone, setNewZone] = useState<StorageZone>('frigo');

  const inStockIds = useMemo(() => new Set(stockMap.keys()), [stockMap]);

  const results = useMemo(
    () => searchFoods({ query, foods, inStockIds, limit: 28 }),
    [query, foods, inStockIds],
  );

  const pickFood = (food: Food) => {
    setPicked(food);
    const def = defaultQuantityFor(food);
    setAmount(String(def.amount));
    setUnit(def.unit);
  };

  const parsedAmount = Math.max(0, parseFloat(amount.replace(',', '.')) || 0);

  const liveNutrients = useMemo(() => {
    if (!picked || parsedAmount <= 0) return null;
    return nutrientsForLine({ foodId: picked.id, amount: parsedAmount, unit }, foodMap);
  }, [picked, parsedAmount, unit, foodMap]);

  const handleConfirm = () => {
    if (!picked || parsedAmount <= 0) return;
    onSelect({ foodId: picked.id, amount: parsedAmount, unit }, picked);
    setPicked(null);
    setQuery('');
  };

  const handleCreateCustom = () => {
    const cleanName = newName.trim() || query.trim();
    if (!cleanName) return;
    const food: Food = {
      id: makeId('food'),
      name: cleanName,
      category: newCategory,
      unit: 'g',
      per100: {
        kcal: Math.max(0, Number(newKcal) || 0),
        protein: Math.max(0, Number(newProt) || 0),
        carbs: Math.max(0, Number(newCarbs) || 0),
        sugars: 0,
        lactose: 0,
        fat: Math.max(0, Number(newFat) || 0),
        satFat: 0,
        fiber: 0,
        salt: 0,
      },
      storage: newZone,
      shelfLifeDays: newZone === 'frigo' ? 7 : 90,
      source: 'Aliment personnel',
      custom: true,
    };
    mutate(['foods'], (prev) => ({
      ...prev,
      customFoods: [...prev.customFoods, food],
    }));
    setCreating(false);
    setNewName('');
    pickFood(food);
  };

  if (creating) {
    return (
      <div className="p-4 rounded-2xl bg-white border border-black/[0.08] space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-display font-bold text-sm text-[#14171F]">Nouvel aliment personnalisé</h4>
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="text-xs font-semibold text-[#646B7A] hover:text-[#14171F] cursor-pointer"
          >
            Annuler
          </button>
        </div>

        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nom de l’aliment (ex. Yaourt brebis 0%)"
          className="w-full px-3 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-sm outline-none focus:border-[#FF5C28]"
        />

        <div className="grid grid-cols-2 gap-2">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as FoodCategory)}
            className="px-3 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-medium outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={newZone}
            onChange={(e) => setNewZone(e.target.value as StorageZone)}
            className="px-3 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-medium outline-none"
          >
            <option value="frigo">Frigo</option>
            <option value="fruitier">Fruitier</option>
            <option value="placard">Placard</option>
            <option value="congelateur">Congélateur</option>
          </select>
        </div>

        <div className="text-[11px] font-semibold text-[#646B7A]">Valeurs pour 100 g</div>
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'kcal', val: newKcal, set: setNewKcal },
            { label: 'Prot. (g)', val: newProt, set: setNewProt },
            { label: 'Gluc. (g)', val: newCarbs, set: setNewCarbs },
            { label: 'Lip. (g)', val: newFat, set: setNewFat },
          ].map((f) => (
            <label key={f.label} className="space-y-1">
              <span className="block text-[11px] text-[#7D8594]">{f.label}</span>
              <input
                type="number"
                value={f.val}
                onChange={(e) => f.set(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7FA] border border-black/[0.08] text-xs font-semibold tabular outline-none focus:border-[#FF5C28]"
              />
            </label>
          ))}
        </div>

        <button
          type="button"
          onClick={handleCreateCustom}
          className="w-full py-2.5 rounded-xl bg-[#FF5C28] hover:bg-[#EA4B19] text-white text-xs font-bold tactile-btn cursor-pointer"
        >
          Créer et sélectionner
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Search bar */}
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8F96A4]" />
        <input
          type="text"
          value={query}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQuery(e.target.value);
            if (picked) setPicked(null);
          }}
          placeholder={placeholder}
          className="w-full pl-9 pr-3 py-2.5 rounded-2xl bg-white border border-black/[0.09] text-[13.5px] placeholder:text-[#98A0AE] shadow-[0_1px_2px_rgba(15,23,42,0.03)] outline-none focus:border-[#FF5C28] focus:ring-2 focus:ring-[#FF5C28]/15 transition-all"
        />
      </div>

      {/* Selected food quantity & unit editor */}
      {picked && (
        <div className="p-4 rounded-2xl bg-white border border-[#FF5C28]/30 shadow-[0_6px_20px_-8px_rgba(255,92,40,0.22)] space-y-3 animate-pop-up">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <FoodChipVisual category={picked.category} foodId={picked.id} size={40} />
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#14171F] truncate">{picked.name}</div>
                <div className="text-[11px] text-[#7D8594]">
                  {Math.round(picked.per100.kcal)} kcal · {formatNumber(picked.per100.protein, 1)} g prot. / 100 g
                  {picked.gramsPerUnit ? ` · 1 pièce ≈ ${picked.gramsPerUnit} g` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPicked(null)}
              className="text-xs font-semibold text-[#7D8594] hover:text-[#14171F] cursor-pointer"
            >
              Changer
            </button>
          </div>

          {/* Exact amount + free unit switcher (g / ml / piece) */}
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0"
              step={unit === 'piece' ? '0.5' : '5'}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirm();
              }}
              className="w-28 px-3 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-sm font-bold tabular outline-none focus:border-[#FF5C28]"
            />

            <div className="flex items-center p-1 rounded-xl bg-[#F1F3F7] gap-1">
              {availableUnits(picked).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setUnit(u);
                    if (u === 'piece') setAmount('1');
                    else if (u === 'g' && picked.gramsPerUnit) setAmount(String(picked.gramsPerUnit));
                    else setAmount('100');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    unit === u
                      ? 'bg-white text-[#14171F] shadow-sm'
                      : 'text-[#646B7A] hover:text-[#14171F]'
                  }`}
                >
                  {u === 'piece' ? unitLabel(picked, 'piece', 1) : u}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              disabled={parsedAmount <= 0}
              className="ml-auto px-4 py-2 rounded-xl bg-[#FF5C28] hover:bg-[#EA4B19] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
            >
              <Check size={14} />
              {ctaLabel}
            </button>
          </div>

          {/* Quick presets + Live exact nutrition readout */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
            <div className="flex items-center gap-1.5">
              {(unit === 'piece' ? [0.5, 1, 2] : [50, 80, 100, 150, 200]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setAmount(String(q))}
                  className="px-2 py-0.5 rounded-full bg-[#F3F4F8] hover:bg-[#E7E9F0] text-[11px] font-semibold text-[#4B5262] tabular cursor-pointer"
                >
                  {q} {unit === 'piece' ? '×' : unit}
                </button>
              ))}
            </div>
            {liveNutrients && (
              <div className="text-[11.5px] font-semibold text-[#5A6170] tabular">
                <span className="text-[#14171F] font-bold">{Math.round(liveNutrients.kcal)} kcal</span>
                {' · '}
                {formatNumber(liveNutrients.protein, 1)} g prot.
                {liveNutrients.plantG > 0 ? ` · ${Math.round(liveNutrients.plantG)} g vég.` : ''}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Results list */}
      {!picked && (
        <div className="rounded-2xl bg-white border border-black/[0.07] overflow-hidden max-h-[260px] overflow-y-auto divide-y divide-black/[0.045]">
          {results.map((food) => {
            const st = stockMap.get(food.id);
            return (
              <button
                key={food.id}
                type="button"
                onClick={() => pickFood(food)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F7F8FB] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FoodChipVisual category={food.category} foodId={food.id} size={34} />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#14171F] truncate">{food.name}</div>
                    <div className="text-[11px] text-[#8F96A4] tabular">
                      {Math.round(food.per100.kcal)} kcal · {formatNumber(food.per100.protein, 1)} g prot. / 100 g
                    </div>
                  </div>
                </div>
                {st ? (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#E7F9F0] text-[#0E7A48] shrink-0 tabular">
                    En stock · {formatGramsSmart(food, st.grams)}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#98A0AE] shrink-0">{food.category}</span>
                )}
              </button>
            );
          })}

          {/* Create custom food fallback */}
          <button
            type="button"
            onClick={() => {
              setNewName(query);
              setCreating(true);
            }}
            className="w-full px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-[#FF5C28] hover:bg-[#FFF5F1] transition-colors cursor-pointer"
          >
            <Plus size={14} />
            Créer « {query.trim() || 'un nouvel aliment'} » dans mon catalogue
          </button>
        </div>
      )}
    </div>
  );
}
