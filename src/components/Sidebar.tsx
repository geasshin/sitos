import { Search, Settings } from 'lucide-react';
import { useSitos, type NavTab } from '../state/store';
import { macroCalorieShares } from '../domain/nutrition';
import { formatNumber } from '../domain/units';
import { SyncBadge } from './MobileNav';
import {
  IconBalance,
  IconFridge,
  IconPlanning,
  IconRecipes,
  SitosBrandIcon,
} from './NavIcons';

interface NavItem {
  id: NavTab;
  label: string;
  Icon: typeof IconPlanning;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'planning', label: 'Planning', Icon: IconPlanning },
  { id: 'recipes', label: 'Recettes', Icon: IconRecipes },
  { id: 'fridge', label: 'Frigo & Courses', Icon: IconFridge },
  { id: 'balance', label: 'Bilan', Icon: IconBalance },
];

export function Sidebar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { tab, setTab, todayBalance, data, rescue, shoppingList, resetToEmpty, storageMode, syncStatus } = useSitos();

  const kcal = Math.round(todayBalance.nutrition.total.kcal);
  const targetKcal = Math.max(1, data.settings.targets.kcal);
  const fillRatio = Math.min(1, kcal / targetKcal);
  const shares = macroCalorieShares(todayBalance.nutrition.total);

  const size = 140;
  const stroke = 13;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const pArc = circ * fillRatio * (shares.proteinPct / 100 || 0);
  const cArc = circ * fillRatio * (shares.carbsPct / 100 || 0);
  const fArc = circ * fillRatio * (shares.fatPct / 100 || 0);

  const openShopping = shoppingList.filter((i) => !i.checked).length;
  const fridgeBadge = rescue.length > 0 ? rescue.length : openShopping > 0 ? openShopping : 0;

  return (
    <aside className="mac-sidebar hidden md:flex w-[238px] shrink-0 h-full flex-col justify-between select-none px-3.5 py-4">
      <div className="space-y-4">
        {/* Crisp 2D Editorial Brand */}
        <div className="flex items-center justify-between px-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => setTab('planning')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <span className="group-hover:scale-105 transition-transform duration-200 rounded-[11px] shadow-[0_4px_12px_-3px_rgba(255,90,38,0.42)]">
              <SitosBrandIcon size={34} />
            </span>
            <span className="font-display text-[21px] font-bold tracking-[-0.03em] text-[#12151D]">
              Sitos
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            title="Paramètres (⌘,)"
            aria-label="Paramètres"
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              tab === 'settings'
                ? 'bg-white text-[#12151D] shadow-[0_2px_8px_rgba(15,23,42,0.08)]'
                : 'text-[#6D7586] hover:bg-black/[0.05] hover:text-[#12151D]'
            }`}
          >
            <Settings size={16} strokeWidth={2.1} />
          </button>
        </div>

        {/* Spotlight-style Search trigger */}
        <button
          type="button"
          onClick={onOpenSearch}
          className="w-full px-3 py-2 rounded-xl bg-white/75 hover:bg-white border border-black/[0.06] shadow-[0_1px_2px_rgba(15,23,42,0.03),inset_0_1px_0_rgba(255,255,255,0.8)] flex items-center justify-between text-[13px] text-[#7D8596] transition-all cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search size={14} className="text-[#8E96A6]" />
            <span>Rechercher…</span>
          </span>
          <kbd className="text-[10.5px] font-bold px-1.5 py-0.5 rounded-md bg-black/[0.05] text-[#646C7D]">
            ⌘K
          </kbd>
        </button>

        {/* Main Navigation with crisp bespoke 2D multi-tone vector icons */}
        <nav className="space-y-1" aria-label="Navigation principale">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`group w-full flex items-center justify-between px-2.5 py-2 rounded-[14px] text-[13.5px] font-semibold transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-white text-[#12151D] shadow-[0_2px_10px_-2px_rgba(15,23,42,0.09),0_1px_2px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,1)]'
                    : 'text-[#4C5364] hover:bg-white/55 hover:text-[#12151D]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-150">
                    <Icon size={25} />
                  </span>
                  <span className="truncate">{label}</span>
                </span>

                {id === 'fridge' && fridgeBadge > 0 && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular ${
                      rescue.length > 0
                        ? 'bg-[#FFE8EC] text-[#C8294A]'
                        : 'bg-[#E6F2FE] text-[#1C6EC2]'
                    }`}
                  >
                    {fridgeBadge}
                  </span>
                )}
                {id === 'recipes' && data.recipes.length > 0 && (
                  <span className="text-[11.5px] font-semibold text-[#8E96A6] tabular">
                    {data.recipes.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom section: discreet Cloud pill + Demo pill + Multi-Segment Calorie Ring */}
      <div className="space-y-3">
        {storageMode === 'cloud' && (
          <div className="flex justify-center">
            <SyncBadge status={syncStatus} />
          </div>
        )}
        {data.settings.demoMode && (
          <div className="px-3 py-2 rounded-2xl bg-white/75 border border-black/[0.06] flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[11.5px] font-semibold text-[#586070]">
              <span className="w-2 h-2 rounded-full bg-[#F59E0B] shrink-0" />
              Mode démo
            </span>
            <button
              type="button"
              onClick={resetToEmpty}
              className="text-[11.5px] font-bold text-[#FF5A26] hover:underline cursor-pointer"
            >
              Vider
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setTab('balance')}
          className="group w-full flex flex-col items-center pt-3 pb-2 px-2 rounded-2xl hover:bg-white/60 transition-all cursor-pointer"
          title="Ouvrir le bilan détaillé"
        >
          <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
            <svg width={size} height={size} className="-rotate-90 drop-shadow-[0_4px_10px_rgba(15,23,42,0.06)]">
              <defs>
                <linearGradient id="ringProt" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FF7969" />
                  <stop offset="100%" stopColor="#E63F33" />
                </linearGradient>
                <linearGradient id="ringCarbs" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#42DE92" />
                  <stop offset="100%" stopColor="#16A362" />
                </linearGradient>
                <linearGradient id="ringFat" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFD24C" />
                  <stop offset="100%" stopColor="#F59E0B" />
                </linearGradient>
              </defs>
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke="rgba(15,23,42,0.085)"
                strokeWidth={stroke}
              />
              {pArc > 1 && (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke="url(#ringProt)"
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(2, pArc - 5)} ${circ}`}
                  strokeDashoffset={0}
                  className="transition-all duration-500"
                />
              )}
              {cArc > 1 && (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke="url(#ringCarbs)"
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(2, cArc - 5)} ${circ}`}
                  strokeDashoffset={-pArc}
                  className="transition-all duration-500"
                />
              )}
              {fArc > 1 && (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke="url(#ringFat)"
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(2, fArc - 5)} ${circ}`}
                  strokeDashoffset={-(pArc + cArc)}
                  className="transition-all duration-500"
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-display text-[24px] font-bold leading-none text-[#12151D] tabular">
                {formatNumber(kcal)}
              </span>
              <span className="text-[11px] font-medium text-[#767F90] mt-1 tabular">
                / {formatNumber(targetKcal)} kcal
              </span>
            </div>
          </div>
          <span className="text-[12px] font-semibold text-[#646C7D] group-hover:text-[#12151D] mt-1.5 transition-colors">
            Calories du jour
          </span>
        </button>
      </div>
    </aside>
  );
}
