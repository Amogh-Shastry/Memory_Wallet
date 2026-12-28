import type { MemoryRequest } from "./types";

/**
 * Patch a request log entry in place, or insert `fallback` when the request
 * was never logged (standing-grant auto-approve has no pending card step).
 * Pure so the audit-log invariant can be unit tested without chrome.*.
 */
export function upsertRequestLog(
  requests: MemoryRequest[],
  requestId: string,
  patch: Partial<MemoryRequest>,
  fallback?: MemoryRequest,
): MemoryRequest[] | null {
  const idx = requests.findIndex((r) => r.id === requestId);
  if (idx !== -1) {
    const next = requests.slice();
    next[idx] = { ...next[idx], ...patch };
    return next;
  }
  if (!fallback) return null;
  return [{ ...fallback, ...patch }, ...requests];
}
