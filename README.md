# LandVault

**Live app:** https://landvault-d6fc4.web.app

**LandVault lets estate surveyors, valuers and property lawyers use cloud AI on confidential land files without the
cloud seeing who or where. It keeps working in the field with no signal.**

Built for Google Firebase #BuildHybridAI 2026.

![The field flow: capture, privacy shield and draft schedule](docs/screenshots/field.png)

## The problem

A surveyor enumerating a village for a new road can't paste a landowner's file into a chatbot, and often has no signal.
A lawyer reviewing a tenancy agreement has the same confidentiality problem. The useful AI is in the cloud, and the
names, plots and coordinates can't go there.

## What it does

1. **Capture.** Field mode records claimants, land, buildings, trees, crops and shorthand notes. Office mode reads a
   .pdf, .docx or .txt file in the browser.
2. **Lock.** Rules and Gemini Nano replace names, numbers and places with tokens such as `[CLAIMANT_01]`. You review the
   result and mask anything that was missed.
3. **Value.** Compensation is calculated on the device, with a live-formula Excel schedule.
4. **Preview and send.** You see the exact payload. A leak scan blocks sending if it finds a known name or number.
   Offline, the audit is saved and runs when you reconnect.
5. **Restore.** The cloud's draft comes back with tokens, and the real names are put back on your device.

## Hybrid inference

| Task | Mode | Runs | Sees |
|---|---|---|---|
| Mask names and places | Rules, then `ONLY_ON_DEVICE` | Browser (Gemini Nano) | Raw text, which never leaves the device. In Field mode, Nano reads only the free-text notes |
| Structure field notes | Form and parser, then `PREFER_ON_DEVICE` | Browser | Masked text |
| Identify clauses | Rules, then `PREFER_ON_DEVICE` | Browser | Masked text |
| Missing-items checklist | Rules | Browser | Masked text |
| Compensation and Excel | No AI | TypeScript, integer kobo | Quantities and sample rates |
| Audit memo or draft report | `ONLY_IN_CLOUD` | Cloud Gemini | The masked payload you approved |

The brain pill in the top bar shows which of these ran, where, for how long and on how much data.

Two design choices matter:

- **The mode alone is not enough.** In firebase 13.4.0, an `ONLY_ON_DEVICE` call goes to the cloud when the browser has
  no `LanguageModel` API. We reproduced this in Chrome with the API removed. LandVault refuses to run unless Nano is
  ready, and gives the raw-text model an unroutable endpoint and no real credentials.
- **No cloud fallback before you approve.** `PREFER_ON_DEVICE` could send masked text to the cloud while a file is being
  locked, before you have reviewed the masking. That fallback is switched off. Without Nano, rules and the parser do
  the work.

```mermaid
flowchart LR
  subgraph device["On the device"]
    A["File or field form"] --> B["Rules"]
    B --> C["Gemini Nano<br/>ONLY_ON_DEVICE"]
    C --> D["Token map"]
    D --> E["Masked text"]
    E --> F["Structure, checklist,<br/>compensation, Excel"]
    F --> G["Preview and leak scan"]
    J["Restore real names"]
    D -.-> J
  end
  G -->|"You approve. Queued if offline."| H["Cloud Gemini<br/>ONLY_IN_CLOUD"]
  H -->|"Report with tokens"| J
  H -->|"Report with tokens"| K["Firestore"]
```

The cloud model is `gemini-3.5-flash-lite` through Firebase AI Logic, set in `src/config/aiConfig.ts`.
[docs/ENGINE.md](docs/ENGINE.md) covers the privacy design and the valuation formulas.

![The payload preview, with the leak scan result](docs/screenshots/preview.png)
![The office flow: a masked tenancy agreement and its checklist](docs/screenshots/office.png)

## Excel workflow

**Export Excel** writes a draft schedule in the browser: a master sheet, a buildings sheet, and a trees and crops sheet,
with live totals. With **Masked tokens** on, it holds tokens only and can be shared. With **Real names** on, it is for
the firm's own file. Neither version is uploaded.

## Legal context

In general terms, when land is revoked for public purposes under Nigeria's Land Use Act, compensation covers unexhausted
improvements such as buildings, economic trees and crops. Every report is a draft for review and signature by a
registered estate surveyor and valuer, or review by a lawyer. **This tool does not provide legal advice.**

**SAMPLE RATES — Not an official statutory schedule.** All rates and density limits are invented for the demo. Every
person, company and place in the sample data is fictional.

## Run it

Needs Node 22 or later and a Firebase project with AI Logic (Gemini Developer API), Firestore, Anonymous sign-in,
App Check (reCAPTCHA Enterprise) and Hosting.

```sh
npm install
cp .env.example .env.local   # add your Firebase values
npm run dev
npm test
npm run build && npx firebase-tools deploy
```

In development, App Check prints a debug token in the console. Register it under App Check > Apps > Manage debug tokens.
Without Firebase values the app still captures, masks, values and exports. Only the cloud audit and sync need them.

### Enable Gemini Nano

1. Use Chrome on desktop, version 139 or later.
2. Set `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` to Enabled and restart Chrome.
3. Open LandVault and choose **Download on-device AI** while you are online. It can take several minutes.

Without Nano, LandVault masks by rules and asks you to check the text.

On integrated graphics, locking with Nano can take a minute or more. If masking is slow, LandVault skips the optional
clause summaries. If Nano does not finish, the rules result stands and you are told to check it.

## Honest limitations

- On-device AI needs desktop Chrome. Phones capture, mask by rules and value offline.
- Masking can miss a name or place, and can hide an ordinary word. That is why there is a review step, a preview and a
  leak scan. The scan finds known values and recognisable patterns, not every possible identifier.
- An item is valued only if every detail is recorded. Anything else is left out and listed.
- The field form stays in this browser until you reset the session. Use a device you trust.
- After a refresh the form and queued audits are kept, but you lock again to see the results.
- Scanned documents need OCR, which is not built yet.

## Roadmap

OCR for scanned deeds, official rate schedules by state, photos as evidence, and the same engine for insurance claims
and agricultural surveys.

## Licence

[Apache-2.0](LICENSE)
