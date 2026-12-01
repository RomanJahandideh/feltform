# FeltForm

**An Embodied Human-AI Microclimate Co-Designer for Early-Stage Landscape and Massing Design**

Research prototype by Roman Jahandideh · [Live demo](https://romanjahandideh.github.io/feltform/) · MIT licence

> **Illustrative research prototype — environmental values are comparative proxies, not engineering predictions.**
> The site (North Campus Commons) is fictional. No study has been run with this prototype; it contains no study results.

![FeltForm workspace: 3D plaza with heat-stress proxy layer and the Causal Evidence Inspector](docs/screenshots/workspace-inspector.png)

## Abstract

FeltForm lets a designer edit trees, shade canopies, ground materials and one simple building mass on a fictional campus
plaza, see the consequences on deterministic environmental proxies within milliseconds, walk through those consequences at
eye level, and discuss the evidence with a reflective AI partner whose initiative the designer controls. Every claim the
AI makes must cite evidence records produced by the engine, every suggestion is a ghost preview that only a human can
accept, edit or reject, and every decision is recorded with its evidence, uncertainty and consequence. The prototype also
contains the instruments for a four-condition HCI study, a local session-replay console, stakeholder trade-off views, an
exhibition mode, and file-based exchange with professional tools.

## Contribution (canonical statement)

FeltForm investigates whether designers can reason more effectively about early-stage environmental consequences when three
normally separated activities are joined in one inspectable workflow: **embodied counterfactual feedback**,
**question-first AI collaboration with adjustable initiative**, and **end-to-end provenance** from spatial edit to
simulation evidence, stakeholder deliberation, and human decision.

| Pillar | What it means in the running system |
|---|---|
| A. Embodied counterfactual evidence | First-person walkthrough with a probe; "Why here?" decomposes the proxy equation at any point; "What if?" previews one minimal change without applying it; baseline/current comparison in plan, 3D and across three time slices. |
| B. Adjustable human-AI initiative | AI Initiative dial: Off, Explain only, Question first (default), Suggest on request, Model led (study only). The level changes only when the human changes it; every change is logged; protected objects are human-only. |
| C. Decision and evidence provenance | Evidence Ledger (typed `EvidenceRecord`s with engine, version, input hash, location, preset, assumptions, confidence, validity range); AI output without valid evidence IDs is rejected; Decision Trail answers what changed, who initiated it, what evidence was visible, what the human decided, and what followed. |

This is framed as a **system combination and a set of testable hypotheses**, not as a proven or first-of-its-kind result.
See [docs/research-rationale.md](docs/research-rationale.md).

## The interaction loop

```mermaid
flowchart LR
  H[Human edit<br/>validated DesignAction] --> E[Deterministic proxy engine<br/>Web Worker, ~50 ms]
  E --> L[Evidence Ledger<br/>EvidenceRecords]
  L --> V[Spatial view<br/>3D, plan, walkthrough, probe]
  V --> I[Causal Evidence Inspector<br/>why here / what changed / what if / how certain]
  L --> C[Critic, gated by AI Initiative<br/>must cite evidence IDs]
  C --> P[Ghost preview]
  P -->|Accept / Edit / Reject| H
  H --> T[Decision Trail + event log]
  T --> R[Researcher replay console]
```

## Features

- **Explore**: orbit/pan/zoom, select from scene or list, drag trees and canopies, constrained property editors, duplicate,
  delete, keyboard undo/redo (Ctrl+Z / Ctrl+Y), undoable reset, per-object "Protected (human-only)" lock.
- **Experience**: 1.65 m eye-height walkthrough (WASD/arrows, drag to look), motion-sensitive mode with snap turns, probe
  with value, proxy label, confidence and time, seeded wind particles and optional wind sound (representational cues), and
  a WebXR entry that appears only on supporting browsers.
- **Compare**: plan slider, plan difference and 3D difference views; gain / burden / uncertainty layers; promote current as
  comparison point; across-time table (Summer Morning, Summer Afternoon, Warm Evening Event) with a best-slice warning.
- **Causal Evidence Inspector** for any point or object: exact proxy terms, comparison value, geometric attribution to
  recorded actions, local sensitivity bars from real engine re-runs, one previewable minimal counterfactual, uncertainty
  reasons and validity range.
- **Reflective critic**: deterministic local critic (no key needed) and an optional external LLM behind a server route;
  both pass the same sanitizer (schema, evidence-ID grounding, forbidden units, initiative policy, protected objects,
  scenario validation). Any failure falls back to the local critic and says why.
- **People**: editable example stakeholder roles with declared weights, trade-off matrix, spatial conflict pins and a
  deliberation record. *This view exposes trade-offs; it does not calculate fairness.*
- **Design brief and constraints**: intentions (optionally protected), plain-language rules and numeric constraints with
  sources, status and zone; only numeric rules with explicit logic are checked.
- **Analysis sources**: built-in proxy vs imported reference grids (provenance retained, drawn with a distinct amber frame,
  never mixed), with a validation harness (spatial correlation, MAE when units are compatible, hotspot overlap, resolution
  and missing-data warnings). Scores are hidden until real reference data is supplied.
- **Study mode** (`#/study`): conditions A-D, balanced rotation, counterbalanced task order, mirrored near-transfer task,
  prediction capture, draft questionnaires, manipulation checks, consent template, local JSON/CSV export.
- **Researcher console** (`#/researcher`): import a session, replay (play, pause, step, jump), reconstructed design state
  with hash verification, summaries from a read-only log, analysis CSV, untouched raw JSON, redacted JSON.
- **Exhibition mode** (`#/exhibit`): three-step public story, one constrained intervention, before/after, one reflective
  question, one stakeholder trade-off, anonymous receipt, 90 s kiosk reset, no storage or network.
- **Exchange**: `.feltform.json`, GeoJSON (local CRS label, stable IDs), zone-metric CSV, glTF geometry; validation
  reports before import. Examples in [examples/professional-exchange](examples/professional-exchange).

## Architecture

```mermaid
flowchart TB
  subgraph Browser [Browser: everything works offline after load]
    UI[React UI<br/>Explore / Experience / Compare / Study / Researcher / Exhibit]
    S[Zustand store<br/>snapshot undo/redo, trail, events, ledger, initiative]
    A[FastProxyAdapter] --> W[Web Worker<br/>proxy engine]
    RA[ImportedReferenceAdapter<br/>user-supplied grids]
    LC[Local critic] --> SZ[Sanitizer<br/>schema + evidence IDs + policy]
    LS[(localStorage<br/>versioned session)]
  end
  subgraph Optional [Optional, only with npm run dev / preview and a key]
    SR[/api/critic server handler<br/>rate limit, schema validation/] --> AN[Anthropic API]
  end
  UI <--> S
  S --> A
  S --> RA
  S --> LC
  S -. minimum structured state .-> SR
  SR -. JSON .-> SZ
  S <--> LS
```

Details: [docs/system-architecture.md](docs/system-architecture.md). Decision log: [PLAN.md](PLAN.md).

## Run it

Requirements: **Node.js 20 or newer** (developed on Node 24.16, npm 11.13). No database, account, headset, Rhino,
Grasshopper, Unity, hardware or API key is needed.

```bash
git clone https://github.com/RomanJahandideh/feltform.git
cd feltform
npm install
npm run dev          # http://localhost:5173/feltform/
```

| Command | What it does |
|---|---|
| `npm run lint` | ESLint (TypeScript + React hooks rules) |
| `npm run typecheck` | `tsc --noEmit`, strict mode |
| `npm test` | Vitest unit and component tests |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run test:e2e` | Playwright end-to-end and axe accessibility tests (builds and serves on port 4173) |
| `npm run preview` | Serve the production build |

If `npx playwright install` is unavailable, point the tests at an installed Chromium:
`CHROMIUM_PATH=/path/to/chrome npm run test:e2e`.

### Optional external AI

The core demo uses the deterministic local critic. To try the external provider locally:

```bash
cp .env.example .env      # then set ANTHROPIC_API_KEY=...
npm run dev
```

The key is read only by `server/critic-handler.ts`, which Vite mounts at `/api/critic` in dev and preview. It is never
bundled into the client (CI checks the static build contains no server code). The model defaults to `claude-opus-5-5`
(override with `FELTFORM_CRITIC_MODEL`). The handler rate-limits clients, caps request size, validates the request and the
model's JSON, and the browser re-validates and grounds the response before display. On GitHub Pages there is no server
route, so the option shows "not configured here".

### Deploy

`main` is built, tested and deployed to GitHub Pages by [.github/workflows/ci.yml](.github/workflows/ci.yml). The base path is
`/feltform/` (`VITE_BASE` overrides it). Any static host works for the core demo.

## The 90-second demonstration

See [docs/demo-script.md](docs/demo-script.md). In short: state two protected intentions; walk into the seating zone; ask
"Why here?"; predict, then add a canopy; compare across time slices; see a stakeholder trade-off; answer the AI's
question-first prompt (with evidence IDs); request suggestions, preview, edit and accept one; read the Decision Trail;
export and open the session in replay. The Playwright test `e2e/demo.spec.ts` performs exactly this flow.

## Data and privacy

- Everything runs in the browser; sessions autosave to `localStorage` under versioned keys and can be cleared (File >
  Clear local data).
- No analytics, trackers, advertising scripts or cookies. No remote transmission by default.
- Pseudonymous random session IDs; study participant codes are researcher-entered and anonymous.
- The optional external critic receives only metric values, evidence IDs, object parameters and the typed question or
  priority: no session ID, participant code, notes or physiological data.
- Exports can redact typed free text. See [docs/ethics-and-data.md](docs/ethics-and-data.md).

## Limitations (short)

Uncalibrated proxies; simplified sun and a wind heuristic (not CFD); one fictional site; the local critic is rule-based;
geometric attribution can miss indirect influences; stakeholder weights are whatever users enter; no study has been run.
Full list: [docs/limitations.md](docs/limitations.md).

## Documentation

| Document | Content |
|---|---|
| [research-rationale](docs/research-rationale.md) | Gap, contribution, positioning, relation to the author's background |
| [system-architecture](docs/system-architecture.md) | Modules, adapters, ledger, initiative policy, replay |
| [simulation-assumptions](docs/simulation-assumptions.md) | Every proxy equation and coefficient in plain language |
| [study-protocol-draft](docs/study-protocol-draft.md) | Four conditions, hypotheses, outcomes, power-analysis inputs |
| [study/](docs/study) | Codebook, data dictionary, preregistration outline, rubric, coding template, analysis placeholder |
| [human-ai-guideline-audit](docs/human-ai-guideline-audit.md) | Guideline by guideline: implementation, test, gap |
| [ethics-and-data](docs/ethics-and-data.md) | Storage, minimisation, redaction, external AI disclosure, REB/IRB |
| [limitations](docs/limitations.md) | Representational, simulation, stakeholder, AI, generalisability |
| [grasshopper-integration](docs/grasshopper-integration.md), [grasshopper-exchange-quickstart](docs/grasshopper-exchange-quickstart.md) | File-based adapter design |
| [unity-xr-roadmap](docs/unity-xr-roadmap.md), [hardware-protocol](docs/hardware-protocol.md) | Future extensions |
| [source-verification](docs/source-verification.md) | References and their verification status |
| [upgrade-audit](docs/upgrade-audit.md) | Gap report for the HCI upgrade |

## Future extensions

Grasshopper/Rhino exchange through the documented schema (file based, no live connection today); a Unity/OpenXR client
reading the same schemas; a bounded actuator protocol for fans or thermal devices (representations, never validated
temperature commands); optional HR/HRV recording as a research measure only, disabled by default and never used to infer
emotion or adapt the design.

## References

Only references listed in [docs/source-verification.md](docs/source-verification.md), with their verification status.
No citation in this repository should be reused without checking that list.

## Citation

See [CITATION.cff](CITATION.cff). Please cite as research software (prototype); no DOI has been issued.

## Acceptance status

Checked at the end of the build: lint, type-check, 77 unit/component tests, 12 Playwright end-to-end and axe tests, and the
production build all pass locally. See [CHANGELOG.md](CHANGELOG.md).
