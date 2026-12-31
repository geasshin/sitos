import { useMemo, useState } from 'react';
import {
  Check,
  ChefHat,
  ClipboardCopy,
  FileText,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useSitos } from '../state/store';
import {
  checkedItemsToPurchases,
  formatShoppingListAsText,
  parseOrderText,
  type ParsedOrderLine,
} from '../domain/shopping';
import { adjustmentDeltaForTarget } from '../domain/stock';
import { makeId, normalizeText } from '../domain/text';
import type { StorageZone } from '../domain/types';
import { formatGramsSmart, formatQuantity, toGrams } from '../domain/units';
import { FoodChipVisual } from '../components/DishVisual';
import { FoodSearch } from '../components/FoodSearch';
import { IconPantry } from '../components/NavIcons';
import { SlideOver } from '../components/SlideOver';

type SubTab = 'stock' | 'shopping';

const ZONES: { id: 'all' | StorageZone; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'frigo', label: 'Frigo' },
  { id: 'fruitier', label: 'Fruitier' },
  { id: 'placard', label: 'Placard' },
  { id: 'congelateur', label: 'Congélateur' },
];

export function FridgeShoppingView() {
  const {
    data,
    today,
    foods,
    foodMap,
    stock,
    rescue,
    shoppingList,
    setTab,
    setRecipeIngredientFilter,
    mutate,
  } = useSitos();

  const [subTab, setSubTab] = useState<SubTab>('stock');
  const [zone, setZone] = useState<'all' | StorageZone>('all');
  const [query, setQuery] = useState('');

  // Drawers
  const [addPurchaseOpen, setAddPurchaseOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [staplesOpen, setStaplesOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);

  // Shopping manual input
  const [manualText, setManualText] = useState('');
  const [copied, setCopied] = useState(false);

  const filteredStock = useMemo(() => {
    const q = normalizeText(query);
    return stock.filter((item) => {
      if (zone !== 'all' && item.zone !== zone) return false;
      if (!q) return true;
      return normalizeText(item.food.name).includes(q);
    });
  }, [stock, zone, query]);

  const setExactStockGrams = (foodId: string, currentGrams: number, nextGrams: number, label?: string) => {
    const delta = adjustmentDeltaForTarget(currentGrams, nextGrams);
    if (Math.abs(delta) < 0.1) return;
    mutate(
      ['stock'],
      (prev) => ({
        ...prev,
        stock: {
          ...prev.stock,
          adjustments: [
            ...prev.stock.adjustments,
            {
              id: makeId('adj'),
              date: today,
              foodId,
              deltaGrams: delta,
              reason: nextGrams === 0 ? 'jete' : 'correction',
            },
          ],
        },
      }),
      label,
    );
  };

  const toggleAutoCheck = (key: string) => {
    mutate(['shopping'], (prev) => {
      const exists = prev.shopping.checkedAutoKeys.includes(key);
      return {
        ...prev,
        shopping: {
          ...prev.shopping,
          checkedAutoKeys: exists
            ? prev.shopping.checkedAutoKeys.filter((k) => k !== key)
            : [...prev.shopping.checkedAutoKeys, key],
        },
      };
    });
  };

  const addManualItem = () => {
    const name = manualText.trim();
    if (!name) return;
    mutate(
      ['shopping'],
      (prev) => ({
        ...prev,
        shopping: {
          ...prev.shopping,
          manualItems: [
            ...prev.shopping.manualItems,
            { id: makeId('man'), name, checked: false },
          ],
        },
      }),
      'Ajouté à la liste',
    );
    setManualText('');
  };

  const storeCheckedInFridge = () => {
    const purchases = checkedItemsToPurchases(shoppingList, data.shopping.manualItems, today);
    const checkedAutoCount = shoppingList.filter((i) => i.checked).length;
    const checkedManualCount = data.shopping.manualItems.filter((m) => m.checked).length;
    if (checkedAutoCount + checkedManualCount === 0) return;

    mutate(
      ['stock', 'shopping'],
      (prev) => ({
        ...prev,
        stock: {
          ...prev.stock,
          purchases: [...prev.stock.purchases, ...purchases],
        },
        shopping: {
          ...prev.shopping,
          checkedAutoKeys: [],
          manualItems: prev.shopping.manualItems.filter((m) => !m.checked),
        },
      }),
      `${purchases.length} produit${purchases.length > 1 ? 's' : ''} rangé${purchases.length > 1 ? 's' : ''} dans le frigo`,
    );
    setSubTab('stock');
  };

  const copyShoppingList = () => {
    const txt = formatShoppingListAsText(shoppingList, data.shopping.manualItems);
    navigator.clipboard?.writeText(txt).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const checkedCount =
    shoppingList.filter((i) => i.checked).length +
    data.shopping.manualItems.filter((m) => m.checked).length;

  const openShoppingCount =
    shoppingList.filter((i) => !i.checked).length +
    data.shopping.manualItems.filter((m) => !m.checked).length;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#14171F]">
            Frigo &amp; Courses
          </h1>
          <p className="text-xs font-medium text-[#7D8594]">
            Stock recalculé en temps réel · liste de courses synchronisée avec ton planning
          </p>
        </div>

        {/* Sub-tab pill switcher */}
        <div className="mac-well flex items-center p-1 rounded-2xl gap-1">
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              subTab === 'stock' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D] hover:text-[#12151D]'
            }`}
          >
            Mon frigo ({stock.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('shopping')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              subTab === 'shopping' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D] hover:text-[#12151D]'
            }`}
          >
            <ShoppingCart size={13} />
            Courses
            {openShoppingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#2F86EB] text-white text-[10.5px] tabular">
                {openShoppingCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* =================== TAB 1 : MON FRIGO =================== */}
      {subTab === 'stock' && (
        <div className="space-y-5">
          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              {ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setZone(z.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    zone === z.id
                      ? 'bg-[#14171F] text-white shadow-sm'
                      : 'bg-white border border-black/[0.07] text-[#5A6170] hover:text-[#14171F]'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStaplesOpen(true)}
                className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-bold text-[#4C5364] flex items-center gap-2 tactile-btn cursor-pointer"
              >
                <IconPantry size={17} />
                Basiques ({data.settings.stapleFoodIds.length})
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold text-[#12151D] flex items-center gap-1.5 tactile-btn cursor-pointer"
              >
                <FileText size={13} className="text-[#2F86EB]" />
                Importer une commande
              </button>
              <button
                type="button"
                onClick={() => setAddPurchaseOpen(true)}
                className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
              >
                <Plus size={14} strokeWidth={2.5} />
                Ajouter un achat
              </button>
            </div>
          </div>

          {/* Urgent Rescue Banner */}
          {rescue.length > 0 && (
            <section className="tactile-card p-5 bg-gradient-to-r from-[#FFF5F2] to-white border-[#FF5C28]/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F24E42] ring-4 ring-[#F24E42]/15 shrink-0" />
                  <h2 className="font-display text-base font-bold text-[#12151D]">
                    À utiliser en priorité ({rescue.length})
                  </h2>
                </div>
                <span className="text-xs text-[#7D8594]">Clique sur un produit pour trouver une recette</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {rescue.slice(0, 4).map((item) => {
                  const pct = Math.max(18, Math.min(100, Math.round((item.daysLeft / 5) * 100)));
                  const barColor = item.daysLeft <= 1 ? '#F24E42' : item.daysLeft <= 2 ? '#F59E0B' : '#22B573';
                  return (
                    <button
                      key={item.food.id}
                      type="button"
                      onClick={() => {
                        setRecipeIngredientFilter(item.food.id);
                        setTab('recipes');
                      }}
                      className="p-3.5 rounded-2xl bg-white border border-black/[0.06] hover:border-[#FF5A26]/35 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)] flex items-center gap-3 text-left transition-all cursor-pointer group"
                    >
                      <FoodChipVisual category={item.food.category} foodId={item.food.id} size={46} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[13px] font-bold text-[#12151D] truncate">{item.food.name}</div>
                        <div className="flex items-center justify-between text-[11px] tabular">
                          <span className="text-[#767F90]">{formatGramsSmart(item.food, item.grams)}</span>
                          <span
                            className={`font-bold ${
                              item.daysLeft <= 1 ? 'text-[#E5484D]' : 'text-[#C27803]'
                            }`}
                          >
                            {item.daysLeft <= 0 ? 'Auj.' : `J+${item.daysLeft}`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F0F1F5] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                      <ChefHat size={14} className="text-[#B2B8C4] group-hover:text-[#FF5A26] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Search bar */}
          <div className="relative max-w-md">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8F96A4]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer mon stock…"
              className="w-full pl-9 pr-3 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-sm outline-none focus:border-[#348CE8]"
            />
          </div>

          {/* Stock list */}
          {filteredStock.length === 0 ? (
            <div className="tactile-card p-10 text-center space-y-3">
              <div className="text-base font-display font-bold text-[#14171F]">Ton frigo est vide ici</div>
              <p className="text-xs text-[#7D8594]">
                Colle ta dernière commande Drive ou ajoute quelques produits pour activer le suivi anti-gaspi.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="px-4 py-2 rounded-xl bg-[#348CE8] text-white text-xs font-bold cursor-pointer"
                >
                  Importer une commande
                </button>
                <button
                  type="button"
                  onClick={() => setAddPurchaseOpen(true)}
                  className="px-4 py-2 rounded-xl bg-[#F2F4F8] text-[#14171F] text-xs font-bold cursor-pointer"
                >
                  + Ajouter un produit
                </button>
              </div>
            </div>
          ) : (
            <div className="tactile-card overflow-hidden divide-y divide-black/[0.05]">
              {filteredStock.map((item) => {
                const step = item.food.unit === 'piece' && item.food.gramsPerUnit ? item.food.gramsPerUnit : 50;
                return (
                  <div
                    key={item.food.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFBFD] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <FoodChipVisual category={item.food.category} foodId={item.food.id} size={42} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-bold text-[#14171F] truncate">
                            {item.food.name}
                          </span>
                          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#F3F5F9] text-[#7D8594] capitalize">
                            {item.zone}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-[#7D8594] mt-0.5 tabular">
                          <span
                            className={`font-semibold ${
                              item.freshness === 'urgent'
                                ? 'text-[#E5484D]'
                                : item.freshness === 'soon'
                                  ? 'text-[#C27803]'
                                  : 'text-[#18B26B]'
                            }`}
                          >
                            {item.daysLeft <= 0
                              ? 'À consommer aujourd’hui'
                              : item.daysLeft <= 14
                                ? `Reste ${item.daysLeft} j`
                                : 'Longue conservation'}
                          </span>
                          {item.reservedGrams > 0 && (
                            <span className="text-[#348CE8] font-medium">
                              · {formatGramsSmart(item.food, item.reservedGrams)} réservé au planning
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Inline quick quantity adjusters */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1 bg-[#F3F5F9] p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setExactStockGrams(item.food.id, item.grams, Math.max(0, item.grams - step))}
                          className="w-7 h-7 rounded-lg bg-white hover:bg-[#ECEEF4] flex items-center justify-center text-[#5A6170] shadow-xs cursor-pointer"
                          aria-label="Diminuer"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="px-2.5 text-xs font-bold text-[#14171F] tabular min-w-[78px] text-center">
                          {formatGramsSmart(item.food, item.grams)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExactStockGrams(item.food.id, item.grams, item.grams + step)}
                          className="w-7 h-7 rounded-lg bg-white hover:bg-[#ECEEF4] flex items-center justify-center text-[#5A6170] shadow-xs cursor-pointer"
                          aria-label="Augmenter"
                        >
                          <Plus size={13} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setRecipeIngredientFilter(item.food.id);
                          setTab('recipes');
                        }}
                        title="Voir les recettes avec cet aliment"
                        className="w-8 h-8 rounded-xl bg-[#F3F5F9] hover:bg-[#FFF0EA] text-[#646B7A] hover:text-[#FF5C28] flex items-center justify-center cursor-pointer"
                      >
                        <ChefHat size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExactStockGrams(item.food.id, item.grams, 0, `${item.food.name} retiré du stock`)
                        }
                        title="Marquer terminé (0 g)"
                        className="w-8 h-8 rounded-xl hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================== TAB 2 : LISTE DE COURSES =================== */}
      {subTab === 'shopping' && (
        <div className="space-y-5">
          {/* Horizon + Actions */}
          <div className="tactile-card-sm p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-bold text-[#5A6170]">Couvrir le planning sur :</span>
              <div className="flex items-center p-1 rounded-xl bg-[#F1F3F7] gap-1">
                {([7, 14, 30] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() =>
                      mutate(['settings'], (prev) => ({
                        ...prev,
                        settings: { ...prev.settings, shoppingHorizonDays: h },
                      }))
                    }
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer tabular ${
                      data.settings.shoppingHorizonDays === h
                        ? 'bg-white text-[#14171F] shadow-sm'
                        : 'text-[#646B7A] hover:text-[#14171F]'
                    }`}
                  >
                    {h} jours
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setRecurringOpen(true)}
                className="px-3 py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-xs font-bold text-[#4B5262] cursor-pointer"
              >
                Indispensables ({data.shopping.recurring.length})
              </button>
              <button
                type="button"
                onClick={copyShoppingList}
                className="px-3.5 py-2 rounded-xl bg-white border border-black/[0.08] hover:bg-[#FAFBFD] text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardCopy size={13} />
                {copied ? 'Copié ✓' : 'Copier la liste'}
              </button>
              {checkedCount > 0 && (
                <button
                  type="button"
                  onClick={storeCheckedInFridge}
                  className="px-4 py-2 rounded-xl bg-[#22B573] hover:bg-[#199D61] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm tactile-btn cursor-pointer"
                >
                  <PackageCheck size={14} />
                  Ranger {checkedCount} dans le frigo
                </button>
              )}
            </div>
          </div>

          {/* Quick manual add */}
          <div className="flex gap-2">
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addManualItem();
              }}
              placeholder="Ajouter un article libre (ex. Essuie-tout, café en grains…)"
              className="flex-1 px-4 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-sm outline-none focus:border-[#348CE8]"
            />
            <button
              type="button"
              onClick={addManualItem}
              className="px-4 py-2.5 rounded-2xl bg-[#14171F] hover:bg-[#2A2F3D] text-white text-xs font-bold cursor-pointer"
            >
              + Ajouter
            </button>
          </div>

          {/* Auto + Manual items */}
          {shoppingList.length === 0 && data.shopping.manualItems.length === 0 ? (
            <div className="tactile-card p-10 text-center space-y-2">
              <Check size={30} className="mx-auto text-[#22B573]" />
              <div className="font-display text-lg font-bold text-[#14171F]">Tu as tout ce qu’il faut !</div>
              <p className="text-xs text-[#7D8594]">
                Ton frigo couvre déjà tous les repas planifiés sur les {data.settings.shoppingHorizonDays} prochains jours.
              </p>
            </div>
          ) : (
            <div className="tactile-card overflow-hidden divide-y divide-black/[0.05]">
              {shoppingList.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleAutoCheck(item.key)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFBFD] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 ${
                        item.checked
                          ? 'bg-[#22B573] border-[#22B573] text-white'
                          : 'border-black/[0.2] bg-white'
                      }`}
                    >
                      {item.checked && <Check size={13} strokeWidth={3} />}
                    </span>
                    <FoodChipVisual category={item.category} foodId={item.food.id} size={38} />
                    <div className="min-w-0">
                      <div
                        className={`text-[14px] font-bold truncate ${
                          item.checked ? 'line-through text-[#98A0AE]' : 'text-[#14171F]'
                        }`}
                      >
                        {item.food.name}
                      </div>
                      <div className="text-[11px] text-[#8F96A4]">
                        {item.category} ·{' '}
                        {item.source === 'plan'
                          ? 'Pour le planning'
                          : item.source === 'recurring'
                            ? 'Indispensable'
                            : 'Planning + Indispensable'}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#F3F5F9] text-[#14171F] tabular shrink-0">
                    {item.displayQty}
                  </span>
                </button>
              ))}

              {data.shopping.manualItems.map((m) => (
                <div
                  key={m.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFBFD]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      mutate(['shopping'], (prev) => ({
                        ...prev,
                        shopping: {
                          ...prev.shopping,
                          manualItems: prev.shopping.manualItems.map((x) =>
                            x.id === m.id ? { ...x, checked: !x.checked } : x,
                          ),
                        },
                      }))
                    }
                    className="flex items-center gap-3.5 text-left flex-1 cursor-pointer"
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        m.checked ? 'bg-[#22B573] border-[#22B573] text-white' : 'border-black/[0.2] bg-white'
                      }`}
                    >
                      {m.checked && <Check size={13} strokeWidth={3} />}
                    </span>
                    <span className={`text-[14px] font-semibold ${m.checked ? 'line-through text-[#98A0AE]' : 'text-[#14171F]'}`}>
                      {m.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate(['shopping'], (prev) => ({
                        ...prev,
                        shopping: {
                          ...prev.shopping,
                          manualItems: prev.shopping.manualItems.filter((x) => x.id !== m.id),
                        },
                      }))
                    }
                    className="text-[#98A0AE] hover:text-[#D9304F] cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Drawer: Add single purchase */}
      <SlideOver
        open={addPurchaseOpen}
        onClose={() => setAddPurchaseOpen(false)}
        title="Ajouter au frigo / placard"
        subtitle="Sélectionne un aliment et la quantité achetée"
      >
        <FoodSearch
          autoFocus
          ctaLabel="Ajouter au stock"
          placeholder="Ex. Skyr, pâtes, courgettes, lait…"
          onSelect={(line, food) => {
            mutate(
              ['stock'],
              (prev) => ({
                ...prev,
                stock: {
                  ...prev.stock,
                  purchases: [
                    ...prev.stock.purchases,
                    {
                      id: makeId('buy'),
                      foodId: line.foodId,
                      amount: line.amount,
                      unit: line.unit,
                      receivedAt: today,
                      zone: food.storage,
                    },
                  ],
                },
              }),
              `${food.name} ajouté au stock`,
            );
            setAddPurchaseOpen(false);
          }}
        />
      </SlideOver>

      {/* Drawer: Order Import (pasted text) */}
      <OrderImportDrawer open={importOpen} onClose={() => setImportOpen(false)} foods={foods} />

      {/* Drawer: Basiques du placard */}
      <SlideOver
        open={staplesOpen}
        onClose={() => setStaplesOpen(false)}
        title="Basiques du placard"
        subtitle="Présumés toujours disponibles : ne bloquent jamais une recette et restent hors liste de courses"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {data.settings.stapleFoodIds.map((id) => {
              const f = foodMap.get(id);
              return (
                <span
                  key={id}
                  className="px-3 py-1.5 rounded-full bg-white border border-black/[0.08] text-xs font-bold text-[#14171F] flex items-center gap-2"
                >
                  {f?.name ?? id}
                  <button
                    type="button"
                    onClick={() =>
                      mutate(['settings'], (prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          stapleFoodIds: prev.settings.stapleFoodIds.filter((x) => x !== id),
                        },
                      }))
                    }
                    className="text-[#98A0AE] hover:text-[#D9304F] cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>

          <FoodSearch
            ctaLabel="Marquer basique"
            placeholder="Ajouter un basique permanent (ex. vinaigre, poivre, ail…)"
            onSelect={(line) => {
              if (data.settings.stapleFoodIds.includes(line.foodId)) return;
              mutate(
                ['settings'],
                (prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    stapleFoodIds: [...prev.settings.stapleFoodIds, line.foodId],
                  },
                }),
                'Basique ajouté',
              );
            }}
          />
        </div>
      </SlideOver>

      {/* Drawer: Recurring essentials */}
      <SlideOver
        open={recurringOpen}
        onClose={() => setRecurringOpen(false)}
        title="Mes indispensables récurrents"
        subtitle="Ajoutés automatiquement à ta liste de courses dès que ton stock passe en dessous"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05]">
            {data.shopping.recurring.length === 0 ? (
              <div className="p-4 text-xs text-[#7D8594]">Aucun indispensable configuré.</div>
            ) : (
              data.shopping.recurring.map((rec) => {
                const food = foodMap.get(rec.foodId);
                return (
                  <div key={rec.id} className="px-4 py-2.5 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-[#14171F]">{food?.name ?? rec.foodId}</div>
                      <div className="text-[11px] text-[#7D8594] tabular">
                        Objectif stock : {formatQuantity(food, rec.amount, rec.unit)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        mutate(['shopping'], (prev) => ({
                          ...prev,
                          shopping: {
                            ...prev.shopping,
                            recurring: prev.shopping.recurring.filter((x) => x.id !== rec.id),
                          },
                        }))
                      }
                      className="text-[#98A0AE] hover:text-[#D9304F] cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <FoodSearch
            ctaLabel="Ajouter indispensable"
            placeholder="Ex. Skyr, bananes, œufs, lait…"
            onSelect={(line) =>
              mutate(
                ['shopping'],
                (prev) => ({
                  ...prev,
                  shopping: {
                    ...prev.shopping,
                    recurring: [
                      ...prev.shopping.recurring,
                      { id: makeId('rec'), foodId: line.foodId, amount: line.amount, unit: line.unit },
                    ],
                  },
                }),
                'Indispensable ajouté',
              )
            }
          />
        </div>
      </SlideOver>
    </div>
  );
}

function OrderImportDrawer({
  open,
  onClose,
  foods,
}: {
  open: boolean;
  onClose: () => void;
  foods: ReturnType<typeof useSitos>['foods'];
}) {
  const { today, foodMap, mutate } = useSitos();
  const [raw, setRaw] = useState('');
  const [parsed, setParsed] = useState<ParsedOrderLine[] | null>(null);

  const handleAnalyze = () => {
    setParsed(parseOrderText(raw, foods));
  };

  const handleCommit = () => {
    if (!parsed) return;
    const valid = parsed.filter((p) => p.foodId && p.amount > 0);
    if (valid.length === 0) return;

    mutate(
      ['stock'],
      (prev) => ({
        ...prev,
        stock: {
          ...prev.stock,
          purchases: [
            ...prev.stock.purchases,
            ...valid.map((line) => ({
              id: makeId('buy'),
              foodId: line.foodId!,
              amount: line.amount,
              unit: line.unit,
              receivedAt: today,
              zone: foodMap.get(line.foodId!)?.storage,
            })),
          ],
        },
      }),
      `${valid.length} produit${valid.length > 1 ? 's' : ''} importé${valid.length > 1 ? 's' : ''} au frigo`,
    );
    setRaw('');
    setParsed(null);
    onClose();
  };

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title="Importer une commande"
      subtitle="Colle ton reçu Drive ou ta liste de courses (un produit par ligne)"
      width="max-w-[560px]"
      footer={
        parsed ? (
          <>
            <button
              type="button"
              onClick={() => setParsed(null)}
              className="px-4 py-2 rounded-xl bg-[#F2F4F8] text-xs font-bold text-[#5A6170] cursor-pointer"
            >
              Modifier le texte
            </button>
            <button
              type="button"
              onClick={handleCommit}
              className="px-5 py-2.5 rounded-xl bg-[#22B573] hover:bg-[#199D61] text-white text-xs font-bold tactile-btn cursor-pointer"
            >
              Ajouter {parsed.filter((p) => p.foodId).length} produits au stock
            </button>
          </>
        ) : (
          <>
            <span className="text-xs text-[#8F96A4]">Reconnait kg, g, ml, L, pots, pièces…</span>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!raw.trim()}
              className="px-5 py-2.5 rounded-xl bg-[#FF5C28] hover:bg-[#EA4B19] disabled:opacity-40 text-white text-xs font-bold tactile-btn cursor-pointer"
            >
              Analyser la commande
            </button>
          </>
        )
      }
    >
      {!parsed ? (
        <div className="space-y-3">
          <textarea
            rows={10}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder={'1,5 kg de riz\n4 courgettes\n8 pots de skyr\n500 g pâtes\n1 L lait demi-écrémé\n200 g feta'}
            className="w-full p-4 rounded-2xl bg-white border border-black/[0.08] text-sm leading-relaxed outline-none focus:border-[#FF5C28]"
          />
          <button
            type="button"
            onClick={() =>
              setRaw('1 kg de riz\n4 courgettes\n8 pots de skyr\n500 g pâtes\n12 œufs\n250 g tomates cerises')
            }
            className="text-xs font-bold text-[#348CE8] hover:underline cursor-pointer"
          >
            Remplir un exemple pour tester →
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {parsed.map((line) => {
            const food = line.foodId ? foodMap.get(line.foodId) : undefined;
            return (
              <div
                key={line.id}
                className="p-3 rounded-2xl bg-white border border-black/[0.07] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-[#8F96A4] truncate">« {line.raw} »</div>
                  <div className={`text-sm font-bold truncate ${food ? 'text-[#14171F]' : 'text-[#E5484D]'}`}>
                    {food ? food.name : 'Non reconnu — sera ignoré'}
                  </div>
                </div>
                {food && (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-[#E7F9F0] text-[#0E7A48] tabular">
                      {formatQuantity(food, line.amount, line.unit)} ({Math.round(toGrams(food, line.amount, line.unit))} g)
                    </span>
                    <button
                      type="button"
                      onClick={() => setParsed((p) => (p ? p.filter((x) => x.id !== line.id) : null))}
                      className="text-[#98A0AE] hover:text-[#D9304F] cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </SlideOver>
  );
}
