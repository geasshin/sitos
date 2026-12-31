import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { isNative, openDataFolder } from '../state/storage';
import { useSitos } from '../state/store';
import { useAppUpdater } from '../state/updater';
import type { AppData } from '../domain/types';
import { GoalsWizardDrawer } from './BalanceView';

export function SettingsView() {
  const { data, today, foods, mutate, resetToEmpty, loadDemo, importFullJson } = useSitos();
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const updater = useAppUpdater(false);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sitos-export-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppData;
        if (parsed?.settings?.schemaVersion === 2) {
          importFullJson(parsed);
        }
      } catch {
        // Fichier non valide ignoré
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6 pb-8 max-w-3xl">
      <header>
        <h1 className="font-display text-[26px] font-bold tracking-tight text-[#14171F]">Paramètres</h1>
        <p className="text-xs font-medium text-[#7D8594]">
          Chaque réglage s’adapte immédiatement sans jamais casser tes repas ou ton historique.
        </p>
      </header>

      {/* 1. Rythme culinaire & automatisation */}
      <section className="tactile-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders size={16} className="text-[#FF5C28]" />
          <h2 className="font-display text-lg font-bold text-[#14171F]">Rythme culinaire &amp; stock</h2>
        </div>

        {/* Repas par jour */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-[#14171F]">Repas principaux par jour</div>
            <div className="text-xs text-[#7D8594]">
              Les à-côtés restent toujours disponibles quel que soit ton rythme.
            </div>
          </div>
          <div className="flex items-center p-1 rounded-xl bg-[#F1F3F7] gap-1">
            {([1, 2, 3] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() =>
                  mutate(
                    ['settings'],
                    (prev) => ({ ...prev, settings: { ...prev.settings, mealsPerDay: n } }),
                    `Rythme passé à ${n} repas par jour`,
                  )
                }
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  data.settings.mealsPerDay === n ? 'bg-white text-[#14171F] shadow-sm' : 'text-[#646B7A]'
                }`}
              >
                {n} repas
              </button>
            ))}
          </div>
        </div>

        {/* Portions par fournée */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.06]">
          <div>
            <div className="text-sm font-bold text-[#14171F]">Portions par défaut d’une fournée</div>
            <div className="text-xs text-[#7D8594]">
              Proposé automatiquement quand tu planifies un plat en lot.
            </div>
          </div>
          <div className="flex items-center p-1 rounded-xl bg-[#F1F3F7] gap-1">
            {([1, 2, 3, 4] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() =>
                  mutate(['settings'], (prev) => ({
                    ...prev,
                    settings: { ...prev.settings, defaultBatchPortions: n },
                  }))
                }
                className={`w-9 py-1.5 rounded-lg text-xs font-bold tabular cursor-pointer ${
                  data.settings.defaultBatchPortions === n
                    ? 'bg-white text-[#14171F] shadow-sm'
                    : 'text-[#646B7A]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* Déduction du stock */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 pt-4 border-t border-black/[0.06]">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#14171F]">Déduction du stock</div>
            <div className="text-xs text-[#7D8594]">
              En mode auto, une fournée dont la date est passée sort du frigo (toujours annulable d’un clic).
            </div>
          </div>
          <div className="flex items-center p-1 rounded-xl bg-[#F1F3F7] gap-1 shrink-0">
            {(
              [
                { id: 'auto', label: 'Automatique' },
                { id: 'manual', label: 'Manuelle' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  mutate(
                    ['settings'],
                    (prev) => ({ ...prev, settings: { ...prev.settings, stockDeductionMode: m.id } }),
                    `Déduction du stock : ${m.label.toLowerCase()}`,
                  )
                }
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  data.settings.stockDeductionMode === m.id
                    ? 'bg-white text-[#14171F] shadow-sm'
                    : 'text-[#646B7A]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Horizon courses */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.06]">
          <div>
            <div className="text-sm font-bold text-[#14171F]">Horizon de la liste de courses</div>
            <div className="text-xs text-[#7D8594]">
              7 jours pour les courses hebdo, 30 jours pour une grosse commande mensuelle.
            </div>
          </div>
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
                className={`px-3 py-1.5 rounded-lg text-xs font-bold tabular cursor-pointer ${
                  data.settings.shoppingHorizonDays === h
                    ? 'bg-white text-[#14171F] shadow-sm'
                    : 'text-[#646B7A]'
                }`}
              >
                {h} j
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Objectifs nutritionnels */}
      <section className="tactile-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#14171F]">Objectifs nutritionnels</h2>
          <p className="text-xs text-[#7D8594] mt-1 tabular">
            Actuels : <strong className="text-[#14171F]">{data.settings.targets.kcal} kcal</strong> ·{' '}
            {data.settings.targets.proteinG} g prot. · {data.settings.targets.plantG} g végétaux ·{' '}
            {data.settings.targets.fiberG} g fibres
          </p>
        </div>
        <button
          type="button"
          onClick={() => setGoalsOpen(true)}
          className="px-4 py-2 rounded-xl bg-[#22B573] hover:bg-[#199D61] text-white text-xs font-bold tactile-btn cursor-pointer"
        >
          Recalculer / modifier
        </button>
      </section>

      {/* 3. Données locales */}
      <section className="tactile-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Database size={16} className="text-[#348CE8]" />
          <h2 className="font-display text-lg font-bold text-[#14171F]">Données locales</h2>
        </div>

        <p className="text-xs text-[#7D8594]">
          Tout reste stocké sur ton Mac (aucun compte, aucun cloud). Catalogue embarqué :{' '}
          <strong className="text-[#14171F]">{foods.length.toLocaleString('fr-FR')} aliments</strong> (table
          ANSES Ciqual 2020 + tes aliments personnels).
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportJson}
            className="px-3.5 py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} />
            Exporter en JSON
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload size={14} />
            Importer un JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportFile(f);
            }}
          />

          {isNative && (
            <button
              type="button"
              onClick={() => void openDataFolder()}
              className="px-3.5 py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen size={14} />
              Ouvrir le dossier
            </button>
          )}
        </div>

        <div className="pt-4 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={loadDemo}
            className="px-3.5 py-2 rounded-xl bg-[#FFF4DC] hover:bg-[#FEE8B8] text-[#9A6200] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={14} />
            Charger le jeu de démonstration
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3.5 py-2 rounded-xl bg-[#FDECEF] hover:bg-[#FBD8DF] text-[#C82E4D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={14} />
              Repartir à zéro (vider mes données)
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#C82E4D]">Tout effacer ?</span>
              <button
                type="button"
                onClick={() => {
                  resetToEmpty();
                  setConfirmReset(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#C82E4D] text-white text-xs font-bold cursor-pointer"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-xl bg-[#F2F4F8] text-[#5A6170] text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={12} /> Annuler
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 4. Application & mises à jour */}
      <section className="tactile-card p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#12151D]">Application &amp; mises à jour</h2>
            <p className="text-xs text-[#767F90] mt-0.5 tabular">
              Version installée : <strong className="text-[#12151D]">Sitos {updater.currentVersion}</strong>
              {updater.phase === 'up-to-date' && (
                <span className="ml-2 inline-flex items-center gap-1 text-[#179D5D] font-bold">
                  <CheckCircle2 size={12} /> À jour
                </span>
              )}
              {updater.phase === 'available' && updater.available && (
                <span className="ml-2 text-[#FF5A26] font-bold">
                  · Version {updater.available.version} disponible
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {updater.phase === 'available' && updater.available ? (
              <button
                type="button"
                onClick={() => void updater.install()}
                className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
              >
                <Download size={13} />
                Installer {updater.available.version}
              </button>
            ) : (
              <button
                type="button"
                disabled={updater.phase === 'checking' || updater.phase === 'installing'}
                onClick={() => void updater.check(false)}
                className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 tactile-btn cursor-pointer"
              >
                <RefreshCw size={13} className={updater.phase === 'checking' ? 'animate-spin' : ''} />
                {updater.phase === 'checking'
                  ? 'Vérification…'
                  : updater.phase === 'installing'
                    ? 'Installation…'
                    : 'Vérifier les mises à jour'}
              </button>
            )}
          </div>
        </div>
        {updater.errorMessage && (
          <p className="text-xs font-semibold text-[#C8294A]">{updater.errorMessage}</p>
        )}
      </section>

      <GoalsWizardDrawer open={goalsOpen} onClose={() => setGoalsOpen(false)} />
    </div>
  );
}
