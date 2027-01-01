import { useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Database, FileJson, Loader2, Upload } from 'lucide-react';
import { useSitos } from '../state/store';
import { readSyllogeRecipes, type SyllogeRecipeRow } from '../state/bridge';
import { buildFoodCatalog } from '../domain/catalog';
import { isRecipeImportCorrupted, resyncRecipesFromSylloge } from '../domain/importRepair';
import { nutrientsForLines, scaleSummary } from '../domain/nutrition';
import { convertSyllogeRowsToRecipes } from '../domain/recipeImport';
import type { Food } from '../domain/types';
import { Modal } from './Modal';

function normalizeSyllogeJson(raw: unknown): SyllogeRecipeRow[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.recipes)) list = obj.recipes;
    else if (obj.customEntries && typeof obj.customEntries === 'object') {
      const ce = obj.customEntries as Record<string, unknown>;
      if (Array.isArray(ce.recipes)) list = ce.recipes;
    } else if (obj.data && typeof obj.data === 'object') {
      const d = obj.data as Record<string, unknown>;
      if (Array.isArray(d.recipes)) list = d.recipes;
    }
  }

  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const rawDetails = item.details;
      const details =
        typeof rawDetails === 'string'
          ? (JSON.parse(rawDetails) as Record<string, unknown>)
          : rawDetails && typeof rawDetails === 'object'
            ? (rawDetails as Record<string, unknown>)
            : {};
      return {
        id: String(item.id ?? `json-${idx}`),
        title: String(item.title ?? item.name ?? '').trim(),
        creator: typeof item.creator === 'string' ? item.creator : null,
        status: typeof item.status === 'string' ? item.status : 'à découvrir',
        isFavorite: Boolean(item.isFavorite ?? item.is_favorite ?? false),
        coverUrl:
          typeof item.coverUrl === 'string'
            ? item.coverUrl
            : typeof item.cover_url === 'string'
              ? item.cover_url
              : null,
        personalNote:
          typeof item.personalNote === 'string'
            ? item.personalNote
            : typeof item.personal_note === 'string'
              ? item.personal_note
              : null,
        details,
        createdAt: String(item.createdAt ?? item.created_at ?? ''),
      };
    })
    .filter((r) => r.title.length > 0);
}

export function SyllogeImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, foods, today, mutate } = useSitos();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rawRows, setRawRows] = useState<SyllogeRecipeRow[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [createMissingFoods, setCreateMissingFoods] = useState(true);
  const [updateExisting, setUpdateExisting] = useState(false);

  const converted = useMemo(() => {
    if (!rawRows) return [];
    return convertSyllogeRowsToRecipes(rawRows, foods, data.recipes, today, createMissingFoods);
  }, [rawRows, foods, data.recipes, today, createMissingFoods]);

  const existingById = useMemo(
    () => new Map(data.recipes.map((r) => [r.id, r])),
    [data.recipes],
  );

  const corruptedDuplicateIds = useMemo(() => {
    const out = new Set<string>();
    if (!rawRows) return out;
    converted.forEach((c, idx) => {
      if (!c.matchedExistingId) return;
      const existing = existingById.get(c.matchedExistingId);
      if (existing && isRecipeImportCorrupted(existing)) out.add(rawRows[idx].id);
    });
    return out;
  }, [converted, existingById, rawRows]);

  const applyLoadedRows = (rows: SyllogeRecipeRow[]) => {
    setRawRows(rows);
    const preview = convertSyllogeRowsToRecipes(rows, foods, data.recipes, today, true);
    const recMap = new Map(data.recipes.map((r) => [r.id, r]));
    const nextSel = new Set<string>();
    let hasCorrupted = false;
    preview.forEach((item, idx) => {
      const existing = item.matchedExistingId ? recMap.get(item.matchedExistingId) : undefined;
      if (!item.duplicateOf) {
        nextSel.add(rows[idx].id);
      } else if (existing && isRecipeImportCorrupted(existing)) {
        nextSel.add(rows[idx].id);
        hasCorrupted = true;
      }
    });
    setUpdateExisting(hasCorrupted);
    setSelectedIds(nextSel);
  };

  const handleLoadFromApp = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await readSyllogeRecipes();
      if (rows.length === 0) {
        setError('Aucune recette trouvée dans la base locale de Sylloge.');
      } else {
        applyLoadedRows(rows);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('SYLLOGE_NOT_FOUND')) {
        setError(
          "La base locale de Sylloge n'a pas été trouvée sur ce Mac. Tu peux importer un export JSON à la place.",
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePickJson = (file: File) => {
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const rows = normalizeSyllogeJson(parsed);
        if (rows.length === 0) {
          setError('Aucune recette détectée dans ce fichier JSON Sylloge.');
        } else {
          applyLoadedRows(rows);
        }
      } catch {
        setError('Fichier JSON illisible ou invalide.');
      }
    };
    reader.readAsText(file);
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllNew = () => {
    const next = new Set<string>();
    rawRows?.forEach((row, idx) => {
      if (!converted[idx]?.duplicateOf) next.add(row.id);
    });
    setSelectedIds(next);
  };

  const selectCorrupted = () => {
    setSelectedIds(new Set(corruptedDuplicateIds));
    setUpdateExisting(true);
  };

  const selectAll = () => {
    setSelectedIds(new Set((rawRows ?? []).map((r) => r.id)));
  };

  const selectNone = () => {
    setSelectedIds(new Set());
  };

  const handleImport = () => {
    if (!rawRows || selectedIds.size === 0) return;

    if (updateExisting) {
      let summaryMsg = 'Recettes Sylloge mises à jour';
      mutate(
        ['recipes', 'plan', 'foods'],
        (prev) => {
          const allFoods = buildFoodCatalog(prev.customFoods).foods;
          const res = resyncRecipesFromSylloge(prev, rawRows, allFoods, today, {
            selectedRowIds: selectedIds,
            createMissingFoods,
          });
          const parts: string[] = [];
          if (res.addedRecipes > 0) {
            parts.push(`${res.addedRecipes} ajoutée${res.addedRecipes > 1 ? 's' : ''}`);
          }
          if (res.updatedRecipes > 0) {
            parts.push(`${res.updatedRecipes} mise${res.updatedRecipes > 1 ? 's' : ''} à jour`);
          }
          if (res.updatedBatches > 0) {
            parts.push(`${res.updatedBatches} fournée${res.updatedBatches > 1 ? 's' : ''} corrigée${res.updatedBatches > 1 ? 's' : ''}`);
          }
          if (parts.length > 0) summaryMsg = `Sylloge : ${parts.join(', ')}`;
          return res.data;
        },
        summaryMsg,
      );
      setRawRows(null);
      setSelectedIds(new Set());
      onClose();
      return;
    }

    const toImport = converted.filter((_, idx) => selectedIds.has(rawRows[idx].id));
    const recipesToAdd = toImport.map((c) => c.recipe);
    const customMap = new Map<string, Food>();
    for (const item of toImport) {
      for (const cf of item.newCustomFoods) {
        if (!foods.some((f) => f.id === cf.id) && !customMap.has(cf.id)) {
          customMap.set(cf.id, cf);
        }
      }
    }
    const newFoods = Array.from(customMap.values());

    mutate(
      newFoods.length > 0 ? ['recipes', 'foods'] : ['recipes'],
      (prev) => ({
        ...prev,
        customFoods: newFoods.length > 0 ? [...prev.customFoods, ...newFoods] : prev.customFoods,
        recipes: [...recipesToAdd, ...prev.recipes],
      }),
      `${recipesToAdd.length} recette${recipesToAdd.length > 1 ? 's' : ''} importée${recipesToAdd.length > 1 ? 's' : ''} depuis Sylloge`,
    );
    setRawRows(null);
    setSelectedIds(new Set());
    onClose();
  };

  const duplicateCount = converted.filter((c) => Boolean(c.duplicateOf)).length;

  return (
    <Modal
      open={open}
      onClose={() => {
        setRawRows(null);
        setError(null);
        onClose();
      }}
      title="Importer depuis Sylloge"
      subtitle="Lecture en lecture seule : Sylloge n’est jamais modifié"
      width="max-w-[700px]"
      footer={
        rawRows ? (
          <>
            <button
              type="button"
              onClick={() => {
                setRawRows(null);
                setError(null);
              }}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold text-[#586070] cursor-pointer"
            >
              Changer de source
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleImport}
              className="btn-primary px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-40 tactile-btn cursor-pointer"
            >
              {updateExisting ? 'Appliquer sur' : 'Importer'} {selectedIds.size} recette{selectedIds.size > 1 ? 's' : ''}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary px-4 py-2 rounded-xl text-xs font-bold text-[#586070] ml-auto cursor-pointer"
          >
            Fermer
          </button>
        )
      }
    >
      {!rawRows ? (
        <div className="space-y-4">
          <p className="text-xs text-[#646C7D] leading-relaxed">
            Récupère toutes tes recettes depuis l’application macOS <strong>Sylloge</strong> (titres, photos,
            ingrédients, étapes, favoris, notes et statuts « À tester » / « Validée »).
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleLoadFromApp()}
              className="p-5 rounded-2xl bg-white border border-black/[0.08] hover:border-[#FF5A26]/40 hover:shadow-sm text-left space-y-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <div className="w-10 h-10 rounded-xl bg-[#FFF0EA] text-[#FF5A26] flex items-center justify-center">
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Database size={18} />}
              </div>
              <div className="font-display text-sm font-bold text-[#12151D]">
                Lire depuis Sylloge sur ce Mac
              </div>
              <div className="text-[11.5px] text-[#767F90]">
                Copie temporairement <code className="text-[10.5px]">sylloge.db</code> en lecture seule pour
                extraire tes recettes instantanément.
              </div>
            </button>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="p-5 rounded-2xl bg-white border border-black/[0.08] hover:border-[#2F86EB]/40 hover:shadow-sm text-left space-y-2 transition-all cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-[#EDF5FF] text-[#2F86EB] flex items-center justify-center">
                <FileJson size={18} />
              </div>
              <div className="font-display text-sm font-bold text-[#12151D]">
                Choisir un export JSON Sylloge
              </div>
              <div className="text-[11.5px] text-[#767F90]">
                Accepte un fichier JSON exporté depuis Sylloge contenant tes fiches recettes.
              </div>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handlePickJson(file);
                e.target.value = '';
              }}
            />
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#F24E42]/25 text-xs font-semibold text-[#C8294A] flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-white border border-black/[0.07] flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#12151D]">
              {rawRows.length} recette{rawRows.length > 1 ? 's' : ''} trouvée{rawRows.length > 1 ? 's' : ''}
              {duplicateCount > 0 && (
                <span className="ml-2 text-[#9E6800] font-semibold">
                  · {duplicateCount} déjà présente{duplicateCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold flex-wrap">
              <button
                type="button"
                onClick={selectAllNew}
                className="px-2.5 py-1 rounded-lg bg-[#F2F4F8] hover:bg-[#E7EAF1] text-[#3B4252] cursor-pointer"
              >
                Nouvelles
              </button>
              {corruptedDuplicateIds.size > 0 && (
                <button
                  type="button"
                  onClick={selectCorrupted}
                  className="px-2.5 py-1 rounded-lg bg-[#FFF0EA] hover:bg-[#FFE0D4] text-[#C4380C] cursor-pointer"
                >
                  À corriger ({corruptedDuplicateIds.size})
                </button>
              )}
              <button
                type="button"
                onClick={selectAll}
                className="px-2.5 py-1 rounded-lg bg-[#F2F4F8] hover:bg-[#E7EAF1] text-[#3B4252] cursor-pointer"
              >
                Tout
              </button>
              <button
                type="button"
                onClick={selectNone}
                className="px-2.5 py-1 rounded-lg bg-[#F2F4F8] hover:bg-[#E7EAF1] text-[#3B4252] cursor-pointer"
              >
                Aucune
              </button>
            </div>
          </div>

          {duplicateCount > 0 && (
            <label className="flex items-center gap-2.5 px-1 text-xs font-semibold text-[#4C5364] cursor-pointer">
              <input
                type="checkbox"
                checked={updateExisting}
                onChange={(e) => setUpdateExisting(e.target.checked)}
                className="accent-[#FF5A26] w-4 h-4 rounded"
              />
              <span>
                Mettre à jour les recettes déjà importées (ré-analyser les ingrédients et corriger les fournées liées)
              </span>
            </label>
          )}

          <label className="flex items-center gap-2.5 px-1 text-xs font-semibold text-[#4C5364] cursor-pointer">
            <input
              type="checkbox"
              checked={createMissingFoods}
              onChange={(e) => setCreateMissingFoods(e.target.checked)}
              className="accent-[#FF5A26] w-4 h-4 rounded"
            />
            <span>
              Créer automatiquement les ingrédients inconnus comme aliments personnels (évite de perdre des
              lignes)
            </span>
          </label>

          <div className="rounded-2xl bg-white border border-black/[0.07] divide-y divide-black/[0.05] max-h-[340px] overflow-y-auto">
            {rawRows.map((row, idx) => {
              const c = converted[idx];
              if (!c) return null;
              const checked = selectedIds.has(row.id);
              const isCorrupted = corruptedDuplicateIds.has(row.id);
              const previewMap = new Map([
                ...foods.map((f): [string, Food] => [f.id, f]),
                ...c.newCustomFoods.map((f): [string, Food] => [f.id, f]),
              ]);
              const perPortion = scaleSummary(
                nutrientsForLines(c.recipe.ingredients, previewMap),
                1 / Math.max(1, c.recipe.portions),
              );
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => toggleOne(row.id)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBFD] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-[#FF5A26] border-[#FF5A26] text-white'
                          : 'border-black/[0.2] bg-white'
                      }`}
                    >
                      {checked && <Check size={12} strokeWidth={3} />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-[#12151D] truncate">{c.recipe.name}</div>
                      <div className="text-[11px] text-[#767F90] flex items-center gap-1.5 flex-wrap tabular">
                        <span>{c.recipe.dishType}</span>
                        <span>·</span>
                        <span>{c.recipe.portions} p.</span>
                        <span>·</span>
                        <span>{Math.round(perPortion.kcal)} kcal / p.</span>
                        <span>·</span>
                        <span>
                          {c.matchedCount}/{c.matchedCount + c.unmatchedCount} ing. reconnus
                        </span>
                        <span>·</span>
                        <span>{c.recipe.steps.length} étapes</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isCorrupted ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FDECEF] text-[#C8294A]">
                        À corriger
                      </span>
                    ) : (
                      c.duplicateOf && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF4DC] text-[#9E6800]">
                          Doublon
                        </span>
                      )
                    )}
                    <span
                      className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                        c.recipe.status === 'a-tester'
                          ? 'bg-[#FFF0EA] text-[#C4380C]'
                          : 'bg-[#E6F8EE] text-[#0E7A48]'
                      }`}
                    >
                      {c.recipe.status === 'a-tester' ? 'À tester' : 'Validée'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#8E96A6]">
            <Upload size={12} />
            Les valeurs nutritionnelles des ingrédients importés automatiquement pourront être affinées plus
            tard.
          </div>
        </div>
      )}
    </Modal>
  );
}
