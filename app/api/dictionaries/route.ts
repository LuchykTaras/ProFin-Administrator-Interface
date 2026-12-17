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
    value.version !== "PROFIN_DICTIONARIES_PERF16_V2" ||
    value.source !== "DOMAIN" ||
    value.schemaMode !== "DICTIONARIES_ONLY" ||
    value.domainOptionsReady !== true ||
    value.canSubmit !== false ||
    !Array.isArray(value.groups) ||
    !isRecord(value.formRules) ||
    value.formRules.version !== "PROFIN_OPERATION_FORM_RULES_V1" ||
    !Array.isArray(value.formRules.sections) ||
    !Array.isArray(value.formRules.rules) ||
    !Array.isArray(value.formRules.statusArticles) ||
    !isRecord(value.formRules.inventoryReceiptOptions) ||
    !isRecord(value.dictionaryRevision) ||
    typeof value.dictionaryRevision.tracked !== "boolean" ||
    !(typeof value.dictionaryRevision.revision === "string" || value.dictionaryRevision.revision === null)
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

  const ruleIds = new Set<string>();
  const formRules = value.formRules.rules.map(rule => {
    if (
      !isRecord(rule) ||
      typeof rule.operationType !== "string" ||
      !operationTypes.includes(rule.operationType) ||
      typeof rule.category !== "string" ||
      typeof rule.article !== "string" ||
      (rule.articleMode !== "LIST" && rule.articleMode !== "MANUAL") ||
      !Array.isArray(rule.sections) ||
      !Array.isArray(rule.fields) ||
      typeof rule.requiresPatients !== "boolean" ||
      typeof rule.requiresStoredVaccines !== "boolean" ||
      typeof rule.requiresInventory !== "boolean" ||
      typeof rule.staticWriteEnabled !== "boolean"
    ) invalidDictionary("formRules.rules");

    const id = JSON.stringify([rule.operationType, rule.category, rule.article]);
    if (ruleIds.has(id)) invalidDictionary("duplicateFormRule");
    ruleIds.add(id);

    const sections = rule.sections.map(section => {
      if (!isRecord(section) || typeof section.id !== "string" ||
          typeof section.title !== "string" || typeof section.order !== "number" ||
          typeof section.visible !== "boolean" || typeof section.domainControlled !== "boolean") {
        invalidDictionary("formRules.sections");
      }
      return section;
    });
    const fields = rule.fields.map(field => {
      if (!isRecord(field) || typeof field.key !== "string" ||
          typeof field.label !== "string" || typeof field.kind !== "string" ||
          typeof field.section !== "string" || typeof field.order !== "number" ||
          typeof field.required !== "boolean" || typeof field.visible !== "boolean" ||
          typeof field.enabled !== "boolean" ||
          (field.dynamicOptions !== null && !["PATIENTS", "STORED_VACCINES", "INVENTORY"].includes(String(field.dynamicOptions)))) {
        invalidDictionary("formRules.fields");
      }
      return field;
    });
    return {...rule, sections, fields};
  });

  const hasRule = (type: string, category: string, article: string) =>
    ruleIds.has(JSON.stringify([type, category, article]));
  for (const group of groups) {
    if (!hasRule(group.operationType, "", "")) invalidDictionary("missingTypeRule");
    for (const category of group.categories) {
      if (!hasRule(group.operationType, category.category, "")) invalidDictionary("missingCategoryRule");
      if (category.articleMode === "LIST") {
        for (const article of category.articles) {
          if (!hasRule(group.operationType, category.category, article)) invalidDictionary("missingArticleRule");
        }
      }
    }
  }

  const baseSections = value.formRules.sections.map(section => {
    if (!isRecord(section) || typeof section.id !== "string" ||
        typeof section.title !== "string" || typeof section.order !== "number" ||
        typeof section.visible !== "boolean" || typeof section.domainControlled !== "boolean") {
      invalidDictionary("formRules.sections");
    }
    return section;
  });

  const statusArticles = stringList(value.formRules.statusArticles, "formRules.statusArticles");
  const inventoryReceiptOptions: Record<string, string[]> = {};
  for (const [key, values] of Object.entries(value.formRules.inventoryReceiptOptions)) {
    if (!key.trim()) invalidDictionary("inventoryReceiptOptions.key");
    inventoryReceiptOptions[key] = stringList(values, `inventoryReceiptOptions.${key}`);
  }

  if (formRules.length === 0) invalidDictionary("emptyFormRules");

  return {
    version: value.version,
    source: "DOMAIN",
    schemaMode: "DICTIONARIES_ONLY",
    domainOptionsReady: true,
    operationTypes,
    accounts,
    doctors,
    groups,
    dictionaryRevision: value.dictionaryRevision,
    formRules: {
      version: "PROFIN_OPERATION_FORM_RULES_V1",
      sections: baseSections,
      statusArticles,
      inventoryReceiptOptions,
      rules: formRules
    },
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

    const url = new URL(request.url);
    if (url.searchParams.get("mode") === "revision" && url.searchParams.size === 1) {
      const revisionResponse = await callAppsScriptAdapter<{
        schemaMode: "DICTIONARY_REVISION_ONLY";
      }, unknown>({
        requestId, command: "getOperationFormSchemaWeb", context,
        idempotencyKey: null, signal: request.signal,
        payload: { schemaMode: "DICTIONARY_REVISION_ONLY" }
      });
      const envelope = revisionResponse.data;
      const raw = isRecord(envelope) && "result" in envelope ? envelope.result : envelope;
      if (!isRecord(raw) || raw.schemaMode !== "DICTIONARY_REVISION_ONLY" ||
          !isRecord(raw.dictionaryRevision) || typeof raw.dictionaryRevision.tracked !== "boolean" ||
          !(typeof raw.dictionaryRevision.revision === "string" || raw.dictionaryRevision.revision === null)) {
        invalidDictionary("revision");
      }
      return noStore(apiOk(requestId, {
        version: "PROFIN_DICTIONARIES_PERF16_V2",
        dictionaryRevision: raw.dictionaryRevision
      }, "Версію довідників перевірено.", "DICTIONARIES_REVISION"));
    }

    if (url.searchParams.size !== 0) {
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
