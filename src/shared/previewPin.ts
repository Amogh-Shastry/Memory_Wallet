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
