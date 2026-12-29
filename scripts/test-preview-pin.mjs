/**
 * Zero-dependency tests for the audit-log upsert and preview pinning.
 * Run via `npm test`.
 *
 * Regressions:
 *  - Standing-grant auto-approvals were never logged because updateLoggedRequest
 *    only patched existing entries (and the request was never inserted first).
 *  - Approval re-ran retrieval instead of sharing exactly the previewed list, so
 *    a model/index finishing mid-card could add memories the user never saw.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";

async function bundle(entry) {
  const res = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node18",
    logLevel: "silent",
  });
  return import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString("base64")}`);
}

const { upsertRequestLog } = await bundle("src/shared/requestLog.ts");
const { resolvePreviewedMemories, addPins, takePins, PIN_MAX_AGE_MS, PIN_MAX_ENTRIES } = await bundle("src/shared/previewPin.ts");

let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${label}`);
}

const baseReq = {
  id: "req-1",
  tabId: 7,
  aiApplicationId: "chatgpt",
  profileId: "p1",
  query: "q",
  requestedCategories: [],
  reason: "r",
  status: "pending",
  duration: null,
  matchedMemoryIds: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

check("upsert inserts an auto-approved request that was never logged", () => {
  const next = upsertRequestLog(
    [],
    "req-1",
    { status: "approved", duration: "always", matchedMemoryIds: ["m1"] },
    { ...baseReq, status: "approved" },
  );
  assert.equal(next.length, 1);
  assert.equal(next[0].id, "req-1");
  assert.equal(next[0].status, "approved");
  assert.equal(next[0].duration, "always");
  assert.deepEqual(next[0].matchedMemoryIds, ["m1"]);
});

check("upsert patches an existing pending request without duplicating it", () => {
  const next = upsertRequestLog([baseReq], "req-1", { status: "approved", duration: "once" });
  assert.equal(next.length, 1);
  assert.equal(next[0].status, "approved");
  assert.equal(next[0].query, "q");
});

check("upsert without a fallback stays a no-op for unknown requests", () => {
  assert.equal(upsertRequestLog([], "nope", { status: "denied" }), null);
});

const memories = [
  { id: "m1", profileId: "p1", content: "one", category: "other", importance: 0.5, createdAt: "1", updatedAt: "1" },
  { id: "m2", profileId: "p1", content: "two", category: "other", importance: 0.5, createdAt: "2", updatedAt: "2" },
  { id: "m3", profileId: "p2", content: "other profile", category: "other", importance: 0.5, createdAt: "3", updatedAt: "3" },
];

check("pinned approval returns exactly the previewed memories, in order, with sources", () => {
  const out = resolvePreviewedMemories(memories, "p1", [
    { id: "m2", source: "semantic" },
    { id: "m1", source: "keyword" },
  ]);
  assert.deepEqual(out.map((m) => m.id), ["m2", "m1"]);
  assert.deepEqual(out.map((m) => m.source), ["semantic", "keyword"]);
});

check("a memory added after the preview is not included", () => {
  const later = [
    ...memories,
    { id: "m4", profileId: "p1", content: "new", category: "other", importance: 0.9, createdAt: "4", updatedAt: "4" },
  ];
  const out = resolvePreviewedMemories(later, "p1", [{ id: "m1", source: "keyword" }]);
  assert.deepEqual(out.map((m) => m.id), ["m1"]);
});

check("deleted or wrong-profile previewed memories are skipped", () => {
  const out = resolvePreviewedMemories(
    memories.filter((m) => m.id !== "m2"),
    "p1",
    [
      { id: "m2", source: "keyword" },
      { id: "m3", source: "keyword" },
      { id: "m1", source: "keyword" },
    ],
  );
  assert.deepEqual(out.map((m) => m.id), ["m1"]);
});

check("an explicit empty preview shares nothing instead of falling back", () => {
  assert.deepEqual(resolvePreviewedMemories(memories, "p1", []), []);
});

check("no pinned preview signals the caller to use fresh retrieval", () => {
  assert.equal(resolvePreviewedMemories(memories, "p1", undefined), null);
});

check("a pin survives a card that stays open past the old 30 s pending TTL", () => {
  const t0 = 1_000_000;
  const pins = { p1: [{ id: "m1", source: "keyword" }] };
  const store = addPins({}, "req-1", pins, t0);
  const { previews } = takePins(store, "req-1", t0 + 45_000);
  assert.deepEqual(previews, pins);
});

check("a decision consumes its pins exactly once", () => {
  const store = addPins({}, "req-1", { p1: [] }, 0);
  const first = takePins(store, "req-1", 10);
  assert.deepEqual(first.previews, { p1: [] });
  assert.equal(takePins(first.store, "req-1", 20).previews, undefined);
});

check("taking one request's pins leaves other tabs' pins alone", () => {
  let store = addPins({}, "req-a", { p1: [{ id: "m1", source: "keyword" }] }, 0);
  store = addPins(store, "req-b", { p1: [{ id: "m2", source: "semantic" }] }, 5);
  const { store: rest } = takePins(store, "req-a", 10);
  assert.deepEqual(Object.keys(rest), ["req-b"]);
});

check("very old pins are pruned and the store stays bounded", () => {
  const old = addPins({}, "req-old", { p1: [] }, 0);
  assert.equal(takePins(old, "req-old", PIN_MAX_AGE_MS + 1).previews, undefined);
  let store = {};
  for (let i = 0; i < PIN_MAX_ENTRIES + 5; i++) store = addPins(store, `r${i}`, { p1: [] }, i);
  assert.equal(Object.keys(store).length, PIN_MAX_ENTRIES);
  assert.ok(`r${PIN_MAX_ENTRIES + 4}` in store && !("r0" in store));
});

console.log(`\n[preview-pin] OK — ${passed} checks passed\n`);
