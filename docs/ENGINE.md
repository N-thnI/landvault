# LandVault engine

## Routing

| Task | Mode requested | Where it runs | What it sees |
|---|---|---|---|
| Find names and places | Rules, then `ONLY_ON_DEVICE` | Browser, Gemini Nano | Raw text, which never leaves the device |
| Structure field notes | Form and shorthand parser, then `PREFER_ON_DEVICE` | Browser | Masked text |
| Identify clauses | Rules, then `PREFER_ON_DEVICE` | Browser | Masked text |
| Missing-items checklist | Rules | Browser | Masked text |
| Compensation | No AI | TypeScript, integer kobo | Masked inventory and sample rates |
| Audit memo or draft report | `ONLY_IN_CLOUD` | Cloud Gemini | The exact payload the user previewed |

Cloud fallback for `PREFER_ON_DEVICE` is switched off while a document is being locked. At that point the user
has not reviewed the masking or seen the preview, so even masked text stays on the device. Without Gemini Nano,
the rules and the parser do the work.

## Flow

```mermaid
flowchart LR
  subgraph device["On the device"]
    A["File or field form"] --> B["Rules"]
    B --> C["Gemini Nano<br/>ONLY_ON_DEVICE"]
    C --> D["Token map"]
    D --> E["Masked text"]
    E --> F["Structure, checklist,<br/>compensation"]
    F --> G["Preview and leak scan"]
    J["Restore real names"]
    D -.-> J
  end
  G -->|"User confirms. Queued if offline."| H["Cloud Gemini<br/>ONLY_IN_CLOUD"]
  H -->|"Report with tokens"| J
  H -->|"Report with tokens"| K["Firestore"]
```

## Keeping raw text on the device

In firebase 13.4.0 the SDK builds its on-device adapter only when the browser has `LanguageModel`. Without it,
an `ONLY_ON_DEVICE` call is sent to the cloud. We reproduced this in Chrome with the API removed (`spike.html`).
LandVault does not rely on the mode alone:

1. Functions that can reach the cloud accept only the `MaskedText` type.
2. Raw text goes only to `OnDeviceOnly`, which refuses to run unless Nano reports that it is available.
3. That class uses an unroutable endpoint and an app with no real credentials, so a fallback has nowhere to go.

## Keeping names out of the cloud

- The payload is sent only if it is identical to the last preview. Any masking change requires a new preview.
- The leak scan checks every string and number in the payload for full values, parts of names, reformatted
  phone numbers, and anything the rules recognise. It runs again just before a queued audit is sent.
- A value the user unmasks is listed in the preview. It applies to that document only.
- Tokens are not reused until `reset()`, so a queued report cannot be restored with another person's name.
- The token map, unmask choices and queue live in IndexedDB. The engine does not store document text. The UI keeps the field form in this browser until reset.
- Firestore gets a record only after the user confirms a send, and only if it passes a scan that ignores unmask choices.

## Valuation

All arithmetic is local TypeScript in integer kobo, rounded once at the end. No AI is involved.

- Building: floor area × base rate for the type × wall × roof × ceiling × floor × openings × condition.
- Tree: number of stands × rate per stand × maturity.
- Crop: hectares or stands × the matching rate × maturity.

Maturity factors are 0.25 (seedling), 0.60 (immature) and 1.00 (mature). Condition factors are 1.00 (good), 0.75 (fair)
and 0.45 (dilapidated). Every figure is in `src/data/sampleRates.ts`.
**SAMPLE RATES — Not an official statutory schedule.** The rates and density limits are invented for the demo.

An item is valued only when every detail is recorded. Anything else is left out, listed in the checklist, and counted
under the total in the Excel schedule.

## Excel schedule

`exportExcel({ view })` builds an .xlsx file in the browser with SheetJS 0.20.3, installed from its official CDN.
It has a master schedule, a buildings sheet, and a trees and crops sheet. Totals are live formulas. The masked view
holds tokens only and can be shared. The real view restores names on this device and is for the firm's own file.
Neither is uploaded or synced.

## Cloud model

`gemini-3.5-flash-lite` through the Gemini Developer API, set in `src/config/aiConfig.ts` and overridden by
`VITE_CLOUD_MODEL`.

## Legal

In general terms, when land is revoked for public purposes under the Land Use Act, compensation covers unexhausted
improvements such as buildings, economic trees and crops. The cloud model is told not to state rates, statutory
amounts or citations, and replies that do are rejected. Output is a draft for a registered estate surveyor and valuer
or a lawyer to review. This tool does not provide legal advice.

## Limits

- Rules can miss names and places, and may mask ordinary words. The user reviews the masked text before sending.
- On-device AI needs desktop Chrome 139 or later with the model downloaded while online.
- Nano accepts 9,216 tokens per request, so long documents are read in overlapping pieces.
- The compensation and density figures are invented samples. An item is valued only if every detail is recorded. Otherwise it is left out and flagged.
- Scanned PDFs are detected but not read.

## Notes for the UI

- Call `buildPayloadPreview()` every time the modal opens. `runCloudAudit()` returns `blocked` without a current preview.
- `entities` lists only those in the current document. A leak with an empty `value` is a message, not a leaked value.
- When `usedRulesOnly` is true, ask the user to read the masked text. The checklist includes this warning.
- Use `maskSelection(leak.value, 'OTHER')` to resolve a leak, then preview again.
- Call `subscribeCompletedJobs` at startup: queued audits can finish after a refresh. `subscribeQueue` reports saved jobs.
- `parseFile` rejects unsupported file types and damaged files, and `enableOnDeviceModel` rejects when the browser has no model. Show the message.
- Create one engine per page. `reset()` discards the token map and any queued audits.
- `getShorthandTips()` returns examples for the "Notepad tips" popover. `parseNotes` in `src/engine/shorthand.ts` reads them.
