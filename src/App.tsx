import { useEffect, useState } from 'react';
import { AlertCircle, RotateCcw, X } from 'lucide-react';
import { StoreProvider, useSitos } from './data/store';
import { CommandPalette } from './components/CommandPalette';
import { Sidebar } from './components/Sidebar';
import { BalanceView } from './views/BalanceView';
import { FridgeShoppingView } from './views/FridgeShoppingView';
import { PlanningView } from './views/PlanningView';
import { RecipesView } from './views/RecipesView';
import { SettingsView } from './views/SettingsView';

function AppShell() {
  const { tab, setTab, loading, error, saveError, toast, dismissToast, undo, canUndo } = useSitos();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickAddSide, setQuickAddSide] = useState(false);
  const [externalRecipeId, setExternalRecipeId] = useState<string | null>(null);

  // Global ⌘K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F6F7FA]">
        <div className="text-sm font-semibold text-[#7D8594]">Chargement de Sitos…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F6F7FA] p-6">
        <div className="tactile-card p-8 max-w-md space-y-3 text-center">
          <AlertCircle size={28} className="mx-auto text-[#F25444]" />
          <h1 className="font-display text-xl font-bold text-[#14171F]">Impossible d’ouvrir Sitos</h1>
          <p className="text-sm text-[#646B7A]">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[#F6F7FA] text-[#14171F]">
      <Sidebar onOpenSearch={() => setPaletteOpen(true)} />

      <main className="flex-1 h-full overflow-y-auto px-7 sm:px-9 py-7 min-w-0">
        <div className="max-w-[1160px] mx-auto space-y-5">
          {saveError && (
            <div className="px-4 py-2.5 rounded-2xl bg-[#FDECEF] border border-[#F25444]/30 text-xs font-semibold text-[#C82E4D]">
              Erreur d’enregistrement : {saveError}
            </div>
          )}

          {tab === 'planning' && (
            <PlanningView
              externalAddSideTrigger={quickAddSide}
              onClearExternalAddSide={() => setQuickAddSide(false)}
            />
          )}
          {tab === 'recipes' && (
            <RecipesView
              externalRecipeId={externalRecipeId}
              onClearExternalRecipe={() => setExternalRecipeId(null)}
            />
          )}
          {tab === 'fridge' && <FridgeShoppingView />}
          {tab === 'balance' && <BalanceView />}
          {tab === 'settings' && <SettingsView />}
        </div>
      </main>

      {/* Global Command Palette ⌘K */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onQuickAddSide={() => {
          setTab('planning');
          setQuickAddSide(true);
        }}
        onOpenRecipe={(id) => {
          setExternalRecipeId(id);
          setTab('recipes');
        }}
      />

      {/* Global Undo Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-6 z-40 px-4 py-2.5 rounded-2xl bg-[#14171F] text-white shadow-[0_14px_34px_-8px_rgba(15,23,42,0.45)] flex items-center gap-3 text-xs font-semibold animate-pop-up"
        >
          <span>{toast.message}</span>
          {toast.canUndo && canUndo && (
            <button
              type="button"
              onClick={undo}
              className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={12} />
              Annuler <kbd className="opacity-70 ml-0.5">⌘Z</kbd>
            </button>
          )}
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Fermer"
            className="text-white/60 hover:text-white cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <StoreProvider>
      <AppShell />
    </StoreProvider>
  );
}
