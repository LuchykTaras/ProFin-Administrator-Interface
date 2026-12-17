import {
  apiRequest,
  ApiClientError
} from "@/lib/client/api-client";

import type {
  InterfaceBootstrapData
} from "@/lib/contracts/interface";

type DictionaryContext = InterfaceBootstrapData["context"];

export type DictionaryCategory = {
  category: string;
  articleMode: "LIST" | "MANUAL";
  articles: string[];
};

export type DictionaryGroup = {
  operationType: string;
  categories: DictionaryCategory[];
};

export type DictionaryFormRule = {
  operationType: string;
  category: string;
  article: string;
  articleMode: "LIST" | "MANUAL";
  sections: Array<{
    id: string;
    title: string;
    description: string | null;
    order: number;
    visible: boolean;
    domainControlled: boolean;
  }>;
  fields: Array<{
    key: string;
    label: string;
    kind: string;
    section: string;
    order: number;
    required: boolean;
    visible: boolean;
    enabled: boolean;
    placeholder: string | null;
    defaultValue: string | null;
    dynamicOptions: "PATIENTS" | "STORED_VACCINES" | "INVENTORY" | null;
    inventoryType: string | null;
  }>;
  requiresPatients: boolean;
  requiresStoredVaccines: boolean;
  requiresInventory: boolean;
  inventoryType: string | null;
  staticWriteEnabled: boolean;
  unavailableReason: string | null;
  manualArticle: boolean;
};

export type DictionaryFormRules = {
  version: "PROFIN_OPERATION_FORM_RULES_V1";
  sections: DictionaryFormRule["sections"];
  statusArticles: string[];
  inventoryReceiptOptions: Record<string, string[]>;
  rules: DictionaryFormRule[];
};

export type DictionariesData = {
  version: "PROFIN_DICTIONARIES_PERF16_V2";
  source: "DOMAIN";
  schemaMode: "DICTIONARIES_ONLY";
  domainOptionsReady: true;
  canSubmit: false;

  userId: string;
  role: DictionaryContext["role"];
  sessionExpiresAt: string;
  projectId: string;
  locationId: string;
  activeYear: number;

  operationTypes: string[];
  accounts: string[];
  doctors: string[];
  groups: DictionaryGroup[];
  formRules: DictionaryFormRules;
  dictionaryRevision: { tracked: boolean; revision: string | null };

  checkedAt: string;
  durationMs: number;
  totalDurationMs: number;
};

let generation = 0;
const cachedByContext = new Map<string, DictionariesData>();
const inFlightByContext = new Map<string, Promise<DictionariesData>>();
const controllerByContext = new Map<string, AbortController>();
const revisionCheckedAtByContext = new Map<string, number>();
const revisionCheckByContext = new Map<string, Promise<void>>();
const revisionTokenByContext = new Map<string, symbol>();
const REVISION_CHECK_INTERVAL_MS = 5 * 60_000;

function contextKey(context: DictionaryContext): string {
  return JSON.stringify([
    context.userId,
    context.role,
    context.sessionExpiresAt,
    context.projectId,
    context.locationId,
    context.activeYear
  ]);
}

function isSessionValid(context: DictionaryContext): boolean {
  return Date.parse(context.sessionExpiresAt) > Date.now();
}

function isMatchingContext(
  data: DictionariesData,
  context: DictionaryContext
): boolean {
  return (
    data.userId === context.userId &&
    data.role === context.role &&
    data.sessionExpiresAt === context.sessionExpiresAt &&
    data.projectId === context.projectId &&
    data.locationId === context.locationId &&
    data.activeYear === context.activeYear
  );
}

export function clearDictionariesCache(): void {
  generation++;
  for (const controller of controllerByContext.values()) controller.abort();
  controllerByContext.clear();
  inFlightByContext.clear();
  cachedByContext.clear();
  revisionCheckedAtByContext.clear();
  revisionCheckByContext.clear();
  revisionTokenByContext.clear();
}

function clearContextCache(key: string): void {
  controllerByContext.get(key)?.abort();
  controllerByContext.delete(key);
  inFlightByContext.delete(key);
  cachedByContext.delete(key);
  revisionCheckedAtByContext.delete(key);
  revisionCheckByContext.delete(key);
  revisionTokenByContext.delete(key);
}

/** Explicit refresh for one branch/user context; other branch caches stay isolated. */
export async function refreshDictionaries(
  bootstrap: InterfaceBootstrapData
): Promise<DictionariesData> {
  clearContextCache(contextKey(bootstrap.context));
  return getDictionaries(bootstrap);
}

export async function getDictionaries(
  bootstrap: InterfaceBootstrapData
): Promise<DictionariesData> {
  if (typeof window === "undefined") throw new Error("DICTIONARIES_BROWSER_ONLY");
  const context = { ...bootstrap.context };
  if (!bootstrap.permissions.operationCreate || !isSessionValid(context)) {
    clearDictionariesCache();
    throw new ApiClientError({ status: 403, code: "DICTIONARIES_CONTEXT_INVALID",
      userMessage: "Доступ до довідників відсутній.", retryable: false });
  }

  const key = contextKey(context);
  const cached = cachedByContext.get(key);
  if (cached) {
    if (Date.now() - (revisionCheckedAtByContext.get(key) ?? 0) >= REVISION_CHECK_INTERVAL_MS) {
      await checkDictionaryRevision(bootstrap, key, cached);
    }
    const latest = cachedByContext.get(key) ?? cached;
    return structuredClone(latest);
  }
  const existing = inFlightByContext.get(key);
  if (existing) return structuredClone(await existing);

  const requestGeneration = generation;
  const requestController = new AbortController();
  controllerByContext.set(key, requestController);
  const request = (async () => {
    try {
      const response = await apiRequest<DictionariesData>("/api/dictionaries", {
        method: "GET", cache: "no-store", signal: requestController.signal
      });
      const data = response.data;
      if (!data || data.version !== "PROFIN_DICTIONARIES_PERF16_V2" ||
          data.source !== "DOMAIN" || data.schemaMode !== "DICTIONARIES_ONLY" ||
          data.domainOptionsReady !== true || data.canSubmit !== false ||
          !Array.isArray(data.operationTypes) || !Array.isArray(data.accounts) ||
          !Array.isArray(data.doctors) || !Array.isArray(data.groups) ||
          !data.formRules || data.formRules.version !== "PROFIN_OPERATION_FORM_RULES_V1" ||
          !Array.isArray(data.formRules.rules) ||
          !data.dictionaryRevision || typeof data.dictionaryRevision.tracked !== "boolean" ||
          !(typeof data.dictionaryRevision.revision === "string" || data.dictionaryRevision.revision === null)) {
        throw new ApiClientError({ status: 502, code: "INVALID_DICTIONARIES_RESPONSE",
          userMessage: "Сервер повернув некоректні довідники.", retryable: false });
      }
      if (!isMatchingContext(data, context)) {
        throw new ApiClientError({ status: 409, code: "DICTIONARIES_CONTEXT_MISMATCH",
          userMessage: "Отримані довідники не відповідають активному контексту.", retryable: false });
      }
      if (generation !== requestGeneration || requestController.signal.aborted || !isSessionValid(context)) {
        throw new DOMException("Dictionary request cancelled", "AbortError");
      }
      cachedByContext.set(key, data);
      revisionCheckedAtByContext.set(key, Date.now());
      return data;
    } finally {
      if (generation === requestGeneration && controllerByContext.get(key) === requestController) {
        inFlightByContext.delete(key);
        controllerByContext.delete(key);
      }
    }
  })();
  inFlightByContext.set(key, request);
  return structuredClone(await request);
}

export function getCachedDictionaries(
  bootstrap: InterfaceBootstrapData
): DictionariesData | null {
  if (!bootstrap.permissions.operationCreate || !isSessionValid(bootstrap.context)) {
    clearDictionariesCache();
    return null;
  }
  const data = cachedByContext.get(contextKey(bootstrap.context));
  return data ? structuredClone(data) : null;
}

async function checkDictionaryRevision(
  bootstrap: InterfaceBootstrapData,
  key: string,
  cached: DictionariesData
): Promise<void> {
  const existing = revisionCheckByContext.get(key);
  if (existing) return existing;
  const token = Symbol(key);
  const requestGeneration = generation;
  revisionTokenByContext.set(key, token);
  const request = (async () => {
    try {
      const response = await apiRequest<{ dictionaryRevision: { tracked: boolean; revision: string | null } }>(
        "/api/dictionaries?mode=revision", { method: "GET", cache: "no-store" }
      );
      const current = response.data?.dictionaryRevision;
      if (generation !== requestGeneration || !isSessionValid(bootstrap.context)) return;
      if (!current || typeof current.tracked !== "boolean" ||
          !(typeof current.revision === "string" || current.revision === null)) return;
      revisionCheckedAtByContext.set(key, Date.now());
      if (current.tracked && (!cached.dictionaryRevision.tracked ||
          current.revision !== cached.dictionaryRevision.revision)) {
        clearContextCache(key);
        await getDictionaries(bootstrap);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("profin:dictionaries-updated", {
            detail: { locationId: bootstrap.context.locationId, activeYear: bootstrap.context.activeYear }
          }));
        }
      }
    } catch {
      // A failed revision check keeps the last validated cache; manual refresh remains available.
    } finally {
      if (revisionTokenByContext.get(key) === token) {
        revisionCheckByContext.delete(key);
        revisionTokenByContext.delete(key);
      }
    }
  })();
  revisionCheckByContext.set(key, request);
  return request;
}

export function getDictionariesCacheStatus() {
  return {
    ready: cachedByContext.size > 0,
    loading: inFlightByContext.size > 0,
    contexts: cachedByContext.size,
    operationTypes: [...cachedByContext.values()].reduce((max, data) => Math.max(max, data.operationTypes.length), 0),
    accounts: [...cachedByContext.values()].reduce((max, data) => Math.max(max, data.accounts.length), 0),
    doctors: [...cachedByContext.values()].reduce((max, data) => Math.max(max, data.doctors.length), 0)
  };
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "pagehide",
    clearDictionariesCache
  );
}
