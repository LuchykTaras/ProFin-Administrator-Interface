import type {
  ExpiryCorrectionPreviewInput,
  ExpiryCorrectionPreviewResult,
  PurchaseCostCorrectionPreviewInput,
  PurchaseCostCorrectionPreviewResult,
  SimpleOperationCorrectionPreviewInput,
  SimpleOperationCorrectionPreviewResult
} from "@/lib/contracts/operational-commands";

import { apiFromError, apiOk, getRequestId } from "@/lib/server/api";
import { callAppsScriptAdapter } from "@/lib/server/apps-script-transport";
import { AppError } from "@/lib/server/errors";
import { assertAllowedKeys, requireJsonObject, requireString } from "@/lib/server/operational-command-utils";
import { assertPermission } from "@/lib/server/rbac";
import { requireSessionContext } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_KEYS = new Set(["kind", "lotId", "operationId", "newUnitCost"]);
const EXPIRY_KEYS = new Set(["kind", "lotId"]);
const PURCHASE_COST_KEYS = new Set(["kind", "operationId", "newUnitCost"]);

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const context = await requireSessionContext();
    assertPermission(context, "correction:request");
    const body = await requireJsonObject(request);
    assertAllowedKeys(body, ALLOWED_KEYS, "getCorrectionPreview");
    const kind = requireString(body.kind, "CORRECTION_KIND_REQUIRED", "Вкажіть тип корекції.");
    if (kind === "SIMPLE_OPERATION") {
      assertAllowedKeys(body, new Set(["kind", "operationId"]), "getCorrectionPreview");
      const payload: SimpleOperationCorrectionPreviewInput = {
        kind,
        operationId: requireString(body.operationId, "OPERATION_ID_REQUIRED", "Вкажіть точний ID операції.")
      };
      const adapter = await callAppsScriptAdapter<SimpleOperationCorrectionPreviewInput, {
        result?: SimpleOperationCorrectionPreviewResult;
      }>({ requestId, command: "getCorrectionPreview", context, idempotencyKey: null, payload });
      const result = adapter.data?.result;
      if (!result || result.kind !== "SIMPLE_OPERATION" || !result.operationId || !result.checksum) {
        throw new AppError({ status: 502, code: "EMPTY_SIMPLE_CORRECTION_PREVIEW",
          userMessage: "Таблиця не підтвердила дані операції для корекції." });
      }
      return apiOk(requestId, result, "Операцію перевірено.", "SIMPLE_CORRECTION_PREVIEW_READY");
    }
    if (kind === "PURCHASE_COST") {
      assertAllowedKeys(body, PURCHASE_COST_KEYS, "getCorrectionPreview");
      const newUnitCost = Number(body.newUnitCost);
      if (!Number.isFinite(newUnitCost) || newUnitCost <= 0) {
        throw new AppError({ status: 400, code: "PURCHASE_UNIT_COST_INVALID",
          userMessage: "Вкажіть коректну нову собівартість понад нуль." });
      }
      const payload: PurchaseCostCorrectionPreviewInput = {
        kind,
        operationId: requireString(body.operationId, "PURCHASE_ID_REQUIRED", "Вкажіть ID закупки."),
        newUnitCost
      };
      const adapter = await callAppsScriptAdapter<PurchaseCostCorrectionPreviewInput, {
        result?: PurchaseCostCorrectionPreviewResult;
      }>({ requestId, command: "getCorrectionPreview", context, idempotencyKey: null, payload });
      const result = adapter.data?.result;
      if (!result || result.kind !== "PURCHASE_COST" || !result.operationId || !result.checksum) {
        throw new AppError({ status: 502, code: "EMPTY_PURCHASE_CORRECTION_PREVIEW",
          userMessage: "Таблиця не підтвердила план корекції закупки." });
      }
      return apiOk(requestId, result, "Закупку перевірено.", "PURCHASE_CORRECTION_PREVIEW_READY");
    }
    if (kind !== "INVENTORY_EXPIRY") {
      throw new AppError({ status: 400, code: "CORRECTION_KIND_UNSUPPORTED",
        userMessage: "Попередній перегляд цього типу корекції ще не доступний." });
    }
    assertAllowedKeys(body, EXPIRY_KEYS, "getCorrectionPreview");
    const payload: ExpiryCorrectionPreviewInput = {
      kind,
      lotId: requireString(body.lotId, "LOT_ID_REQUIRED", "Вкажіть точний ID партії.")
    };
    const adapter = await callAppsScriptAdapter<ExpiryCorrectionPreviewInput, {
      result?: ExpiryCorrectionPreviewResult;
    }>({
      requestId, command: "getCorrectionPreview", context, idempotencyKey: null, payload
    });
    const result = adapter.data?.result;
    if (!result?.lotId || !result.expiryDate || result.kind !== "INVENTORY_EXPIRY") {
      throw new AppError({ status: 502, code: "EMPTY_CORRECTION_PREVIEW",
        userMessage: "Таблиця не підтвердила дані партії для корекції." });
    }
    return apiOk(requestId, result, "Партію перевірено.", "CORRECTION_PREVIEW_READY");
  } catch (error) {
    return apiFromError(requestId, error);
  }
}
