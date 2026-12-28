# 🔐 Memory Wallet

> **Your AI memory. Your rules.**

A local-first browser extension that lets you own the memory you share with AI
applications. Profiles act as context boundaries; AI apps must *request* access, and you decide.

**How it works on ChatGPT/Claude:** when you press Enter or click Send, your message is paused,
a permission card appears instantly, and only after you ALLOW does `[Memory Wallet Context]`
+ your question go out together — so the answer is generated *with* your memory. DENY sends
your original question unchanged.

Everything is stored in `chrome.storage.local` and `IndexedDB` on your device. There is no
backend, no auth, no analytics, and **no outbound network request at all** — the embedding model
and fonts ship inside the extension package (see [Privacy Policy](docs/PRIVACY.md)).

---

## Install & build

Requirements: Node 22+, Chrome 120+.

1. `npm install`
2. `npm run fetch:model` — build-time only, needs internet. Downloads the hash-pinned
   embedding model into `models/` (gitignored, ~23 MB). The build refuses to run without it
   so a package can never ship with semantic search silently broken.
3. `npm run build`
4. Open `chrome://extensions` in Chrome, enable **Developer mode**, click **Load unpacked**,
   and select the `dist/` folder.
5. Pin "Memory Wallet" from the puzzle-piece menu.

For a store-ready package, run `npm run release`: it produces a minified production bundle,
zips the extension (excluding the local test harness) to `dist.zip`, and runs the offline gate.
That `dist.zip` can also be loaded unpacked or uploaded to the Chrome Web Store.

For rebuild-on-save: `npm run watch`, then hit ↻ on `chrome://extensions` after changes.
Typecheck with `npm run typecheck` and verify the model with `npm run check:model`.

## Run it & check

1. Open `https://chatgpt.com` or `https://claude.ai` in a fresh tab. A small **🔐 pill**
   bottom-right confirms the content script is injected.
2. Ask a question normally. When the request matches memories, your message pauses and the
   permission card appears: app, profile, reason, preview of what will be shared, and duration.
3. **Allow** shares exactly the previewed memories (plus your question) in one message. **Deny**
   or Escape sends your original question unchanged. Clicking **Always** creates a standing grant
   so later questions share silently for that app × profile pair; revoke it from the receipt or
   **Dashboard → Permissions**.
4. Check **Dashboard → Requests** to audit the query, matched memories, decision, and timestamp.
   Request logs store matched memory IDs only, not copies of memory text.

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| No pill visible | Content script not injected — hard-refresh the ChatGPT/Claude tab. |
| Pill there, nothing happens on send | Check the page console for `[Memory Wallet]` lines; site markup may have changed — selectors live in `src/providers/`. |
| Red status dot in popup | Background worker crashed — open its console via `chrome://extensions`. |
| "Memory Wallet was reloaded — refresh this tab" toast | Extension was reloaded/updated; refresh the AI tab. |
| Semantic status shows an error | Settings → Semantic search → **Reset model**, then **Rebuild index**; check the offscreen console. No network is involved. |

## Getting memories in

**Primary path — "what does my AI know about me?"** On first open (or Settings → Run setup again):

1. Copy the shipped prompt: *"List everything you remember about me as short bullet points — one fact per bullet, no commentary. Only include things I explicitly told you. If you're unsure, leave it out."*
2. Send it in ChatGPT or Claude. You can paste the answer into the wizard, or use the
   **one-click import** button on the on-page pill to send the prompt and capture the reply.
3. **Review** every proposal — untick or edit any line. Changed facts are shown side by side
   with the existing value, and you choose **Keep old / Use new / Keep both** (replaced values
   are retained in `previousValues`). Nothing is saved until you confirm.
4. **Save**, then try it live. No JSON export, no file picker, no settings page.

If the AI has no memory yet (or refuses), the wizard offers four short questions as a fallback.
JSON import still works under **Advanced** in setup and from the Memories tab; the parser accepts
arrays of strings, arrays of objects (`content`/`text`/`title`/…), and wrappers like
`{ "memories": [...] }`. Everything is extracted locally — nothing is uploaded. There is no cap
on the number of memories or on facts per paste.

## Tests & evaluation

- `npm test` — zero-framework Node tests covering extraction (ChatGPT bullets, Claude prose,
  refusal, messy paste, a 100+ fact long-answer fixture, updates and dedupe), ranking,
  consent rules, preview pinning, embedding budgets, composer text, card keyboard handling,
  and the v4 demo-cleanup migration.
- `npm run eval:retrieval` — runs the bundled model against the labelled retrieval eval set
  (`scripts/fixtures/retrieval-eval.json`: 35 answerable + 8 unanswerable queries). At the
  current `SEMANTIC_THRESHOLD = 0.25` it reports 74% recall, 66% precision, 0% false-share,
  and 1.09 memories shared on average; none of the unanswerable queries share anything.
- `npm run check:no-remote` — hard release gate: fails if `dist/` references a remote font,
  script, or `url()`, or if the bundled embedding model is missing.

## Folder structure

```
memplug/
├── package.json               # deps: react, react-dom, @huggingface/transformers
├── tsconfig.json
├── scripts/
│   ├── build.mjs              # esbuild bundling → dist/ (+ model + wasm copy, --zip)
│   ├── fetch-model.mjs        # downloads/verifies the hash-pinned model into models/
│   ├── check-no-remote.mjs    # release gate: no remote resources in dist/
│   ├── eval-retrieval.mjs     # labelled retrieval evaluation
│   ├── test-*.mjs             # pure-logic + migration tests (run by npm test)
│   └── fixtures/              # synthetic long-answer + retrieval eval sets
├── src/
│   ├── manifest.json          # MV3 manifest (copied to dist/)
│   ├── managed-schema.json    # Chrome Enterprise policy schema
│   ├── assets/                # extension icons + bundled fonts
│   ├── offscreen/             # hidden page hosting the bundled embedding model
│   ├── shared/                # shared by background, content, popup, options
│   │   ├── types.ts, constants.ts, storage.ts
│   │   ├── retrieval.ts, rank.ts, vectorStore.ts, embedBudget.ts
│   │   ├── contextBlock.ts, previewPin.ts, requestLog.ts
│   │   ├── permissions.ts, consent.ts, actions.ts
│   │   ├── extract.ts, classify.ts
│   │   ├── messages.ts, demoData.ts
│   ├── providers/             # ChatGPT/Claude adapters + composer text helpers
│   ├── background/            # service worker, orchestrator, embedding service
│   ├── content/               # interception, pending flow, import flow, modal, toast
│   ├── ui/                    # design tokens, icons, hooks, formatting, content tokens
│   ├── popup/                 # extension popup (React)
│   ├── options/               # full dashboard + onboarding wizard (React)
│   └── test/                  # visual harness (stub chrome.* store)
└── dist/                      # build output → load this folder as an unpacked extension
```

## What works

- **Intercept-at-send consent flow** — pause message → permission card → allow sends
  context + question together; deny/Escape sends the original unchanged exactly once. A failed
  background wake or abandoned card never strands your question; cancelled requests are logged.
- **Preview before you allow + in-card profile switch** — the card previews what would be
  shared for every profile, and **Allow** shares exactly the pinned previewed memories (only
  those still present if you edited or deleted memories while the card was open).
- **Standing grants + share receipts** — Once / Session / Always durations, silent
  auto-approval with standing grants (still logged), and a receipt with **View receipt** and
  **Stop auto-sharing**.
- **On-device semantic matching** — local `all-MiniLM-L6-v2` embeddings bundled in the package
  as a tier between keyword evidence and opt-in general fallback. Phrase/anchor scoring, IDF,
  and tiebreak-only category hints improve ranking; section headings (`context`) are embedded
  and searchable. The model warms at startup and cold-start waits are bounded so the first
  question does not hang. No download, no network; disable anytime in Settings.
- **Import & review** — paste or one-click import from ChatGPT/Claude, unlimited facts, grouping
  and search in review, edits/unticking, update proposals with **Keep old / Use new / Keep both**
  and `previousValues` history, plus JSON import for structured exports.
- **Memory management** — profiles and per-memory CRUD, per-memory delete with vector cleanup,
  export all data as JSON, clear demo data, factory reset.
- **Enterprise policy hook** — Chrome managed-storage schema lets an admin require approval,
  cap memories per request, or disable semantic/general matching. Read on-device only.
- **Offline by construction** — model and fonts are bundled; `npm run check:no-remote` enforces it.

## Known limitations

- **DOM selectors and send interception are fragile** — ChatGPT/Claude markup changes can break
  detection, injection, or send-pausing; everything lives in one small file per provider by design.
  If interception fails (non-standard send handling), the extension falls back to after-send mode.
- Context is delivered via the visible composer (not invisible injection) — intentional and honest.
- Request logs store matched memory IDs, not snapshots: viewing an old request resolves IDs against
  current memories, so edited memories show their current text and deleted memories are omitted.
- While a memory request is open, pressing Enter again shows "still handling your previous request".
- "This browser" grants live in `chrome.storage.session` and reset when the browser closes.
  "Always" grants are persisted in `chrome.storage.local`. Both are revoked from the receipt or
  Permissions.
- The bundled embedding model is English-only; non-English queries fall back to general context
  when enabled.
- No cross-device sync, no encryption-at-rest beyond Chrome's profile storage, no Gemini.
