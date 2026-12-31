import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  CalendarDays,
  Plus,
  Refrigerator,
  Search,
  Settings,
  ShoppingCart,
  X,
} from 'lucide-react';
import { useSitos } from '../state/store';
import { normalizeText } from '../domain/text';

export function CommandPalette({
  open,
  onClose,
  onQuickAddSide,
  onOpenRecipe,
}: {
  open: boolean;
  onClose: () => void;
  onQuickAddSide: () => void;
  onOpenRecipe: (recipeId: string) => void;
}) {
  const { data, setTab } = useSitos();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const actions = useMemo(
    () => [
      { id: 'nav-planning', label: 'Aller au Planning', hint: 'Vue semaine', icon: CalendarDays, run: () => setTab('planning') },
      { id: 'nav-recipes', label: 'Ouvrir mon carnet de Recettes', hint: `${data.recipes.length} recettes`, icon: BookOpen, run: () => setTab('recipes') },
      { id: 'nav-fridge', label: 'Ouvrir Mon Frigo & Courses', hint: 'Stock & liste', icon: Refrigerator, run: () => setTab('fridge') },
      { id: 'nav-balance', label: 'Voir le Bilan nutrition & Poids', hint: 'Repères du jour', icon: Activity, run: () => setTab('balance') },
      { id: 'act-side', label: 'Ajouter un à-côté aujourd’hui', hint: 'Yaourt, fruit, snack…', icon: Plus, run: onQuickAddSide },
      { id: 'nav-shop', label: 'Voir ma liste de courses', hint: 'Auto-générée', icon: ShoppingCart, run: () => setTab('fridge') },
      { id: 'nav-settings', label: 'Ouvrir les Paramètres', hint: '⌘,', icon: Settings, run: () => setTab('settings') },
    ],
    [data.recipes.length, onQuickAddSide, setTab],
  );

  const filteredActions = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return actions;
    return actions.filter((a) => normalizeText(`${a.label} ${a.hint}`).includes(q));
  }, [actions, query]);

  const matchingRecipes = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return data.recipes.slice(0, 4);
    return data.recipes.filter((r) => normalizeText(r.name).includes(q)).slice(0, 6);
  }, [data.recipes, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[max(1rem,env(safe-area-inset-top))] sm:pt-[13vh] px-3 sm:px-4 bg-[#14171F]/28 backdrop-blur-[3px] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[540px] rounded-2xl bg-white/95 backdrop-blur-xl border border-black/[0.09] shadow-[0_24px_64px_-12px_rgba(15,23,42,0.28)] overflow-hidden animate-pop-up">
        <div className="px-4 py-3 border-b border-black/[0.06] flex items-center gap-3">
          <Search size={17} className="text-[#8F96A4] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Aller vers un écran, chercher une recette…"
            className="flex-1 min-w-0 bg-transparent text-[15px] sm:text-[14.5px] text-[#14171F] placeholder:text-[#98A0AE] outline-none"
          />
          <kbd className="hidden sm:inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-black/[0.05] text-[#646B7A]">
            Échap
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="sm:hidden w-9 h-9 rounded-full bg-black/[0.05] active:bg-black/[0.1] text-[#5A6170] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[65dvh] sm:max-h-[380px] overflow-y-auto p-2 space-y-3">
          {filteredActions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#98A0AE]">
                Actions rapides
              </div>
              {filteredActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      act.run();
                      onClose();
                    }}
                    className="w-full px-3 py-3 sm:py-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-[#F3F5F9] active:bg-[#EBEEF4] text-left transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0 text-[13.5px] font-semibold text-[#14171F]">
                      <Icon size={16} className="text-[#646B7A] shrink-0" />
                      <span className="truncate">{act.label}</span>
                    </span>
                    <span
                      className={`text-xs text-[#8F96A4] shrink-0 ${
                        act.hint.includes('⌘') ? 'hidden sm:inline' : 'hidden sm:inline'
                      }`}
                    >
                      {act.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {matchingRecipes.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#98A0AE]">
                Recettes
              </div>
              {matchingRecipes.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onOpenRecipe(r.id);
                    onClose();
                  }}
                  className="w-full px-3 py-3 sm:py-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-[#F3F5F9] active:bg-[#EBEEF4] text-left transition-colors cursor-pointer"
                >
                  <span className="text-[13.5px] font-semibold text-[#14171F] truncate">{r.name}</span>
                  <span className="text-xs text-[#8F96A4] shrink-0">{r.portions} p.</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
