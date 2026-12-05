import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Copy,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { MotoModel, Part, RevisionPart, RevisionTab, RevisionTmo } from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import {
  DUPLICATE_REVISION_PART_MESSAGE,
  calculateOilItemLine,
  comparePartCodes,
  comparePartNamesPT,
  computeModelRevision,
  deduplicateRevisionItems,
  findRevisionPartIndexByCode,
  formatBRL,
  formatLitersPT,
  formatTmoHours,
  mergeCopiedRevisionParts,
  normalizeRevisionPartCodeKey,
  normalizeTmoHours,
} from '../../utils/pricing';
import { saveGestorDraftCache } from '../../utils/gestorBackup';

interface TabRevisionsProps {
  models: MotoModel[];
  revisionTabs: RevisionTab[];
  parts: Part[];
  revisionParts: RevisionPart[];
  revisionTmo?: RevisionTmo[];
  onSaved: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg?: string) => void;
}

function formatTmoInput(hours: number | null | undefined): string {
  const norm = normalizeTmoHours(hours);
  if (norm === null) return '';
  return norm.toString().replace('.', ',');
}

function parseTmoDraft(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  const cleaned = trimmed.replace(/\s*h$/i, '').replace(',', '.');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: Number(Math.min(999, num).toFixed(2)) };
}

export function TabRevisions({
  models,
  revisionTabs,
  parts,
  revisionParts,
  revisionTmo = [],
  onSaved,
  onToast,
  autoSaveEnabled = true,
  onDirtyChange,
  onAutoSaveStart,
  onAutoSaveComplete,
  onAutoSaveError,
}: TabRevisionsProps) {
  const [selectedRev, setSelectedRev] = useState<number>(
    revisionTabs[0]?.revision_number ?? 1
  );
  const [cloneSourceRev, setCloneSourceRev] = useState<number>(
    revisionTabs.find((t) => t.revision_number !== (revisionTabs[0]?.revision_number ?? 1))
      ?.revision_number ?? 1
  );
  const [cloningAll, setCloningAll] = useState(false);

  const [expandedModelId, setExpandedModelId] = useState<number | null>(
    models[0]?.id ?? null
  );
  const [draftItemsByModel, setDraftItemsByModel] = useState<
    Record<number, Array<{ part_code: string; quantity: number }>>
  >({});
  const [draftTmoByModel, setDraftTmoByModel] = useState<Record<number, string>>({});
  const [addPartCodeByModel, setAddPartCodeByModel] = useState<Record<number, string>>({});
  const [modelCloneSourceByModel, setModelCloneSourceByModel] = useState<Record<number, number>>({});
  const [savingModelId, setSavingModelId] = useState<number | null>(null);

  // Confirmação de exclusão de peças (por modelo e em massa por revisão)
  const [confirmClearModel, setConfirmClearModel] = useState<{
    id: number;
    name: string;
    count: number;
  } | null>(null);
  const [clearingSingleModel, setClearingSingleModel] = useState(false);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [clearingAllModels, setClearingAllModels] = useState(false);

  // Validação de duplicidade: aviso contextual + foco/destaque no input de quantidade
  const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState<{
    modelId: number;
    partKey: string | null;
    message: string;
    isError: boolean;
  } | null>(null);
  const [highlightedPart, setHighlightedPart] = useState<{
    modelId: number;
    partKey: string;
  } | null>(null);

  useEffect(() => {
    setDuplicateNotice(null);
    setHighlightedPart(null);
  }, [selectedRev]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const focusExistingPartQuantity = (modelId: number, partCode: string) => {
    const partKey = normalizeRevisionPartCodeKey(partCode);
    if (!partKey) return;
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    setHighlightedPart({ modelId, partKey });
    requestAnimationFrame(() => {
      setTimeout(() => {
        const input = qtyInputRefs.current[`${modelId}:${partKey}`];
        if (input) {
          input.scrollIntoView({ behavior: 'smooth', block: 'center' });
          input.focus();
          input.select();
        }
      }, 20);
    });
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedPart((curr) =>
        curr && curr.modelId === modelId && curr.partKey === partKey ? null : curr
      );
    }, 5000);
  };

  const partsMap = useMemo(() => {
    const map: Record<string, Part> = {};
    for (const p of parts) map[p.code] = p;
    return map;
  }, [parts]);

  const tmoMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of revisionTmo) {
      map[`${row.model_id}_${row.revision_number}`] = Number(row.tmo_hours);
    }
    return map;
  }, [revisionTmo]);

  const sortedParts = useMemo(
    () =>
      [...parts].sort((a, b) => {
        const byCode = comparePartCodes(a.code, b.code);
        return byCode !== 0 ? byCode : comparePartNamesPT(a.description, b.description);
      }),
    [parts]
  );

  const sortDraftItemsList = (
    list: Array<{ part_code: string; quantity: number }>
  ) =>
    [...list].sort((a, b) => {
      const descA = partsMap[a.part_code]?.description || a.part_code;
      const descB = partsMap[b.part_code]?.description || b.part_code;
      const byName = comparePartNamesPT(descA, descB);
      return byName !== 0 ? byName : comparePartNamesPT(a.part_code, b.part_code);
    });

  const availableSourceTabs = useMemo(
    () => revisionTabs.filter((t) => t.revision_number !== selectedRev),
    [revisionTabs, selectedRev]
  );

  useEffect(() => {
    if (availableSourceTabs.length === 0) return;
    if (!availableSourceTabs.some((t) => t.revision_number === cloneSourceRev)) {
      const prevTab =
        availableSourceTabs.find((t) => t.revision_number === selectedRev - 1) ||
        availableSourceTabs[0];
      setCloneSourceRev(prevTab.revision_number);
    }
  }, [availableSourceTabs, cloneSourceRev, selectedRev]);

  useEffect(() => {
    const nextItems: Record<number, Array<{ part_code: string; quantity: number }>> = {};
    const nextTmo: Record<number, string> = {};
    for (const m of models) {
      nextItems[m.id] = revisionParts
        .filter((rp) => rp.model_id === m.id && rp.revision_number === selectedRev)
        .map((rp) => ({ part_code: rp.part_code, quantity: rp.quantity }));
      const savedTmo = tmoMap[`${m.id}_${selectedRev}`];
      nextTmo[m.id] = savedTmo !== undefined ? formatTmoInput(savedTmo) : '';
    }
    setDraftItemsByModel(nextItems);
    setDraftTmoByModel(nextTmo);
  }, [models, revisionParts, tmoMap, selectedRev]);

  const dirtyModelIds = useMemo(() => {
    const dirty: number[] = [];
    for (const m of models) {
      const draftList = draftItemsByModel[m.id];
      if (!draftList) continue;
      const savedList = revisionParts
        .filter((rp) => rp.model_id === m.id && rp.revision_number === selectedRev)
        .map((rp) => ({ part_code: rp.part_code, quantity: rp.quantity }));
      const partsChanged = JSON.stringify(draftList) !== JSON.stringify(savedList);

      const savedTmoVal = normalizeTmoHours(tmoMap[`${m.id}_${selectedRev}`]);
      const parsedTmo = parseTmoDraft(draftTmoByModel[m.id] ?? '');
      const tmoChanged = !parsedTmo.valid || parsedTmo.value !== savedTmoVal;

      if (partsChanged || tmoChanged) {
        dirty.push(m.id);
      }
    }
    return dirty;
  }, [models, draftItemsByModel, draftTmoByModel, revisionParts, tmoMap, selectedRev]);

  const isDirty = dirtyModelIds.length > 0;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (
      !autoSaveEnabled ||
      dirtyModelIds.length === 0 ||
      savingModelId !== null ||
      clearingSingleModel ||
      clearingAllModels
    ) {
      return;
    }

    const validDirty = dirtyModelIds.filter(
      (id) => parseTmoDraft(draftTmoByModel[id] ?? '').valid
    );
    if (validDirty.length === 0) return;

    const timer = setTimeout(async () => {
      onAutoSaveStart?.();
      saveGestorDraftCache(`revisoes_rev_${selectedRev}`, {
        items: draftItemsByModel,
        tmo: draftTmoByModel,
      });
      try {
        for (const modelId of validDirty) {
          const items = sortDraftItemsList(
            deduplicateRevisionItems(draftItemsByModel[modelId] || [])
          );
          const parsedTmo = parseTmoDraft(draftTmoByModel[modelId] ?? '');
          const res = await adminFetch(`/api/admin/revisions/${modelId}/${selectedRev}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items,
              tmo_hours: parsedTmo.value,
            }),
          });
          if (!res.ok) throw new Error('Erro ao salvar revisão.');
        }
        await onSaved();
        onAutoSaveComplete?.();
      } catch {
        onAutoSaveError?.('Erro ao salvar — tente novamente');
      }
    }, 850);
    return () => clearTimeout(timer);
  }, [
    autoSaveEnabled,
    dirtyModelIds,
    draftItemsByModel,
    draftTmoByModel,
    onAutoSaveStart,
    onAutoSaveComplete,
    onAutoSaveError,
    onSaved,
    savingModelId,
    clearingSingleModel,
    clearingAllModels,
    selectedRev,
  ]);

  const activeRevPartsCountAllModels = useMemo(
    () => revisionParts.filter((rp) => rp.revision_number === selectedRev).length,
    [revisionParts, selectedRev]
  );

  const handleCloneRevisionAll = async () => {
    if (availableSourceTabs.length === 0 || cloneSourceRev === selectedRev) return;
    setCloningAll(true);
    try {
      const res = await adminFetch('/api/admin/revisions/clone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_revision: cloneSourceRev,
          target_revision: selectedRev,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao clonar revisão.');
      await onSaved();
      onToast(
        'success',
        `Dados da ${cloneSourceRev}ª revisão clonados para a ${selectedRev}ª revisão (${data.copied_count} itens e TMOs).`
      );
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Erro ao clonar revisão.');
    } finally {
      setCloningAll(false);
    }
  };

  const handleCloneSingleModel = (modelId: number, modelName: string) => {
    const sourceRev =
      modelCloneSourceByModel[modelId] ??
      availableSourceTabs[0]?.revision_number ??
      cloneSourceRev;
    if (!sourceRev || sourceRev === selectedRev) return;

    const sourceItems = revisionParts
      .filter((rp) => rp.model_id === modelId && rp.revision_number === sourceRev)
      .map((rp) => ({ part_code: rp.part_code, quantity: rp.quantity }));
    const sourceTmo = tmoMap[`${modelId}_${sourceRev}`];

    if (sourceItems.length === 0) {
      onToast(
        'error',
        `Nenhuma peça cadastrada na ${sourceRev}ª revisão para ${modelName}.`
      );
      return;
    }

    const currentItems = draftItemsByModel[modelId] || [];
    const { merged, addedCount, skippedCodes } = mergeCopiedRevisionParts(
      currentItems,
      sourceItems
    );

    if (addedCount === 0) {
      const msg = `Todas as ${skippedCodes.length} ${
        skippedCodes.length === 1 ? 'peça da' : 'peças da'
      } ${sourceRev}ª revisão já estão presentes nesta revisão; códigos duplicados foram ignorados.`;
      setDuplicateNotice({
        modelId,
        partKey: null,
        message: msg,
        isError: true,
      });
      onToast('error', msg);
      return;
    }

    setDraftItemsByModel((prev) => ({
      ...prev,
      [modelId]: sortDraftItemsList(merged),
    }));
    if (sourceTmo !== undefined && !(draftTmoByModel[modelId] || '').trim()) {
      setDraftTmoByModel((prev) => ({
        ...prev,
        [modelId]: formatTmoInput(sourceTmo),
      }));
    }

    if (skippedCodes.length > 0) {
      const msg = `${addedCount} ${
        addedCount === 1 ? 'peça copiada' : 'peças copiadas'
      } da ${sourceRev}ª revisão para ${modelName} (${skippedCodes.length} ${
        skippedCodes.length === 1
          ? 'código já presente ignorado'
          : 'códigos já presentes ignorados'
      }).`;
      setDuplicateNotice({
        modelId,
        partKey: null,
        message: msg,
        isError: false,
      });
      onToast('success', msg);
    } else {
      setDuplicateNotice((curr) => (curr?.modelId === modelId ? null : curr));
      onToast(
        'success',
        `${addedCount} ${
          addedCount === 1 ? 'peça copiada' : 'peças copiadas'
        } da ${sourceRev}ª revisão para ${modelName}.`
      );
    }
  };

  const handleConfirmClearSingleModel = async () => {
    if (!confirmClearModel) return;
    setClearingSingleModel(true);
    try {
      const res = await adminFetch(
        `/api/admin/revisions/${confirmClearModel.id}/${selectedRev}/parts`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao excluir peças do modelo.');

      setDraftItemsByModel((prev) => ({
        ...prev,
        [confirmClearModel.id]: [],
      }));
      await onSaved();
      onToast(
        'success',
        `Todas as peças de ${confirmClearModel.name} na ${selectedRev}ª revisão foram removidas.`
      );
      setConfirmClearModel(null);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Erro ao excluir peças.');
    } finally {
      setClearingSingleModel(false);
    }
  };

  const handleConfirmClearAllModels = async () => {
    setClearingAllModels(true);
    try {
      const res = await adminFetch(
        `/api/admin/revisions/by-revision/${selectedRev}/parts`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao excluir peças de todos os modelos.');
      }

      const clearedDraft: Record<number, Array<{ part_code: string; quantity: number }>> = {};
      for (const m of models) {
        clearedDraft[m.id] = [];
      }
      setDraftItemsByModel(clearedDraft);
      await onSaved();
      onToast(
        'success',
        `Peças da ${selectedRev}ª revisão excluídas em todos os modelos (${data.deleted_count ?? 0} vínculos removidos).`
      );
      setConfirmClearAllOpen(false);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Erro ao excluir peças em massa.');
    } finally {
      setClearingAllModels(false);
    }
  };

  const handleQuantityChange = (modelId: number, idx: number, qty: number) => {
    const targetCode = draftItemsByModel[modelId]?.[idx]?.part_code;
    const targetKey = targetCode ? normalizeRevisionPartCodeKey(targetCode) : '';
    setDraftItemsByModel((prev) => {
      const list = [...(prev[modelId] || [])];
      if (!list[idx]) return prev;
      list[idx] = { ...list[idx], quantity: Math.max(0, qty) };
      return { ...prev, [modelId]: list };
    });
    if (targetKey) {
      setHighlightedPart((curr) =>
        curr && curr.modelId === modelId && curr.partKey === targetKey ? null : curr
      );
      setDuplicateNotice((curr) =>
        curr && curr.modelId === modelId && curr.partKey === targetKey ? null : curr
      );
    }
  };

  const handleRemoveItem = (modelId: number, idx: number) => {
    const targetCode = draftItemsByModel[modelId]?.[idx]?.part_code;
    const targetKey = targetCode ? normalizeRevisionPartCodeKey(targetCode) : '';
    setDraftItemsByModel((prev) => {
      const list = [...(prev[modelId] || [])];
      list.splice(idx, 1);
      return { ...prev, [modelId]: list };
    });
    if (targetKey) {
      setHighlightedPart((curr) =>
        curr && curr.modelId === modelId && curr.partKey === targetKey ? null : curr
      );
      setDuplicateNotice((curr) =>
        curr && curr.modelId === modelId && curr.partKey === targetKey ? null : curr
      );
    }
  };

  const handleAddItem = (modelId: number) => {
    const chosenCode = addPartCodeByModel[modelId] || sortedParts[0]?.code;
    if (!chosenCode) return;

    const currentItems = draftItemsByModel[modelId] || [];
    const existingIdx = findRevisionPartIndexByCode(currentItems, chosenCode);
    if (existingIdx >= 0) {
      const existingItem = currentItems[existingIdx];
      const partKey = normalizeRevisionPartCodeKey(existingItem.part_code);
      setDuplicateNotice({
        modelId,
        partKey,
        message: DUPLICATE_REVISION_PART_MESSAGE,
        isError: true,
      });
      focusExistingPartQuantity(modelId, existingItem.part_code);
      onToast('error', DUPLICATE_REVISION_PART_MESSAGE);
      return;
    }

    const partObj = partsMap[chosenCode];
    const defaultQty = partObj?.default_qty ?? (partObj?.unit === 'ML' ? 1000 : 1);

    setDuplicateNotice((curr) => (curr?.modelId === modelId ? null : curr));
    setHighlightedPart((curr) => (curr?.modelId === modelId ? null : curr));
    setDraftItemsByModel((prev) => {
      const list = [...(prev[modelId] || [])];
      list.push({ part_code: chosenCode, quantity: defaultQty });
      return { ...prev, [modelId]: sortDraftItemsList(list) };
    });
  };

  const handleSaveModelRevision = async (modelId: number) => {
    const parsedTmo = parseTmoDraft(draftTmoByModel[modelId] ?? '');
    if (!parsedTmo.valid) {
      onToast('error', 'Informe um TMO válido em horas (ex.: 1,5).');
      return;
    }

    setSavingModelId(modelId);
    try {
      const items = sortDraftItemsList(
        deduplicateRevisionItems(draftItemsByModel[modelId] || [])
      );
      const res = await adminFetch(`/api/admin/revisions/${modelId}/${selectedRev}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, tmo_hours: parsedTmo.value }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro ao salvar revisão');
      }
      await onSaved();
      onToast('success', 'Peças e TMO da revisão salvos e atualizados no site.');
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Erro ao salvar.');
    } finally {
      setSavingModelId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Revision Tabs */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Peças e TMO de cada modelo por revisão
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Escolha a revisão e ajuste peças, quantidades e tempo de mão de obra (TMO em horas).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {revisionTabs.map((tab) => {
              const active = selectedRev === tab.revision_number;
              return (
                <button
                  key={tab.revision_number}
                  type="button"
                  onClick={() => setSelectedRev(tab.revision_number)}
                  className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-ink text-on-ink'
                      : 'border border-border bg-card text-ink-muted hover:bg-surface-neutral hover:text-ink'
                  }`}
                >
                  {tab.revision_number}ª
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compact Clone & Bulk Delete Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
        <div className="text-xs text-ink-muted">
          <span className="font-bold text-ink">
            Ações em lote para a {selectedRev}ª revisão:
          </span>{' '}
          clone configurações de outra revisão ou limpe as peças desta revisão em todos os modelos.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableSourceTabs.length > 0 && (
            <>
              <label className="text-xs font-semibold text-ink-muted">
                Copiar de:
              </label>
              <select
                value={cloneSourceRev}
                onChange={(e) => setCloneSourceRev(Number(e.target.value))}
                className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
              >
                {availableSourceTabs.map((tab) => (
                  <option key={tab.revision_number} value={tab.revision_number}>
                    {tab.label} ({tab.revision_number}ª)
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={cloningAll}
                onClick={handleCloneRevisionAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-1.5 text-xs font-bold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <Copy className="h-3.5 w-3.5" />
                {cloningAll ? 'Clonando...' : 'Clonar revisão'}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={clearingAllModels || activeRevPartsCountAllModels === 0}
            onClick={() => setConfirmClearAllOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand/35 bg-brand-soft px-3.5 py-1.5 text-xs font-bold text-brand-text transition-colors hover:bg-brand hover:text-on-brand disabled:opacity-45"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Excluir peças de todos os modelos
          </button>
        </div>
      </div>

      {/* Accordion List */}
      <div className="space-y-3">
        {models.map((model) => {
          const isExpanded = expandedModelId === model.id;
          const items = draftItemsByModel[model.id] || [];
          const tmoDraftStr = draftTmoByModel[model.id] ?? '';
          const parsedTmo = parseTmoDraft(tmoDraftStr);
          const savedTmo = normalizeTmoHours(tmoMap[`${model.id}_${selectedRev}`]);
          const displayTmo = isExpanded ? parsedTmo.value : savedTmo;

          let totalWithOptionals = 0;
          let totalWithoutOptionals = 0;
          for (const item of items) {
            const p = partsMap[item.part_code];
            if (!p) continue;
            const { lineTotal: line } = calculateOilItemLine(
              p,
              item.quantity,
              model.oil_liters,
              model.oil_sale_mode
            );
            totalWithOptionals += line;
            if (!p.is_optional) totalWithoutOptionals += line;
          }

          const savedSummary = computeModelRevision(
            model.id,
            selectedRev,
            revisionParts,
            partsMap,
            model.labor_price,
            {
              oilLiters: model.oil_liters,
              oilSaleMode: model.oil_sale_mode,
              tmoHours: savedTmo,
            }
          );
          const displayCount = isExpanded ? items.length : savedSummary.items.length;
          const displayTotal = isExpanded
            ? totalWithOptionals
            : savedSummary.totalWithOptionals;

          const modelSourceRev =
            modelCloneSourceByModel[model.id] ??
            availableSourceTabs[0]?.revision_number ??
            cloneSourceRev;

          return (
            <div
              key={model.id}
              className="overflow-hidden rounded-2xl border border-border bg-card"
            >
              <button
                type="button"
                onClick={() => setExpandedModelId(isExpanded ? null : model.id)}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-surface/70"
              >
                <div>
                  <p className="text-sm font-bold text-ink">{model.name}</p>
                  <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                    {model.hidden && displayCount === 0
                      ? `0 peças · R$ 0,00${displayTmo !== null && displayTmo > 0 ? ` · TMO: ${formatTmoHours(displayTmo)}` : ''} · oculto no site`
                      : `${displayCount} ${displayCount === 1 ? 'peça' : 'peças'} · ${formatBRL(displayTotal)}${displayTmo !== null && displayTmo > 0 ? ` · TMO: ${formatTmoHours(displayTmo)}` : ''}${model.hidden ? ' · oculto no site' : ''}`}
                  </p>
                </div>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-ink-muted transition-transform ${
                    isExpanded ? 'rotate-180 text-ink' : ''
                  }`}
                />
              </button>

              {isExpanded && (
                <div className="border-t border-border/70 bg-surface/60 px-5 py-4">
                  {/* Barra superior do modelo: TMO + atalho de clonagem + Excluir todas as peças */}
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                        <Clock className="h-3.5 w-3.5 text-brand-text" />
                        <span>TMO (horas):</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={tmoDraftStr}
                          onChange={(e) =>
                            setDraftTmoByModel((prev) => ({
                              ...prev,
                              [model.id]: e.target.value,
                            }))
                          }
                          placeholder="Ex: 1,8"
                          aria-label={`TMO em horas para ${model.name} na ${selectedRev}ª revisão`}
                          className={`w-20 rounded-lg border px-2.5 py-1 text-right text-xs font-bold text-ink tabular-nums focus:outline-none ${
                            parsedTmo.valid
                              ? 'border-border bg-surface focus:border-brand'
                              : 'border-brand bg-brand-soft'
                          }`}
                        />
                        <span className="text-[11px] font-semibold text-ink-muted">h</span>
                      </label>
                      {parsedTmo.valid && parsedTmo.value !== null && (
                        <span className="rounded-md bg-surface-neutral px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
                          {formatTmoHours(parsedTmo.value)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {availableSourceTabs.length > 0 && (
                        <>
                          <select
                            value={modelSourceRev}
                            onChange={(e) =>
                              setModelCloneSourceByModel((prev) => ({
                                ...prev,
                                [model.id]: Number(e.target.value),
                              }))
                            }
                            className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-ink focus:border-brand focus:outline-none"
                          >
                            {availableSourceTabs.map((tab) => (
                              <option key={tab.revision_number} value={tab.revision_number}>
                                Copiar da {tab.revision_number}ª revisão
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleCloneSingleModel(model.id, model.name)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-neutral px-2.5 py-1 text-[11px] font-bold text-ink transition-colors hover:bg-border/60"
                          >
                            <Copy className="h-3 w-3 text-brand-text" />
                            Copiar peças
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={items.length === 0 || clearingSingleModel}
                        onClick={() =>
                          setConfirmClearModel({
                            id: model.id,
                            name: model.name,
                            count: items.length,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-brand/35 bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand-text transition-colors hover:bg-brand hover:text-on-brand disabled:opacity-45"
                      >
                        <Trash2 className="h-3 w-3" />
                        Excluir todas as peças
                      </button>
                    </div>
                  </div>

                  {items.length === 0 ? (
                    <p className="py-3 text-xs text-ink-muted">
                      Nenhuma peça vinculada a este modelo na {selectedRev}ª revisão.
                    </p>
                  ) : (
                    <div className="divide-y divide-border/70 rounded-xl border border-border bg-card">
                      {items
                        .map((item, origIdx) => ({ item, origIdx }))
                        .sort((a, b) => {
                          const descA = partsMap[a.item.part_code]?.description || a.item.part_code;
                          const descB = partsMap[b.item.part_code]?.description || b.item.part_code;
                          const byName = comparePartNamesPT(descA, descB);
                          return byName !== 0
                            ? byName
                            : comparePartNamesPT(a.item.part_code, b.item.part_code);
                        })
                        .map(({ item, origIdx }) => {
                          const part = partsMap[item.part_code];
                          const itemKey = normalizeRevisionPartCodeKey(item.part_code);
                          const isHighlighted =
                            highlightedPart?.modelId === model.id &&
                            highlightedPart.partKey === itemKey;
                          const { lineTotal, oilMeta } = part
                            ? calculateOilItemLine(
                                part,
                                item.quantity,
                                model.oil_liters,
                                model.oil_sale_mode
                              )
                            : { lineTotal: 0, oilMeta: undefined };

                          return (
                            <div
                              key={`${item.part_code}-${origIdx}`}
                              className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors ${
                                isHighlighted
                                  ? 'bg-brand-soft/80 ring-1 ring-inset ring-brand/45'
                                  : ''
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-ink">
                                  {part?.description || item.part_code}
                                  {part?.is_optional &&
                                    !(part.description || '').toLowerCase().includes('[opcional]') && (
                                      <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                                        (opcional)
                                      </span>
                                    )}
                                </p>
                                <p className="font-mono text-[11px] text-ink-muted">
                                  {item.part_code} · Unitário:{' '}
                                  {part ? formatBRL(part.price) : 'R$ 0,00'}
                                  {part?.unit === 'ML' ? ' / 100ml' : ''}
                                  {oilMeta?.isEngineOil &&
                                    oilMeta.saleMode === 'closed_bottle_1l' &&
                                    ` · ${oilMeta.bottles} ${oilMeta.bottles === 1 ? 'frasco' : 'frascos'} de 1L (${formatLitersPT(oilMeta.oilLiters)}L no motor${oilMeta.surplusMl > 0 ? ` + ${oilMeta.surplusMl}ml sobra` : ''})`}
                                </p>
                              </div>

                              <div className="flex items-center gap-3">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    ref={(el) => {
                                      qtyInputRefs.current[`${model.id}:${itemKey}`] = el;
                                    }}
                                    type="number"
                                    min={1}
                                    step={part?.unit === 'ML' ? 100 : 1}
                                    value={item.quantity}
                                    onChange={(e) =>
                                      handleQuantityChange(model.id, origIdx, Number(e.target.value))
                                    }
                                    aria-label={`Quantidade de ${part?.description || item.part_code}`}
                                    className={`w-20 rounded-lg border px-2.5 py-1.5 text-right text-xs font-semibold text-ink tabular-nums focus:outline-none ${
                                      isHighlighted
                                        ? 'border-brand bg-brand-soft ring-2 ring-brand/45'
                                        : 'border-border bg-card focus:border-brand'
                                    }`}
                                  />
                                  <span className="min-w-[28px] text-[11px] font-semibold text-ink-muted">
                                    {part?.unit || 'UN'}
                                  </span>
                                </div>

                                <span className="w-24 text-right text-xs font-bold text-ink tabular-nums">
                                  {formatBRL(lineTotal)}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(model.id, origIdx)}
                                  aria-label="Remover peça"
                                  className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand-text"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}

                  {duplicateNotice?.modelId === model.id && (
                    <div
                      role="alert"
                      className={`mt-3 flex items-start justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                        duplicateNotice.isError
                          ? 'border-brand/45 bg-brand-soft text-brand-text'
                          : 'border-border bg-card text-ink'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                        <span className="font-semibold leading-snug">
                          {duplicateNotice.message}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDuplicateNotice(null)}
                        aria-label="Fechar aviso"
                        className="rounded p-0.5 text-ink-muted transition-colors hover:bg-surface-neutral hover:text-ink"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Add Part Row + Save */}
                  <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="flex flex-1 items-center gap-2">
                      <select
                        value={addPartCodeByModel[model.id] || sortedParts[0]?.code || ''}
                        onChange={(e) =>
                          setAddPartCodeByModel((prev) => ({
                            ...prev,
                            [model.id]: e.target.value,
                          }))
                        }
                        className="w-full max-w-sm rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                      >
                        {sortedParts.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.code} — {p.description} ({formatBRL(p.price)}
                            {p.unit === 'ML' ? '/100ml' : `/${p.unit}`})
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => handleAddItem(model.id)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-on-ink transition-opacity hover:opacity-90"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="text-right text-xs tabular-nums">
                        <p className="font-bold text-ink">
                          Total: {formatBRL(totalWithOptionals)}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          Sem opcionais: {formatBRL(totalWithoutOptionals)}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={savingModelId === model.id || !parsedTmo.valid}
                        onClick={() => handleSaveModelRevision(model.id)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60 ${
                          !autoSaveEnabled && dirtyModelIds.includes(model.id)
                            ? 'ring-2 ring-brand/40 ring-offset-2'
                            : ''
                        }`}
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingModelId === model.id ? 'Salvando...' : 'Salvar'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal de confirmação: Excluir todas as peças de UM modelo nesta revisão */}
      {confirmClearModel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          onClick={() => !clearingSingleModel && setConfirmClearModel(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-brand-text">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h3 className="font-display text-base font-bold text-ink">
                  Excluir todas as peças do modelo?
                </h3>
              </div>
              <button
                type="button"
                disabled={clearingSingleModel}
                onClick={() => setConfirmClearModel(null)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-neutral"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              Esta ação removerá todas as{' '}
              <strong className="text-ink">{confirmClearModel.count} peças</strong> de{' '}
              <strong className="text-ink">{confirmClearModel.name}</strong> apenas na{' '}
              <strong className="text-ink">{selectedRev}ª revisão</strong>. O TMO e as demais revisões permanecerão intactos.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={clearingSingleModel}
                onClick={() => setConfirmClearModel(null)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={clearingSingleModel}
                onClick={() => void handleConfirmClearSingleModel()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {clearingSingleModel ? 'Excluindo...' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação: Excluir peças de TODOS os modelos na revisão atual */}
      {confirmClearAllOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          onClick={() => !clearingAllModels && setConfirmClearAllOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-brand-text">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h3 className="font-display text-base font-bold text-ink">
                  Excluir peças de todos os modelos?
                </h3>
              </div>
              <button
                type="button"
                disabled={clearingAllModels}
                onClick={() => setConfirmClearAllOpen(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-neutral"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              Você está prestes a apagar todos os{' '}
              <strong className="text-ink">
                {activeRevPartsCountAllModels} vínculos de peças
              </strong>{' '}
              de todos os modelos apenas na{' '}
              <strong className="text-ink">{selectedRev}ª revisão</strong>. O cadastro base de peças, as demais revisões (1ª a 7ª) e os valores de TMO não serão apagados.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={clearingAllModels}
                onClick={() => setConfirmClearAllOpen(false)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={clearingAllModels}
                onClick={() => void handleConfirmClearAllModels()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {clearingAllModels ? 'Excluindo...' : `Limpar ${selectedRev}ª revisão`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
