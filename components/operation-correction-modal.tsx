"use client";

import { AlertTriangle, CalendarDays, CheckCircle2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { FormSection } from "@/components/operation-form-modal";
import { getOperationFormSchema } from "@/lib/client/operations-api";

import { getApiErrorMessage } from "@/lib/client/api-client";
import {
  getPurchaseCostCorrectionPreview,
  getExpiryCorrectionPreview,
  requestPurchaseCostCorrection,
  requestExpiryCorrection,
  getSimpleOperationCorrectionPreview,
  requestSimpleOperationCorrection
} from "@/lib/client/operational-commands-api";
import type {
  ExpiryCorrectionPreviewResult,
  PurchaseCostCorrectionPreviewResult,
  SimpleOperationCorrectionPreviewResult
} from "@/lib/contracts/operational-commands";
import type { OperationDraft, OperationFormField, OperationFormSchema } from "@/lib/contracts/operations";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function OperationCorrectionModal({ open, onClose }: Props) {
  const [kind, setKind] = useState<"INVENTORY_EXPIRY" | "PURCHASE_COST" | "SIMPLE_OPERATION">("INVENTORY_EXPIRY");
  const [lotId, setLotId] = useState("");
  const [preview, setPreview] = useState<ExpiryCorrectionPreviewResult | null>(null);
  const [purchasePreview, setPurchasePreview] = useState<PurchaseCostCorrectionPreviewResult | null>(null);
  const [simplePreview, setSimplePreview] = useState<SimpleOperationCorrectionPreviewResult | null>(null);
  const [simpleSchema, setSimpleSchema] = useState<OperationFormSchema | null>(null);
  const [simpleDraft, setSimpleDraft] = useState<OperationDraft>({});
  const [newExpiry, setNewExpiry] = useState("");
  const [newUnitCost, setNewUnitCost] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!open) {
      setLotId("");
      setPreview(null);
      setPurchasePreview(null);
      setSimplePreview(null);
      setSimpleSchema(null);
      setSimpleDraft({});
      setNewExpiry("");
      setNewUnitCost("");
      setReason("");
      setBusy(false);
      setError("");
      setSuccess("");
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  useEffect(() => {
    if (!open || !simplePreview) return;
    let active = true;
    setSimpleSchema(null);
    void getOperationFormSchema({
      purpose: "correction", schemaMode: "FULL", cacheMode: "reload",
      operationType: simplePreview.operation.type,
      category: String(simpleDraft.category ?? simplePreview.operation.category),
      article: String(simpleDraft.article ?? simplePreview.operation.article)
    }).then(schema => {
      if (!active) return;
      const editableKeys = new Set(["date", "account", "type", "category", "article", "doctor", "patient", "unitPrice", "quantity", "amount", "comment"]);
      setSimpleSchema({ ...schema, sections: schema.sections.map(section => ({
        ...section,
        fields: section.fields
          .filter(field => editableKeys.has(field.key))
          .map(field => field.key === "type" ? { ...field, enabled: false } : field)
      })).filter(section => section.visible && section.fields.length > 0) });
    }).catch(cause => {
      if (active) setError(getApiErrorMessage(cause, "Не вдалося завантажити поля з доменної схеми."));
    });
    return () => { active = false; };
  }, [open, simplePreview, simpleDraft.category, simpleDraft.article]);

  if (!open) return null;

  async function loadPreview() {
    const normalized = lotId.trim();
    if (!normalized) {
      setError("Вкажіть точний ID партії.");
      return;
    }
    setBusy(true);
    setError("");
    setPreview(null);
    setPurchasePreview(null);
    setSimplePreview(null);
    setSuccess("");
    try {
      if (kind === "INVENTORY_EXPIRY") {
        const result = await getExpiryCorrectionPreview(normalized);
        setPreview(result);
        setNewExpiry(result.expiryDate);
      } else if (kind === "PURCHASE_COST") {
        const cost = Number(newUnitCost);
        if (!Number.isFinite(cost) || cost <= 0) {
          setError("Вкажіть нову собівартість понад нуль.");
          return;
        }
        setPurchasePreview(await getPurchaseCostCorrectionPreview({
          kind: "PURCHASE_COST", operationId: normalized, newUnitCost: cost
        }));
      } else {
        const result = await getSimpleOperationCorrectionPreview(normalized);
        setSimplePreview(result);
        setSimpleDraft({ date: result.operation.date, account: result.operation.account,
          type: result.operation.type, category: result.operation.category, article: result.operation.article,
          doctor: result.operation.doctor ?? "", patient: result.operation.patientId ?? "",
          unitPrice: result.operation.unitPrice ?? "", quantity: result.operation.quantity ?? "",
          amount: result.operation.amount, comment: result.operation.comment ?? "" });
      }
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Не вдалося перевірити партію."));
    } finally {
      setBusy(false);
    }
  }

  async function applyCorrection() {
    if (simplePreview) {
      if (!reason.trim()) { setError("Вкажіть причину корекції."); return; }
      setBusy(true); setError("");
      try {
        const result = await requestSimpleOperationCorrection({
          input: {
            kind: "SIMPLE_OPERATION", operationId: simplePreview.operationId,
            expectedChecksum: simplePreview.checksum, reason: reason.trim(),
            operation: {
              date: String(simpleDraft.date ?? ""), account: String(simpleDraft.account ?? ""),
              type: simplePreview.operation.type, category: String(simpleDraft.category ?? ""),
              article: String(simpleDraft.article ?? ""), doctor: String(simpleDraft.doctor ?? ""),
              patientId: String(simpleDraft.patient ?? ""), unitPrice: simpleDraft.unitPrice as number | string | null,
              quantity: simpleDraft.quantity as number | string | null, amount: simpleDraft.amount as number | string,
              comment: String(simpleDraft.comment ?? "")
            }
          },
          idempotencyKey: `profin-simple-correction-${crypto.randomUUID()}`
        });
        setSuccess(`Операцію ${result.result.operationId} скориговано. Змінено полів: ${result.result.changedFieldCount}. Аудит: ${result.result.eventId}.`);
        setSimplePreview(null); setSimpleSchema(null); setSimpleDraft({}); setLotId(""); setReason("");
      } catch (cause) { setError(getApiErrorMessage(cause, "Не вдалося скоригувати операцію.")); }
      finally { setBusy(false); }
      return;
    }
    if (!preview && !purchasePreview) return;
    if (purchasePreview) {
      if (!reason.trim()) {
        setError("Вкажіть причину корекції.");
        return;
      }
      setBusy(true);
      setError("");
      try {
        const result = await requestPurchaseCostCorrection({
          input: {
            kind: "PURCHASE_COST",
            operationId: purchasePreview.operationId,
            expectedChecksum: purchasePreview.checksum,
            newUnitCost: purchasePreview.newUnitCost,
            reason: reason.trim()
          },
          idempotencyKey: `profin-purchase-cost-correction-${crypto.randomUUID()}`
        });
        setSuccess(`Собівартість закупки ${result.result.operationId} змінено. Оновлено клітинок: ${result.result.changedCellCount}. Подія аудиту: ${result.result.eventId}.`);
        setPurchasePreview(null);
        setLotId("");
        setNewUnitCost("");
        setReason("");
      } catch (cause) {
        setError(getApiErrorMessage(cause, "Не вдалося виконати корекцію собівартості."));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!preview) return;
    if (!newExpiry || !reason.trim()) {
      setError("Вкажіть новий термін і причину корекції.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await requestExpiryCorrection({
        input: {
          kind: "INVENTORY_EXPIRY",
          lotId: preview.lotId,
          expectedExpiry: preview.expiryDate,
          newExpiry,
          reason: reason.trim()
        },
        idempotencyKey: `profin-expiry-correction-${crypto.randomUUID()}`
      });
      setSuccess(`Термін партії ${result.result.lotId} змінено на ${result.result.newExpiry}. Запис аудиту: ${result.result.eventId}.`);
      setPreview(null);
      setPurchasePreview(null);
      setLotId("");
      setNewExpiry("");
      setReason("");
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Не вдалося виконати корекцію."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cancel-modal-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="cancel-modal" role="dialog" aria-modal="true" aria-labelledby="operation-correction-title">
        <header className="cancel-modal-header">
          <div className="cancel-modal-heading">
            <span className="cancel-modal-icon correction-modal-icon"><CalendarDays size={21} /></span>
            <div>
              <span className="cancel-modal-eyebrow correction-modal-eyebrow">КОРЕКЦІЯ ОПЕРАЦІЙ</span>
              <h2 id="operation-correction-title">Корекція операцій</h2>
              <p>Термін прийнятої партії, собівартість закупки та незалежні доходи/витрати.</p>
            </div>
          </div>
          <button type="button" className="cancel-modal-close" aria-label="Закрити" disabled={busy} onClick={onClose}><X size={18} /></button>
        </header>

        {success ? (
          <div className="cancel-modal-success">
            <span className="cancel-success-icon"><CheckCircle2 size={30} /></span>
            <strong>Корекцію виконано</strong>
            <p>{success}</p>
            <button type="button" className="cancel-secondary-button" onClick={onClose}>Закрити</button>
          </div>
        ) : (
          <>
            <div className="cancel-modal-body">
              <label className="cancel-operation-field">
                <span>Тип корекції</span>
                <select value={kind} disabled={busy || Boolean(preview) || Boolean(purchasePreview) || Boolean(simplePreview)} onChange={event => {
                  setKind(event.target.value as "INVENTORY_EXPIRY" | "PURCHASE_COST" | "SIMPLE_OPERATION");
                  setLotId(""); setPreview(null); setPurchasePreview(null); setSimplePreview(null); setSimpleSchema(null); setSimpleDraft({}); setError("");
                }}>
                  <option value="INVENTORY_EXPIRY">Термін придатності партії</option>
                  <option value="PURCHASE_COST">Собівартість закупки</option>
                  <option value="SIMPLE_OPERATION">Дохід або витрата без залежних записів</option>
                </select>
              </label>
              {kind !== "SIMPLE_OPERATION" && <div className="cancel-modal-notice">
                <AlertTriangle size={19} />
                <div><strong>Перевірка перед записом</strong><span>{kind === "INVENTORY_EXPIRY" ? "Партія має бути прийнята в цій філії. Після перевірки введіть нову дату та причину; сервер перевірить, чи не змінилась партія." : "Для закупки перевірте ID та нову собівартість. Після перегляду плану змін додайте причину корекції."}</span></div>
              </div>}
              <label className="cancel-operation-field">
                <span>{kind === "INVENTORY_EXPIRY" ? "ID партії" : kind === "PURCHASE_COST" ? "ID закупки" : "ID операції"}</span>
                <input value={lotId} autoComplete="off" placeholder={kind === "INVENTORY_EXPIRY" ? "Введіть точний ID партії" : kind === "PURCHASE_COST" ? "Наприклад: L-2026..." : "PF-2026-..."} disabled={busy || Boolean(preview) || Boolean(purchasePreview) || Boolean(simplePreview)} onChange={event => { setLotId(event.target.value); setError(""); }} />
              </label>
              {kind === "PURCHASE_COST" && !purchasePreview && <label className="cancel-operation-field">
                <span>Нова собівартість одиниці</span>
                <input type="number" min="0.01" step="0.01" value={newUnitCost} disabled={busy} onChange={event => { setNewUnitCost(event.target.value); setError(""); }} />
              </label>}
              {!preview ? (
                !purchasePreview && !simplePreview && <button type="button" className="cancel-primary-button" disabled={busy || !lotId.trim() || (kind === "PURCHASE_COST" && !newUnitCost)} onClick={() => void loadPreview()}>
                  {busy ? "Перевіряю…" : kind === "INVENTORY_EXPIRY" ? "Перевірити партію" : kind === "PURCHASE_COST" ? "Перевірити закупку" : "Перевірити операцію"}
                </button>
              ) : (
                <>
                  <div className="correction-lot-summary">
                    <strong>{preview.inventoryName}</strong>
                    <span>{preview.inventoryType}{preview.series ? ` · Серія ${preview.series}` : ""}</span>
                    <span>Прийнято: {preview.acceptedQuantity}</span>
                    <span>Поточний термін: {preview.expiryDate}</span>
                  </div>
                  <label className="cancel-operation-field">
                    <span>Новий термін придатності</span>
                    <input type="date" value={newExpiry} disabled={busy} onChange={event => { setNewExpiry(event.target.value); setError(""); }} />
                  </label>
                  <label className="cancel-operation-field">
                    <span>Причина корекції</span>
                    <input value={reason} maxLength={500} disabled={busy} placeholder="Наприклад: виправлення дати з документа приймання" onChange={event => { setReason(event.target.value); setError(""); }} />
                  </label>
                  <button type="button" className="cancel-secondary-button" disabled={busy} onClick={() => { setPreview(null); setError(""); }}>Перевірити іншу партію</button>
                </>
              )}
              {purchasePreview && <>
                <div className="correction-lot-summary">
                  <strong>Закупка {purchasePreview.operationId}</strong>
                  <span>Філія: {purchasePreview.branchName}</span>
                  <span>Поточна собівартість: {purchasePreview.currentUnitCost}</span>
                  <span>Кількість закупки: {purchasePreview.currentQuantity}</span>
                  <span>Нова сума закупки: {purchasePreview.newPurchaseAmount}</span>
                  <span>Клітинок до оновлення: {purchasePreview.changeCount}</span>
                  {Object.entries(purchasePreview.changesBySheet).map(([sheet, count]) => <span key={sheet}>{sheet}: {count}</span>)}
                  {purchasePreview.warnings.map((warning, index) => <span key={`warning-${index}`}>Попередження: {warning}</span>)}
                  {purchasePreview.blockers.map((blocker, index) => <span className="correction-blocker" key={`blocker-${index}`}>Заблоковано: {blocker}</span>)}
                </div>
                {purchasePreview.canApply && <label className="cancel-operation-field">
                  <span>Причина корекції</span>
                  <input value={reason} maxLength={500} disabled={busy} onChange={event => { setReason(event.target.value); setError(""); }} />
                </label>}
                <button type="button" className="cancel-secondary-button" disabled={busy} onClick={() => { setPurchasePreview(null); setError(""); }}>Перевірити іншу закупку</button>
              </>}
              {simplePreview && <>
                <div className="correction-lot-summary">
                  <strong>Операція {simplePreview.operationId}</strong>
                  <span>Філія: {simplePreview.branchName}</span>
                  <span>Тип зафіксовано: {simplePreview.operation.type}</span>
                  <span>Сервер дозволяє корекцію лише без залежних складських записів.</span>
                </div>
                {!simpleSchema ? <p role="status">Завантажую актуальні поля для вибраної категорії та статті…</p> : simpleSchema.sections.filter(section => section.visible).map(section => (
                  <FormSection key={section.id} section={section} draft={simpleDraft} locked={busy || !simplePreview.canApply}
                    onFieldChange={(field: OperationFormField, value: string) => {
                      setSimpleDraft(current => ({ ...current, [field.key]: value }));
                      setError("");
                    }} />
                ))}
                <label className="cancel-operation-field"><span>Причина корекції</span>
                  <input value={reason} maxLength={500} disabled={busy} onChange={event => { setReason(event.target.value); setError(""); }} />
                </label>
                <button type="button" className="cancel-secondary-button" disabled={busy} onClick={() => { setSimplePreview(null); setSimpleSchema(null); setSimpleDraft({}); setError(""); }}>Перевірити іншу операцію</button>
              </>}
              {error && <div className="cancel-modal-error" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}
            </div>
            {(preview || purchasePreview?.canApply || (simplePreview?.canApply && simpleSchema)) && <footer className="cancel-modal-footer">
              <button type="button" className="cancel-secondary-button" disabled={busy} onClick={onClose}>Скасувати</button>
              <button type="button" className="cancel-primary-button" disabled={busy || !reason.trim() || (preview ? (!newExpiry || newExpiry === preview.expiryDate) : false) || (simplePreview ? (!simpleDraft.date || !simpleDraft.account || !simpleDraft.category || !simpleDraft.article || simpleDraft.amount === undefined) : false)} onClick={() => void applyCorrection()}>
                {busy ? "Зберігаю…" : "Підтвердити корекцію"}
              </button>
            </footer>}
          </>
        )}
      </section>
    </div>
  );
}
