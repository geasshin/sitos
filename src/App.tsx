import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, RotateCcw, X } from 'lucide-react';
import { isNative } from './state/storage';
import { StoreProvider, useSitos, type NavTab } from './state/store';
import { useAppUpdater } from './state/updater';
import { AuthScreen } from './components/AuthScreen';
import { CommandPalette } from './components/CommandPalette';
import { MobileBottomNav, MobileTopBar } from './components/MobileNav';
import { Sidebar } from './components/Sidebar';
import { BalanceView } from './views/BalanceView';
import { FridgeShoppingView } from './views/FridgeShoppingView';
import { PlanningView } from './views/PlanningView';
import { RecipesView } from './views/RecipesView';
import { SettingsView } from './views/SettingsView';

function AppShell() {
  const {
    tab,
    setTab,
    loading,
    authLoading,
    cloudConfigured,
    user,
    error,
    saveError,
    toast,
    dismissToast,
    undo,
    canUndo,
  } = useSitos();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickAddSide, setQuickAddSide] = useState(false);
  const [externalRecipeId, setExternalRecipeId] = useState<string | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [lastMainTab, setLastMainTab] = useState<Exclude<NavTab, 'settings'>>('planning');
  const mainRef = useRef<HTMLElement | null>(null);
  const updater = useAppUpdater(true);

  useEffect(() => {
    if (tab !== 'settings') {
      setLastMainTab(tab);
    }
    mainRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  const handleToggleSettings = () => {
    if (tab === 'settings') {
      setTab(lastMainTab);
    } else {
      setTab('settings');
    }
  };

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

  if (authLoading || loading) {
    return (
      <div className="h-[100dvh] w-screen flex items-center justify-center bg-[#F5F6F9]">
        <div className="text-sm font-semibold text-[#7D8594]">Chargement de Sitos…</div>
      </div>
    );
  }

  // Sur le web déployé (Firebase Hosting), on exige une connexion pour accéder aux données cloud
  if (!isNative && !import.meta.env.DEV && cloudConfigured && !user) {
    return <AuthScreen />;
  }

  if (error) {
    return (
      <div className="h-[100dvh] w-screen flex items-center justify-center bg-[#F5F6F9] p-6">
        <div className="tactile-card p-8 max-w-md space-y-3 text-center">
          <AlertCircle size={28} className="mx-auto text-[#F25444]" />
          <h1 className="font-display text-xl font-bold text-[#14171F]">Impossible d’ouvrir Sitos</h1>
          <p className="text-sm text-[#646B7A]">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-screen flex flex-col md:flex-row overflow-hidden bg-[#F5F6F9] text-[#14171F]">
      <MobileTopBar
        onOpenSearch={() => setPaletteOpen(true)}
        onToggleSettings={handleToggleSettings}
      />
      <Sidebar onOpenSearch={() => setPaletteOpen(true)} />

      <main
        ref={mainRef}
        className="flex-1 h-full overflow-y-auto overflow-x-clip px-4 sm:px-7 md:px-9 py-3.5 sm:py-5 md:py-7 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-7 min-w-0"
      >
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

      <MobileBottomNav />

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

      {/* Native macOS Update Available Card */}
      {updater.phase === 'available' && updater.available && !updateDismissed && tab !== 'settings' && (
        <div
          role="status"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 right-4 md:right-6 z-40 w-[320px] max-w-[calc(100vw-2rem)] p-4 rounded-2xl bg-white border border-black/[0.09] shadow-[0_18px_40px_-10px_rgba(15,23,42,0.22)] space-y-2.5 animate-pop-up"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#1FB36D]">Mise à jour disponible</div>
              <div className="font-display text-sm font-bold text-[#12151D]">
                Sitos {updater.available.version}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label="Fermer"
              className="text-[#8E96A6] hover:text-[#12151D] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void updater.install()}
              className="btn-primary flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 tactile-btn cursor-pointer"
            >
              <Download size={13} />
              Installer et redémarrer
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className="btn-secondary px-3 py-2 rounded-xl text-xs font-bold text-[#586070] cursor-pointer"
            >
              Détails
            </button>
          </div>
        </div>
      )}

      {/* Global Undo Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 left-4 right-4 md:left-auto md:right-6 z-40 px-4 py-2.5 rounded-2xl bg-[#14171F] text-white shadow-[0_14px_34px_-8px_rgba(15,23,42,0.45)] flex items-center justify-between md:justify-start gap-3 text-xs font-semibold animate-pop-up"
        >
          <span className="truncate">{toast.message}</span>
          <div className="flex items-center gap-2 shrink-0">
            {toast.canUndo && canUndo && (
              <button
                type="button"
                onClick={undo}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={12} />
                Annuler <kbd className="hidden md:inline opacity-70 ml-0.5">⌘Z</kbd>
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
