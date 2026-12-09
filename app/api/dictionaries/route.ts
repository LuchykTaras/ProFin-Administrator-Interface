import {
  apiFromError,
  apiOk,
  getRequestId
} from "@/lib/server/api";

import { assertPermission } from "@/lib/server/rbac";
import { requireSessionContext } from "@/lib/server/session";
import { callAppsScriptAdapter } from "@/lib/server/apps-script-transport";
import { AppError } from "@/lib/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function invalidDictionary(field: string): never {
  throw new AppError({
    status: 502,
    code: "INVALID_DICTIONARIES_RESPONSE",
    userMessage: `Некоректні дані довідника: ${field}.`,
    retryable: false
  });
}

function stringList(
  value: unknown,
  field: string
): string[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      item => typeof item === "string" && item.trim()
    )
  ) {
    invalidDictionary(field);
  }

  const items = value as string[];

  if (new Set(items).size !== items.length) {
    invalidDictionary(field);
  }

  return items;
}

function validateDictionaries(value: unknown) {
  if (
    !isRecord(value) ||
    value.version !== "PROFIN_DICTIONARIES_PERF16_V1" ||
    value.source !== "DOMAIN" ||
    value.schemaMode !== "DICTIONARIES_ONLY" ||
    value.domainOptionsReady !== true ||
    value.canSubmit !== false ||
    !Array.isArray(value.groups)
  ) {
    invalidDictionary("contract");
  }

  const operationTypes = stringList(
    value.operationTypes,
    "operationTypes"
  );

  const accounts = stringList(value.accounts, "accounts");
  const doctors = stringList(value.doctors, "doctors");

  const groups = value.groups.map(group => {
    if (
      !isRecord(group) ||
      typeof group.operationType !== "string" ||
      !operationTypes.includes(group.operationType) ||
      !Array.isArray(group.categories)
    ) {
      invalidDictionary("groups");
    }

    const categories = group.categories.map(item => {
      if (
        !isRecord(item) ||
        typeof item.category !== "string" ||
        !item.category.trim() ||
        (
          item.articleMode !== "LIST" &&
          item.articleMode !== "MANUAL"
        )
      ) {
        invalidDictionary("categories");
      }

      const articles = stringList(
        item.articles,
        "articles"
      );

      if (
        item.articleMode === "MANUAL" &&
        articles.length !== 0
      ) {
        invalidDictionary("articleMode");
      }

      return {
        category: item.category,
        articleMode: item.articleMode,
        articles
      };
    });

    if (
      new Set(categories.map(item => item.category)).size !==
      categories.length
    ) {
      invalidDictionary("duplicateCategories");
    }

    return {
      operationType: group.operationType,
      categories
    };
  });

  if (
    operationTypes.length === 0 ||
    groups.length !== operationTypes.length ||
    new Set(groups.map(group => group.operationType)).size !==
    operationTypes.length
  ) {
    invalidDictionary("operationGroups");
  }

  return {
    version: value.version,
    source: "DOMAIN",
    schemaMode: "DICTIONARIES_ONLY",
    domainOptionsReady: true,
    operationTypes,
    accounts,
    doctors,
    groups,
    canSubmit: false,
    checkedAt: value.checkedAt,
    durationMs: value.durationMs
  };
}

function noStore<T extends Response>(response: T): T {
  response.headers.set(
    "Cache-Control",
    "private, no-store, max-age=0"
  );

  return response;
}

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  const startedAt = Date.now();

  try {
    const context = await requireSessionContext();

    assertPermission(context, "operation:create");

    if (new URL(request.url).searchParams.size !== 0) {
      throw new AppError({
        status: 400,
        code: "INVALID_DICTIONARIES_REQUEST",
        userMessage: "Некоректний запит довідників.",
        retryable: false
      });
    }

    const response = await callAppsScriptAdapter<
      {
        schemaMode: "DICTIONARIES_ONLY";
        operationType: null;
        category: null;
        article: null;
      },
      unknown
    >({
      requestId,
      command: "getOperationFormSchemaWeb",
      context,
      idempotencyKey: null,
      signal: request.signal,
      payload: {
        schemaMode: "DICTIONARIES_ONLY",
        operationType: null,
        category: null,
        article: null
      }
    });

    const envelope = response.data;

    const raw =
      isRecord(envelope) && "result" in envelope
        ? envelope.result
        : envelope;

    const dictionaries = validateDictionaries(raw);

    return noStore(
      apiOk(
        requestId,
        {
          ...dictionaries,
          userId: context.userId,
          role: context.role,
          sessionExpiresAt: context.expiresAt,
          projectId: context.projectId,
          locationId: context.locationId,
          activeYear: context.activeYear,
          totalDurationMs: Date.now() - startedAt
        },
        "Довідники філії отримано.",
        "PROFIN_DICTIONARIES_READY"
      )
    );
  } catch (error) {
    return noStore(apiFromError(requestId, error));
  }
}