import {
  apiRequest,
  ApiClientError
} from "@/lib/client/api-client";

import type {
  OperationFieldOption
} from "@/lib/contracts/operations";
import type { InterfaceBootstrapData } from "@/lib/contracts/interface";

type Entry = { expiresAt: number; patients: OperationFieldOption[] };
const TTL_MS = 60_000;
const cache = new Map<string, Entry>();
const inFlight = new Map<string, Promise<OperationFieldOption[]>>();
const requestTokens = new Map<string, symbol>();

function keyFor(bootstrap: InterfaceBootstrapData): string {
  const c = bootstrap.context;
  return JSON.stringify([c.userId, c.role, c.sessionExpiresAt, c.projectId, c.locationId, c.activeYear]);
}

export function clearOperationPatientOptionsCache(): void {
  cache.clear();
  inFlight.clear();
  requestTokens.clear();
}

/** Invalidate the directory-derived patient list and refresh mounted forms. */
export function invalidateOperationPatientOptionsCache(): void {
  clearOperationPatientOptionsCache();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("profin:patient-options-invalidated"));
  }
}

/** Invalidate only this branch directory and refresh its mounted forms. */
export function invalidateOperationPatientOptionsCacheForLocation(locationId: string): void {
  for (const key of cache.keys()) {
    try { if (JSON.parse(key)[4] === locationId) cache.delete(key); } catch { cache.delete(key); }
  }
  for (const key of inFlight.keys()) {
    try { if (JSON.parse(key)[4] === locationId) { inFlight.delete(key); requestTokens.delete(key); } } catch { inFlight.delete(key); requestTokens.delete(key); }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("profin:patient-options-invalidated", { detail: { locationId } }));
  }
}

export async function getOperationPatientOptions(
  bootstrap: InterfaceBootstrapData,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<OperationFieldOption[]> {
  if (signal?.aborted) throw new DOMException("Request cancelled", "AbortError");
  if (!bootstrap.permissions.operationCreate || Date.parse(bootstrap.context.sessionExpiresAt) <= Date.now()) {
    clearOperationPatientOptionsCache();
    throw new ApiClientError({ status: 403, code: "PATIENT_OPTIONS_CONTEXT_INVALID",
      userMessage: "Доступ до списку пацієнтів відсутній.", retryable: false });
  }
  const key = keyFor(bootstrap);
  if (forceRefresh) { cache.delete(key); inFlight.delete(key); requestTokens.delete(key); }
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return structuredClone(cached.patients);
  const existing = inFlight.get(key);
  if (existing) return structuredClone(await existing);

  const token = Symbol(key);
  requestTokens.set(key, token);
  const request = apiRequest<{ patients: OperationFieldOption[] }>("/api/operations/patient-options", {
    method: "GET", cache: "no-store"
  }).then(envelope => {
    const patients = envelope.data?.patients;
    if (!Array.isArray(patients) || patients.some(item => !item || typeof item.value !== "string" || typeof item.label !== "string")) {
      throw new ApiClientError({ status: 502, code: "EMPTY_PATIENT_OPTIONS_RESPONSE",
        userMessage: "Сервер не повернув список пацієнтів.", requestId: envelope.requestId, retryable: true });
    }
    if (requestTokens.get(key) === token) cache.set(key, { expiresAt: Date.now() + TTL_MS, patients });
    return patients;
  }).finally(() => {
    if (requestTokens.get(key) === token) { inFlight.delete(key); requestTokens.delete(key); }
  });
  inFlight.set(key, request);
  const result = await request;
  if (signal?.aborted) throw new DOMException("Request cancelled", "AbortError");
  return structuredClone(result);
}

if (typeof window !== "undefined") window.addEventListener("pagehide", clearOperationPatientOptionsCache);
