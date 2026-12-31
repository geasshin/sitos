import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChefHat,
  ClipboardCopy,
  FileText,
  ImagePlus,
  Loader2,
  Minus,
  PackageCheck,
  Plus,
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useSitos } from '../state/store';
import { isNative } from '../state/storage';
import { getAiConfig, parseReceiptWithAi } from '../state/bridge';
import { compressImageFileToDataUrl } from '../domain/imageUtils';
import { matchReceiptItemsToOrderLines } from '../domain/recipeImport';
import {
  checkedItemsToPurchases,
  formatShoppingListAsText,
  parseOrderText,
  type ParsedOrderLine,
} from '../domain/shopping';
import { adjustmentDeltaForTarget } from '../domain/stock';
import { makeId, normalizeText } from '../domain/text';
import type { StorageZone, Unit } from '../domain/types';
import { availableUnits, formatGramsSmart, formatQuantity, toGrams } from '../domain/units';
import { FoodChipVisual } from '../components/DishVisual';
import { FoodSearch } from '../components/FoodSearch';
import { Modal } from '../components/Modal';
import { IconPantry } from '../components/NavIcons';
import { Select } from '../components/Select';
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
    <div className="space-y-4 sm:space-y-6 pb-6 sm:pb-8">
      {/* Header */}
      <header className="space-y-3 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-tight text-[#14171F] truncate">
              Frigo &amp; Courses
            </h1>
            <p className="hidden sm:block text-xs font-medium text-[#7D8594]">
              Stock recalculé en temps réel · liste synchronisée avec ton planning
            </p>
          </div>
          {subTab === 'stock' && (
            <button
              type="button"
              onClick={() => setAddPurchaseOpen(true)}
              className="sm:hidden btn-primary h-10 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 tactile-btn cursor-pointer"
            >
              <Plus size={15} strokeWidth={2.5} />
              Achat
            </button>
          )}
        </div>

        {/* Sub-tab pill switcher */}
        <div className="mac-well w-full sm:w-auto grid grid-cols-2 sm:flex items-center p-1 rounded-2xl gap-1">
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              subTab === 'stock' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D] hover:text-[#12151D]'
            }`}
          >
            Mon frigo ({stock.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('shopping')}
            className={`px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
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
        <div className="space-y-3.5 sm:space-y-5">
          {/* Action bar */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap pb-0.5">
              {ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setZone(z.id)}
                  className={`h-9 sm:h-auto px-3.5 sm:px-3 sm:py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    zone === z.id
                      ? 'bg-[#14171F] text-white shadow-sm'
                      : 'bg-white border border-black/[0.07] text-[#5A6170] hover:text-[#14171F]'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setStaplesOpen(true)}
                className="btn-secondary h-10 sm:h-auto justify-center px-3 sm:py-1.5 rounded-xl text-xs font-bold text-[#4C5364] flex items-center gap-1.5 tactile-btn cursor-pointer whitespace-nowrap"
              >
                <IconPantry size={16} />
                <span>Basiques ({data.settings.stapleFoodIds.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="btn-secondary h-10 sm:h-auto justify-center px-3 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold text-[#12151D] flex items-center gap-1.5 tactile-btn cursor-pointer whitespace-nowrap"
              >
                <ScanLine size={13} className="text-[#2F86EB] shrink-0" />
                <span>Importer</span>
                <span className="hidden sm:inline">ticket / commande</span>
              </button>
              <button
                type="button"
                onClick={() => setAddPurchaseOpen(true)}
                className="hidden sm:flex btn-primary justify-center px-4 py-2 rounded-xl text-xs font-bold items-center gap-1.5 tactile-btn cursor-pointer"
              >
                <Plus size={14} strokeWidth={2.5} />
                Ajouter un achat
              </button>
            </div>
          </div>

          {/* Urgent Rescue Banner: compact horizontal swipe rail on mobile, 4-col grid on desktop */}
          {rescue.length > 0 && (
            <section className="space-y-2 sm:tactile-card sm:p-5 sm:bg-gradient-to-r sm:from-[#FFF5F2] sm:to-white sm:border-[#FF5C28]/20 sm:space-y-3">
              <div className="flex items-center justify-between gap-2 px-0.5 sm:px-0">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F24E42] ring-4 ring-[#F24E42]/15 shrink-0" />
                  <h2 className="font-display text-[15px] sm:text-base font-bold text-[#12151D]">
                    À utiliser vite ({rescue.length})
                  </h2>
                </div>
                <span className="hidden sm:inline text-xs text-[#7D8594]">
                  Clique sur un produit pour trouver une recette
                </span>
              </div>
              <div className="flex sm:grid overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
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
                      className="w-[228px] sm:w-auto shrink-0 snap-start p-3 sm:p-3.5 rounded-2xl bg-white border border-black/[0.06] hover:border-[#FF5A26]/35 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.07)] flex items-center gap-3 text-left transition-all cursor-pointer group"
                    >
                      <FoodChipVisual category={item.food.category} foodId={item.food.id} size={42} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[13px] font-bold text-[#12151D] truncate">{item.food.name}</div>
                        <div className="flex items-center justify-between text-[11px] tabular">
                          <span className="text-[#767F90] truncate">{formatGramsSmart(item.food, item.grams)}</span>
                          <span
                            className={`font-bold shrink-0 ml-1 ${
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
                      <ChefHat size={14} className="hidden sm:block text-[#B2B8C4] group-hover:text-[#FF5A26] shrink-0" />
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
                    className="px-3.5 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:bg-[#FAFBFD] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FoodChipVisual category={item.food.category} foodId={item.food.id} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-bold text-[#14171F] truncate">
                            {item.food.name}
                          </span>
                          <span className="hidden sm:inline text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#F3F5F9] text-[#7D8594] capitalize shrink-0">
                            {item.zone}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#7D8594] mt-0.5 tabular">
                          <span className="sm:hidden capitalize font-medium text-[#8E96A6]">{item.zone} ·</span>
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
                              · {formatGramsSmart(item.food, item.reservedGrams)} réservé
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Inline quick quantity adjusters */}
                    <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pl-[52px] sm:pl-0 shrink-0">
                      <div className="flex items-center gap-1 bg-[#F3F5F9] p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setExactStockGrams(item.food.id, item.grams, Math.max(0, item.grams - step))}
                          className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg bg-white hover:bg-[#ECEEF4] flex items-center justify-center text-[#5A6170] shadow-xs cursor-pointer"
                          aria-label="Diminuer"
                        >
                          <Minus size={14} />
                        </button>
                        <span className="px-2.5 text-xs font-bold text-[#14171F] tabular min-w-[68px] text-center whitespace-nowrap">
                          {formatGramsSmart(item.food, item.grams)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExactStockGrams(item.food.id, item.grams, item.grams + step)}
                          className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg bg-white hover:bg-[#ECEEF4] flex items-center justify-center text-[#5A6170] shadow-xs cursor-pointer"
                          aria-label="Augmenter"
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRecipeIngredientFilter(item.food.id);
                            setTab('recipes');
                          }}
                          aria-label="Voir les recettes avec cet aliment"
                          title="Voir les recettes avec cet aliment"
                          className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl bg-[#F3F5F9] hover:bg-[#FFF0EA] text-[#646B7A] hover:text-[#FF5C28] flex items-center justify-center cursor-pointer"
                        >
                          <ChefHat size={15} />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExactStockGrams(item.food.id, item.grams, 0, `${item.food.name} retiré du stock`)
                          }
                          aria-label="Marquer terminé"
                          title="Marquer terminé (0 g)"
                          className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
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
        <div className="space-y-4 sm:space-y-5">
          {/* Horizon + Actions */}
          <div className="tactile-card-sm p-3.5 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-2.5">
              <span className="text-xs font-bold text-[#5A6170] shrink-0">Horizon</span>
              <div className="mac-well flex items-center p-1 rounded-xl gap-1">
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
                    className={`px-3.5 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-bold transition-all cursor-pointer tabular ${
                      data.settings.shoppingHorizonDays === h
                        ? 'bg-white text-[#14171F] shadow-sm'
                        : 'text-[#646B7A] hover:text-[#14171F]'
                    }`}
                  >
                    {h} j
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setRecurringOpen(true)}
                className="h-10 sm:h-auto justify-center px-2.5 sm:px-3 sm:py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-[11.5px] sm:text-xs font-bold text-[#4B5262] cursor-pointer flex items-center whitespace-nowrap"
              >
                <span className="sm:hidden">Indisp. ({data.shopping.recurring.length})</span>
                <span className="hidden sm:inline">Indispensables ({data.shopping.recurring.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="h-10 sm:h-auto justify-center px-2.5 sm:px-3 sm:py-2 rounded-xl bg-white border border-black/[0.08] hover:bg-[#FAFBFD] text-[11.5px] sm:text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ScanLine size={13} className="text-[#2F86EB] shrink-0" />
                <span>Importer</span>
              </button>
              <button
                type="button"
                onClick={copyShoppingList}
                className="h-10 sm:h-auto justify-center px-2.5 sm:px-3 sm:py-2 rounded-xl bg-white border border-black/[0.08] hover:bg-[#FAFBFD] text-[11.5px] sm:text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ClipboardCopy size={13} className="shrink-0" />
                <span>{copied ? 'Copié ✓' : 'Copier'}</span>
              </button>
              {checkedCount > 0 && (
                <button
                  type="button"
                  onClick={storeCheckedInFridge}
                  className="hidden sm:flex justify-center px-4 py-2 rounded-xl bg-[#22B573] hover:bg-[#199D61] text-white text-xs font-bold items-center gap-1.5 shadow-sm tactile-btn cursor-pointer"
                >
                  <PackageCheck size={14} />
                  Ranger {checkedCount} dans le frigo
                </button>
              )}
            </div>
          </div>

          {/* Mobile sticky floating CTA when shopping items are checked */}
          {checkedCount > 0 && (
            <div className="sm:hidden fixed bottom-[calc(4.9rem+env(safe-area-inset-bottom))] inset-x-4 z-25 animate-pop-up">
              <button
                type="button"
                onClick={storeCheckedInFridge}
                className="w-full py-3.5 px-4 rounded-2xl bg-[#1FB36D] active:bg-[#17995B] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_14px_30px_-8px_rgba(31,179,109,0.55)] tactile-btn cursor-pointer"
              >
                <PackageCheck size={17} />
                Ranger {checkedCount} produit{checkedCount > 1 ? 's' : ''} dans le frigo
              </button>
            </div>
          )}

          {/* Quick manual add */}
          <div className="flex gap-2">
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addManualItem();
              }}
              placeholder="Ajouter un article libre…"
              className="flex-1 min-w-0 px-3.5 sm:px-4 py-2.5 rounded-2xl bg-white border border-black/[0.08] text-sm outline-none focus:border-[#348CE8]"
            />
            <button
              type="button"
              onClick={addManualItem}
              className="px-4 py-2.5 rounded-2xl bg-[#14171F] hover:bg-[#2A2F3D] text-white text-xs font-bold shrink-0 cursor-pointer"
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
                  className="w-full px-3.5 sm:px-5 py-3.5 min-h-[58px] flex items-center justify-between gap-2.5 sm:gap-3 hover:bg-[#FAFBFD] active:bg-[#F3F5F9] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-6 h-6 sm:w-5 sm:h-5 rounded-lg sm:rounded-md border flex items-center justify-center transition-all shrink-0 ${
                        item.checked
                          ? 'bg-[#22B573] border-[#22B573] text-white'
                          : 'border-black/[0.22] bg-white'
                      }`}
                    >
                      {item.checked && <Check size={13} strokeWidth={3} />}
                    </span>
                    <FoodChipVisual category={item.category} foodId={item.food.id} size={36} />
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
                  className="px-3.5 sm:px-5 py-1.5 min-h-[54px] flex items-center justify-between gap-2 hover:bg-[#FAFBFD]"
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
                    className="flex items-center gap-3 py-2 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <span
                      className={`w-6 h-6 sm:w-5 sm:h-5 rounded-lg sm:rounded-md border flex items-center justify-center shrink-0 ${
                        m.checked ? 'bg-[#22B573] border-[#22B573] text-white' : 'border-black/[0.22] bg-white'
                      }`}
                    >
                      {m.checked && <Check size={13} strokeWidth={3} />}
                    </span>
                    <span className={`text-[14px] font-semibold truncate ${m.checked ? 'line-through text-[#98A0AE]' : 'text-[#14171F]'}`}>
                      {m.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Supprimer cet article"
                    onClick={() =>
                      mutate(['shopping'], (prev) => ({
                        ...prev,
                        shopping: {
                          ...prev.shopping,
                          manualItems: prev.shopping.manualItems.filter((x) => x.id !== m.id),
                        },
                      }))
                    }
                    className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 size={15} />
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

      {/* Modal: Order / Receipt OCR Import */}
      <OrderImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        foods={foods}
        onOpenSettings={() => {
          setImportOpen(false);
          setTab('settings');
        }}
      />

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

type ImportMode = 'receipt' | 'text';

function OrderImportModal({
  open,
  onClose,
  foods,
  onOpenSettings,
}: {
  open: boolean;
  onClose: () => void;
  foods: ReturnType<typeof useSitos>['foods'];
  onOpenSettings: () => void;
}) {
  const { today, foodMap, mutate } = useSitos();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const hasLocalBridge = isNative || import.meta.env.DEV;

  const [mode, setMode] = useState<ImportMode>(hasLocalBridge ? 'receipt' : 'text');
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [raw, setRaw] = useState('');
  const [parsed, setParsed] = useState<ParsedOrderLine[] | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);

  // Receipt OCR state
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    getAiConfig()
      .then((cfg) => setAiConfigured(cfg.configured))
      .catch(() => setAiConfigured(false));
  }, [open]);

  const loadImageFile = async (file: File) => {
    setOcrError(null);
    try {
      const res = await compressImageFileToDataUrl(file, {
        maxDimension: 1600,
        quality: 0.88,
        forceJpeg: true,
      });
      setImagePreview(res.dataUrl);
      setImageBase64(res.base64);
      setImageMime(res.mimeType);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Impossible de lire cette image.');
    }
  };

  // Permet de coller une capture d'écran directement via ⌘V
  useEffect(() => {
    if (!open || mode !== 'receipt' || parsed) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void loadImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, mode, parsed]);

  const handleAnalyzeText = () => {
    setParsed(parseOrderText(raw, foods));
  };

  const handleAnalyzeReceipt = async () => {
    if (!imageBase64) return;
    setOcrLoading(true);
    setOcrError(null);
    try {
      const items = await parseReceiptWithAi({ imageBase64, imageMime });
      const lines = matchReceiptItemsToOrderLines(items, foods);
      if (lines.length === 0) {
        setOcrError("Aucun produit alimentaire détecté sur l'image.");
      } else {
        setParsed(lines);
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : "Échec de l'analyse OCR Gemini.");
    } finally {
      setOcrLoading(false);
    }
  };

  const updateLine = (id: string, patch: Partial<ParsedOrderLine>) => {
    setParsed((prev) => (prev ? prev.map((l) => (l.id === id ? { ...l, ...patch } : l)) : null));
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
    setImagePreview(null);
    setImageBase64(null);
    setReplacingId(null);
    onClose();
  };

  const validCount = parsed ? parsed.filter((p) => p.foodId && p.amount > 0).length : 0;

  return (
    <Modal
      open={open}
      onClose={() => {
        setReplacingId(null);
        onClose();
      }}
      title="Importer un ticket ou une commande"
      subtitle="Analyse une photo de ticket de caisse / capture Drive (Gemini) ou colle ton texte"
      width="max-w-[700px]"
      footer={
        parsed ? (
          <div className="w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setParsed(null);
                setReplacingId(null);
              }}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold text-[#586070] cursor-pointer"
            >
              Retour
            </button>
            <button
              type="button"
              disabled={validCount === 0}
              onClick={handleCommit}
              className="px-5 py-2.5 rounded-xl bg-[#1FB36D] hover:bg-[#17995B] disabled:opacity-40 text-white text-xs font-bold tactile-btn cursor-pointer"
            >
              Ajouter {validCount} produit{validCount > 1 ? 's' : ''}
            </button>
          </div>
        ) : mode === 'receipt' ? (
          <div className="w-full flex items-center justify-between gap-2">
            <span className="hidden sm:inline text-xs text-[#8F96A4]">Astuce : ⌘V colle une capture d’écran</span>
            <button
              type="button"
              onClick={() => void handleAnalyzeReceipt()}
              disabled={!hasLocalBridge || !imageBase64 || ocrLoading || aiConfigured === false}
              className="w-full sm:w-auto justify-center btn-primary px-5 py-2.5 rounded-xl disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
            >
              {ocrLoading ? <Loader2 size={13} className="animate-spin" /> : <ScanLine size={13} />}
              {ocrLoading ? 'Analyse en cours…' : 'Analyser le ticket'}
            </button>
          </div>
        ) : (
          <div className="w-full flex items-center justify-between gap-2">
            <span className="hidden sm:inline text-xs text-[#8F96A4]">Reconnaît kg, g, ml, L, pots, pièces…</span>
            <button
              type="button"
              onClick={handleAnalyzeText}
              disabled={!raw.trim()}
              className="w-full sm:w-auto justify-center btn-primary px-5 py-2.5 rounded-xl disabled:opacity-40 text-xs font-bold tactile-btn cursor-pointer"
            >
              Analyser la commande
            </button>
          </div>
        )
      }
    >
      {!parsed ? (
        <div className="space-y-4">
          <div className="mac-well p-1 rounded-2xl grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setMode('receipt')}
              className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'receipt' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#5E6676]'
              }`}
            >
              <ScanLine size={14} />
              Ticket / Capture (IA)
            </button>
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'text' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#5E6676]'
              }`}
            >
              <FileText size={14} />
              Texte collé (Drive)
            </button>
          </div>

          {mode === 'receipt' ? (
            <div className="space-y-3">
              {!hasLocalBridge ? (
                <div className="p-4 rounded-2xl bg-[#F5F7FA] border border-black/[0.06] text-xs text-[#5E6676] leading-relaxed">
                  La lecture automatique des tickets par IA (Gemini) fonctionne depuis l’application macOS
                  (où ta clé API reste stockée localement). Sur mobile, utilise l’onglet{' '}
                  <strong>Texte collé (Drive)</strong> juste à côté.
                </div>
              ) : aiConfigured === false ? (
                <div className="p-3.5 rounded-2xl bg-[#FFF9E8] border border-[#F59E0B]/35 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                  <span className="font-semibold text-[#7C4D00]">
                    Configure ta clé API Gemini dans Paramètres pour activer la lecture de tickets.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="px-3.5 py-2 rounded-xl bg-[#12151D] text-white text-xs font-bold cursor-pointer"
                  >
                    Ouvrir les paramètres →
                  </button>
                </div>
              ) : null}

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file && file.type.startsWith('image/')) void loadImageFile(file);
                }}
                onClick={() => fileRef.current?.click()}
                className="p-6 rounded-2xl bg-white border-2 border-dashed border-black/[0.12] hover:border-[#2F86EB]/60 flex flex-col items-center justify-center gap-2.5 text-center transition-all cursor-pointer"
              >
                {imagePreview ? (
                  <img
                    src={imagePreview}
                    alt="Aperçu du ticket"
                    className="max-h-[260px] rounded-xl shadow-sm object-contain"
                  />
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-2xl bg-[#EDF5FF] text-[#2F86EB] flex items-center justify-center">
                      <ImagePlus size={22} />
                    </div>
                    <div className="text-sm font-bold text-[#12151D]">
                      Choisir une photo de ticket ou capture
                    </div>
                    <div className="hidden sm:block text-xs text-[#767F90]">
                      Tu peux aussi faire <strong>⌘V</strong> pour coller directement une capture d’écran.
                    </div>
                  </>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void loadImageFile(file);
                    e.target.value = '';
                  }}
                />
              </div>

              {imagePreview && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreview(null);
                      setImageBase64(null);
                    }}
                    className="text-xs font-semibold text-[#C8294A] hover:underline cursor-pointer"
                  >
                    Retirer l’image
                  </button>
                </div>
              )}

              {ocrError && (
                <div className="p-3 rounded-2xl bg-[#FEF2F2] border border-[#F24E42]/25 text-xs font-semibold text-[#C8294A] flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{ocrError}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={9}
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
                className="text-xs font-bold text-[#2F86EB] hover:underline cursor-pointer"
              >
                Remplir un exemple pour tester →
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="text-xs font-bold text-[#5E6676]">
            Vérifie les {parsed.length} lignes détectées ({validCount} associées au catalogue)
          </div>
          {parsed.map((line) => {
            const food = line.foodId ? foodMap.get(line.foodId) : undefined;
            const units = food ? availableUnits(food) : (['g', 'ml', 'piece'] as Unit[]);
            const isReplacing = replacingId === line.id;
            return (
              <div
                key={line.id}
                className="p-3 rounded-2xl bg-white border border-black/[0.07] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[#8F96A4] truncate">« {line.raw} »</div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-bold truncate ${
                          food ? 'text-[#12151D]' : 'text-[#C8294A]'
                        }`}
                      >
                        {food ? food.name : `Non reconnu : ${line.foodName}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReplacingId(isReplacing ? null : line.id)}
                        className="text-[11px] font-bold text-[#2F86EB] hover:underline shrink-0 cursor-pointer"
                      >
                        {isReplacing ? 'Fermer' : food ? 'Changer' : 'Associer'}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {food && (
                      <>
                        <input
                          type="number"
                          min="0"
                          step={line.unit === 'piece' ? 0.5 : 10}
                          value={line.amount}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v) && v >= 0) updateLine(line.id, { amount: v });
                          }}
                          className="w-16 px-2 py-1 rounded-lg bg-[#F6F7FA] border border-black/[0.08] text-xs font-bold text-center tabular outline-none focus:border-[#FF5A26]"
                        />
                        {units.length > 1 ? (
                          <Select<Unit>
                            size="sm"
                            ariaLabel="Unité"
                            value={line.unit}
                            onChange={(u) => updateLine(line.id, { unit: u })}
                            options={units.map((u) => ({
                              value: u,
                              label: u === 'piece' ? 'pce' : u,
                            }))}
                            className="w-[62px]"
                          />
                        ) : (
                          <span className="text-[11px] font-semibold text-[#767F90] w-8 text-center">
                            {line.unit === 'piece' ? 'pce' : line.unit}
                          </span>
                        )}
                        <span className="text-[10.5px] font-semibold text-[#0E7A48] bg-[#E7F9F0] px-2 py-1 rounded-lg tabular hidden sm:inline">
                          {Math.round(toGrams(food, line.amount, line.unit))} g
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setParsed((p) => (p ? p.filter((x) => x.id !== line.id) : null))}
                      className="w-7 h-7 rounded-lg hover:bg-[#FDECEF] text-[#98A0AE] hover:text-[#D9304F] flex items-center justify-center cursor-pointer"
                      aria-label="Retirer la ligne"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {isReplacing && (
                  <div className="pt-2 border-t border-black/[0.06]">
                    <FoodSearch
                      autoFocus
                      ctaLabel="Choisir"
                      placeholder="Chercher ou créer cet aliment…"
                      onSelect={(pickedLine, pickedFood) => {
                        updateLine(line.id, {
                          foodId: pickedFood.id,
                          foodName: pickedFood.name,
                          amount: line.amount > 0 ? line.amount : pickedLine.amount,
                          unit: pickedLine.unit,
                          confidence: 'high',
                        });
                        setReplacingId(null);
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
