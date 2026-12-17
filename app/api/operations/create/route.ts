import type {
  CreateOperationInput,
  CreateOperationResult
} from "@/lib/contracts/operations";

import {
  apiFromError,
  apiOk,
  getRequestId
} from "@/lib/server/api";

import {
  callAppsScriptAdapter
} from "@/lib/server/apps-script-transport";

import {
  createId
} from "@/lib/server/crypto";

import {
  db
} from "@/lib/server/db";

import {
  AppError
} from "@/lib/server/errors";

import {
  assertPermission
} from "@/lib/server/rbac";

import {
  resolveActiveYearRoute
} from "@/lib/server/registry";

import {
  requireSessionContext
} from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type UnknownRecord = Record<string, unknown>;

type AppsScriptCreateOperationData = {
  idempotencyReplayed: boolean;
  idempotencyKey: string;
  result: CreateOperationResult;
  status: "OK";
};

const TRUSTED_CONTEXT_KEYS = new Set([
  "projectId",
  "project_id",
  "locationId",
  "location_id",
  "year",
  "activeYear",
  "active_year",
  "spreadsheetId",
  "spreadsheet_id",
  "annualRoute",
  "annual_route",
  "context",
  "actor",
  "role",
  "userId",
  "user_id"
]);

const ALLOWED_OPERATION_KEYS = new Set([
  "date",
  "account",
  "transferTo",
  "type",
  "category",
  "article",
  "doctor",
  "patientId",
  "newClient",
  "unitPrice",
  "quantity",
  "amount",
  "comment",
  "packageStart",
  "packageDuration",
  "packageMonthlyAmount",
  "packageAccrualStart",
  "vaccineName",
  "vaccineQty",
  "vaccineCost",
  "vaccineSeries",
  "storedVaccineId",
  "newStatus",
  "actualDate",
  "assetName",
  "assetCategory",
  "assetAmortization",
  "assetStartDate",
  "inventoryName",
  "inventorySeries",
  "inventoryExpiryDate",
  "inventorySupplier"
]);

const ALLOWED_NEW_CLIENT_KEYS = new Set([
  "name",
  "birthDate",
  "trustedPerson",
  "trustedPhone"
]);

function isRecord(
  value: unknown
): value is UnknownRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function assertNoTrustedContextOverride(
  object: UnknownRecord,
  scope: string
): void {
  for (const key of Object.keys(object)) {
    if (TRUSTED_CONTEXT_KEYS.has(key)) {
      throw new AppError({
        status: 403,
        code:
          "TRUSTED_CONTEXT_OVERRIDE_FORBIDDEN",
        userMessage:
          "Контекст проєкту, філії та року визначає сервер.",
        technicalMessage:
          `Forbidden trusted-context key ${scope}.${key}.`,
        retryable: false
      });
    }
  }
}

function normalizeNewClient(
  value: unknown
): CreateOperationInput["newClient"] {
  if (
    value === null ||
    typeof value === "undefined"
  ) {
    return null;
  }

  if (!isRecord(value)) {
    throw new AppError({
      status: 400,
      code:
        "INVALID_NEW_CLIENT_PAYLOAD",
      userMessage:
        "Некоректний формат нового клієнта.",
      retryable: false
    });
  }

  assertNoTrustedContextOverride(
    value,
    "operation.newClient"
  );

  const unknownKeys =
    Object.keys(value).filter(
      key =>
        !ALLOWED_NEW_CLIENT_KEYS.has(key)
    );

  if (unknownKeys.length) {
    throw new AppError({
      status: 400,
      code:
        "UNKNOWN_NEW_CLIENT_FIELD",
      userMessage:
        "Картка нового клієнта містить невідоме поле.",
      technicalMessage:
        `Unknown newClient fields: ${unknownKeys.join(
          ", "
        )}.`,
      retryable: false
    });
  }

  const name =
    typeof value.name === "string"
      ? value.name.trim()
      : "";

  const birthDate =
    typeof value.birthDate === "string"
      ? value.birthDate.trim()
      : "";

  const trustedPerson =
    typeof value.trustedPerson ===
    "string"
      ? value.trustedPerson.trim()
      : "";

  const trustedPhone =
    typeof value.trustedPhone === "string"
      ? value.trustedPhone.trim()
      : "";

  if (
    !name ||
    !trustedPerson ||
    !trustedPhone ||
    !/^\d{4}-\d{2}-\d{2}$/.test(
      birthDate
    )
  ) {
    throw new AppError({
      status: 400,
      code:
        "NEW_CLIENT_FIELDS_REQUIRED",
      userMessage:
        "Заповніть ПІБ дитини, дату народження, довірену особу та телефон.",
      retryable: false
    });
  }

  return {
    name,
    birthDate,
    trustedPerson,
    trustedPhone
  };
}

function normalizeOperation(
  value: unknown
): CreateOperationInput {
  if (!isRecord(value)) {
    throw new AppError({
      status: 400,
      code:
        "OPERATION_REQUIRED",
      userMessage:
        "Не передано дані операції.",
      retryable: false
    });
  }

  assertNoTrustedContextOverride(
    value,
    "operation"
  );

  const unknownKeys =
    Object.keys(value).filter(
      key =>
        !ALLOWED_OPERATION_KEYS.has(key)
    );

  if (unknownKeys.length) {
    throw new AppError({
      status: 400,
      code:
        "UNKNOWN_OPERATION_FIELD",
      userMessage:
        "Форма містить невідоме поле операції.",
      technicalMessage:
        `Unknown operation fields: ${unknownKeys.join(
          ", "
        )}.`,
      retryable: false
    });
  }

  const date =
    typeof value.date === "string"
      ? value.date.trim()
      : "";

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    throw new AppError({
      status: 400,
      code:
        "INVALID_OPERATION_DATE",
      userMessage:
        "Дата операції має формат YYYY-MM-DD.",
      retryable: false
    });
  }

  const type =
    typeof value.type === "string"
      ? value.type.trim()
      : "";

  const category =
    typeof value.category === "string"
      ? value.category.trim()
      : "";

  const article =
    typeof value.article === "string"
      ? value.article.trim()
      : "";

  if (
    !type ||
    !category ||
    !article
  ) {
    throw new AppError({
      status: 400,
      code:
        "OPERATION_CLASSIFICATION_REQUIRED",
      userMessage:
        "Оберіть тип, категорію та статтю операції.",
      retryable: false
    });
  }

  const newClient =
    normalizeNewClient(
      value.newClient
    );

  const patientId =
    typeof value.patientId === "string"
      ? value.patientId.trim()
      : "";

  if (
    newClient &&
    patientId
  ) {
    throw new AppError({
      status: 409,
      code:
        "NEW_CLIENT_AND_EXISTING_PATIENT_CONFLICT",
      userMessage:
        "Оберіть існуючого клієнта або створення нового клієнта.",
      retryable: false
    });
  }

  return {
    ...(value as CreateOperationInput),
    date,
    type,
    category,
    article,
    patientId:
      patientId || null,
    newClient
  };
}

export async function POST(
  request: Request
) {
  const requestId =
    getRequestId(request);

const startedAt = Date.now();
let phase = "SESSION";
let routeReadyAt: number | null = null;
let domainReadyAt: number | null = null;
let phaseStartedAt = startedAt;
const phaseTimings: Array<{ phase: string; ms: number }> = [];
const markTiming = (name: string) => {
  const now = Date.now();
  phaseTimings.push({ phase: name, ms: now - phaseStartedAt });
  phaseStartedAt = now;
};

  try {
    const context =
      await requireSessionContext();

    assertPermission(
      context,
      "operation:create"
    );
    markTiming("SESSION_AND_AUTHORIZATION");

    let body: unknown;

    try {
      body =
        await request.json();
    } catch {
      throw new AppError({
        status: 400,
        code:
          "INVALID_JSON",
        userMessage:
          "Некоректний JSON-запит.",
        retryable: false
      });
    }
    markTiming("JSON_BODY_READ");

    if (!isRecord(body)) {
      throw new AppError({
        status: 400,
        code:
          "INVALID_REQUEST_BODY",
        userMessage:
          "Некоректний формат запиту.",
        retryable: false
      });
    }

    assertNoTrustedContextOverride(
      body,
      "body"
    );

    const bodyKeys =
      Object.keys(body);

    if (
      bodyKeys.length !== 1 ||
      bodyKeys[0] !== "operation"
    ) {
      throw new AppError({
        status: 400,
        code:
          "INVALID_CREATE_OPERATION_BODY",
        userMessage:
          "Запит створення операції має містити лише operation.",
        technicalMessage:
          `Body keys: ${bodyKeys.join(
            ", "
          )}.`,
        retryable: false
      });
    }

    const operation =
      normalizeOperation(
        body.operation
      );
    markTiming("BODY_AND_DOMAIN_INPUT_VALIDATION");

    const idempotencyKey =
      request.headers
        .get("idempotency-key")
        ?.trim() ?? "";

    if (
      idempotencyKey.length < 16 ||
      idempotencyKey.length > 200
    ) {
      throw new AppError({
        status: 400,
        code:
          "IDEMPOTENCY_KEY_REQUIRED",
        userMessage:
          "Для проведення операції потрібен idempotency key.",
        technicalMessage:
          "Header idempotency-key must contain 16-200 characters.",
        retryable: false
      });
    }

    /*
     * Trusted annual route для
     * operation_index.
     *
     * Browser не передає:
     * projectId
     * locationId
     * year
     * spreadsheetId
     */
    phase = "ROUTE";

const annualRoute =
  await resolveActiveYearRoute(
    context,
    operation.date
  );

routeReadyAt = Date.now();
markTiming("TRUSTED_ROUTE_LOOKUP");

phase = "DOMAIN_ADAPTER";

    /*
     * Бізнес-проведення виконує
     * тільки Apps Script domain core.
     */
    const adapterResponse =
      await callAppsScriptAdapter<
        {
          operation:
            CreateOperationInput;
        },
        AppsScriptCreateOperationData
      >({
        requestId,

        command:
          "createOperationWeb",

        context,

        operationDate:
          operation.date,

        idempotencyKey,

        payload: {
          operation
        }
      });

      domainReadyAt = Date.now();
      markTiming("APPS_SCRIPT_ADAPTER");
      phase = "CONTROL_PLANE";

    const data =
      adapterResponse.data;

    if (
      !data ||
      !data.result ||
      !data.result.operationId
    ) {
      throw new AppError({
        status: 502,
        code:
          "EMPTY_CREATE_OPERATION_RESULT",
        userMessage:
          "Apps Script не підтвердив створення операції.",
        retryable: false
      });
    }

    const sql =
      db();

    const eventId =
      createId("evt");

    /*
     * Audit snapshot:
     *
     * не дублює бізнес-логіку,
     * не зберігає весь browser payload,
     * фіксує trusted route,
     * idempotency і фактичний
     * результат domain core.
     */
    const afterSnapshot =
      JSON.stringify({
        operationId:
          data.result.operationId,

        idempotencyKey,

        idempotencyReplayed:
          Boolean(
            data.idempotencyReplayed
          ),

        annualRoute: {
          projectId:
            annualRoute.projectId,

          locationId:
            annualRoute.locationId,

          financialYear:
            annualRoute.financialYear,

          spreadsheetId:
            annualRoute.spreadsheetId,

          schemaVersion:
            annualRoute.schemaVersion
        },

        domainResult:
          data.result
      });

    try {
      await sql.begin(
        async transaction => {
          /*
           * 1. OPERATION INDEX
           *
           * Якщо Apps Script повернув
           * idempotency replay, operationId
           * може вже існувати.
           *
           * Ми дозволяємо UPSERT лише
           * в тому самому trusted route.
           */
          const indexedRows =
            await transaction`
              INSERT INTO operation_index (
                operation_id,
                project_id,
                location_id,
                financial_year,
                spreadsheet_id,
                status,
                locator
              )
              VALUES (
                ${data.result.operationId},
                ${context.projectId},
                ${context.locationId},
                ${annualRoute.financialYear},
                ${annualRoute.spreadsheetId},
                ${data.result.status},
                NULL
              )

              ON CONFLICT (
                operation_id
              )

              DO UPDATE SET
                status =
                  EXCLUDED.status,

                updated_at =
                  NOW()

              WHERE
                operation_index.project_id =
                  EXCLUDED.project_id

                AND operation_index.location_id =
                  EXCLUDED.location_id

                AND operation_index.financial_year =
                  EXCLUDED.financial_year

                AND operation_index.spreadsheet_id =
                  EXCLUDED.spreadsheet_id

              RETURNING
                operation_id
            `;

          /*
           * Якщо operationId уже існує,
           * але належить іншому trusted
           * маршруту — нічого не
           * переприв'язуємо.
           */
          if (
            indexedRows.length === 0
          ) {
            throw new AppError({
              status: 409,

              code:
                "OPERATION_INDEX_CONTEXT_CONFLICT",

              userMessage:
                "Операцію проведено, але сервер виявив конфлікт її контрольного індексу.",

              technicalMessage:
                `operationId ${data.result.operationId} already belongs to another trusted route.`,

              retryable:
                false
            });
          }

          /*
           * 2. AUDIT EVENT
           *
           * Append-only подія про
           * фактично успішний domain write.
           *
           * requestId, actor і context
           * беруться тільки server-side.
           */
          await transaction`
            INSERT INTO audit_events (
              event_id,
              request_id,
              actor_user_id,
              actor_role,
              project_id,
              location_id,
              financial_year,
              action,
              target_type,
              target_id,
              after_snapshot,
              result
            )
            VALUES (
              ${eventId},
              ${requestId},
              ${context.userId},
              ${context.role},
              ${context.projectId},
              ${context.locationId},
              ${annualRoute.financialYear},
              'OPERATION_CREATE',
              'OPERATION',
              ${data.result.operationId},
              ${afterSnapshot}::jsonb,
              'COMPLETED'
            )
          `;
        }
      );
    } catch (
      controlPlaneError
    ) {
      /*
       * Якщо це наш контрольований
       * AppError — не маскуємо його.
       */
      if (
        controlPlaneError instanceof
          AppError
      ) {
        throw controlPlaneError;
      }

      /*
       * ВАЖЛИВО:
       *
       * Apps Script уже міг успішно
       * провести операцію.
       *
       * Тому тут НЕ можна створювати
       * нову операцію з новим
       * idempotency key.
       *
       * Поточний UI тримає той самий
       * key, доки користувач не змінить
       * draft.
       *
       * Повторний submit:
       *
       * Apps Script
       * → idempotency replay
       * → той самий operationId
       * → повторна спроба записати
       *   operation_index + audit_events.
       */
      throw new AppError({
        status: 500,

        code:
          "OPERATION_CONTROL_PLANE_WRITE_FAILED",

        userMessage:
          "Операцію проведено в обліковому ядрі, але сервер не завершив контрольний запис. Не змінюйте форму та повторіть проведення.",

        technicalMessage:
          controlPlaneError instanceof
            Error
            ? controlPlaneError.message
            : String(
                controlPlaneError
              ),

        retryable:
          true
      });
    }

    phase = "DONE";
    markTiming("CONTROL_PLANE_AND_RESPONSE_PREPARATION");

    return apiOk(
      requestId,
      {
        operation:
          data.result,

        idempotencyReplayed:
          Boolean(
            data.idempotencyReplayed
          )
      },

      data.idempotencyReplayed
        ? "Повернуто результат уже проведеної операції."
        : "Операцію проведено.",

      "OPERATION_CREATED"
    );

    } catch (error) {
    return apiFromError(
      requestId,
      error
    );
  } finally {
    const completedAt = Date.now();

    console.info(JSON.stringify({
      event: "PROFIN_OPERATION_TIMING",
      requestId,
      phase,
      phaseTimings,
      totalMs: completedAt - startedAt,
      beforeDomainMs: routeReadyAt === null
        ? null
        : routeReadyAt - startedAt,
      domainMs: routeReadyAt === null || domainReadyAt === null
        ? null
        : domainReadyAt - routeReadyAt,
      afterDomainMs: domainReadyAt === null
        ? null
        : completedAt - domainReadyAt
    }));
  }
}
