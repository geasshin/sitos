import { useMemo, useState } from 'react';
import { Check, Globe, Loader2, Plus, Search, X } from 'lucide-react';
import { useSitos } from '../state/store';
import { searchOpenFoodFacts, type OffProduct } from '../state/bridge';
import { searchFoods } from '../domain/foodSearch';
import { nutrientsForLine } from '../domain/nutrition';
import { makeId } from '../domain/text';
import type { Food, FoodCategory, QuantityLine, StorageZone, Unit } from '../domain/types';
import { availableUnits, defaultQuantityFor, formatGramsSmart, formatNumber, unitLabel } from '../domain/units';
import { FoodChipVisual } from './DishVisual';
import { Select } from './Select';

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

const CATEGORY_FILTER_OPTIONS: ('Tous' | FoodCategory)[] = ['Tous', ...CATEGORIES];

const CATEGORY_LABELS: Record<'Tous' | FoodCategory, string> = {
  Tous: 'Tous',
  légumes: 'Légumes',
  fruits: 'Fruits',
  féculents: 'Féculents',
  légumineuses: 'Légumineuses',
  'viandes & œufs': 'Viandes & œufs',
  poissons: 'Poissons',
  laitiers: 'Laitiers',
  'matières grasses': 'Matières grasses',
  épicerie: 'Épicerie',
  sucré: 'Sucré',
  boissons: 'Boissons',
};

const STORAGE_OPTIONS: { value: StorageZone; label: string }[] = [
  { value: 'frigo', label: 'Frigo' },
  { value: 'fruitier', label: 'Fruitier' },
  { value: 'placard', label: 'Placard' },
  { value: 'congelateur', label: 'Congélateur' },
];

/**
 * Sélecteur d'aliment universel (~3 250 aliments Sitos/Ciqual + personnalisés + Open Food Facts).
 * Permet de filtrer par catégorie, saisir librement sa quantité en g / ml / pièce,
 * voir les valeurs nutritionnelles en direct, ou créer un nouvel aliment sans quitter l'écran.
 */
export function FoodSearch({
  onSelect,
  ctaLabel = 'Ajouter',
  placeholder = 'Chercher parmi 3 250+ aliments (ex. saumon, tofu, skyr, ail…)',
  autoFocus = false,
  quickAdd = false,
  addedFoodIds,
}: {
  onSelect: (line: QuantityLine, food: Food) => void;
  ctaLabel?: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** En mode quickAdd, un clic sur la ligne ou le bouton + ajoute immédiatement l'aliment sans étape intermédiaire. */
  quickAdd?: boolean;
  /** Identifiants d'aliments déjà présents (affiche un discret repère visuel en mode quickAdd). */
  addedFoodIds?: Set<string>;
}) {
  const { foods, foodMap, stockMap, mutate } = useSitos();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'Tous' | FoodCategory>('Tous');
  const [picked, setPicked] = useState<Food | null>(null);
  const [amount, setAmount] = useState<string>('100');
  const [unit, setUnit] = useState<Unit>('g');

  // Recherche Open Food Facts optionnelle
  const [offLoading, setOffLoading] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);
  const [offResults, setOffResults] = useState<OffProduct[] | null>(null);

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
    () => searchFoods({ query, foods, inStockIds, category, limit: 60 }),
    [query, foods, inStockIds, category],
  );

  const pickFood = (food: Food) => {
    const def = defaultQuantityFor(food);
    if (quickAdd) {
      onSelect({ foodId: food.id, amount: def.amount, unit: def.unit }, food);
      return;
    }
    setPicked(food);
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
    setOffResults(null);
    setOffError(null);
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

  const handleSearchOff = async () => {
    const q = query.trim();
    if (q.length < 2) return;
    setOffLoading(true);
    setOffError(null);
    try {
      const items = await searchOpenFoodFacts(q);
      setOffResults(items);
    } catch (err) {
      setOffError(err instanceof Error ? err.message : 'Recherche Open Food Facts impossible.');
    } finally {
      setOffLoading(false);
    }
  };

  const pickOffProduct = (p: OffProduct) => {
    const id = p.code ? `off-${p.code}` : makeId('off');
    const existing = foodMap.get(id);
    if (existing) {
      pickFood(existing);
      setOffResults(null);
      return;
    }
    const food: Food = {
      id,
      name: p.brand ? `${p.name} (${p.brand})` : p.name,
      category: category === 'Tous' ? 'épicerie' : category,
      unit: 'g',
      per100: {
        kcal: p.kcal,
        protein: p.protein,
        carbs: p.carbs,
        sugars: p.sugars,
        lactose: 0,
        fat: p.fat,
        satFat: p.satFat,
        fiber: p.fiber,
        salt: p.salt,
      },
      storage: 'placard',
      shelfLifeDays: 180,
      source: `Open Food Facts${p.code ? ` ${p.code}` : ''}`,
      custom: true,
    };
    mutate(['foods'], (prev) => ({
      ...prev,
      customFoods: prev.customFoods.some((f) => f.id === id) ? prev.customFoods : [...prev.customFoods, food],
    }));
    setOffResults(null);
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
          <Select<FoodCategory>
            ariaLabel="Catégorie"
            value={newCategory}
            onChange={setNewCategory}
            options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
          />
          <Select<StorageZone>
            ariaLabel="Zone de stockage"
            value={newZone}
            onChange={setNewZone}
            options={STORAGE_OPTIONS}
          />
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

  const shouldAutoFocus = autoFocus && typeof window !== 'undefined' && window.innerWidth >= 640;

  return (
    <div className="space-y-2.5">
      {/* Search bar */}
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8F96A4]" />
        <input
          type="text"
          value={query}
          autoFocus={shouldAutoFocus}
          onChange={(e) => {
            setQuery(e.target.value);
            if (picked) setPicked(null);
            if (offResults) setOffResults(null);
            if (offError) setOffError(null);
          }}
          placeholder={placeholder}
          className={`w-full pl-9 ${query ? 'pr-8' : 'pr-3'} py-2.5 rounded-2xl bg-white border border-black/[0.09] text-[13.5px] placeholder:text-[#98A0AE] shadow-[0_1px_2px_rgba(15,23,42,0.03)] outline-none focus:border-[#FF5C28] focus:ring-2 focus:ring-[#FF5C28]/15 transition-all`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setPicked(null);
              setOffResults(null);
              setOffError(null);
            }}
            aria-label="Effacer la recherche"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#646C7D] flex items-center justify-center cursor-pointer"
          >
            <X size={11} strokeWidth={2.5} />
          </button>
        )}
      </div>

      {/* Category pills */}
      {!picked && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {CATEGORY_FILTER_OPTIONS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-full text-[11.5px] sm:text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                category === cat
                  ? 'bg-[#12151D] text-white'
                  : 'bg-white border border-black/[0.07] text-[#5E6676] hover:border-black/[0.16]'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      )}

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

          <div className="flex flex-wrap items-center gap-2">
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
                    unit === u ? 'bg-white text-[#14171F] shadow-sm' : 'text-[#646B7A] hover:text-[#14171F]'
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
              className="w-full sm:w-auto sm:ml-auto justify-center px-4 py-2.5 sm:py-2 rounded-xl bg-[#FF5C28] hover:bg-[#EA4B19] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
            >
              <Check size={14} />
              {ctaLabel}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(unit === 'piece' ? [0.5, 1, 2] : [50, 80, 100, 150, 200]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setAmount(String(q))}
                  className="px-2.5 py-1 sm:px-2 sm:py-0.5 rounded-full bg-[#F3F4F8] hover:bg-[#E7E9F0] text-[11.5px] sm:text-[11px] font-semibold text-[#4B5262] tabular cursor-pointer"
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
        <div className="rounded-2xl bg-white border border-black/[0.07] overflow-hidden max-h-[280px] overflow-y-auto divide-y divide-black/[0.045]">
          {results.map((food) => {
            const st = stockMap.get(food.id);
            const alreadyAdded = Boolean(quickAdd && addedFoodIds?.has(food.id));
            return (
              <button
                key={food.id}
                type="button"
                onClick={() => pickFood(food)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-[#F7F8FB] active:bg-[#F0F2F6] transition-colors text-left cursor-pointer group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FoodChipVisual category={food.category} foodId={food.id} size={34} />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#14171F] truncate">{food.name}</div>
                    <div className="text-[11px] text-[#8F96A4] tabular truncate">
                      {Math.round(food.per100.kcal)} kcal · {formatNumber(food.per100.protein, 1)} g prot.
                      {quickAdd && st ? ` · en stock (${formatGramsSmart(food, st.grams)})` : ''}
                    </div>
                  </div>
                </div>
                {quickAdd ? (
                  <span
                    className={`w-9 h-9 sm:w-7 sm:h-7 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                      alreadyAdded
                        ? 'bg-[#E7F9F0] text-[#0E7A48] group-hover:bg-[#FF5A26] group-hover:text-white'
                        : 'bg-[#FFF0EA] text-[#FF5A26] group-hover:bg-[#FF5A26] group-hover:text-white'
                    }`}
                    aria-hidden="true"
                  >
                    {alreadyAdded ? <Check size={14} strokeWidth={2.8} /> : <Plus size={15} strokeWidth={2.6} />}
                  </span>
                ) : st ? (
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E7F9F0] text-[#0E7A48] shrink-0 tabular">
                    {formatGramsSmart(food, st.grams)}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#98A0AE] shrink-0">{food.category}</span>
                )}
              </button>
            );
          })}

          {results.length === 0 && (
            <div className="px-4 py-4 text-xs text-[#767F90] text-center">
              Aucun résultat local pour « {query} ».
            </div>
          )}

          {/* Open Food Facts results */}
          {offResults && offResults.length > 0 && (
            <div className="bg-[#F5F9FF]">
              <div className="px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#2F86EB]">
                Open Food Facts
              </div>
              {offResults.map((p) => (
                <button
                  key={`${p.code}-${p.name}`}
                  type="button"
                  onClick={() => pickOffProduct(p)}
                  className="w-full px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-[#EAF2FF] text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-[#12151D] truncate">
                      {p.name}
                      {p.brand ? <span className="text-[#646C7D] font-normal"> · {p.brand}</span> : null}
                    </div>
                    <div className="text-[10.5px] text-[#646C7D] tabular">
                      {Math.round(p.kcal)} kcal · {formatNumber(p.protein, 1)} g prot. / 100 g
                    </div>
                  </div>
                  <span className="text-[10.5px] font-bold text-[#2F86EB] shrink-0">+ Importer</span>
                </button>
              ))}
            </div>
          )}

          {offResults && offResults.length === 0 && (
            <div className="px-3.5 py-2 text-[11px] text-[#767F90] bg-[#F5F9FF]">
              Aucun produit trouvé sur Open Food Facts.
            </div>
          )}

          {offError && (
            <div className="px-3.5 py-2 text-[11px] font-semibold text-[#C8294A] bg-[#FEF2F2]">
              {offError}
            </div>
          )}

          {/* Optional Open Food Facts trigger */}
          {query.trim().length >= 2 && (
            <button
              type="button"
              disabled={offLoading}
              onClick={() => void handleSearchOff()}
              className="w-full px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-[#2F86EB] hover:bg-[#F2F7FF] transition-colors cursor-pointer disabled:opacity-60"
            >
              {offLoading ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
              {offLoading ? 'Recherche sur Open Food Facts…' : `Chercher « ${query.trim()} » sur Open Food Facts`}
            </button>
          )}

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
