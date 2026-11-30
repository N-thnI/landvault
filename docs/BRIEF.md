# LandVault — Fixed Brief + Build Prompt

**Hackathon:** Google Firebase #BuildHybridAI 2026
**Deadline:** Monday 30 November 2026, 11:00 PM WAT (2:00 PM PT). Internal target: submitted by **6:00 PM WAT Monday**.
**Stack:** React + Vite + TypeScript + Tailwind CSS + Firebase AI Logic (firebase v12.5.0+), Firestore (offline persistence), App Check, Hosting.

---

# Part 1 — The fixed brief

## One line

**LandVault lets surveyors, valuers and property lawyers use cloud AI on confidential land files without the cloud ever seeing who or where. It also works in the field with no signal.**

## What changed from the original brief, and why

| # | Original | Fixed | Why |
|---|---|---|---|
| 1 | Masking ran `ONLY_ON_DEVICE / PREFER_ON_DEVICE` | Masking is **`ONLY_ON_DEVICE`, never cloud**. Without Gemini Nano it falls back to rules-only masking plus manual highlighting. | `PREFER_ON_DEVICE` silently sends the raw document to the cloud when Nano is missing. That breaks the core promise. |
| 2 | Field mode sold as a phone PWA with offline AI | **Honest split:** on phones, capture and save work fully offline (forms, rules, Firestore cache). On-device AI structuring runs on a laptop (site office, vehicle, or back at base). | Gemini Nano hybrid inference on web runs in desktop Chrome only. Judges will spot an overclaim. |
| 3 | Exact Naira amounts masked before the cloud | Mask **identity and location** only. Keep quantities and descriptions: tree counts, crop types, plot size, building type, rent amounts in contracts. | The cloud can't audit or explain a valuation if every number is hidden. Amounts aren't PII on their own once names and plots are masked. |
| 4 | Cloud generates "official" Compensation Valuation Schedules | **Compensation maths runs locally and deterministically** from a loaded rate table, clearly labelled SAMPLE RATES. The cloud writes the narrative, checks consistency, and flags issues. The output is a **DRAFT for the surveyor's review and signature.** | Rates come from official state schedules; an LLM will invent them. Valuation is a regulated profession, so an AI "official" report is a liability. |
| 5 | "0 bytes of raw PII ever sent" | **"0 raw files sent to the cloud"**, plus a mandatory **preview + confirm** of the exact masked payload before every cloud call, and a final leak scan. | The local model can miss a name. The claim must be one we can prove. |
| 6 | All PDFs supported | Typed PDFs, .docx and .txt in the demo. **Scanned PDFs** (common for deeds and C of Os) are detected, and the app says "scanned document: OCR coming next". | `pdfjs` extracts text only from text-based PDFs. |
| 7 | "Gemini 2.5 Flash" hard-coded | The cloud model is a config value. Use whichever model Firebase AI Logic currently supports; name it in the README only after checking. | Avoid claiming a model that isn't available. |
| 8 | Two separate modes | **One shared engine, two thin modes.** Both modes run the same pipeline; each mode is just an input form, a prompt and a sample dataset. | Halves the build, and judges see one clear architecture. |

## The engine (shared by both modes)

1. **Extract (local).** Text from .pdf (pdfjs-dist), .docx (mammoth), .txt, or field-form input. Nothing leaves the browser.
2. **Detect and mask (local, never cloud).**
   - **Layer 1 — rules:** phone numbers, emails, BVN/NIN-like digit runs, bank account numbers, GPS coordinates, beacon IDs, plot and title numbers (C of O, survey plan numbers), addresses with Nigerian street patterns.
   - **Layer 2 — Gemini Nano (`ONLY_ON_DEVICE`):** names of people and companies, family relationships, landmarks, anything the rules can't catch.
   - **Layer 3 — user:** highlight any text to mask it; click any token to unmask it.
   - Every entity becomes a reversible token: `[CLAIMANT_01]`, `[PLOT_REF_A]`, `[PHONE_1]`, `[GPS_1]`. The token map stays in browser memory and IndexedDB, and is never synced.
3. **Structure (local).** Field mode: turn notes into a structured inventory (claimant tokens, trees and crops with counts and maturity, structures with type and size). Office mode: identify the document type and clause list. Flag missing items (missing beacon, unrecorded crop maturity, missing break clause, no rent review clause).
4. **Compute (local, deterministic).** Field mode: compensation subtotal per claimant = Σ (item count × sample rate × maturity factor) + structures. Plain TypeScript with tests. No AI.
5. **Preview and confirm.** Show the exact payload going to the cloud. Run a final leak scan (re-apply the rules and the token map's original values to the payload; block sending if any original value appears). The user taps **Send masked data**.
6. **Cloud audit (`ONLY_IN_CLOUD`).** Field mode: draft compensation report narrative, consistency checks ("Claimant 02 has 40 mature cocoa trees on 0.1 ha — check density"), and missing-evidence notes. Office mode: risk and clause audit memo with suggested redlines. Structured JSON output.
7. **Re-hydrate (local).** Swap tokens back to real values on screen. A toggle switches between masked and real views. Print or export as PDF, watermarked **DRAFT — for professional review**.

**Offline behaviour:** steps 1–5 work offline (steps 2–3 need Gemini Nano on desktop Chrome; otherwise rules plus manual masking). Step 6 queues: "Saved offline — will run the cloud audit when you reconnect." Firestore syncs only **masked** structured records and finished reports with tokens, never the token map.

## Hybrid inference routing

| Task | Mode | Runs | Data it sees |
|---|---|---|---|
| Mask entities (names, places) | `ONLY_ON_DEVICE` | Gemini Nano in Chrome | Raw text (never leaves the device) |
| Structure field notes / identify clauses | `PREFER_ON_DEVICE` **on already-masked text** | Nano first, cloud fallback | Masked text only, so fallback is safe |
| Missing-items checklist | Rules + `PREFER_ON_DEVICE` on masked text | Local first | Masked text |
| Valuation narrative / legal audit memo | `ONLY_IN_CLOUD` | Cloud Gemini | Masked payload, after user confirmation |
| Compensation arithmetic | No AI | TypeScript | Structured quantities and sample rates |

This table goes in the README and the demo video. It is the heart of the "technological implementation" score.

## Users and pitch

- **Primary pilot:** estate surveyors and valuers on compulsory land acquisition (roads, pipelines, power lines) where whole communities are enumerated in areas with no signal.
- **Second:** property lawyers and valuers handling tenancy agreements, deeds of assignment and valuation reports that can't be pasted into public chatbots.
- **Beyond property:** the same engine fits insurance claims, agricultural surveys and legal practice anywhere.

**Pitch:** *"Cloud AI is powerful, but a surveyor can't paste a landowner's file into a chatbot, and can't get signal in a village. LandVault keeps who and where on the device, sends only the masked facts to the cloud, and puts the real names back when the answer returns."*

## UI (single screen, two modes, three columns)

**Top bar**
- Mode switcher: **Field Enumeration** | **Office Document Vault**.
- **Brain pill**, live: 🔒 *Local brain — on device* · ☁️ *Cloud brain — masked data only* · ⚙️ *Rules*.
- On-device model status: Ready / Downloading / Not available on this browser, with an **Enable on-device AI** button (calls `initializeDeviceModel()` on click).
- **Simulate offline** toggle: blocks all cloud calls in the app and shows the queue state. (Also demo with real Wi-Fi off in the video.)
- Privacy counters: *Raw files sent: 0* · *Entities masked: 37* · *Cloud calls: 2 (masked)*.

**Column 1 — Input**
- Field: quick form (claimant, beacon IDs, GPS, plot size, trees/crops with count and maturity, structures) plus a shorthand notepad. **Load sample site** button.
- Office: drag-and-drop .pdf/.docx/.txt. **Load sample tenancy agreement** button.
- Action: **1. Lock secrets & structure locally**.

**Column 2 — Privacy shield**
- Masked text with tokens highlighted; click to unmask, select text to mask.
- Entity list grouped by type, with the source of each detection (Rules / On-device AI / You).
- Missing-items checklist.
- Field mode: local compensation table (SAMPLE RATES badge).
- Action: **2. Preview & send masked data** (opens the payload preview modal; disabled offline, with "Saved offline — reconnect to run cloud audit").

**Column 3 — Draft report**
- Field: Draft Compensation Report (per-claimant schedule from local maths + cloud narrative and flags).
- Office: Legal Risk & Clause Audit Memo with redline suggestions.
- Toggle: **Real names** / **Masked tokens**.
- **Print / Download PDF** (watermarked DRAFT).

**Mobile:** columns stack into steps. Field capture works on phones offline; AI steps show "Open on a laptop with Chrome to use on-device AI" when Nano isn't available.

## Honest limitations (say these in the README and video)

- On-device AI runs in desktop Chrome today; phones capture offline and sync.
- AI masking can miss things; that's why there are rules, a manual step, a preview, and a leak scan.
- Rates are samples; real projects load the official schedule.
- Scanned documents need OCR (roadmap).
- Reports are drafts for a qualified professional.

## 3-minute demo video

- **0:00–0:20 — Problem.** A surveyor in a dead zone; a lawyer with a confidential deed. Neither can use cloud AI today.
- **0:20–1:10 — Field mode, Wi-Fi off.** Load the sample site. Lock locally: names and GPS become tokens, the inventory gets structured, and the checklist flags a missing beacon. Local compensation totals appear. The cloud button says "saved offline".
- **1:10–1:40 — Reconnect.** Preview shows exactly what's going out (no names, no coordinates). Send. The draft report comes back with a density flag. Toggle to real names. Print.
- **1:40–2:30 — Office mode.** Drop in the sample tenancy agreement. Show masking, including one name the user adds by hand. The cloud audit memo flags a missing rent-review clause and a one-sided termination clause. Re-hydrate.
- **2:30–3:00 — Proof.** Brain pill history, privacy counters, the routing table. "0 raw files sent. Cloud AI, without giving away who or where."

## Judging criteria map

- **Technological implementation:** three inference modes used deliberately; masking forced on-device; fallback is only allowed on already-masked text; offline queue; leak scan.
- **Design:** one clear 3-column flow, live brain indicator, masked/real toggle, professional print-ready report.
- **Potential impact:** land acquisition disputes and confidential property work are real and widespread; the engine generalises to any confidential profession.
- **Quality of the idea:** the full round trip (mask → cloud → restore) applied to offline field work, not just document redaction.

---

# Part 2 — Build prompt

Paste everything below this line into Claude Code at the root of an empty repo.

---

You are my senior engineer for a 2.5-day hackathon build. The deadline is **Monday 30 November 2026, 11:00 PM WAT (2:00 PM PT)**; we aim to submit by 6:00 PM WAT Monday. Two of us are building: **Track A** (engine + Firebase) and **Track B** (UI + datasets + submission). Work in the phases below. At the end of each phase: run it, run the tests, commit, and give a short status (what works, what's faked, what's next). Wait for "go" between phases. If we fall behind, cut from the bottom, never Phase 1.

Read Part 1 of this file first. Treat the fixed brief, routing table, UI and limitations as requirements.

## Git rules (strict)

- Commits are authored by us only. **Never** add `Co-Authored-By` trailers, "Generated with Claude Code" lines, Claude session links, or any AI attribution to commits, PRs, or the README.
- Small, clear commits. Track A and Track B work on separate branches and merge to `main` at the end of each phase. Keep `main` deployable.

## Hackathon constraints

- Firebase AI Logic hybrid inference must be central and visible.
- Remind us before Phase 0 to confirm on the Devpost rules page: submission items, video length, judge testing access, whether existing code is allowed, and country eligibility.
- Public repo, **Apache-2.0 LICENSE**. No secrets in the repo; Firebase config in `.env.local`, `.env.example` with placeholders. Enable **App Check** (reCAPTCHA Enterprise or v3).
- Synthetic sample data only, clearly fictional. Sample compensation rates labelled **SAMPLE RATES — not an official schedule**.
- Live URL must keep working through judging (mid-December 2026).

**Before writing AI code, read the current Firebase AI Logic docs for hybrid on-device inference on web:** `InferenceMode` values, `initializeDeviceModel()` and its user-gesture rule, on-device structured output support, how to tell which backend served a response, which cloud models are currently available, and the list of features not yet supported on-device. Follow the docs over this prompt and tell us what differs.

## Project structure

```
src/
  engine/
    fileParser.ts        # pdfjs-dist, mammoth, txt; detect scanned PDFs (no text layer)
    rules.ts             # deterministic entity detection (Nigerian formats)
    privacyVault.ts      # token map, mask(), unmask(), rehydrate(), leakScan()
    hybridAi.ts          # model instances per mode, routing, telemetry
    tasks/
      maskEntities.ts    # ONLY_ON_DEVICE
      structureField.ts  # PREFER_ON_DEVICE on masked text
      identifyClauses.ts # PREFER_ON_DEVICE on masked text
      cloudAudit.ts      # ONLY_IN_CLOUD, field + office prompts
    compensation.ts      # deterministic maths from a rate table
    schemas.ts           # Zod schemas for every AI input/output
  data/
    sampleSite.ts, sampleTenancy.txt (+ .docx, .pdf), sampleRates.ts
  state/                 # Zustand or React context
  ui/                    # top bar, columns, modals, report view
```

## Engine requirements (Track A)

- **Ground-truth SDK types:** after installing `firebase`, find and read the `firebase/ai` TypeScript definitions in `node_modules` (`.d.ts` files) to confirm the exact `InferenceMode` values, `getAI` / `getGenerativeModel` / `initializeDeviceModel` signatures, and any response metadata that shows which backend answered. These types beat memory and web search. Never use the old `@firebase/vertexai` or `firebase/vertexai` imports.
- **Offline app shell (PWA):** use `vite-plugin-pwa` to precache the app shell, fonts, the pdfjs worker, and the sample files, so the app loads and works after a refresh with no network. Without this, field mode dies on reload.
- **Download Gemini Nano while online:** the on-device model must be downloaded before going offline. The model status card must make this obvious ("Download the on-device AI before heading to site"), and the demo must do this step first.
- **fileParser:** pdfjs-dist with the worker **bundled locally** via Vite's `?url` import (e.g. `import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'`; confirm the exact path for the installed version). Never load the worker from a CDN. mammoth for .docx; plain .txt. If a PDF yields almost no text, return `{ scanned: true }` and show the "OCR coming next" message.
- **Sample files:** add `scripts/generate-samples.mjs` (devDependencies `docx` and `pdf-lib`) that writes a real text-based `public/samples/sample-tenancy.pdf` and `.docx` from the same fictional text as `sampleTenancy.txt`. Run it as a `prebuild` script. The UI offers one-click "Load sample" and "Download sample file" so judges can test drag-and-drop.
- **rules.ts:** detect phone numbers (+234 / 0 formats), emails, 10-digit account numbers, 11-digit BVN/NIN-like runs, GPS (decimal and DMS), beacon IDs (e.g. `SC/1234`, `PB 45`), survey plan and C of O numbers, plot numbers, street addresses. Return spans with type and confidence. Many unit tests.
- **privacyVault.ts:**
  - `mask(text, entities)` → `{ maskedText, tokenMap }`. Tokens are stable within a session: the same value always gets the same token. Token format `[TYPE_NN]`. **Replace longest matches first** so "Chief Emeka Okafor" is masked whole before any shorter match runs.
  - **Partial names:** for every person or company entity, also register its name parts (≥3 characters, excluding titles and suffixes such as Mr, Mrs, Ms, Dr, Chief, Alhaji, Alhaja, Otunba, Engr, Barr, Prof, Ltd, Limited, Plc, Nig, Enterprises). Later mentions like "Mr. Okafor" or "Emeka" map to the same token (`[CLAIMANT_01]`), not a new one. Matching is case-insensitive and respects word boundaries, so "Ade" doesn't match inside "Adequate".
  - `rehydrate(text, tokenMap)` restores values, including tokens the cloud repeated or reformatted (handle `CLAIMANT_01` without brackets and possessives like `[CLAIMANT_01]'s`). A token that stood for a partial mention restores the text as originally written.
  - `leakScan(payload, tokenMap)` → list of any full original values, **any registered name parts**, or rule-matches still present. **Sending is blocked if the list isn't empty**, except for values the user deliberately allowed (below).
  - **Unmask rules:** clicking a token offers "Unmask everywhere". It unmasks **all occurrences** of that entity, moves it to an `allowedValues` list, and the leak scan skips only those values. The preview then shows a yellow warning: "1 item will be sent unmasked: Emeka Okafor". "Re-mask" reverses it. There is no single-occurrence unmasking.
  - The token map and `allowedValues` live in memory and IndexedDB only. Never Firestore, never logs.
  - Tests: round trip is lossless; longest-first masking; leak scan catches a planted full name **and** a planted surname alone; "Mr. Okafor" gets the claimant's token; word boundaries prevent false matches; unmask-everywhere plus allowed values behave as described; repeated values get the same token.
- **hybridAi.ts:**
  - One model instance per mode: `ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`, `ONLY_IN_CLOUD`.
  - **Hard guard:** any function that receives raw (unmasked) text may only call the `ONLY_ON_DEVICE` instance. Enforce this with types: a branded `MaskedText` type, and cloud-capable functions accept only `MaskedText`.
  - If Nano is unavailable, `maskEntities` returns rules-only results and the UI asks the user to review and highlight. It never falls back to the cloud.
  - Telemetry per call: task, mode, backend actually used, latency, offline flag, payload size. Drives the brain pill and the counters.
  - Validate all model output with Zod; one retry with the validation error; on failure, degrade gracefully (rules-only or "needs manual review").
- **structureField.ts fallback:** always run a deterministic shorthand parser first (lines like `Cocoa: 40 mature`, `Oil palm 12 immature`, `Bungalow 120sqm`, `Borehole x1`, `Beacon SC/1234`), plus the structured form fields. Use the model only to clean up what the parser couldn't read. If Gemini Nano is unavailable **and** the app is offline, the parser output alone is used and unparsed lines are listed for manual entry. The structuring step never blocks or errors offline. Document the shorthand syntax in a small "Notepad tips" popover.
- **compensation.ts:** pure function from structured inventory + rate table → per-claimant line items and totals in integer kobo. Maturity factors (seedling / immature / mature). Structures by type × floor area × sample rate. Unit-tested.
- **cloudAudit.ts:** structured JSON output. Field: narrative summary, per-claimant flags (density, missing evidence, inconsistent sizes), recommendations. Office: document type, clause-by-clause risk (low/medium/high), missing standard clauses, suggested redline wording. The system prompt states that the output is a draft for a qualified professional and that the model must not invent rates or legal citations it isn't given.
- **Offline:** an app-level `isOffline` state from both `navigator.onLine` and the Simulate offline toggle. Cloud calls queue in IndexedDB and run on reconnect. Firestore with offline persistence stores masked structured records and tokenised reports only.

## UI requirements (Track B)

- Build exactly the layout in Part 1: top bar, three columns, stacked steps on mobile.
- Design: professional and calm. White and slate surfaces, one strong accent (deep teal #0F766E family), tabular numerals, Naira formatting (₦1,250,000.00). Token chips coloured by type.
- Brain pill animates on each call and keeps a short history dropdown.
- Payload preview modal: the full masked payload, entity counts, leak-scan result (green tick or blocking red list), and the **Send masked data** button.
- Report view: print stylesheet, DRAFT watermark, masked/real toggle, "Generated with on-device masking; cloud saw masked data only" footer with counters.
- Empty states, loading skeletons, clear errors. No raw JSON on screen.
- Sample data (fictional): one rural acquisition site with 6 claimants, cocoa, oil palm, plantain, cassava, a bungalow and a borehole, and messy shorthand notes; one tenancy agreement with a missing rent-review clause, a one-sided termination clause, and plenty of names, phones and addresses to mask.

## Phases

**Phase 0 (Sat afternoon) — both tracks.** Vite + React + TS + Tailwind, LICENSE, Firebase project (AI Logic, App Check, Firestore offline persistence, Hosting), deploy a hello-world to Hosting. Track A: a spike proving `ONLY_ON_DEVICE` and `ONLY_IN_CLOUD` calls work and that the backend used can be detected. Track B: layout shell and top bar.

**Phase 1 (Sat night → Sun morning) — must-have.** Track A: fileParser, rules, privacyVault (with tests), maskEntities, leak scan, cloudAudit for **Office mode**. Track B: Office mode columns, payload preview, report view, re-hydrate toggle, sample tenancy. **Acceptance:** load the sample tenancy, lock locally, preview shows no real names or numbers, send, receive the audit memo, toggle to real names, print. With Nano unavailable, masking still works rules-only with manual highlighting and no cloud call on raw text.

**Phase 2 (Sun).** Track A: structureField, compensation.ts, field cloud audit, offline queue. Track B: Field mode form and notepad, local compensation table, Simulate offline toggle, queued state, sample site. **Acceptance:** with Wi-Fi off, the sample site masks, structures, computes totals, and queues the audit; on reconnect the audit runs and the report renders. **Also pass with Wi-Fi off in a browser without Gemini Nano** (rules-only masking + shorthand parser), and after a page refresh while offline (PWA shell loads).

**Phase 3 (Sun night).** Telemetry → brain pill history and counters; model status card with Enable button; missing-items checklists; mobile stacked layout; Firestore sync of masked records only.

**Phase 4 (Mon, done by 6 PM WAT).** Polish, README (problem, fixed routing table, architecture diagram in Mermaid, privacy design, how to enable Gemini Nano in Chrome, honest limitations, roadmap), sample data reset, one Playwright smoke test of the Office flow if time allows, a fresh-profile check of the live URL with and without Gemini Nano, then record the video using the script in Part 1.

## Quality rules

- TypeScript strict; no `any` at AI boundaries.
- Money in integer kobo.
- A test that fails if any cloud request body contains a value from the token map.
- No raw document text, token maps, or real names in Firestore, logs, or analytics.

Start with Phase 0.
