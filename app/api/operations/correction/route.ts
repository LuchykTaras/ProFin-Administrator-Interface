import type {
  ExpiryCorrectionInput,
  ExpiryCorrectionResult,
  PurchaseCostCorrectionInput,
  PurchaseCostCorrectionResult,
  SimpleOperationCorrectionInput,
  SimpleOperationCorrectionResult,
  IdempotentCommandResult
} from "@/lib/contracts/operational-commands";

import { apiFromError, apiOk, getRequestId } from "@/lib/server/api";
import { callAppsScriptAdapter } from "@/lib/server/apps-script-transport";
import { AppError } from "@/lib/server/errors";
import { assertAllowedKeys, requireIdempotencyKey, requireJsonObject, requireString } from "@/lib/server/operational-command-utils";
import { assertPermission } from "@/lib/server/rbac";
import { requireSessionContext } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_KEYS = new Set(["kind", "lotId", "expectedExpiry", "newExpiry", "reason", "operationId", "expectedChecksum", "newUnitCost"]);
const EXPIRY_KEYS = new Set(["kind", "lotId", "expectedExpiry", "newExpiry", "reason"]);
const PURCHASE_COST_KEYS = new Set(["kind", "operationId", "expectedChecksum", "newUnitCost", "reason"]);
const SIMPLE_OPERATION_KEYS = new Set(["kind", "operationId", "expectedChecksum", "operation", "reason"]);
const SIMPLE_OPERATION_VALUE_KEYS = new Set(["date", "account", "transferTo", "type", "category", "article", "doctor", "patientId", "unitPrice", "quantity", "amount", "comment"]);

function requireDate(value: unknown, code: string, message: string): string {
  const text = requireString(value, code, message);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new AppError({ status: 400, code, userMessage: message });
  }
  const date = new Date(`${text}T12:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new AppError({ status: 400, code, userMessage: message });
  }
  return text;
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const context = await requireSessionContext();
    assertPermission(context, "correction:request");
    const idempotencyKey = requireIdempotencyKey(request);
    const body = await requireJsonObject(request);
    assertAllowedKeys(body, ALLOWED_KEYS, "requestCorrection");
    const kind = requireString(body.kind, "CORRECTION_KIND_REQUIRED", "Вкажіть тип корекції.");
    const reason = requireString(body.reason, "CORRECTION_REASON_REQUIRED", "Вкажіть причину корекції.");
    if (reason.length > 500) {
      throw new AppError({ status: 400, code: "CORRECTION_REASON_TOO_LONG",
        userMessage: "Причина корекції має бути не довша за 500 символів." });
    }
    if (kind === "SIMPLE_OPERATION") {
      assertAllowedKeys(body, SIMPLE_OPERATION_KEYS, "requestCorrection");
      const rawOperationValue = body.operation;
      if (!rawOperationValue || typeof rawOperationValue !== "object" || Array.isArray(rawOperationValue)) {
        throw new AppError({ status: 400, code: "CORRECTION_OPERATION_REQUIRED",
          userMessage: "Не передано змінені дані операції." });
      }
      const rawOperation = rawOperationValue as Record<string, unknown>;
      assertAllowedKeys(rawOperation, SIMPLE_OPERATION_VALUE_KEYS, "requestCorrection.operation");
      const operationType = requireString(rawOperation.type, "OPERATION_TYPE_REQUIRED", "Вкажіть тип операції.");
      if (operationType !== "Доходи" && operationType !== "Витрати") {
        throw new AppError({ status: 400, code: "OPERATION_CORRECTION_TYPE_UNSUPPORTED",
          userMessage: "Через кабінет доступні лише корекції доходів і витрат." });
      }
      const operation = {
        ...rawOperation,
        date: requireDate(rawOperation.date, "OPERATION_DATE_REQUIRED", "Вкажіть коректну дату операції."),
        account: requireString(rawOperation.account, "OPERATION_ACCOUNT_REQUIRED", "Вкажіть рахунок."),
        type: operationType as "Доходи" | "Витрати",
        category: requireString(rawOperation.category, "OPERATION_CATEGORY_REQUIRED", "Вкажіть категорію."),
        article: requireString(rawOperation.article, "OPERATION_ARTICLE_REQUIRED", "Вкажіть статтю.")
      } as SimpleOperationCorrectionInput["operation"];
      const payload: SimpleOperationCorrectionInput = {
        kind,
        operationId: requireString(body.operationId, "OPERATION_ID_REQUIRED", "Вкажіть точний ID операції."),
        expectedChecksum: requireString(body.expectedChecksum, "OPERATION_CHECKSUM_REQUIRED", "Повторіть попередній перегляд операції."),
        operation,
        reason
      };
      const adapter = await callAppsScriptAdapter<SimpleOperationCorrectionInput, {
        idempotencyReplayed?: boolean;
        result?: SimpleOperationCorrectionResult;
      }>({ requestId, command: "requestCorrection", context, idempotencyKey, payload });
      const result = adapter.data?.result;
      if (!result?.operationId || !result.eventId || result.status !== "COMPLETED") {
        throw new AppError({ status: 502, code: "EMPTY_SIMPLE_CORRECTION_RESULT",
          userMessage: "Таблиця не підтвердила корекцію операції." });
      }
      const response: IdempotentCommandResult<SimpleOperationCorrectionResult> = {
        result,
        idempotencyReplayed: adapter.data?.idempotencyReplayed === true
      };
      return apiOk(requestId, response, "Операцію скориговано.", "SIMPLE_CORRECTION_COMPLETED");
    }
    if (kind === "PURCHASE_COST") {
      assertAllowedKeys(body, PURCHASE_COST_KEYS, "requestCorrection");
      const newUnitCost = Number(body.newUnitCost);
      if (!Number.isFinite(newUnitCost) || newUnitCost <= 0) {
        throw new AppError({ status: 400, code: "PURCHASE_UNIT_COST_INVALID",
          userMessage: "Вкажіть коректну нову собівартість понад нуль." });
      }
      const purchasePayload: PurchaseCostCorrectionInput = {
        kind,
        operationId: requireString(body.operationId, "PURCHASE_ID_REQUIRED", "Вкажіть ID закупки."),
        expectedChecksum: requireString(body.expectedChecksum, "PURCHASE_CHECKSUM_REQUIRED", "Повторіть попередній перегляд закупки."),
        newUnitCost,
        reason
      };
      const adapter = await callAppsScriptAdapter<PurchaseCostCorrectionInput, {
        idempotencyReplayed?: boolean;
        result?: PurchaseCostCorrectionResult;
      }>({ requestId, command: "requestCorrection", context, idempotencyKey, payload: purchasePayload });
      const result = adapter.data?.result;
      if (!result?.operationId || !result.eventId || result.status !== "COMPLETED") {
        throw new AppError({ status: 502, code: "EMPTY_PURCHASE_CORRECTION_RESULT",
          userMessage: "Таблиця не підтвердила завершення корекції собівартості." });
      }
      const response: IdempotentCommandResult<PurchaseCostCorrectionResult> = {
        result,
        idempotencyReplayed: adapter.data?.idempotencyReplayed === true
      };
      return apiOk(requestId, response, "Собівартість закупки скориговано.", "PURCHASE_CORRECTION_COMPLETED");
    }
    if (kind !== "INVENTORY_EXPIRY") {
      throw new AppError({ status: 400, code: "CORRECTION_KIND_UNSUPPORTED",
        userMessage: "Застосування цього типу корекції ще не підключено." });
    }
    assertAllowedKeys(body, EXPIRY_KEYS, "requestCorrection");
    const payload: ExpiryCorrectionInput = {
      kind,
      lotId: requireString(body.lotId, "LOT_ID_REQUIRED", "Вкажіть точний ID партії."),
      expectedExpiry: requireDate(body.expectedExpiry, "EXPECTED_EXPIRY_REQUIRED", "Оновіть попередній перегляд партії."),
      newExpiry: requireDate(body.newExpiry, "NEW_EXPIRY_REQUIRED", "Вкажіть коректний новий термін."),
      reason
    };
    const adapter = await callAppsScriptAdapter<ExpiryCorrectionInput, {
      idempotencyReplayed?: boolean;
      result?: ExpiryCorrectionResult;
    }>({ requestId, command: "requestCorrection", context, idempotencyKey, payload });
    const result = adapter.data?.result;
    if (!result?.lotId || !result.eventId || result.status !== "COMPLETED") {
      throw new AppError({ status: 502, code: "EMPTY_CORRECTION_RESULT",
        userMessage: "Таблиця не підтвердила завершення корекції." });
    }
    const response: IdempotentCommandResult<ExpiryCorrectionResult> = {
      result,
      idempotencyReplayed: adapter.data?.idempotencyReplayed === true
    };
    return apiOk(requestId, response, "Термін придатності скориговано.", "EXPIRY_CORRECTION_COMPLETED");
  } catch (error) {
    return apiFromError(requestId, error);
  }
}
