import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, RefreshCw, Search, Trash2 } from 'lucide-react';
import { Part, PriceMode, PriceSyncLogResult, STANDARD_PART_UNITS } from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import { comparePartCodes, comparePartNamesPT, formatBRL, formatDateTimeBR } from '../../utils/pricing';

import { saveGestorDraftCache } from '../../utils/gestorBackup';

interface TabPricesPartsProps {
  parts: Part[];
  lastSync: string;
  lastSyncLog?: PriceSyncLogResult | null;
  onSaved: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg?: string) => void;
}

interface EditablePart extends Part {
  original_code: string;
}

const CUSTOM_UNIT_VALUE = '__CUSTOM__';

function isStandardUnit(unit: string): boolean {
  return (STANDARD_PART_UNITS as readonly string[]).includes(unit);
}

export function TabPricesParts({
  parts,
  lastSync,
  lastSyncLog = null,
  onSaved,
  onToast,
  autoSaveEnabled = true,
  onDirtyChange,
  onAutoSaveStart,
  onAutoSaveComplete,
  onAutoSaveError,
}: TabPricesPartsProps) {
  const [rows, setRows] = useState<EditablePart[]>([]);
  const [customModeByRow, setCustomModeByRow] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncLog, setSyncLog] = useState<PriceSyncLogResult | null>(lastSyncLog);
  const [logExpanded, setLogExpanded] = useState(true);
  const [savingBatch, setSavingBatch] = useState(false);
  const [adding, setAdding] = useState(false);

  // New part form
  const [newCode, setNewCode] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newUnitSelect, setNewUnitSelect] = useState<string>('UN');
  const [newCustomUnit, setNewCustomUnit] = useState<string>('');
  const [newQty, setNewQty] = useState('1');
  const [newPrice, setNewPrice] = useState('');
  const [newMode, setNewMode] = useState<PriceMode>('auto');
  const [newOptional, setNewOptional] = useState(false);
  const [newRecommendationDesc, setNewRecommendationDesc] = useState('');

  useEffect(() => {
    setRows(parts.map((p) => ({ ...p, original_code: p.code })));
    const nextCustomMode: Record<string, boolean> = {};
    for (const p of parts) {
      if (!isStandardUnit(p.unit)) {
        nextCustomMode[p.code] = true;
      }
    }
    setCustomModeByRow(nextCustomMode);
  }, [parts]);

  useEffect(() => {
    if (lastSyncLog) {
      setSyncLog((prev) => {
        if (!prev) return lastSyncLog;
        if (lastSyncLog.timestamp && lastSyncLog.timestamp >= prev.timestamp) {
          return lastSyncLog;
        }
        return prev;
      });
    }
  }, [lastSyncLog]);

  const isDirty = useMemo(() => {
    if (rows.length !== parts.length) return true;
    return rows.some((r, idx) => {
      const orig = parts[idx];
      if (!orig) return true;
      const rFallback =
        r.manual_fallback_price !== null && r.manual_fallback_price !== undefined
          ? Number(r.manual_fallback_price)
          : null;
      const oFallback =
        orig.manual_fallback_price !== null && orig.manual_fallback_price !== undefined
          ? Number(orig.manual_fallback_price)
          : null;
      return (
        r.code !== orig.code ||
        r.description !== orig.description ||
        r.unit !== orig.unit ||
        Number(r.price) !== Number(orig.price) ||
        rFallback !== oFallback ||
        r.mode !== orig.mode ||
        Boolean(r.is_optional) !== Boolean(orig.is_optional) ||
        (r.descricao_recomendacao || '') !== (orig.descricao_recomendacao || '')
      );
    });
  }, [rows, parts]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!autoSaveEnabled || !isDirty || savingBatch) return;
    const allValid = rows.every((r) => r.code.trim() && r.description.trim() && r.unit.trim());
    if (!allValid) return;

    const timer = setTimeout(async () => {
      onAutoSaveStart?.();
      saveGestorDraftCache('precos', rows);
      try {
        const res = await adminFetch('/api/admin/parts/batch', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            changes: rows.map((r) => ({
              original_code: r.original_code,
              code: r.code,
              description: r.description,
              unit: r.unit.trim().toUpperCase(),
              price: Number(r.price),
              manual_fallback_price:
                r.manual_fallback_price !== null &&
                r.manual_fallback_price !== undefined &&
                Number(r.manual_fallback_price) > 0
                  ? Number(r.manual_fallback_price)
                  : null,
              mode: r.mode,
              is_optional: r.is_optional,
              descricao_recomendacao: r.descricao_recomendacao || '',
            })),
          }),
        });
        if (!res.ok) throw new Error('Erro ao salvar preços.');
        await onSaved();
        onAutoSaveComplete?.();
      } catch {
        onAutoSaveError?.('Erro ao salvar — tente novamente');
      }
    }, 850);

    return () => clearTimeout(timer);
  }, [
    autoSaveEnabled,
    isDirty,
    savingBatch,
    rows,
    onSaved,
    onAutoSaveStart,
    onAutoSaveComplete,
    onAutoSaveError,
  ]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = !q
      ? rows
      : rows.filter(
          (r) =>
            r.code.toLowerCase().includes(q) ||
            r.description.toLowerCase().includes(q)
        );
    return [...matched].sort((a, b) => {
      const codeA = a.original_code || a.code;
      const codeB = b.original_code || b.code;
      const byCode = comparePartCodes(codeA, codeB);
      return byCode !== 0 ? byCode : comparePartNamesPT(a.description, b.description);
    });
  }, [rows, search]);

  const updateRow = (originalCode: string, patch: Partial<EditablePart>) => {
    setRows((prev) =>
      prev.map((r) => (r.original_code === originalCode ? { ...r, ...patch } : r))
    );
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await adminFetch('/api/admin/prices/sync', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: PriceSyncLogResult;
      };
      if (data.result) {
        setSyncLog(data.result);
        setLogExpanded(true);
      }
      await onSaved();
      if (!res.ok || data.result?.success === false) {
        onToast(
          'error',
          data.result?.message || data.error || `Falha na sincronização (HTTP ${res.status}).`
        );
        return;
      }
      onToast('success', data.result?.message || 'Sincronização executada.');
    } catch {
      onToast('error', 'Erro ao sincronizar preços com o MicroWork.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCreatePart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newDesc.trim()) {
      onToast('error', 'Preencha Código Honda e Descrição.');
      return;
    }

    const effectiveUnit =
      newUnitSelect === CUSTOM_UNIT_VALUE
        ? newCustomUnit.trim().toUpperCase()
        : newUnitSelect;

    if (!effectiveUnit) {
      onToast('error', 'Informe a unidade personalizada (ex.: CX, PCT, CM).');
      return;
    }

    setAdding(true);
    try {
      const initialPrice = Number(String(newPrice).replace(',', '.')) || 0;
      const res = await adminFetch('/api/admin/parts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: newCode.trim(),
          description: newDesc.trim(),
          unit: effectiveUnit,
          default_qty: Number(newQty) || 1,
          price: initialPrice,
          manual_fallback_price: initialPrice > 0 ? initialPrice : null,
          mode: newMode,
          is_optional: newOptional,
          descricao_recomendacao: newOptional ? newRecommendationDesc.trim() : '',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao adicionar peça.');
      setNewCode('');
      setNewDesc('');
      setNewUnitSelect('UN');
      setNewCustomUnit('');
      setNewQty('1');
      setNewPrice('');
      setNewMode('auto');
      setNewOptional(false);
      setNewRecommendationDesc('');
      await onSaved();
      onToast('success', 'Nova peça / insumo adicionada ao catálogo.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao adicionar.');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveBatch = async () => {
    const emptyUnitRow = rows.find((r) => !r.unit.trim());
    if (emptyUnitRow) {
      onToast(
        'error',
        `Informe a unidade personalizada para a peça ${emptyUnitRow.code}.`
      );
      return;
    }

    setSavingBatch(true);
    try {
      const res = await adminFetch('/api/admin/parts/batch', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          changes: rows.map((r) => ({
            original_code: r.original_code,
            code: r.code,
            description: r.description,
            unit: r.unit.trim().toUpperCase(),
            price: Number(r.price),
            manual_fallback_price:
              r.manual_fallback_price !== null &&
              r.manual_fallback_price !== undefined &&
              Number(r.manual_fallback_price) > 0
                ? Number(r.manual_fallback_price)
                : null,
            mode: r.mode,
            is_optional: r.is_optional,
            descricao_recomendacao: r.descricao_recomendacao || '',
          })),
        }),
      });
      if (!res.ok) throw new Error('Erro ao salvar alterações.');
      await onSaved();
      onToast('success', 'Preços e peças atualizados com sucesso.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleApplyContingencyRow = async (targetRow: EditablePart) => {
    const fallbackVal = Number(targetRow.manual_fallback_price || 0);
    if (!Number.isFinite(fallbackVal) || fallbackVal <= 0) {
      onToast('error', 'Informe um preço de contingência válido antes de aplicar.');
      return;
    }

    setSavingBatch(true);
    try {
      const res = await adminFetch('/api/admin/parts/batch', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          changes: [
            {
              original_code: targetRow.original_code,
              code: targetRow.code,
              description: targetRow.description,
              unit: targetRow.unit.trim().toUpperCase() || 'UN',
              price: fallbackVal,
              manual_fallback_price: fallbackVal,
              apply_contingency: true,
              mode: targetRow.mode,
              is_optional: targetRow.is_optional,
              descricao_recomendacao: targetRow.descricao_recomendacao || '',
            },
          ],
        }),
      });
      if (!res.ok) throw new Error('Erro ao aplicar preço de contingência.');
      await onSaved();
      onToast(
        'success',
        `Preço de contingência (${formatBRL(fallbackVal)}) aplicado em ${targetRow.code}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao aplicar contingência.');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleDeletePart = async (code: string) => {
    try {
      const res = await adminFetch(`/api/admin/parts/${encodeURIComponent(code)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Erro ao remover peça.');
      await onSaved();
      onToast('success', 'Peça removida do catálogo.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao excluir.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Preços das peças
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Origem: MicroWork. Última atualização: {formatDateTimeBR(lastSync)}
          </p>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={handleSyncNow}
          className="inline-flex items-center gap-2 self-start rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Atualizando...' : 'Atualizar agora'}
        </button>
      </div>

      {/* Log detalhado da sincronização MicroWork */}
      {syncLog && (
        <div
          className={`rounded-2xl border p-4 text-xs ${
            syncLog.success
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-100'
              : 'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {syncLog.success ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="font-bold">
                Relatório da última sincronização ({formatDateTimeBR(syncLog.timestamp)})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold tabular-nums">
                Atualizadas: {syncLog.updatedCount}
              </span>
              <span className="text-ink-muted tabular-nums">
                Preservadas: {syncLog.preservedCount}
              </span>
              {typeof syncLog.manualCount === 'number' && syncLog.manualCount > 0 && (
                <span className="text-ink-muted tabular-nums">
                  Manuais: {syncLog.manualCount}
                </span>
              )}
              {typeof syncLog.contingencyCount === 'number' && syncLog.contingencyCount > 0 && (
                <span className="font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                  Em contingência: {syncLog.contingencyCount}
                </span>
              )}
              <button
                type="button"
                onClick={() => setLogExpanded((v) => !v)}
                className="inline-flex items-center gap-1 font-semibold hover:underline"
              >
                {logExpanded ? 'Ocultar detalhes' : 'Ver detalhes'}
                {logExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <p className="mt-1.5 leading-relaxed">{syncLog.message}</p>

          {logExpanded && (
            <div className="mt-3 space-y-2.5 border-t border-black/10 pt-3 dark:border-white/10">
              {syncLog.contingencyCodes && syncLog.contingencyCodes.length > 0 && (
                <div>
                  <p className="font-semibold text-amber-800 dark:text-amber-200">
                    Peças operando em modo contingência ({syncLog.contingencyCodes.length}):
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] break-words">
                    {syncLog.contingencyCodes.join(', ')}
                  </p>
                </div>
              )}

              {syncLog.notFoundCodes && syncLog.notFoundCodes.length > 0 && (
                <div>
                  <p className="font-semibold">
                    Não encontradas no ERP MicroWork ({syncLog.notFoundCodes.length}):
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] break-words">
                    {syncLog.notFoundCodes.join(', ')}
                  </p>
                </div>
              )}

              {syncLog.companyNotFoundCodes && syncLog.companyNotFoundCodes.length > 0 && (
                <div>
                  <p className="font-semibold">
                    Sem registro para a empresa configurada ({syncLog.companyNotFoundCodes.length}):
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] break-words">
                    {syncLog.companyNotFoundCodes.join(', ')}
                  </p>
                </div>
              )}

              {syncLog.zeroOrNullCodes && syncLog.zeroOrNullCodes.length > 0 && (
                <div>
                  <p className="font-semibold">
                    Com ValorBaseVenda zerado ou nulo no ERP ({syncLog.zeroOrNullCodes.length}):
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] break-words">
                    {syncLog.zeroOrNullCodes.join(', ')}
                  </p>
                </div>
              )}

              {syncLog.errorDetails && syncLog.errorDetails.length > 0 && (
                <div>
                  <p className="font-semibold">
                    Erros na consulta ({syncLog.errorDetails.length}):
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                    {syncLog.errorDetails.map((errItem, idx) => (
                      <li key={`${errItem.code}-${idx}`}>
                        <span className="font-mono font-semibold">{errItem.code}</span>:{' '}
                        {errItem.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {syncLog.updatedCodes && syncLog.updatedCodes.length > 0 && (
                <div>
                  <p className="font-semibold">
                    Códigos atualizados ({syncLog.updatedCodes.length}):
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] break-words">
                    {syncLog.updatedCodes.join(', ')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Card Nova peça / insumo */}
      <form
        onSubmit={handleCreatePart}
        className="rounded-2xl border border-border bg-card p-5"
      >
        <h2 className="text-sm font-bold text-ink">Nova peça / insumo</h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="block text-[11px] font-semibold text-ink-muted">
              Código Honda
            </label>
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Ex.: 90401KRMR20"
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-ink-muted">
              Descrição da peça
            </label>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Ex.: Arruela Plana 12mm"
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-ink-muted">
              Unidade
            </label>
            <select
              value={newUnitSelect}
              onChange={(e) => setNewUnitSelect(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
            >
              {STANDARD_PART_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u === 'ML' ? 'ML (preço por 100ml)' : u}
                </option>
              ))}
              <option value={CUSTOM_UNIT_VALUE}>Outro...</option>
            </select>
            {newUnitSelect === CUSTOM_UNIT_VALUE && (
              <input
                type="text"
                maxLength={16}
                value={newCustomUnit}
                onChange={(e) => setNewCustomUnit(e.target.value.toUpperCase())}
                placeholder="Ex.: CX, PCT, CM"
                className="mt-1.5 w-full rounded-xl border border-brand/40 bg-brand-soft/60 px-3 py-1.5 font-mono text-xs font-semibold uppercase text-ink placeholder:normal-case focus:border-brand focus:outline-none"
              />
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-ink-muted">
              Qtd. padrão
            </label>
            <input
              type="number"
              min={1}
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-ink-muted">
              Valor inicial / Contingência (R$)
            </label>
            <input
              type="number"
              step="0.01"
              min={0}
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="0,00"
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink-muted">Modo:</span>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value as PriceMode)}
                  className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                >
                  <option value="auto">Automático (MicroWork)</option>
                  <option value="manual">Manual</option>
                </select>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={newOptional}
                  onChange={(e) => setNewOptional(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-brand"
                />
                Opcional / Recomendado (item opcional no orçamento)
              </label>
            </div>

            <button
              type="submit"
              disabled={adding}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {adding ? 'Adicionando...' : 'Adicionar Nova Peça / Insumo'}
            </button>
          </div>

          {newOptional && (
            <div className="rounded-xl border border-border/80 bg-surface/60 p-3">
              <label className="block text-[11px] font-semibold text-ink">
                Finalidade / Motivo da recomendação{' '}
                <span className="font-normal text-ink-muted">(exibido no FAQ público)</span>
              </label>
              <input
                type="text"
                maxLength={600}
                value={newRecommendationDesc}
                onChange={(e) => setNewRecommendationDesc(e.target.value)}
                placeholder="Ex.: Reduz o atrito interno do motor e aumenta a durabilidade das peças."
                className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
            </div>
          )}
        </div>
      </form>

      {/* Card da tabela */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 p-4">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código ou nome da peça..."
              className="w-full rounded-xl border border-border bg-card py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-4">
            <span className="text-xs font-medium text-ink-muted tabular-nums">
              {filteredRows.length} de {rows.length} peça(s)
            </span>

            <button
              type="button"
              disabled={!isDirty || savingBatch}
              onClick={handleSaveBatch}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                isDirty
                  ? `bg-brand text-on-brand hover:bg-brand-hover ${
                      !autoSaveEnabled ? 'ring-2 ring-brand/40 ring-offset-2' : ''
                    }`
                  : 'cursor-not-allowed bg-surface-neutral text-ink-muted'
              }`}
            >
              {savingBatch ? 'Salvando...' : 'Salvar Alterações'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-surface text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                <th className="px-4 py-3">CÓDIGO</th>
                <th className="px-4 py-3">DESCRIÇÃO</th>
                <th className="px-3 py-3">UN.</th>
                <th className="px-4 py-3 text-right">VALOR ATIVO (R$)</th>
                <th className="px-3 py-3">MODO</th>
                <th className="px-3 py-3 text-right">AUTO (ERP)</th>
                <th className="px-3 py-3 text-right">CONTINGÊNCIA (R$)</th>
                <th className="px-3 py-3">SITUAÇÃO</th>
                <th className="px-3 py-3 text-center"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {filteredRows.map((row) => {
                const isCustom =
                  Boolean(customModeByRow[row.original_code]) || !isStandardUnit(row.unit);
                const selectVal = isCustom ? CUSTOM_UNIT_VALUE : row.unit;
                const isContingencyActive = /conting[êe]ncia/i.test(row.sync_status || '');
                const hasValidFallback =
                  row.manual_fallback_price !== null &&
                  row.manual_fallback_price !== undefined &&
                  Number(row.manual_fallback_price) > 0;

                return (
                  <tr
                    key={row.original_code}
                    className={
                      isContingencyActive
                        ? 'bg-amber-50/35 hover:bg-amber-50/55 dark:bg-amber-950/15 dark:hover:bg-amber-950/25'
                        : 'hover:bg-surface/60'
                    }
                  >
                    <td className="px-4 py-2.5 align-top">
                      <input
                        type="text"
                        value={row.code}
                        onChange={(e) =>
                          updateRow(row.original_code, { code: e.target.value })
                        }
                        className="w-32 rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                      />
                    </td>
                    <td className="px-4 py-2.5 align-top">
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) =>
                          updateRow(row.original_code, { description: e.target.value })
                        }
                        className="w-full min-w-[200px] rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                      />
                      <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                        <input
                          type="checkbox"
                          checked={row.is_optional}
                          onChange={(e) =>
                            updateRow(row.original_code, { is_optional: e.target.checked })
                          }
                          className="h-3 w-3 rounded accent-brand"
                        />
                        <span>Opcional / Recomendado</span>
                      </label>
                      {row.is_optional && (
                        <div className="mt-1.5">
                          <label className="block text-[10px] font-semibold text-ink-muted">
                            Finalidade / Motivo da recomendação
                          </label>
                          <input
                            type="text"
                            maxLength={600}
                            value={row.descricao_recomendacao || ''}
                            onChange={(e) =>
                              updateRow(row.original_code, {
                                descricao_recomendacao: e.target.value,
                              })
                            }
                            placeholder="Ex.: Reduz o atrito interno do motor e aumenta a durabilidade das peças."
                            className="mt-0.5 w-full min-w-[220px] rounded-lg border border-border bg-surface/60 px-2.5 py-1 text-[11px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-card focus:outline-none"
                          />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <div className="flex flex-col gap-1">
                        <select
                          value={selectVal}
                          onChange={(e) => {
                            const chosen = e.target.value;
                            if (chosen === CUSTOM_UNIT_VALUE) {
                              setCustomModeByRow((prev) => ({
                                ...prev,
                                [row.original_code]: true,
                              }));
                              if (isStandardUnit(row.unit)) {
                                updateRow(row.original_code, { unit: '' });
                              }
                            } else {
                              setCustomModeByRow((prev) => ({
                                ...prev,
                                [row.original_code]: false,
                              }));
                              updateRow(row.original_code, { unit: chosen });
                            }
                          }}
                          className="w-24 rounded-lg border border-border bg-card px-2 py-1.5 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                        >
                          {STANDARD_PART_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                          <option value={CUSTOM_UNIT_VALUE}>Outro...</option>
                        </select>
                        {isCustom && (
                          <input
                            type="text"
                            maxLength={16}
                            value={row.unit}
                            onChange={(e) =>
                              updateRow(row.original_code, {
                                unit: e.target.value.toUpperCase(),
                              })
                            }
                            placeholder="Ex.: CX"
                            className="w-24 rounded-lg border border-brand/40 bg-brand-soft/60 px-2 py-1 font-mono text-[11px] font-semibold uppercase text-ink placeholder:normal-case focus:border-brand focus:outline-none"
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 align-top text-right">
                      <div className="inline-flex items-center rounded-lg border border-border bg-card px-2.5 py-1.5">
                        <span className="mr-1.5 text-[11px] font-semibold text-ink-muted">
                          R$
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.price}
                          onChange={(e) =>
                            updateRow(row.original_code, { price: Number(e.target.value) })
                          }
                          className="w-20 bg-transparent text-right font-mono text-xs font-semibold text-ink tabular-nums focus:outline-none"
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <select
                        value={row.mode}
                        onChange={(e) =>
                          updateRow(row.original_code, { mode: e.target.value as PriceMode })
                        }
                        className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                      >
                        <option value="auto">Automático</option>
                        <option value="manual">Manual</option>
                      </select>
                    </td>
                    <td className="px-3 py-3 align-top text-right font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                      {row.microwork_price !== null ? formatBRL(row.microwork_price) : '–'}
                    </td>
                    <td className="px-3 py-2.5 align-top text-right">
                      <div className="inline-flex flex-col items-end gap-1">
                        <div className="inline-flex items-center gap-1">
                          <div className="inline-flex items-center rounded-lg border border-border bg-card px-2 py-1.5">
                            <span className="mr-1 text-[11px] font-semibold text-ink-muted">
                              R$
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              placeholder="0,00"
                              aria-label={`Preço manual de contingência para ${row.code}`}
                              value={
                                row.manual_fallback_price !== null &&
                                row.manual_fallback_price !== undefined
                                  ? row.manual_fallback_price
                                  : ''
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateRow(row.original_code, {
                                  manual_fallback_price: raw === '' ? null : Number(raw),
                                });
                              }}
                              className="w-20 bg-transparent text-right font-mono text-xs font-medium text-ink tabular-nums focus:outline-none"
                            />
                          </div>
                          {hasValidFallback && (
                            <button
                              type="button"
                              disabled={savingBatch}
                              onClick={() => void handleApplyContingencyRow(row)}
                              title="Aplicar preço manual de contingência como valor ativo sem sair do modo Automático"
                              className="rounded-lg border border-border bg-surface px-2 py-1.5 text-[11px] font-semibold text-ink transition-colors hover:border-amber-400 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-50 dark:hover:bg-amber-950/40 dark:hover:text-amber-200 whitespace-nowrap cursor-pointer"
                            >
                              Usar
                            </button>
                          )}
                        </div>
                        <span className="text-[10px] text-ink-muted tabular-nums whitespace-nowrap">
                          {hasValidFallback
                            ? row.manual_fallback_updated_at
                              ? `Salvo: ${formatDateTimeBR(row.manual_fallback_updated_at)}`
                              : 'Contingência salva'
                            : 'Sem fallback'}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 align-top text-xs text-ink-muted min-w-[165px]">
                      {isContingencyActive ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 whitespace-nowrap">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            Contingência
                          </span>
                          <div className="text-[11px] leading-snug text-amber-900/90 dark:text-amber-200/90">
                            {row.sync_status}
                          </div>
                        </div>
                      ) : (
                        <span>{row.sync_status || '—'}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top text-center">
                      <button
                        type="button"
                        onClick={() => handleDeletePart(row.original_code)}
                        aria-label="Excluir peça"
                        className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand-text"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t border-border/70 bg-surface px-4 py-3 text-xs text-ink-muted">
          Preços válidos do MicroWork (ValorBaseVenda) são espelhados automaticamente na coluna de Contingência. Em caso de falha na API, o último preço salvo entra em operação sem zerar o catálogo. Peças em modo Manual nunca são sobrescritas.
        </div>
      </div>
    </div>
  );
}
