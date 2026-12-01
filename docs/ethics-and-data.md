# Ethics and data

## Defaults

- **Local only.** All analysis, critic responses (local provider), logs and exports happen in the browser. Sessions are
  saved in `localStorage` under versioned keys. Nothing is transmitted by default.
- **No tracking.** No analytics, trackers, advertising scripts, fingerprinting or cookies.
- **Pseudonymous IDs.** Session IDs are random (`s-xxxxxxxx`). Study participant codes are typed by the researcher and must
  not contain names, emails or other identifiers (the input strips everything except letters, digits, `-` and `_`).
- **Data minimisation.** Events store types, object IDs, numbers and short labels; critic answers are logged as a length
  in the event log (the text appears only in the local Decision Trail).
- **Researcher-controlled export.** JSON and CSV downloads only; the researcher decides retention under the approved
  protocol.
- **Clear local data** (File menu) removes every FeltForm key from the browser.

## Free text and redaction

Typed free text can appear in: critic answers (trail), priorities, brief items and sources, stakeholder notes and
"entered by" fields, deliberation notes and "decided by" fields, study rationales and open answers. "Export session, free
text redacted" and the researcher console's redacted export replace these with `[redacted]` while keeping structure,
counts and timings (tested in `tests/exchange-replay.test.ts`). Study response exports are not redacted automatically;
the researcher must review them.

## Stakeholder priorities

Stakeholder roles and weights are **declared by whoever types them** and carry `provenance: 'user-entered'` plus a "Who
set this priority?" field. They are examples, not representations of real communities, and are never inferred from
demographic categories. The interface states: "This view exposes trade-offs; it does not calculate fairness." and
"Priorities were entered by users and may not represent real communities."

## Imported datasets

Reference grids keep filename, source tool, timestamp, units, resolution, CRS label and provenance notes. FeltForm does
not verify them. Users are responsible for having the right to use any data they import. Imported data stays in the
browser session and is not autosaved.

## Optional external AI disclosure

When a server route and key are configured and the user selects "External AI", the critic context is sent to the model
provider: metric values and evidence IDs, object parameters, scenario labels, the stated priority, protected brief
intentions and any typed question. Not sent: session ID, participant code, condition, event log, notes, deliberation
records or any physiological data. The System card shows which provider is active. Using the external provider with study
participants requires ethics approval and participant information that names the provider.

## No physiological or emotional inference

FeltForm records no physiological signals. Any future HR/HRV recording must be disabled by default, documented
separately, used only as a research measure, and never used to infer emotion or health or to change the design
automatically. No medical advice or health interpretation is provided.

## Consent and review

The consent screen in Study mode is a **template** and says so. Before any real session: REB/IRB approval, an approved
consent document replacing the template, a data management plan with retention and deletion rules, and verified wording
for any standard questionnaire.

## Exhibition mode

No logging, storage, network calls or external AI. The decision receipt is shown on screen only. The page resets after 90
seconds of inactivity (tested).
