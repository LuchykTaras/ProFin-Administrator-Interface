import type {
  CreateOperationInput,
  CreateOperationResult,
  OperationFormSchema
} from "@/lib/contracts/operations";

import {
  ApiClientError,
  apiRequest
} from "@/lib/client/api-client";


export type OperationFormSchemaMode =
  "LIGHT" |
  "FULL";


export type GetOperationFormSchemaOptions = {
  purpose?: "create" | "correction";
  operationType?:
    string | null;

  category?:
    string | null;

    article?:
    string | null;

  deferPatientOptions?:
    boolean;

  /*
   * Якщо не задано:
   * - без operationType → LIGHT
   * - з operationType → FULL
   */
  schemaMode?:
    OperationFormSchemaMode;

  signal?:
    AbortSignal;

  cacheMode?:
    "default" | "reload";
};


export type OperationFormSchemaSelection = {
  purpose?: "create" | "correction";
  operationType?:
    string | null;

  category?:
    string | null;

    article?:
    string | null;

  deferPatientOptions?:
    boolean;

  schemaMode?:
    OperationFormSchemaMode;
};


export type CreateOperationOptions = {
  operation:
    CreateOperationInput;

  idempotencyKey:
    string;

  signal?:
    AbortSignal;
};


export type CreateOperationClientResult = {
  operation:
    CreateOperationResult;

  idempotencyReplayed:
    boolean;
};


type SchemaCacheEntry = {
  schema:
    OperationFormSchema;

  expiresAt:
    number;

  refreshAt:
    number;
};


/*
 * PATCH 45 — SCHEMA PERFORMANCE
 *
 * Client-side cache only.
 *
 * Це НЕ джерело бізнес-логіки:
 * - schema як і раніше приходить тільки з server API/domain core;
 * - browser не будує category/article/fields самостійно;
 * - TTL короткий;
 * - після успішного write cache очищається;
 * - retry може примусово обійти cache через cacheMode="reload".
 */
const OPERATION_SCHEMA_LIGHT_CACHE_TTL_MS =
  2 * 60_000;

const OPERATION_SCHEMA_LIGHT_REFRESH_MS =
  30_000;

const OPERATION_SCHEMA_FULL_CACHE_TTL_MS =
  15_000;

const operationSchemaCache =
  new Map<
    string,
    SchemaCacheEntry
  >();


const operationSchemaInflight =
  new Map<
    string,
    Promise<OperationFormSchema>
  >();


let operationSchemaCacheGeneration =
  0;


function cleanSelectionValue(
  value:
    string | null | undefined
): string {
  return value?.trim() ?? "";
}

function resolveOperationSchemaMode(
  options:
    OperationFormSchemaSelection
): OperationFormSchemaMode {
  if (
    options.schemaMode
  ) {
    return options.schemaMode;
  }


  return cleanSelectionValue(
    options.operationType
  )
    ? "FULL"
    : "LIGHT";
}

function buildOperationSchemaCacheKey(
  options:
    OperationFormSchemaSelection
): string {
  return JSON.stringify([
    options.purpose ?? "create",
    resolveOperationSchemaMode(
      options
    ),

    cleanSelectionValue(
      options.operationType
    ),

    cleanSelectionValue(
      options.category
    ),

        cleanSelectionValue(
      options.article
    ),

    options.deferPatientOptions === true
      ? "DEFERRED"
      : "FULL_PATIENTS"
  ]);
}


function buildOperationSchemaPath(
  options:
    OperationFormSchemaSelection
): string {
    const params =
    new URLSearchParams();


  params.set(
    "mode",
    resolveOperationSchemaMode(
      options
    ).toLowerCase()
  );

  if (options.purpose === "correction") {
    params.set("purpose", "correction");
  }


  if (
    options.operationType
  ) {
    params.set(
      "type",
      options.operationType
    );
  }


  if (
    options.category
  ) {
    params.set(
      "category",
      options.category
    );
  }


    if (
    options.article
  ) {
    params.set(
      "article",
      options.article
    );
  }

  if (options.deferPatientOptions === true) {
    params.set("deferPatients", "1");
  }

  const query =
    params.toString();


  return query
    ? `/api/operations/form-schema?${query}`
    : "/api/operations/form-schema";
}


function throwIfAborted(
  signal:
    AbortSignal | undefined
) {
  if (
    signal?.aborted
  ) {
    throw new DOMException(
      "The operation was aborted.",
      "AbortError"
    );
  }
}


async function fetchOperationFormSchemaFromServer(
  options:
    OperationFormSchemaSelection
): Promise<OperationFormSchema> {
  const path =
    buildOperationSchemaPath(
      options
    );


  /*
   * Навмисно не прив'язуємо мережевий fetch
   * до signal конкретної модалки.
   *
   * Якщо користувач закрив форму, вже запущений
   * READ-запит може завершитися та прогріти cache.
   * State модалки все одно захищений її AbortSignal
   * та sequence guard.
   */
  const envelope =
    await apiRequest<
      OperationFormSchema
    >(
      path,
      {
        method:
          "GET"
      }
    );


  if (
    !envelope.data
  ) {
    throw new ApiClientError({
      status:
        200,

      code:
        "EMPTY_OPERATION_FORM_SCHEMA",

      userMessage:
        "Сервер не повернув структуру форми операції.",

      requestId:
        envelope.requestId,

      retryable:
        true
    });
  }


  return envelope.data;
}


export function clearOperationFormSchemaCache() {
  operationSchemaCacheGeneration +=
    1;

  operationSchemaCache.clear();

  /*
   * Існуючі promises не скасовуємо.
   * generation guard не дозволить їм
   * повторно покласти стару schema у cache.
   */
  operationSchemaInflight.clear();
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "pagehide",
    clearOperationFormSchemaCache
  );
}

/*
 * READ:
 * отримання server-driven schema.
 */export async function getOperationFormSchema(
  options:
    GetOperationFormSchemaOptions =
      {}
): Promise<OperationFormSchema> {
  throwIfAborted(
    options.signal
  );


    const selection:
    OperationFormSchemaSelection = {
      purpose: options.purpose ?? "create",
      operationType:
        options.operationType ?? null,


      category:
        options.category ?? null,


      article:
        options.article ?? null,

      schemaMode:
        options.schemaMode,

      deferPatientOptions:
        options.deferPatientOptions === true
    };


  const cacheKey =
    buildOperationSchemaCacheKey(
      selection
    );


  const now =
    Date.now();


      const schemaMode =
    resolveOperationSchemaMode(selection);

  const allowCache =
    schemaMode === "LIGHT" ||
    schemaMode === "FULL";

    if (options.cacheMode !== "reload") {
    if (allowCache) {
      const cached =
        operationSchemaCache.get(cacheKey);

            if (cached && cached.expiresAt > now) {
        if (
          schemaMode === "LIGHT" &&
          now >= cached.refreshAt
        ) {
          cached.refreshAt =
            now + OPERATION_SCHEMA_LIGHT_REFRESH_MS;

          void getOperationFormSchema({
            ...selection,
            cacheMode: "reload"
          }).catch(() => {});
        }

        return cached.schema;
      }

      if (cached) {
        operationSchemaCache.delete(cacheKey);
      }
    }

    const inflight =
      operationSchemaInflight.get(cacheKey);

    if (inflight) {
      const schema = await inflight;

      throwIfAborted(options.signal);

      return schema;
    }
  }


  const generation =
    operationSchemaCacheGeneration;


  let requestPromise:
    Promise<OperationFormSchema>;


    requestPromise =
    fetchOperationFormSchemaFromServer(
      selection
    )
      .then(
                schema => {
          if (
            allowCache &&
            generation ===
              operationSchemaCacheGeneration &&
            schema.source === "DOMAIN" &&
            schema.domainOptionsReady === true
          ) {
            const now = Date.now();

            const ttlMs =
              schemaMode === "LIGHT"
                ? OPERATION_SCHEMA_LIGHT_CACHE_TTL_MS
                : OPERATION_SCHEMA_FULL_CACHE_TTL_MS;

            operationSchemaCache.set(
              cacheKey,
              {
                schema,

                expiresAt: now + ttlMs,

                refreshAt:
                  schemaMode === "LIGHT"
                    ? now + OPERATION_SCHEMA_LIGHT_REFRESH_MS
                    : now + ttlMs
              }
            );
          }

          return schema;
        }
      )
      .finally(
        () => {
          if (
            operationSchemaInflight.get(
              cacheKey
            ) ===
              requestPromise
          ) {
            operationSchemaInflight.delete(
              cacheKey
            );
          }
        }
      );


      if (options.cacheMode !== "reload") {
    operationSchemaInflight.set(
      cacheKey,
      requestPromise
    );
  }


  const schema =
    await requestPromise;


  throwIfAborted(
    options.signal
  );


  return schema;
}


/*
 * Безпечне READ-only прогрівання.
 * Помилка prefetch ніколи не блокує UI:
 * звичайний loader покаже її, лише якщо
 * користувач реально відкриє цей сценарій.
 */
export async function prefetchOperationFormSchema(
  selection:
    OperationFormSchemaSelection
): Promise<void> {
  try {
    await getOperationFormSchema({
      ...selection,
      cacheMode:
        "default"
    });
  } catch {
    /* no-op */
  }
}

/*
 * PATCH 40 / PATCH 44
 *
 * WRITE:
 *
 * Browser
 *   ↓
 * POST /api/operations/create
 *   ↓
 * Next.js server
 *   ↓
 * session / RBAC
 *   ↓
 * createOperationWeb
 *   ↓
 * Apps Script domain core
 *   ↓
 * Google Sheets
 */
export async function createOperation(
  options:
    CreateOperationOptions
): Promise<CreateOperationClientResult> {
  const envelope =
    await apiRequest<
      CreateOperationClientResult
    >(
      "/api/operations/create",
      {
        method:
          "POST",

        headers: {
          "content-type":
            "application/json",

          "idempotency-key":
            options.idempotencyKey
        },

        body:
          JSON.stringify({
            operation:
              options.operation
          }),

        signal:
          options.signal
      }
    );


  if (
    !envelope.data ||
    !envelope.data.operation ||
    !envelope
      .data
      .operation
      .operationId
  ) {
    throw new ApiClientError({
      status:
        502,

      code:
        "EMPTY_CREATE_OPERATION_RESULT",

      userMessage:
        "Сервер не підтвердив проведення операції.",

      requestId:
        envelope.requestId,

      retryable:
        false
    });
  }


  /*
   * Write міг змінити пацієнтів, склад або
   * інші dependent options. Наступний READ
   * повинен знову прийти з domain core.
   */
  clearOperationFormSchemaCache();


  return envelope.data;
}
