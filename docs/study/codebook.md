# Event codebook

Every event: `seq` (integer, gap-free), `t` (ms since session start), `sessionId` (random), `type`, `data` (flat
key/value). Source: `src/lib/schemas/events.ts`. Design-changing events carry `actionJson` and `designHash`.

| Event | When | Key data fields | Analysis use |
|---|---|---|---|
| session_start | Workspace initialised | scenario, scenarioVersion, restored, designHash | Session boundaries |
| condition_assigned | Study task starts | condition | Condition check |
| initiative_change | Level set (system default or human) | level, from, by | Initiative shifts (Pillar B) |
| mode_change | Explore/Experience/Compare, or preset change | mode or preset | Mode time shares |
| experience_enter / experience_exit | Walkthrough entered/left | | Embodiment exposure |
| compare_open | Compare mode opened | | Comparison use |
| object_select | Object selected | object | Attention |
| object_add / object_move / object_resize / object_delete | Tree or canopy edits | action, object, actor, decision, actionJson, designHash | Exploration, authorship |
| material_change / building_change | Surface or massing edit | same as above | same |
| undo / redo / reset | History operations | label, designHash | Reversal behaviour |
| protect_toggle | Human locks/unlocks an object | object, protected, designHash | Control over AI scope |
| simulation_run | Analysis completed | hash, ms, preset, engine | Feedback cycles |
| layer_view | Layer changed | layer | Representation use |
| probe_read / inspector_open | Point inspected | x, z (layer, value) | Spatial inquiry |
| counterfactual_preview | "What if?" preview | suggestion, action | Counterfactual use |
| prediction | Prediction recorded | metric, expected, confidence, designId | Causal understanding |
| timeslice_compare | Across-time comparison | slices | Temporal reasoning |
| critic_request | AI invoked | mode, provider, trigger, initiative | Invocation pattern |
| critic_question | AI responded | mode, actor, suggestions, evidenceIds, trigger | Evidence exposure |
| critic_answer | Participant answered | length | Reflection |
| suggestion_preview / _accept / _edit / _reject | Suggestion handling | suggestion, origin, action, actor | Agency, reliance |
| model_led_generate | Condition C alternatives | alternatives, recommended | Reliance on recommendation |
| brief_change / stakeholder_change / deliberation_add | Brief, roles, deliberation | id, op, status | Deliberation behaviour |
| reference_import / exchange_import / exchange_export | Files in or out | file/source/kind | Tool integration |
| language_change | Terminology toggle | lang | |
| task_start / task_finish | Study tasks | task, condition, seconds | Task time |
| session_export | Export | kind, redacted | |
