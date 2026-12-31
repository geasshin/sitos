import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudUpload,
  Cpu,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { AuthForm } from '../components/AuthScreen';
import { SyncBadge } from '../components/MobileNav';
import {
  clearAiKey,
  getAiConfig,
  listAiModels,
  saveAiConfig,
  testAiConnection,
  type AiConfigStatus,
  type AiModelOption,
} from '../state/bridge';
import {
  clearRuntimeFirebaseConfig,
  isRuntimeFirebaseConfig,
  parseFirebaseConfigInput,
  saveRuntimeFirebaseConfig,
} from '../state/firebase';
import { isNative, openDataFolder } from '../state/storage';
import { useSitos } from '../state/store';
import { useAppUpdater } from '../state/updater';
import type { AppData } from '../domain/types';
import { Select } from '../components/Select';
import { SyllogeImportModal } from '../components/SyllogeImportModal';
import { GoalsWizardDrawer } from './BalanceView';

const CURATED_GEMINI_MODELS = [
  { value: 'gemini-3-flash-preview', label: 'gemini-3-flash-preview', hint: 'Rapide, plus intelligent et abordable' },
  { value: 'gemini-3.1-pro-preview', label: 'gemini-3.1-pro-preview', hint: 'Haute précision (recettes & tickets complexes)' },
  { value: 'gemini-2.5-flash', label: 'gemini-2.5-flash', hint: 'Fiable et économique' },
  { value: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite', hint: 'Ultra économique' },
  { value: 'gemini-2.5-pro', label: 'gemini-2.5-pro', hint: 'Très précis (génération 2.5)' },
] as const;

function isValidModelInput(id: string): boolean {
  return id.length >= 8 && id.length <= 64 && /^gemini-[a-z0-9][a-z0-9._-]*$/.test(id) && !id.includes('..');
}

export function SettingsView() {
  const {
    data,
    today,
    foods,
    mutate,
    resetToEmpty,
    loadDemo,
    importFullJson,
    cloudConfigured,
    user,
    storageMode,
    syncStatus,
    hasLocalDataToMigrate,
    pushLocalToCloud,
    signOut,
  } = useSitos();
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [syllogeOpen, setSyllogeOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmMigrate, setConfirmMigrate] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrateError, setMigrateError] = useState<string | null>(null);
  const [showFirebaseConfigForm, setShowFirebaseConfigForm] = useState(false);
  const [firebaseConfigInput, setFirebaseConfigInput] = useState('');
  const [firebaseConfigError, setFirebaseConfigError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const updater = useAppUpdater(false);

  const canMigrateLocal = isNative || import.meta.env.DEV;

  const handleMigrate = async () => {
    setMigrateError(null);
    setMigrating(true);
    try {
      await pushLocalToCloud();
      setConfirmMigrate(false);
    } catch (err) {
      setMigrateError(err instanceof Error ? err.message : 'Échec de l’envoi vers Firebase.');
    } finally {
      setMigrating(false);
    }
  };

  const handleSaveFirebaseConfig = () => {
    setFirebaseConfigError(null);
    const parsed = parseFirebaseConfigInput(firebaseConfigInput);
    if (!parsed) {
      setFirebaseConfigError(
        'Configuration invalide ou incomplète. Colle le JSON ou le bloc firebaseConfig contenant apiKey, authDomain, projectId et appId.',
      );
      return;
    }
    saveRuntimeFirebaseConfig(parsed);
  };

  // Assistant IA (Gemini)
  const [aiConfig, setAiConfig] = useState<AiConfigStatus>({
    configured: false,
    maskedKey: null,
    model: 'gemini-2.5-flash',
  });
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [availableModels, setAvailableModels] = useState<AiModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [customModelOpen, setCustomModelOpen] = useState(false);
  const [customModelInput, setCustomModelInput] = useState('');

  const refreshModels = async (silent = false) => {
    setModelsLoading(true);
    try {
      const list = await listAiModels();
      setAvailableModels(list);
      if (!silent) {
        setAiFeedback({
          kind: 'ok',
          text: `${list.length} modèle${list.length > 1 ? 's' : ''} Gemini détecté${list.length > 1 ? 's' : ''} sur ta clé.`,
        });
      }
    } catch (err) {
      if (!silent) {
        setAiFeedback({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Impossible de charger la liste des modèles.',
        });
      }
    } finally {
      setModelsLoading(false);
    }
  };

  useEffect(() => {
    getAiConfig()
      .then((cfg) => {
        setAiConfig(cfg);
        if (cfg.configured) {
          void refreshModels(true);
        }
      })
      .catch(() => {});
  }, []);

  const modelOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: { value: string; label: string; hint?: string }[] = [];
    const availableIds = new Set(availableModels.map((m) => m.id));

    for (const curated of CURATED_GEMINI_MODELS) {
      seen.add(curated.value);
      const liveHint =
        availableModels.length > 0 && !availableIds.has(curated.value)
          ? `${curated.hint} · non listé`
          : curated.hint;
      options.push({ value: curated.value, label: curated.label, hint: liveHint });
    }
    for (const m of availableModels) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      options.push({
        value: m.id,
        label: m.id,
        hint: m.displayName !== m.id ? m.displayName : undefined,
      });
    }
    if (aiConfig.model && !seen.has(aiConfig.model)) {
      options.unshift({ value: aiConfig.model, label: aiConfig.model, hint: 'Modèle personnalisé' });
    }
    return options;
  }, [availableModels, aiConfig.model]);

  const handleSaveAiKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    setAiBusy(true);
    setAiFeedback(null);
    try {
      const next = await saveAiConfig({ apiKey: trimmed, model: aiConfig.model });
      setAiConfig(next);
      setApiKeyInput('');
      setAiFeedback({ kind: 'ok', text: `Clé enregistrée en local (${next.maskedKey ?? 'masquée'}).` });
      void refreshModels(true);
    } catch (err) {
      setAiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Impossible d’enregistrer la clé.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleChangeModel = async (model: string) => {
    setAiFeedback(null);
    try {
      const next = await saveAiConfig({ model });
      setAiConfig(next);
    } catch (err) {
      setAiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Impossible de changer le modèle.',
      });
    }
  };

  const handleTestAi = async () => {
    setAiBusy(true);
    setAiFeedback(null);
    try {
      const res = await testAiConnection();
      setAiFeedback({ kind: 'ok', text: `Connexion réussie avec ${res.model}.` });
    } catch (err) {
      setAiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Échec du test de connexion.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleClearAiKey = async () => {
    setAiBusy(true);
    setAiFeedback(null);
    try {
      const next = await clearAiKey();
      setAiConfig(next);
      setAiFeedback({ kind: 'ok', text: 'Clé API supprimée de ce Mac.' });
    } catch (err) {
      setAiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Impossible de supprimer la clé.',
      });
    } finally {
      setAiBusy(false);
    }
  };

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
    <div className="space-y-4 sm:space-y-6 pb-6 sm:pb-8 max-w-3xl">
      <header>
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-tight text-[#14171F]">Paramètres</h1>
        <p className="text-xs font-medium text-[#7D8594]">
          Chaque réglage s’adapte immédiatement sans jamais casser tes repas ou ton historique.
        </p>
      </header>

      {/* 1. Rythme culinaire & automatisation */}
      <section className="tactile-card p-4 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders size={16} className="text-[#FF5C28]" />
          <h2 className="font-display text-lg font-bold text-[#14171F]">Rythme culinaire &amp; stock</h2>
        </div>

        {/* Repas par jour */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div>
            <div className="text-sm font-bold text-[#14171F]">Repas principaux par jour</div>
            <div className="text-xs text-[#7D8594]">
              Les à-côtés restent toujours disponibles quel que soit ton rythme.
            </div>
          </div>
          <div className="mac-well w-full sm:w-auto grid grid-cols-3 sm:flex items-center p-1 rounded-xl gap-1 shrink-0">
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
                className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  data.settings.mealsPerDay === n ? 'bg-white text-[#14171F] shadow-sm' : 'text-[#646B7A]'
                }`}
              >
                {n} repas
              </button>
            ))}
          </div>
        </div>

        {/* Portions par fournée */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-4 border-t border-black/[0.06]">
          <div>
            <div className="text-sm font-bold text-[#14171F]">Portions par défaut d’une fournée</div>
            <div className="text-xs text-[#7D8594]">
              Proposé automatiquement quand tu planifies un plat en lot.
            </div>
          </div>
          <div className="mac-well w-full sm:w-auto grid grid-cols-4 sm:flex items-center p-1 rounded-xl gap-1 shrink-0">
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
                className={`sm:w-9 py-2 sm:py-1.5 rounded-lg text-xs font-bold tabular cursor-pointer ${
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 pt-4 border-t border-black/[0.06]">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#14171F]">Déduction du stock</div>
            <div className="text-xs text-[#7D8594]">
              En mode auto, une fournée dont la date est passée sort du frigo (toujours annulable d’un clic).
            </div>
          </div>
          <div className="mac-well w-full sm:w-auto grid grid-cols-2 sm:flex items-center p-1 rounded-xl gap-1 shrink-0">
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
                className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-4 border-t border-black/[0.06]">
          <div>
            <div className="text-sm font-bold text-[#14171F]">Horizon de la liste de courses</div>
            <div className="text-xs text-[#7D8594]">
              7 jours pour les courses hebdo, 30 jours pour une grosse commande mensuelle.
            </div>
          </div>
          <div className="mac-well w-full sm:w-auto grid grid-cols-3 sm:flex items-center p-1 rounded-xl gap-1 shrink-0">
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
                className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold tabular cursor-pointer ${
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
      <section className="tactile-card p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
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
          className="w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-xl bg-[#22B573] hover:bg-[#199D61] text-white text-xs font-bold tactile-btn cursor-pointer"
        >
          Recalculer / modifier
        </button>
      </section>

      {/* 3. Assistant IA (Gemini) — disponible uniquement sur macOS / dev local */}
      {canMigrateLocal && (
        <section className="tactile-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu size={16} className="text-[#2F86EB]" />
            <h2 className="font-display text-lg font-bold text-[#14171F]">Assistant IA (Gemini)</h2>
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
              aiConfig.configured
                ? 'bg-[#E6F8EE] text-[#0E7A48]'
                : 'bg-[#F1F3F7] text-[#646C7D]'
            }`}
          >
            {aiConfig.configured
              ? `Clé enregistrée : ${aiConfig.maskedKey ?? '••••'}`
              : 'Aucune clé configurée'}
          </span>
        </div>

        <p className="text-xs text-[#7D8594] leading-relaxed">
          Sert à importer des recettes depuis un lien YouTube, un article web, du texte ou une photo, et à
          analyser tes tickets de caisse / captures de courses. Ta clé reste stockée uniquement dans{' '}
          <code className="text-[11px] bg-[#F2F4F8] px-1.5 py-0.5 rounded">data/ai-secrets.json</code>{' '}
          (permissions <code className="text-[11px]">0600</code>) et n’est jamais incluse dans les exports
          JSON.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <label className="sm:col-span-7 space-y-1">
            <span className="text-[11px] font-bold text-[#646C7D] flex items-center gap-1">
              <KeyRound size={11} />
              Clé API Gemini
            </span>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={aiConfig.configured ? 'Saisir une nouvelle clé pour remplacer…' : 'AIza…'}
                autoComplete="off"
                className="w-full pl-3.5 pr-9 py-2 rounded-xl bg-[#F6F7FA] border border-black/[0.08] text-xs font-mono outline-none focus:border-[#2F86EB] focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Masquer la clé' : 'Afficher la clé'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E96A6] hover:text-[#12151D] cursor-pointer"
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </label>

          <div className="sm:col-span-5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-[11px] font-bold text-[#646C7D]">Modèle</span>
              {aiConfig.configured && (
                <button
                  type="button"
                  disabled={modelsLoading}
                  onClick={() => void refreshModels(false)}
                  className="text-[10.5px] font-semibold text-[#2F86EB] hover:underline disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={10} className={modelsLoading ? 'animate-spin' : ''} />
                  Actualiser
                </button>
              )}
            </div>
            <Select<string>
              ariaLabel="Modèle Gemini"
              value={aiConfig.model}
              onChange={(m) => void handleChangeModel(m)}
              options={modelOptions}
              className="w-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setCustomModelOpen((v) => !v);
              setCustomModelInput(aiConfig.model);
            }}
            className="text-[11px] font-semibold text-[#646C7D] hover:text-[#12151D] underline-offset-2 hover:underline cursor-pointer"
          >
            {customModelOpen ? 'Fermer la saisie manuelle' : 'Saisir un ID de modèle'}
          </button>
          {availableModels.length > 0 && (
            <span className="text-[11px] text-[#7D8594]">
              {availableModels.length} modèles compatibles détectés sur ta clé
            </span>
          )}
        </div>

        {customModelOpen && (
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#F5F7FA] border border-black/[0.06]">
            <input
              type="text"
              value={customModelInput}
              onChange={(e) => setCustomModelInput(e.target.value)}
              placeholder="ex. gemini-3.8-flash"
              spellCheck={false}
              className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-white border border-black/[0.09] text-xs font-mono outline-none focus:border-[#2F86EB]"
            />
            <button
              type="button"
              onClick={() => {
                const id = customModelInput.trim();
                if (!isValidModelInput(id)) {
                  setAiFeedback({
                    kind: 'error',
                    text: 'ID invalide. Il doit commencer par « gemini- » (ex. gemini-3.8-flash).',
                  });
                  return;
                }
                void handleChangeModel(id);
                setCustomModelOpen(false);
                setAiFeedback({ kind: 'ok', text: `Modèle sélectionné : ${id}` });
              }}
              className="px-3 py-1.5 rounded-lg bg-[#12151D] text-white text-xs font-bold cursor-pointer"
            >
              Appliquer
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={aiBusy || !apiKeyInput.trim()}
            onClick={() => void handleSaveAiKey()}
            className="btn-primary px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-40 tactile-btn cursor-pointer"
          >
            Enregistrer la clé
          </button>

          {aiConfig.configured && (
            <>
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleTestAi()}
                className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {aiBusy ? <Loader2 size={13} className="animate-spin" /> : null}
                Tester la connexion
              </button>
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleClearAiKey()}
                className="px-3.5 py-2 rounded-xl bg-[#FDECEF] hover:bg-[#FBD8DF] text-[#C82E4D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={13} />
                Supprimer la clé
              </button>
            </>
          )}
        </div>

        {aiFeedback && (
          <p
            className={`text-xs font-semibold ${
              aiFeedback.kind === 'ok' ? 'text-[#0E7A48]' : 'text-[#C8294A]'
            }`}
          >
            {aiFeedback.text}
          </p>
        )}
      </section>
      )}

      {/* 4. Synchronisation cloud (Firebase) */}
      <section className="tactile-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud size={16} className="text-[#348CE8]" />
            <h2 className="font-display text-lg font-bold text-[#14171F]">Synchronisation cloud (Firebase)</h2>
          </div>
          {storageMode === 'cloud' && <SyncBadge status={syncStatus} />}
        </div>

        {!cloudConfigured && (
          <div className="space-y-3">
            <p className="text-xs text-[#7D8594] leading-relaxed">
              Firebase n’est pas encore configuré sur cet appareil. Sitos fonctionne en mode 100 % local.
              Pour synchroniser avec ton iPhone, colle la configuration Web de ton projet Firebase ci-dessous.
            </p>

            {!showFirebaseConfigForm ? (
              <button
                type="button"
                onClick={() => setShowFirebaseConfigForm(true)}
                className="px-3.5 py-2 rounded-xl bg-[#E6F2FE] hover:bg-[#D5E9FC] text-[#1C6EC2] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Cloud size={14} />
                Configurer mon projet Firebase
              </button>
            ) : (
              <div className="space-y-3 p-4 rounded-2xl bg-[#F5F7FA] border border-black/[0.06]">
                <label className="block space-y-1.5">
                  <span className="text-[11px] font-bold text-[#586070]">
                    Configuration JSON ou bloc firebaseConfig
                  </span>
                  <textarea
                    rows={5}
                    value={firebaseConfigInput}
                    onChange={(e) => setFirebaseConfigInput(e.target.value)}
                    placeholder={`{\n  "apiKey": "AIza...",\n  "authDomain": "mon-projet.firebaseapp.com",\n  "projectId": "mon-projet",\n  "appId": "1:...:web:..."\n}`}
                    spellCheck={false}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-black/[0.09] text-[11.5px] font-mono text-[#12151D] outline-none focus:border-[#348CE8]"
                  />
                </label>

                {firebaseConfigError && (
                  <p className="text-xs font-semibold text-[#C82E4D]">{firebaseConfigError}</p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveFirebaseConfig}
                    className="btn-primary px-4 py-2 rounded-xl text-xs font-bold tactile-btn cursor-pointer"
                  >
                    Activer Firebase
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFirebaseConfigForm(false);
                      setFirebaseConfigError(null);
                    }}
                    className="px-3 py-2 rounded-xl bg-white border border-black/[0.08] text-[#5A6170] text-xs font-bold cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {cloudConfigured && !user && (
          <div className="space-y-4">
            <p className="text-xs text-[#7D8594]">
              Connecte-toi pour synchroniser automatiquement ton planning, ton frigo, tes courses et ton bilan entre ton Mac et ton iPhone (avec fonctionnement hors ligne).
            </p>
            <AuthForm compact />
            {isRuntimeFirebaseConfig && (
              <div className="pt-2 border-t border-black/[0.06]">
                <button
                  type="button"
                  onClick={clearRuntimeFirebaseConfig}
                  className="text-[11.5px] font-semibold text-[#7D8594] hover:text-[#C82E4D] cursor-pointer"
                >
                  Retirer la config Firebase de cet appareil
                </button>
              </div>
            )}
          </div>
        )}

        {cloudConfigured && user && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-[#F5F7FA] border border-black/[0.05] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#7D8594]">Compte connecté</div>
                <div className="text-sm font-bold text-[#14171F] truncate">
                  {user.email ?? user.displayName ?? user.uid}
                </div>
                <div className="text-[11.5px] text-[#7D8594] mt-0.5">
                  {syncStatus === 'synced' && 'Tout est à jour en temps réel.'}
                  {syncStatus === 'syncing' && 'Synchronisation des modifications en cours…'}
                  {syncStatus === 'offline' && 'Hors ligne — synchronisation automatique au retour du réseau.'}
                  {syncStatus === 'error' && 'Problème de synchronisation. Tes modifications locales restent en attente.'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void signOut()}
                className="px-3.5 py-2 rounded-xl bg-white border border-black/[0.08] hover:bg-[#FDECEF] hover:text-[#C82E4D] hover:border-[#F25444]/25 text-xs font-bold text-[#4C5364] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut size={13} />
                Se déconnecter
              </button>
            </div>

            {canMigrateLocal && (
              <div className="pt-3 border-t border-black/[0.06] space-y-2">
                {hasLocalDataToMigrate && (
                  <p className="text-xs font-semibold text-[#9A6200] bg-[#FFF4DC] border border-[#F59E0B]/25 px-3 py-2 rounded-xl">
                    Des données locales ont été détectées sur ce Mac alors que ton espace Firebase est vide.
                  </p>
                )}

                {!confirmMigrate ? (
                  <button
                    type="button"
                    onClick={() => setConfirmMigrate(true)}
                    className="px-3.5 py-2 rounded-xl bg-[#E6F2FE] hover:bg-[#D5E9FC] text-[#1C6EC2] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <CloudUpload size={14} />
                    Envoyer mes données locales vers le cloud
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#14171F]">
                      Remplacer les données cloud par le contenu local ?
                    </span>
                    <button
                      type="button"
                      disabled={migrating}
                      onClick={() => void handleMigrate()}
                      className="px-3 py-1.5 rounded-xl bg-[#1C6EC2] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {migrating ? 'Envoi…' : 'Confirmer'}
                    </button>
                    <button
                      type="button"
                      disabled={migrating}
                      onClick={() => setConfirmMigrate(false)}
                      className="px-3 py-1.5 rounded-xl bg-[#F2F4F8] text-[#5A6170] text-xs font-bold cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                )}

                {migrateError && (
                  <p className="text-xs font-semibold text-[#C82E4D]">{migrateError}</p>
                )}
              </div>
            )}

            {isRuntimeFirebaseConfig && (
              <div className="pt-2 border-t border-black/[0.06]">
                <button
                  type="button"
                  onClick={clearRuntimeFirebaseConfig}
                  className="text-[11.5px] font-semibold text-[#7D8594] hover:text-[#C82E4D] cursor-pointer"
                >
                  Retirer la config Firebase de cet appareil
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 5. Données & sauvegardes */}
      <section className="tactile-card p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Database size={16} className="text-[#348CE8]" />
          <h2 className="font-display text-lg font-bold text-[#14171F]">
            {storageMode === 'cloud' ? 'Données & sauvegardes' : 'Données locales'}
          </h2>
        </div>

        <p className="text-xs text-[#7D8594]">
          {storageMode === 'cloud'
            ? 'Tes données sont synchronisées dans ton espace privé Firebase (avec cache hors ligne sur cet appareil).'
            : 'Tout reste stocké sur ton Mac (aucun compte, aucun cloud).'}
          {' '}Catalogue embarqué :{' '}
          <strong className="text-[#14171F]">{foods.length.toLocaleString('fr-FR')} aliments</strong> (table
          ANSES Ciqual 2020 + base culinaire Sitos + tes aliments personnels).
          {!canMigrateLocal && ' L’assistant IA Gemini et l’import Sylloge restent disponibles dans l’application macOS.'}
        </p>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          {canMigrateLocal && (
            <button
              type="button"
              onClick={() => setSyllogeOpen(true)}
              className="col-span-2 sm:col-span-1 justify-center px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#EDF5FF] hover:bg-[#DCEBFF] text-xs font-bold text-[#1D6AD2] flex items-center gap-1.5 cursor-pointer"
            >
              <Database size={14} />
              Importer depuis Sylloge
            </button>
          )}

          <button
            type="button"
            onClick={exportJson}
            className="justify-center px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} />
            Exporter JSON
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="justify-center px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload size={14} />
            Importer JSON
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
              className="col-span-2 sm:col-span-1 justify-center px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#F3F5F9] hover:bg-[#E7EAF1] text-xs font-bold text-[#14171F] flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen size={14} />
              Ouvrir le dossier
            </button>
          )}
        </div>

        <div className="pt-4 border-t border-black/[0.06] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={loadDemo}
            className="w-full sm:w-auto justify-center px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#FFF4DC] hover:bg-[#FEE8B8] text-[#9A6200] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={14} />
            Charger le jeu de démonstration
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full sm:w-auto justify-center px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#FDECEF] hover:bg-[#FBD8DF] text-[#C82E4D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={14} />
              Repartir à zéro
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
              <span className="text-xs font-bold text-[#C82E4D]">Tout effacer ?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetToEmpty();
                    setConfirmReset(false);
                  }}
                  className="px-3.5 py-2 sm:py-1.5 rounded-xl bg-[#C82E4D] text-white text-xs font-bold cursor-pointer"
                >
                  Confirmer
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3.5 py-2 sm:py-1.5 rounded-xl bg-[#F2F4F8] text-[#5A6170] text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={12} /> Annuler
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6. Application & mises à jour */}
      {isNative ? (
        <section className="tactile-card p-4 sm:p-6 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                  className="btn-primary w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
                >
                  <Download size={13} />
                  Installer {updater.available.version}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={updater.phase === 'checking' || updater.phase === 'installing'}
                  onClick={() => void updater.check(false)}
                  className="btn-secondary w-full sm:w-auto justify-center px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 tactile-btn cursor-pointer"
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
      ) : (
        <section className="tactile-card p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#12151D]">Application web (PWA)</h2>
            <p className="text-xs text-[#767F90] mt-0.5">
              Les mises à jour sont automatiques au lancement. Tu peux forcer le rechargement ici.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-secondary w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 tactile-btn cursor-pointer"
          >
            <RefreshCw size={13} />
            Actualiser Sitos
          </button>
        </section>
      )}

      <GoalsWizardDrawer open={goalsOpen} onClose={() => setGoalsOpen(false)} />
      <SyllogeImportModal open={syllogeOpen} onClose={() => setSyllogeOpen(false)} />
    </div>
  );
}
