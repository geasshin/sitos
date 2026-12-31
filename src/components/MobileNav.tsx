import { Cloud, CloudOff, Loader2, Search, Settings } from 'lucide-react';
import { useSitos, type NavTab, type SyncStatus } from '../state/store';
import {
  IconBalance,
  IconFridge,
  IconPlanning,
  IconRecipes,
  SitosBrandIcon,
} from './NavIcons';

const MOBILE_TABS: { id: NavTab; label: string; Icon: typeof IconPlanning }[] = [
  { id: 'planning', label: 'Planning', Icon: IconPlanning },
  { id: 'recipes', label: 'Recettes', Icon: IconRecipes },
  { id: 'fridge', label: 'Frigo', Icon: IconFridge },
  { id: 'balance', label: 'Bilan', Icon: IconBalance },
];

export function SyncBadge({ status, compact = false }: { status: SyncStatus; compact?: boolean }) {
  if (status === 'local') return null;

  const config: Record<
    Exclude<SyncStatus, 'local'>,
    { label: string; className: string; Icon: typeof Cloud; spin?: boolean }
  > = {
    synced: {
      label: 'Synchronisé',
      className: 'bg-[#E8F8F0] text-[#157F4E] border-[#22B573]/20',
      Icon: Cloud,
    },
    syncing: {
      label: 'Synchro…',
      className: 'bg-[#E6F2FE] text-[#1C6EC2] border-[#348CE8]/20',
      Icon: Loader2,
      spin: true,
    },
    offline: {
      label: 'Hors ligne',
      className: 'bg-[#FFF4DC] text-[#9A6200] border-[#F59E0B]/25',
      Icon: CloudOff,
    },
    error: {
      label: 'Erreur sync',
      className: 'bg-[#FDECEF] text-[#C82E4D] border-[#F25444]/25',
      Icon: CloudOff,
    },
  };

  const { label, className, Icon, spin } = config[status];
  return (
    <span
      title={label}
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        compact ? 'px-2 py-1 text-[10.5px]' : 'px-2.5 py-1 text-[11px]'
      } ${className}`}
    >
      <Icon size={compact ? 11 : 12} className={spin ? 'animate-spin' : ''} />
      {!compact && <span>{label}</span>}
    </span>
  );
}

export function MobileTopBar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { tab, setTab, storageMode, syncStatus } = useSitos();

  return (
    <header className="md:hidden shrink-0 bg-white/88 backdrop-blur-xl border-b border-black/[0.06] px-4 pb-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] flex items-center justify-between gap-2 z-20">
      <button
        type="button"
        onClick={() => setTab('planning')}
        className="flex items-center gap-2 cursor-pointer"
      >
        <span className="rounded-[9px] shadow-[0_3px_10px_-3px_rgba(255,90,38,0.42)]">
          <SitosBrandIcon size={28} />
        </span>
        <span className="font-display text-[19px] font-bold tracking-[-0.03em] text-[#12151D]">
          Sitos
        </span>
      </button>

      <div className="flex items-center gap-1.5">
        {storageMode === 'cloud' && <SyncBadge status={syncStatus} compact />}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Rechercher"
          className="w-9 h-9 rounded-xl bg-black/[0.04] active:bg-black/[0.08] text-[#4C5364] flex items-center justify-center cursor-pointer"
        >
          <Search size={17} strokeWidth={2.1} />
        </button>
        <button
          type="button"
          onClick={() => setTab('settings')}
          aria-label="Paramètres"
          className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
            tab === 'settings'
              ? 'bg-[#FFF0EA] text-[#FF5A26]'
              : 'bg-black/[0.04] active:bg-black/[0.08] text-[#4C5364]'
          }`}
        >
          <Settings size={17} strokeWidth={2.1} />
        </button>
      </div>
    </header>
  );
}

export function MobileBottomNav() {
  const { tab, setTab, rescue, shoppingList } = useSitos();
  const openShopping = shoppingList.filter((i) => !i.checked).length;
  const fridgeBadge = rescue.length > 0 ? rescue.length : openShopping > 0 ? openShopping : 0;

  return (
    <nav
      aria-label="Navigation mobile"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/92 backdrop-blur-xl border-t border-black/[0.08] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1"
    >
      {MOBILE_TABS.map(({ id, label, Icon }) => {
        const active = tab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 rounded-2xl transition-colors cursor-pointer ${
              active ? 'text-[#12151D] bg-black/[0.04]' : 'text-[#6D7586]'
            }`}
          >
            <span className="relative flex items-center justify-center">
              <Icon size={24} />
              {id === 'fridge' && fridgeBadge > 0 && (
                <span
                  className={`absolute -top-1 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9.5px] font-bold flex items-center justify-center tabular ${
                    rescue.length > 0
                      ? 'bg-[#C8294A] text-white'
                      : 'bg-[#1C6EC2] text-white'
                  }`}
                >
                  {fridgeBadge}
                </span>
              )}
            </span>
            <span className={`text-[10.5px] leading-tight ${active ? 'font-bold' : 'font-semibold'}`}>
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
