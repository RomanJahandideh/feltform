# Study protocol (DRAFT)

**Status: draft research material. Not approved by any research ethics board. No participants have been recruited and no
data exist.** Every questionnaire item is either a custom unvalidated draft or a placeholder for a standard instrument
whose exact wording and permissions must be verified before use.

## 1. Research question

How do conventional visual analysis, embodied feedback, model-led assistance, and question-first reflective AI affect
designers' causal understanding, exploration, decision evidence, workload, and perceived agency in early-stage
environmental design?

## 2. Independent variable: interaction strategy (between subjects)

| Condition | Adds | AI initiative available |
|---|---|---|
| A. Conventional visual analysis | Editable design, metric cards, heatmaps | Off |
| B. Embodied feedback | A + first-person inspection and representational cues | Off |
| C. Model-led assistance baseline | B + up to three alternatives scored by an explicit weighted objective, highest recommended | Model led (study only) |
| D. Question-first reflective AI | B + evidence-grounded questions first; suggestions only after the participant switches to "Suggest on request" | Question first, Suggest on request |

Same scenario, metrics, engine, visual design and human editing actions in every condition (asserted in
`tests/research.test.ts` and `e2e/study-a11y.spec.ts`). Condition C is an experimental comparison condition, not the
preferred interface. Assignment: balanced rotation in blocks of four by participant index; task order alternates every
block (`src/lib/study/conditions.ts`).

## 3. Hypotheses (to be preregistered before data collection)

- H1: B, C and D yield higher causal-understanding/transfer scores than A (embodied inspection).
- H2: D yields higher-quality evidence in final rationales than B and C.
- H3: D preserves perceived ownership and agency better than C.
- H4: D increases task time or workload relative to B (an expected trade-off, not a universal benefit).

## 4. Study sequence

1. **Formative usability sessions** with architecture and landscape practitioners: terminology, workflow, interaction
   failures. Qualitative; changes the prototype.
2. **Pilot**: task equivalence (T1 vs mirrored T2), logging completeness, timing, manipulation checks, replay integrity.
3. **Controlled study**: the four conditions.
4. **Optional expert interviews**: professional relevance and integration barriers (e.g. Grasshopper exchange).

## 5. Tasks

- **T1 Afternoon seating** (North Campus Commons, Summer Afternoon): improve the seating zone without worsening the
  existing trees; predict before each recalculation; write a rationale citing evidence.
- **T2 Transfer** (mirrored geometry, Warm Evening Event): near-transfer with the same model but different spatial
  relationships.

## 6. Outcomes

**Primary (confirmatory, max three):**
1. Causal-understanding / transfer score (rubric, independent of condition; see below).
2. Quality of evidence used in the final design rationale (rubric in [study/expert-review-rubric.md](study/expert-review-rubric.md)).
3. Perceived agency/ownership (custom draft items, analysed per facet).

**Secondary / exploratory (unless later preregistered):** environmental proxy improvement; exploration breadth (distinct
design states, from replay hashes); design diversity; calibrated trust (recognition of limitations); workload
(NASA-TLX, after verifying wording); usability (UMUX-Lite, after verifying wording); task time; interaction counts;
rejection and undo behaviour; spatial recall of high-risk areas; interview themes.

## 7. Causal-understanding instrument

- **Prediction before recalculation**: "Predict first" mode records metric, expected direction and confidence (1-5);
  the model outcome is attached automatically after the run.
- **Explanation after feedback**: free-text "which change most affected the seating zone, and why (in this model)?".
- **Near transfer**: T2 on mirrored geometry plus a low-sun reasoning item.
- **Confidence ratings** for each answer.
- **Scoring rubric**: blind to condition, scored by two raters; reasons count when they name the correct mechanism in the
  proxy model (direct sun, ground material, crown cooling, shelter) for the location in question.

## 8. Agency and ownership (measured separately, custom draft items)

Authorship; control over final form; ability to correct the AI; understanding why the AI acted; felt pressure to accept;
willingness to take responsibility. Seven-point agreement scales. These are **not validated** and must not be described as
such. Any validated scale added later must be cited with verified wording and kept distinct.

## 9. Manipulation checks

Walkthrough available? AI asked questions? A highest-scoring alternative was recommended? (yes / no / unsure). Analysis:
proportion answering as intended per condition; participants failing checks are flagged for sensitivity analysis, not
silently excluded.

## 10. Power analysis (placeholder, no sample size chosen)

Required inputs before choosing N: the primary outcome for the confirmatory test; its expected effect size with
justification (pilot data or literature, verified); alpha and correction across the three primary outcomes; desired power;
planned model (e.g. one-way ANOVA or planned contrasts); expected attrition. **No participant count is proposed here.**

## 11. Exclusion and missing data (placeholders)

Exclusion criteria to define before data collection (e.g. technical failure flagged by replay integrity warnings, task
not attempted). Missing-data rules to define (e.g. per-outcome available-case analysis with sensitivity analysis).

## 12. Data handling

Local logging only (`localStorage`), researcher-controlled export (JSON, CSV), anonymous participant codes, optional
redaction of typed text, no remote transmission. Retention follows the approved protocol. See
[ethics-and-data.md](ethics-and-data.md).

## 13. REB/IRB checkpoints

Approval required before: any recruitment; replacing the consent template; any use of the external AI provider with
participants (data leaves the browser); any physiological recording (not implemented).

## 14. Analysis package

Codebook, data dictionary, preregistration outline, qualitative coding template, expert-review rubric and an analysis
notebook placeholder are in [study/](study). None contains results.
