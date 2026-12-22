import {
  apiFromError,
  apiOk,
  getRequestId
} from "@/lib/server/api";

import {
  assertPermission
} from "@/lib/server/rbac";

import {
  getOperationFormSchema
} from "@/lib/server/operation-form-schema";
import { callAppsScriptAdapter } from "@/lib/server/apps-script-transport";
import { AppError } from "@/lib/server/errors";

import {
  requireSessionContext
} from "@/lib/server/session";


export const runtime =
  "nodejs";


export const dynamic =
  "force-dynamic";

function privateNoStore<T extends Response>(response: T): T {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}


export async function GET(
  request:
    Request
) {
  const requestId =
    getRequestId(
      request
    );


  try {
    const context =
      await requireSessionContext();


    const url =
      new URL(
        request.url
      );

    const purpose = url.searchParams.get("purpose") === "correction"
      ? "correction"
      : "create";
    assertPermission(context, purpose === "correction" ? "correction:request" : "operation:create");

    if (url.searchParams.get("mode") === "options" && url.searchParams.get("kind") === "stored-vaccines") {
      const response = await callAppsScriptAdapter<{
        schemaMode: "STORED_VACCINES_ONLY";
      }, unknown>({
        requestId, command: "getOperationFormSchemaWeb", context,
        idempotencyKey: null, signal: request.signal,
        payload: { schemaMode: "STORED_VACCINES_ONLY" }
      });
      const envelope = response.data as Record<string, unknown> | null;
      const data = envelope && "result" in envelope ? envelope.result : envelope;
      if (!data || typeof data !== "object" || !Array.isArray((data as Record<string, unknown>).options)) {
        throw new AppError({ status: 502, code: "INVALID_STORED_VACCINE_OPTIONS_RESPONSE",
          userMessage: "Не вдалося отримати перелік вакцин на зберіганні.", retryable: true });
      }
      const options = (data as { options: unknown[] }).options;
      const seen = new Set<string>();
      for (const item of options) {
        if (!item || typeof item !== "object" || typeof (item as Record<string, unknown>).value !== "string" ||
            typeof (item as Record<string, unknown>).label !== "string") {
          throw new AppError({ status: 502, code: "INVALID_STORED_VACCINE_OPTION",
            userMessage: "Сервер повернув некоректний перелік вакцин.", retryable: false });
        }
        const value = String((item as Record<string, unknown>).value).trim();
        const label = String((item as Record<string, unknown>).label).trim();
        if (!value || !label || seen.has(value)) {
          throw new AppError({ status: 502, code: "INVALID_STORED_VACCINE_OPTION",
            userMessage: "Сервер повернув повторні або порожні вакцини.", retryable: false });
        }
        seen.add(value);
      }
      return privateNoStore(apiOk(requestId, { options }, "Список вакцин отримано.", "STORED_VACCINE_OPTIONS"));
    }


    /*
     * PATCH 37.3
     *
     * Browser передає тільки
     * поточний стан бізнес-тригерів:
     *
     * type
     *   ↓
     * category
     *   ↓
     * article
     *   ↓
     * dependent fields
     *
     * Browser НЕ визначає:
     *
     * projectId
     * locationId
     * activeYear
     * spreadsheetId
     *
     * Вони залишаються trusted
     * server-side context.
     */


    const requestedOperationType =
      url.searchParams.get(
        "type"
      );


    const requestedCategory =
      url.searchParams.get(
        "category"
      );


      const requestedArticle =
    url.searchParams.get(
      "article"
    );


  /*
   * PATCH 49 — FORM SCHEMA SPLIT
   *
   * Порожній initial request для Каси
   * потребує тільки operationTypes.
   *
   * Щойно вибрано operationType /
   * category / article — потрібна
   * повна domain schema.
   */
    const requestedMode =
    url.searchParams
      .get(
        "mode"
      )
      ?.trim()
      .toLowerCase();


  const schemaMode =
    requestedMode ===
      "full"
      ? "FULL"
      : requestedMode ===
          "light"
        ? "LIGHT"
        : (
            requestedOperationType ||
            requestedCategory ||
            requestedArticle
              ? "FULL"
              : "LIGHT"
          );

const deferPatientOptions =
  process.env
    .NEXT_PUBLIC_PROFIN_PARALLEL_INCOME_SCHEMA_ENABLED ===
      "true" &&
  schemaMode === "FULL" &&
  requestedOperationType?.trim() === "Доходи" &&
  url.searchParams.get("deferPatients") === "1";

    const schema =
    await getOperationFormSchema({
      requestId:
        requestId,

      context:
        context,

      requestedOperationType:
        requestedOperationType,

      requestedCategory:
        requestedCategory,

      requestedArticle:
        requestedArticle,

           schemaMode:
        schemaMode,

      deferPatientOptions:
        deferPatientOptions,

      signal:
        request.signal
    });

    return privateNoStore(apiOk(
      requestId,
      schema,
      "Контракт форми операції отримано з доменного ядра.",
      "OPERATION_FORM_SCHEMA"
    ));

  } catch (error) {
    return privateNoStore(apiFromError(
      requestId,
      error
    ));
  }
}
