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

export type DictionariesData = {
  version: "PROFIN_DICTIONARIES_PERF16_V1";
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

  checkedAt: string;
  durationMs: number;
  totalDurationMs: number;
};

let activeKey: string | null = null;
let generation = 0;

let cachedData: DictionariesData | null = null;

let inFlight: Promise<DictionariesData> | null = null;
let controller: AbortController | null = null;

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

  controller?.abort();

  controller = null;
  activeKey = null;
  cachedData = null;
  inFlight = null;
}

export async function getDictionaries(
  bootstrap: InterfaceBootstrapData
): Promise<DictionariesData> {
  if (typeof window === "undefined") {
    throw new Error("DICTIONARIES_BROWSER_ONLY");
  }

  const context = { ...bootstrap.context };

  if (
    !bootstrap.permissions.operationCreate ||
    !isSessionValid(context)
  ) {
    clearDictionariesCache();

    throw new ApiClientError({
      status: 403,
      code: "DICTIONARIES_CONTEXT_INVALID",
      userMessage: "Доступ до довідників відсутній.",
      retryable: false
    });
  }

  const key = contextKey(context);

  if (activeKey !== key) {
    clearDictionariesCache();
    activeKey = key;
  }

  if (cachedData) {
    return structuredClone(cachedData);
  }

  if (inFlight) {
    return structuredClone(await inFlight);
  }

  const requestGeneration = generation;
  const requestController = new AbortController();

  controller = requestController;

  inFlight = (async () => {
    try {
      const response = await apiRequest<DictionariesData>(
        "/api/dictionaries",
        {
          method: "GET",
          cache: "no-store",
          signal: requestController.signal
        }
      );

      const data = response.data;

      if (
        !data ||
        data.version !== "PROFIN_DICTIONARIES_PERF16_V1" ||
        data.source !== "DOMAIN" ||
        data.schemaMode !== "DICTIONARIES_ONLY" ||
        data.domainOptionsReady !== true ||
        data.canSubmit !== false ||
        !Array.isArray(data.operationTypes) ||
        !Array.isArray(data.accounts) ||
        !Array.isArray(data.doctors) ||
        !Array.isArray(data.groups)
      ) {
        throw new ApiClientError({
          status: 502,
          code: "INVALID_DICTIONARIES_RESPONSE",
          userMessage: "Сервер повернув некоректні довідники.",
          retryable: false
        });
      }

      if (!isMatchingContext(data, context)) {
        throw new ApiClientError({
          status: 409,
          code: "DICTIONARIES_CONTEXT_MISMATCH",
          userMessage:
            "Отримані довідники не відповідають активному контексту.",
          retryable: false
        });
      }

      if (
        generation !== requestGeneration ||
        activeKey !== key ||
        requestController.signal.aborted ||
        !isSessionValid(context)
      ) {
        throw new DOMException(
          "Dictionary request cancelled",
          "AbortError"
        );
      }

      cachedData = data;

      return data;
    } finally {
      if (generation === requestGeneration) {
        inFlight = null;
        controller = null;
      }
    }
  })();

  return structuredClone(await inFlight);
}

export function getCachedDictionaries(
  bootstrap: InterfaceBootstrapData
): DictionariesData | null {
  if (
    !bootstrap.permissions.operationCreate ||
    !isSessionValid(bootstrap.context) ||
    activeKey !== contextKey(bootstrap.context)
  ) {
    clearDictionariesCache();
    return null;
  }

  return cachedData
    ? structuredClone(cachedData)
    : null;
}

export function getDictionariesCacheStatus() {
  return {
    ready: cachedData !== null,
    loading: inFlight !== null,
    locationId: cachedData?.locationId ?? null,
    activeYear: cachedData?.activeYear ?? null,
    checkedAt: cachedData?.checkedAt ?? null,
    operationTypes: cachedData?.operationTypes.length ?? 0,
    accounts: cachedData?.accounts.length ?? 0,
    doctors: cachedData?.doctors.length ?? 0
  };
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "pagehide",
    clearDictionariesCache
  );
}