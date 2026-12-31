import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Scale,
  Sliders,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useSitos } from '../state/store';
import {
  analyzeWeights,
  evaluateDayBalance,
  recentDaysBalance,
  suggestSidesForDay,
} from '../domain/balance';
import { addDays, dayShortLabel, formatFullDate, formatShortDate } from '../domain/dates';
import { macroCalorieShares } from '../domain/nutrition';
import { computeTargets } from '../domain/targets';
import { makeId } from '../domain/text';
import type { ActivityLevel, DietStyle, ISODate, Sex, UserProfile, WeightGoal } from '../domain/types';
import { formatNumber, formatQuantity } from '../domain/units';
import { FoodChipVisual } from '../components/DishVisual';
import { MacroProgressBar } from '../components/MacroBars';
import { SideItemDrawer } from '../components/SideItemDrawer';
import { SlideOver } from '../components/SlideOver';

export function BalanceView() {
  const { data, today, foodMap, stock, mutate } = useSitos();
  const [date, setDate] = useState<ISODate>(today);
  const [sideOpen, setSideOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [weightInput, setWeightInput] = useState('');

  const mode = data.settings.nutritionMode;
  const setMode = (next: 'essential' | 'complete') => {
    mutate(['settings'], (prev) => ({
      ...prev,
      settings: { ...prev.settings, nutritionMode: next },
    }));
  };

  const balance = useMemo(() => evaluateDayBalance(data, foodMap, date), [data, foodMap, date]);
  const weekHistory = useMemo(() => recentDaysBalance(data, foodMap, today, 7), [data, foodMap, today]);
  const suggestions = useMemo(
    () => suggestSidesForDay(balance, stock, foodMap, data.settings.targets),
    [balance, stock, foodMap, data.settings.targets],
  );
  const shares = useMemo(() => macroCalorieShares(balance.nutrition.total), [balance]);
  const weightStats = useMemo(() => analyzeWeights(data.journal.weights), [data.journal.weights]);

  const weeklyAvgKcal = useMemo(() => {
    const active = weekHistory.filter((d) => d.nutrition.total.kcal > 0);
    if (active.length === 0) return 0;
    return Math.round(active.reduce((s, d) => s + d.nutrition.total.kcal, 0) / active.length);
  }, [weekHistory]);

  const weeklyAvgProt = useMemo(() => {
    const active = weekHistory.filter((d) => d.nutrition.total.kcal > 0);
    if (active.length === 0) return 0;
    return Math.round(active.reduce((s, d) => s + d.nutrition.total.protein, 0) / active.length);
  }, [weekHistory]);

  const logWeight = () => {
    const kg = parseFloat(weightInput.replace(',', '.'));
    if (!Number.isFinite(kg) || kg < 30 || kg > 250) return;
    mutate(
      ['journal'],
      (prev) => ({
        ...prev,
        journal: {
          ...prev.journal,
          weights: [
            ...prev.journal.weights.filter((w) => w.date !== today),
            { id: makeId('w'), date: today, kg: Math.round(kg * 10) / 10 },
          ],
        },
      }),
      `Pesée enregistrée (${kg} kg)`,
    );
    setWeightInput('');
  };

  const gauges = mode === 'essential' ? balance.essentialGauges : balance.completeGauges;

  return (
    <div className="space-y-4 sm:space-y-6 pb-6 sm:pb-8">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-tight text-[#14171F]">
            Bilan &amp; Poids
          </h1>
          <p className="hidden sm:block text-xs font-medium text-[#7D8594]">
            Valeurs calculées au gramme près (ANSES Ciqual 2020)
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Desktop Essential / Complete toggle */}
          <div className="hidden sm:flex mac-well items-center p-1 rounded-2xl gap-1">
            <button
              type="button"
              onClick={() => setMode('essential')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                mode === 'essential' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D]'
              }`}
            >
              Essentiel
            </button>
            <button
              type="button"
              onClick={() => setMode('complete')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                mode === 'complete' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D]'
              }`}
            >
              Complet
            </button>
          </div>

          <button
            type="button"
            onClick={() => setGoalsOpen(true)}
            className="btn-secondary h-9 sm:h-auto px-3 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
          >
            <Sliders size={14} />
            <span className="sm:hidden">Objectifs</span>
            <span className="hidden sm:inline">Mes objectifs</span>
          </button>
        </div>
      </header>

      {/* Mobile full-width date bar + mode/en-cas row; Desktop single bar */}
      <div className="space-y-2.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center justify-between sm:justify-start gap-2 bg-white sm:bg-transparent p-1 sm:p-0 rounded-2xl border border-black/[0.07] sm:border-0 shadow-[0_1px_3px_rgba(15,23,42,0.03)] sm:shadow-none">
          <button
            type="button"
            onClick={() => setDate((d) => addDays(d, -1))}
            aria-label="Jour précédent"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl bg-[#F5F6F9] sm:bg-white sm:border sm:border-black/[0.08] flex items-center justify-center text-[#5A6170] hover:text-[#14171F] shrink-0 cursor-pointer"
          >
            <ChevronLeft size={16} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (date !== today) setDate(today);
            }}
            className={`font-display text-[15px] sm:text-base font-bold text-[#14171F] px-2 truncate flex items-center gap-1.5 ${
              date !== today ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <span className="truncate">
              {date === today ? `Aujourd’hui · ${formatShortDate(today)}` : formatFullDate(date)}
            </span>
            {date !== today && (
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0EA] text-[#FF5C28] shrink-0">
                Auj.
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setDate((d) => addDays(d, 1))}
            aria-label="Jour suivant"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl bg-[#F5F6F9] sm:bg-white sm:border sm:border-black/[0.08] flex items-center justify-center text-[#5A6170] hover:text-[#14171F] shrink-0 cursor-pointer"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {/* Mobile Mode toggle + En-cas side-by-side */}
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <div className="sm:hidden mac-well flex-1 grid grid-cols-2 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setMode('essential')}
              className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'essential' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D]'
              }`}
            >
              Essentiel
            </button>
            <button
              type="button"
              onClick={() => setMode('complete')}
              className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'complete' ? 'bg-white text-[#12151D] shadow-xs' : 'text-[#646C7D]'
              }`}
            >
              Complet
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSideOpen(true)}
            className="btn-primary h-10 sm:h-auto px-4 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 tactile-btn cursor-pointer"
          >
            <Plus size={14} strokeWidth={2.5} />
            <span className="sm:hidden">En-cas</span>
            <span className="hidden sm:inline">Noter un en-cas</span>
          </button>
        </div>
      </div>

      {/* Main row: Day Score & Gauges + Suggestions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <section className="lg:col-span-7 tactile-card p-4 sm:p-6 space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-4">
              {/* Score ring with glossy gradient */}
              <div className="relative w-[84px] h-[84px] flex items-center justify-center shrink-0">
                <svg width="84" height="84" className="-rotate-90 drop-shadow-[0_4px_10px_rgba(15,23,42,0.06)]">
                  <defs>
                    <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor={balance.score >= 75 ? '#3CE092' : balance.score >= 50 ? '#FFD24C' : '#FF7A4D'} />
                      <stop offset="100%" stopColor={balance.score >= 75 ? '#159E5E' : balance.score >= 50 ? '#F59E0B' : '#EB4622'} />
                    </linearGradient>
                  </defs>
                  <circle cx="42" cy="42" r="34" fill="none" stroke="#ECEEF3" strokeWidth="9" />
                  <circle
                    cx="42"
                    cy="42"
                    r="34"
                    fill="none"
                    stroke="url(#scoreGrad)"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 34}
                    strokeDashoffset={2 * Math.PI * 34 * (1 - balance.score / 100)}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-[20px] font-bold leading-none text-[#12151D] tabular">
                    {balance.score}
                  </span>
                  <span className="text-[9.5px] font-bold text-[#8E96A6] mt-0.5">/ 100</span>
                </div>
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#22B573]">
                  {balance.statusLabel}
                </div>
                <div className="font-display text-2xl font-bold text-[#14171F] tabular">
                  {formatNumber(Math.round(balance.nutrition.total.kcal))} kcal
                </div>
                <div className="text-xs text-[#7D8594] tabular">
                  Repas : {Math.round(balance.nutrition.meals.kcal)} kcal · À-côtés :{' '}
                  {Math.round(balance.nutrition.sides.kcal)} kcal
                </div>
              </div>
            </div>

            {/* Macro calorie split pill */}
            {balance.nutrition.total.kcal > 0 && (
              <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-black/[0.05]">
                <div className="text-[11px] font-bold text-[#8F96A4]">Répartition P / G / L</div>
                <div className="flex items-center gap-1.5 text-xs font-bold tabular">
                  <span className="px-2 py-0.5 rounded-full bg-[#FDECEF] text-[#C82E4D]">
                    P {shares.proteinPct}%
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E9F3FE] text-[#1D6FC2]">
                    G {shares.carbsPct}%
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
                    L {shares.fatPct}%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Gauges */}
          <div className={`grid grid-cols-1 ${mode === 'complete' ? 'sm:grid-cols-2' : ''} gap-4`}>
            {gauges.map((g) => (
              <MacroProgressBar key={g.id} metric={g} />
            ))}
          </div>

          {/* ANSES Health Ceilings (Complete mode) */}
          {mode === 'complete' && (
            <div className="pt-4 border-t border-black/[0.06] space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#8F96A4]">
                Plafonds santé (repères ANSES / OMS)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {balance.ceilings.map((c) => (
                  <div
                    key={c.id}
                    className={`p-3 rounded-2xl border ${
                      c.exceeded
                        ? 'bg-[#FFF3F4] border-[#F25444]/35'
                        : 'bg-[#F8F9FB] border-black/[0.05]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-[#646B7A]">{c.label}</div>
                    <div className="mt-1 flex items-baseline justify-between tabular">
                      <span
                        className={`font-display text-base font-bold ${
                          c.exceeded ? 'text-[#D9304F]' : 'text-[#14171F]'
                        }`}
                      >
                        {formatNumber(c.value, 1)} {c.unit}
                      </span>
                      <span className="text-[11px] text-[#8F96A4]">max {c.max} {c.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right 5 cols: Suggestions to complete the day */}
        <section className="lg:col-span-5 tactile-card p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1FB36D] ring-4 ring-[#1FB36D]/15 shrink-0" />
                <h2 className="font-display text-[17px] font-bold text-[#12151D]">
                  Pour compléter ce jour
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSideOpen(true)}
                className="px-2 py-1.5 -mr-2 rounded-lg text-xs font-bold text-[#FF5C28] hover:bg-[#FFF3ED] cursor-pointer"
              >
                Catalogue →
              </button>
            </div>
            <p className="text-xs text-[#7D8594]">
              Proposés selon ce qu’il te manque et ce qui est libre dans ton frigo. Ajout en 1 clic :
            </p>

            <div className="space-y-2">
              {suggestions.map((sug) => (
                <button
                  key={sug.food.id}
                  type="button"
                  onClick={() =>
                    mutate(
                      ['journal'],
                      (prev) => ({
                        ...prev,
                        journal: {
                          ...prev.journal,
                          sides: [
                            ...prev.journal.sides,
                            {
                              id: makeId('side'),
                              date,
                              foodId: sug.food.id,
                              amount: sug.amount,
                              unit: sug.unit,
                            },
                          ],
                        },
                      }),
                      `${sug.food.name} ajouté`,
                    )
                  }
                  className="w-full p-3 rounded-2xl bg-[#F8F9FB] hover:bg-[#FFF5F1] border border-black/[0.05] hover:border-[#FF5C28]/30 flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FoodChipVisual category={sug.food.category} foodId={sug.food.id} size={42} />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-bold text-[#14171F] truncate">{sug.food.name}</div>
                      <div className="text-[11px] text-[#7D8594] tabular">
                        {formatQuantity(sug.food, sug.amount, sug.unit)} · {sug.kcal} kcal ·{' '}
                        <span className="font-bold text-[#18B26B]">{sug.reason}</span>
                      </div>
                    </div>
                  </div>
                  <span className="w-9 h-9 sm:w-7 sm:h-7 rounded-full bg-white border border-black/[0.08] group-hover:bg-[#FF5C28] group-hover:text-white group-hover:border-transparent text-[#4B5262] flex items-center justify-center shrink-0 transition-colors">
                    <Plus size={15} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom row: 7-Day Chart + Weight Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* 7-day calorie chart */}
        <section className="lg:col-span-7 tactile-card p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start sm:items-center justify-between gap-2 sm:gap-3">
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#14171F]">7 derniers jours</h2>
              <p className="text-xs text-[#7D8594] tabular">
                Moyenne : <strong className="text-[#14171F]">{formatNumber(weeklyAvgKcal)} kcal</strong> ·{' '}
                <strong className="text-[#14171F]">{weeklyAvgProt} g</strong> prot. / j
              </p>
            </div>
            <span className="text-[11px] font-semibold text-[#8F96A4] tabular">
              Objectif : {formatNumber(data.settings.targets.kcal)} kcal
            </span>
          </div>

          <div className="pt-2 flex items-end justify-between gap-1.5 sm:gap-3">
            {weekHistory.map((d) => {
              const target = Math.max(1, data.settings.targets.kcal);
              const kcal = Math.round(d.nutrition.total.kcal);
              const hPct = Math.min(100, Math.round((kcal / (target * 1.35)) * 100));
              const active = d.date === date;
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setDate(d.date)}
                  className="flex-1 min-w-0 flex flex-col items-center justify-end gap-1.5 sm:gap-2 group cursor-pointer"
                >
                  <span className="text-[10px] sm:text-[10.5px] font-bold text-[#7D8594] group-hover:text-[#14171F] tabular">
                    {kcal > 0 ? kcal : '–'}
                  </span>
                  <div className="relative w-full max-w-[46px] h-[116px] sm:h-[120px] rounded-xl sm:rounded-2xl bg-[#F0F2F6] flex items-end overflow-hidden p-0.5 sm:p-1 shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)]">
                    {/* Repère objectif exact (1 / 1.35 = 74%) */}
                    <span
                      className="absolute inset-x-0 border-t border-dashed border-[#FF5C28]/45 pointer-events-none"
                      style={{ bottom: '74%' }}
                    />
                    <div
                      className="w-full rounded-lg sm:rounded-xl transition-all duration-500 relative z-[1]"
                      style={{
                        height: `${Math.max(kcal > 0 ? 10 : 0, hPct)}%`,
                        background: active
                          ? 'linear-gradient(180deg, #FF7B4D 0%, #EB4822 100%)'
                          : kcal >= target * 0.85
                            ? 'linear-gradient(180deg, #42DE92 0%, #16A362 100%)'
                            : 'linear-gradient(180deg, #5AA9FA 0%, #2478E0 100%)',
                        boxShadow: active ? '0 4px 12px -2px rgba(235,72,34,0.45)' : 'none',
                      }}
                    />
                  </div>
                  <span
                    className={`text-[10.5px] sm:text-xs font-bold ${
                      active ? 'text-[#FF5C28]' : 'text-[#646B7A]'
                    }`}
                  >
                    {dayShortLabel(d.date)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Weight tracker */}
        <section className="lg:col-span-5 tactile-card p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Scale size={16} className="text-[#348CE8]" />
                <h2 className="font-display text-[17px] font-bold text-[#14171F]">Poids &amp; tendance</h2>
              </div>
              {weightStats.latestKg ? (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-display text-2xl font-bold text-[#14171F] tabular">
                    {formatNumber(weightStats.latestKg, 1)} kg
                  </span>
                  {weightStats.weeklyDeltaKg !== undefined && (
                    <span
                      className={`text-xs font-bold flex items-center gap-0.5 tabular ${
                        weightStats.weeklyDeltaKg <= 0 ? 'text-[#18B26B]' : 'text-[#F5A623]'
                      }`}
                    >
                      {weightStats.weeklyDeltaKg <= 0 ? <TrendingDown size={13} /> : <TrendingUp size={13} />}
                      {weightStats.weeklyDeltaKg > 0 ? '+' : ''}
                      {formatNumber(weightStats.weeklyDeltaKg, 1)} kg / sem.
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#7D8594] mt-1">Aucune pesée enregistrée.</p>
              )}
            </div>
          </div>

          {/* Smoothed sparkline */}
          {weightStats.points.length >= 2 && <WeightChart points={weightStats.points} />}

          {/* Quick log input */}
          <div className="flex items-center gap-2">
            <input
              type="number"
              step="0.1"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') logWeight();
              }}
              placeholder="Noter mon poids (ex. 73,8)"
              className="flex-1 min-w-0 h-[42px] sm:h-auto px-3.5 sm:py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-sm font-semibold tabular outline-none focus:border-[#348CE8] focus:bg-white"
            />
            <button
              type="button"
              onClick={logWeight}
              className="h-[42px] sm:h-auto px-4 sm:py-2 rounded-xl bg-[#348CE8] hover:bg-[#237AD6] text-white text-xs font-bold shrink-0 tactile-btn cursor-pointer"
            >
              Noter
            </button>
          </div>
        </section>
      </div>

      {/* Side item drawer */}
      <SideItemDrawer date={sideOpen ? date : null} onClose={() => setSideOpen(false)} />

      {/* Goals Wizard Drawer */}
      <GoalsWizardDrawer open={goalsOpen} onClose={() => setGoalsOpen(false)} />
    </div>
  );
}

function WeightChart({ points }: { points: { date: string; kg: number; smoothedKg: number }[] }) {
  const min = Math.min(...points.map((p) => p.kg)) - 0.6;
  const max = Math.max(...points.map((p) => p.kg)) + 0.6;
  const span = Math.max(1, max - min);
  const W = 320;
  const H = 104;

  const xy = points.map((p, i) => ({
    x: (i / Math.max(1, points.length - 1)) * (W - 24) + 12,
    y: H - 16 - ((p.smoothedKg - min) / span) * (H - 30),
    rawY: H - 16 - ((p.kg - min) / span) * (H - 30),
  }));

  const lineD = xy.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L ${xy[xy.length - 1].x.toFixed(1)} ${H - 6} L ${xy[0].x.toFixed(1)} ${H - 6} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[104px] overflow-visible">
      <defs>
        <linearGradient id="weightArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#348CE8" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#348CE8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill="url(#weightArea)" />
      <path d={lineD} fill="none" stroke="#2F86EB" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {xy.map((pt, i) => (
        <circle
          key={i}
          cx={pt.x}
          cy={pt.rawY}
          r={i === xy.length - 1 ? 4.5 : 3.2}
          fill="#FFFFFF"
          stroke="#2F86EB"
          strokeWidth="2.2"
        />
      ))}
    </svg>
  );
}

export function GoalsWizardDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, today, mutate } = useSitos();
  const p = data.settings.profile;

  const [sex, setSex] = useState<Sex>(p?.sex ?? 'homme');
  const [age, setAge] = useState(p?.age ?? 29);
  const [heightCm, setHeightCm] = useState(p?.heightCm ?? 178);
  const [weightKg, setWeightKg] = useState(p?.weightKg ?? 74);
  const [activity, setActivity] = useState<ActivityLevel>(p?.activity ?? 'moderee');
  const [goal, setGoal] = useState<WeightGoal>(p?.goal ?? 'maintenir');
  const [diet, setDiet] = useState<DietStyle>(p?.diet ?? 'flexitarien');

  const computed = useMemo(
    () => computeTargets({ sex, age, heightCm, weightKg, activity, goal, diet, updatedAt: today }),
    [sex, age, heightCm, weightKg, activity, goal, diet, today],
  );

  const [customKcal, setCustomKcal] = useState<number | null>(null);
  const [customProt, setCustomProt] = useState<number | null>(null);

  const finalTargets = {
    ...computed,
    kcal: customKcal ?? computed.kcal,
    proteinG: customProt ?? computed.proteinG,
  };

  const handleSave = () => {
    const profile: UserProfile = { sex, age, heightCm, weightKg, activity, goal, diet, updatedAt: today };
    mutate(
      ['settings'],
      (prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          profile,
          targets: finalTargets,
        },
      }),
      'Objectifs nutritionnels enregistrés',
    );
    onClose();
  };

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title="Mes objectifs nutritionnels"
      subtitle="Calculés selon Henry (2005) et les repères ANSES / OMS, ajustables librement"
      footer={
        <div className="w-full flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-[#F2F4F8] text-xs font-bold text-[#5A6170] cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 sm:flex-none justify-center px-5 py-2.5 rounded-xl bg-[#22B573] hover:bg-[#199D61] text-white text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
          >
            <Check size={14} />
            Appliquer ({finalTargets.kcal} kcal)
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-white border border-black/[0.07] space-y-3">
          <div className="text-xs font-bold text-[#5A6170]">Profil</div>
          <div className="grid grid-cols-2 gap-2">
            {(['homme', 'femme'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSex(s);
                  setCustomKcal(null);
                }}
                className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                  sex === s ? 'bg-[#14171F] text-white' : 'bg-[#F3F5F9] text-[#5A6170]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[#7D8594]">Âge</span>
              <input
                type="number"
                value={age}
                onChange={(e) => {
                  setAge(Number(e.target.value) || 25);
                  setCustomKcal(null);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-sm font-bold tabular"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[#7D8594]">Taille (cm)</span>
              <input
                type="number"
                value={heightCm}
                onChange={(e) => {
                  setHeightCm(Number(e.target.value) || 175);
                  setCustomKcal(null);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-sm font-bold tabular"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[#7D8594]">Poids (kg)</span>
              <input
                type="number"
                step="0.5"
                value={weightKg}
                onChange={(e) => {
                  setWeightKg(Number(e.target.value) || 70);
                  setCustomKcal(null);
                  setCustomProt(null);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-sm font-bold tabular"
              />
            </label>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-black/[0.07] space-y-3">
          <div className="text-xs font-bold text-[#5A6170]">Activité quotidienne</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'faible', label: 'Sédentaire' },
                { id: 'moderee', label: 'Modérée' },
                { id: 'elevee', label: 'Active' },
              ] as const
            ).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setActivity(a.id);
                  setCustomKcal(null);
                }}
                className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  activity === a.id ? 'bg-[#348CE8] text-white' : 'bg-[#F3F5F9] text-[#5A6170]'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>

          <div className="text-xs font-bold text-[#5A6170] pt-2">Alimentation</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'omnivore', label: 'Omnivore' },
                { id: 'flexitarien', label: 'Flexitarien' },
                { id: 'vegetarien', label: 'Végétarien' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDiet(d.id)}
                className={`py-2.5 sm:py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  diet === d.id ? 'bg-[#14171F] text-white' : 'bg-[#F3F5F9] text-[#5A6170]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div className="text-xs font-bold text-[#5A6170] pt-2">Objectif</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'maintenir', label: 'Maintenir mon poids' },
                { id: 'doucement', label: 'Perdre doucement' },
                { id: 'perdre', label: 'Perdre du poids' },
                { id: 'prendre', label: 'Prendre du muscle' },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setGoal(g.id);
                  setCustomKcal(null);
                  setCustomProt(null);
                }}
                className={`py-2.5 sm:py-2 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                  goal === g.id ? 'bg-[#22B573] text-white' : 'bg-[#F3F5F9] text-[#5A6170]'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {/* Result preview + manual fine tuning */}
        <div className="p-4 rounded-2xl bg-[#E7F9F0] border border-[#22B573]/25 space-y-3">
          <div className="text-xs font-bold text-[#0E7A48]">Repères journaliers calculés (ajustables)</div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[#0E7A48]">Calories / jour</span>
              <input
                type="number"
                step="50"
                value={finalTargets.kcal}
                onChange={(e) => setCustomKcal(Number(e.target.value) || computed.kcal)}
                className="w-full px-3 py-2 rounded-xl bg-white text-sm font-bold tabular text-[#14171F] outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[#0E7A48]">Protéines (g / jour)</span>
              <input
                type="number"
                step="5"
                value={finalTargets.proteinG}
                onChange={(e) => setCustomProt(Number(e.target.value) || computed.proteinG)}
                className="w-full px-3 py-2 rounded-xl bg-white text-sm font-bold tabular text-[#14171F] outline-none"
              />
            </label>
          </div>
          <div className="text-[11px] text-[#0E7A48]/85 tabular">
            Glucides : {finalTargets.carbsG} g · Lipides : {finalTargets.fatG} g · Fibres : {finalTargets.fiberG} g ·
            Végétaux : {finalTargets.plantG} g
          </div>
        </div>
      </div>
    </SlideOver>
  );
}
