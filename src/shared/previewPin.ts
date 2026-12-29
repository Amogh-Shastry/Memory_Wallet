import type { Memory, MemorySource } from "./types";

/** What the permission card showed for one profile: memory id + how it matched. */
export interface PreviewRef {
  id: string;
  source: MemorySource;
}

export interface PinnedMemory extends Memory {
  source: MemorySource;
}

/**
 * Resolve the exact memories a card previewed. Approval must share these,
 * never a fresh retrieval: indexing finishing while the card is open (or a
 * policy cap above the preview size) must not add anything the user did not see.
 *
 * Returns `null` when no preview was pinned (legacy / auto-approve path) so the
 * caller can fall back to retrieval. An explicit empty list returns `[]` and
 * shares nothing.
 */
export function resolvePreviewedMemories(
  all: Memory[],
  profileId: string,
  refs: PreviewRef[] | undefined,
): PinnedMemory[] | null {
  if (refs === undefined) return null;
  const byId = new Map<string, Memory>();
  for (const m of all) {
    if (m.profileId === profileId) byId.set(m.id, m);
  }
  const out: PinnedMemory[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    if (seen.has(ref.id)) continue;
    const memory = byId.get(ref.id);
    if (!memory) continue; // deleted while the card was open
    seen.add(ref.id);
    out.push({ ...memory, source: ref.source });
  }
  return out;
}

/**
 * Pinned previews, stored per request id.
 *
 * They used to ride on the tab's pending entry, which expires after 30 s so an
 * abandoned tab self-heals. A user who read the card for longer than that lost
 * the pin, and Allow quietly fell back to a fresh retrieval that could share
 * memories the card never showed. Pins now live on their own, keyed by request
 * id, until the decision takes them (or they are hours old).
 */
export interface PinEntry {
  at: number;
  previews: Record<string, PreviewRef[]>;
}
export type PinStore = Record<string, PinEntry>;

/** A card open longer than this is long gone; keeps session storage small. */
export const PIN_MAX_AGE_MS = 6 * 60 * 60 * 1000;
/** Upper bound on stored pins, newest kept. */
export const PIN_MAX_ENTRIES = 20;

export function prunePins(store: PinStore, now: number): PinStore {
  const live = Object.entries(store ?? {})
    .filter(([, e]) => e && now - e.at <= PIN_MAX_AGE_MS)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, PIN_MAX_ENTRIES);
  return Object.fromEntries(live);
}

export function addPins(
  store: PinStore,
  requestId: string,
  previews: Record<string, PreviewRef[]>,
  now: number,
): PinStore {
  return prunePins({ ...(store ?? {}), [requestId]: { at: now, previews } }, now);
}

/** Remove and return a request's pins (a decision consumes them exactly once). */
export function takePins(
  store: PinStore,
  requestId: string,
  now: number,
): { previews: Record<string, PreviewRef[]> | undefined; store: PinStore } {
  const pruned = prunePins(store, now);
  const previews = pruned[requestId]?.previews;
  delete pruned[requestId];
  return { previews, store: pruned };
}
