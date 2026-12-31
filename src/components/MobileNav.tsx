import { ArrowLeft, Cloud, CloudOff, Loader2, Search, Settings } from 'lucide-react';
import { useSitos, type NavTab, type SyncStatus } from '../state/store';
import { macroCalorieShares } from '../domain/nutrition';
import { formatNumber } from '../domain/units';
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
        compact ? 'w-7 h-7 justify-center' : 'px-2.5 py-1 text-[11px]'
      } ${className}`}
    >
      <Icon size={compact ? 12 : 12} className={spin ? 'animate-spin' : ''} />
      {!compact && <span>{label}</span>}
    </span>
  );
}

function MiniCaloriePill() {
  const { todayBalance, data, tab, setTab } = useSitos();
  const kcal = Math.round(todayBalance.nutrition.total.kcal);
  const targetKcal = Math.max(1, data.settings.targets.kcal);
  const fillRatio = Math.min(1, kcal / targetKcal);
  const shares = macroCalorieShares(todayBalance.nutrition.total);

  const size = 20;
  const stroke = 2.8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pArc = circ * fillRatio * (shares.proteinPct / 100 || 0);
  const cArc = circ * fillRatio * (shares.carbsPct / 100 || 0);
  const fArc = circ * fillRatio * (shares.fatPct / 100 || 0);

  return (
    <button
      type="button"
      onClick={() => setTab('balance')}
      aria-label={`Calories du jour : ${formatNumber(kcal)} sur ${formatNumber(targetKcal)} kcal`}
      className={`h-9 pl-2 pr-2.5 rounded-full border flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
        tab === 'balance'
          ? 'bg-[#FFF3ED] border-[#FF5A26]/25 text-[#12151D]'
          : 'bg-[#F5F6F9] border-black/[0.05] text-[#12151D]'
      }`}
    >
      <svg width={size} height={size} className="-rotate-90 shrink-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(15,23,42,0.1)" strokeWidth={stroke} />
        {pArc > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#EA4335"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${Math.max(1, pArc - 1)} ${circ}`}
            strokeDashoffset={0}
          />
        )}
        {cArc > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#16A362"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${Math.max(1, cArc - 1)} ${circ}`}
            strokeDashoffset={-pArc}
          />
        )}
        {fArc > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#F59E0B"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${Math.max(1, fArc - 1)} ${circ}`}
            strokeDashoffset={-(pArc + cArc)}
          />
        )}
      </svg>
      <span className="text-[11.5px] font-bold tabular leading-none">{formatNumber(kcal)}</span>
      <span className="text-[10px] font-semibold text-[#8E96A6] leading-none">kcal</span>
    </button>
  );
}

export function MobileTopBar({
  onOpenSearch,
  onToggleSettings,
}: {
  onOpenSearch: () => void;
  onToggleSettings: () => void;
}) {
  const { tab, setTab, storageMode, syncStatus } = useSitos();
  const inSettings = tab === 'settings';

  return (
    <header className="md:hidden shrink-0 bg-white/88 backdrop-blur-2xl border-b border-black/[0.055] px-4 pb-2.5 pt-[max(0.6rem,env(safe-area-inset-top))] flex items-center justify-between gap-2 z-20">
      {inSettings ? (
        <button
          type="button"
          onClick={onToggleSettings}
          className="h-9 pl-2 pr-3 -ml-1 rounded-full bg-black/[0.04] active:bg-black/[0.08] text-[#12151D] flex items-center gap-1.5 text-xs font-bold cursor-pointer"
        >
          <ArrowLeft size={15} strokeWidth={2.4} />
          Retour
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setTab('planning')}
          className="flex items-center gap-2 min-h-[36px] cursor-pointer active:opacity-80"
        >
          <span className="rounded-[9px] shadow-[0_3px_10px_-3px_rgba(255,90,38,0.42)]">
            <SitosBrandIcon size={28} />
          </span>
          <span className="font-display text-[19px] font-bold tracking-[-0.03em] text-[#12151D]">
            Sitos
          </span>
        </button>
      )}

      <div className="flex items-center gap-1.5 shrink-0">
        {storageMode === 'cloud' && <SyncBadge status={syncStatus} compact />}
        {!inSettings && <MiniCaloriePill />}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Rechercher"
          className="w-9 h-9 rounded-full bg-[#F2F4F8] active:bg-[#E5E8F0] text-[#4C5364] flex items-center justify-center cursor-pointer transition-colors"
        >
          <Search size={16} strokeWidth={2.2} />
        </button>
        <button
          type="button"
          onClick={onToggleSettings}
          aria-label="Paramètres"
          className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
            inSettings
              ? 'bg-[#FF5A26] text-white shadow-[0_4px_12px_-3px_rgba(255,90,38,0.5)]'
              : 'bg-[#F2F4F8] active:bg-[#E5E8F0] text-[#4C5364]'
          }`}
        >
          <Settings size={16} strokeWidth={2.2} />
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
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/90 backdrop-blur-2xl border-t border-black/[0.06] shadow-[0_-6px_24px_-10px_rgba(15,23,42,0.08)] px-3 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1"
    >
      {MOBILE_TABS.map(({ id, label, Icon }) => {
        const active = tab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className="relative min-h-[50px] flex flex-col items-center justify-center gap-0.5 py-0.5 rounded-2xl transition-all cursor-pointer active:scale-95"
          >
            <span
              className={`relative px-3.5 py-1 rounded-full flex items-center justify-center transition-all duration-200 ${
                active ? 'bg-[#FFF0EA] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]' : ''
              }`}
            >
              <Icon size={23} />
              {id === 'fridge' && fridgeBadge > 0 && (
                <span
                  className={`absolute -top-0.5 right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9.5px] font-bold flex items-center justify-center tabular ring-2 ring-white ${
                    rescue.length > 0
                      ? 'bg-[#E53E54] text-white'
                      : 'bg-[#2F86EB] text-white'
                  }`}
                >
                  {fridgeBadge}
                </span>
              )}
            </span>
            <span
              className={`text-[10.5px] leading-tight transition-colors ${
                active ? 'font-bold text-[#FF5A26]' : 'font-semibold text-[#6D7586]'
              }`}
            >
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
