# Data dictionary (draft)

## Study export (`feltform-study-<code>.json`)

| Field | Type | Meaning |
|---|---|---|
| participantCode | string | Researcher-entered anonymous code |
| participantIndex | integer | Rotation index (drives condition and task order) |
| condition | A, B, C or D | Interaction strategy |
| taskOrder | [T1, T2] or [T2, T1] | Counterbalanced order |
| tasks[].taskId | T1 or T2 | Task |
| tasks[].endMs | integer | Task duration in ms |
| tasks[].bundle | object | Full session export bundle (replayable in the researcher console) |
| tasks[].responses.rationale | text | Final design rationale |
| tasks[].responses.cq_change, cq_lowsun | text / choice | Causal-understanding answers |
| tasks[].responses.*_conf | 1-5 | Confidence per answer |
| final.tlx_* | 0-100 | NASA-TLX subscale placeholders (verify wording) |
| final.umux_1, umux_2 | 1-7 | UMUX-Lite placeholders (verify wording) |
| final.ag_* | 1-7 | Custom agency/ownership items (unvalidated) |
| final.mc_* | yes / no / unsure | Manipulation checks |

## Derived variables (computed from replay, not stored)

| Variable | Definition |
|---|---|
| exploration_breadth | Count of distinct `designHash` values reached in a task |
| edits_human | Design events with decision `applied` |
| ai_accepted / ai_revised / ai_rejected | `suggestion_accept`, `suggestion_edit`, `suggestion_reject` counts |
| undo_rate | undo events / design events |
| prediction_accuracy | Share of predictions whose `outcome` equals `expected` |
| evidence_exposure | Distinct evidence IDs shown in `critic_question` events |
| walkthrough_time | Sum of time between `experience_enter` and `experience_exit` |
| initiative_shifts | `initiative_change` events with `by = Human` |
| proxy_improvement | Change in `heat_stress.seating` between first and last `simulation_run` (exploratory only) |
