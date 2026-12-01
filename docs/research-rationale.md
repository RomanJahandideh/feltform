# Research rationale

## 1. The question

How do conventional visual analysis, embodied feedback, model-led assistance, and question-first reflective AI affect
designers' causal understanding, exploration, decision evidence, workload, and perceived agency in early-stage
environmental design?

## 2. The gap, stated carefully

- **Numbers separated from space.** Performance tools commonly report results as charts and false-colour maps that sit
  apart from the designer's spatial understanding of a place. Whether a person can explain *why* a value occurs *here*,
  and what would change it, is a different capability from reading the value.
- **Automatic generation can hide causal chains.** Optimisers and generative systems can return a good-scoring option
  without exposing which inputs produced the score, and may reduce the designer's sense of authorship.
- **Embodiment alone is not reflection.** Walking through a simulated condition may make it vivid without making it
  understood or traceable to a decision.
- **Chat alone is not grounding.** A conversational assistant can sound informed while its statements are not tied to
  the analysis that is actually on screen.
- **Design is negotiated.** Landscape and massing decisions involve people with different priorities; a designer-AI
  dyad leaves that out.

FeltForm combines editable spatial operations, transparent comparative proxies, embodied inspection, reflective dialogue
with adjustable initiative, stakeholder trade-off views and decision provenance in one testable workflow. The novelty
claim is limited to this **combination and its study design**, framed as hypotheses to evaluate. It is not claimed to be
the first or the best of anything.

## 3. Distinguishing FeltForm from neighbouring work

| Neighbour | What FeltForm does differently (by design, not by demonstrated result) |
|---|---|
| Thermal or climatic VR experiences | The walkthrough is one input to an edit, compare and decide loop with provenance, not the end product. Cues are labelled representational. |
| Digital twins | No live data and no claim to mirror a real site; a fictional testbed chosen for experimental control. |
| Automatic optimisation | Included only as an explicitly labelled study baseline (condition C) with a visible objective, so it can be compared, not promoted. |
| LLM-to-CAD / LLM-to-Grasshopper control | The AI never operates the model. It may only propose validated, reversible actions that a human previews and accepts; exchange with Grasshopper is file based. |
| Fairness or equity calculators | Stakeholder weights are declared by users and never aggregated across roles; the view exposes trade-offs and records deliberation. |

## 4. Why a fictional site and illustrative proxies

The study variable is the **interaction strategy**, so the environmental model must be identical across conditions, fast
enough for interactive editing, deterministic for replay, and transparent enough to decompose. A calibrated model of a
real site would add realism but would also add uncontrolled differences and slower feedback. The adapter boundary
(`FastProxyAdapter` vs `ImportedReferenceAdapter`) leaves room for validated analyses produced elsewhere, kept visibly
separate.

## 5. Relation to the author's background

The project draws on the author's work across architecture and landscape design, Rhino/Grasshopper, GIS, Unity/Unreal and
VR, and on HCI research involving physiological sensing and user studies (MSc in Interactive Arts and Technology). Related
prior projects include an ACM International Conference on Interactive Surfaces and Spaces (ISS) 2026 paper on
body-worn physiological cues for distributed coordination (accepted), a bio-adaptive Unity environment (submitted to ACM
SIGGRAPH 2026), and earlier massing and climate-communication prototypes. FeltForm does not use physiological data; the
optional physiology extension is documented as future work only.

## 6. Context, without affiliation

The project was shaped with awareness of research on human-AI co-design, performance-informed design, design computation
and agentic AI for the built environment, including the public descriptions of the Generative Environments Lab and the PhD
in Design, Technology and Society at UBC SALA (links in [source-verification.md](source-verification.md), to be verified).
**FeltForm was not requested, reviewed, approved, funded or validated by UBC, SALA, the Generative Environments Lab, or
Professor Xun Liu.** It is an independent prototype offered as a basis for discussion.

## 7. What would count as evidence

Only a study run under an approved protocol (see [study-protocol-draft.md](study-protocol-draft.md)). Until then, every
statement about improved understanding, agency, trust or design quality in this repository is a hypothesis.
