# Unity / XR roadmap (future work, not required for the prototype)

The web prototype already exposes everything a higher-fidelity client would need through versioned schemas.

1. **Read the same files.** A Unity client loads `north-campus-commons.json` and `.feltform.json` designs, validating
   against JSON Schema exported from the Zod schemas.
2. **Same analysis, same IDs.** The Unity client either runs a C# port of the proxy engine (checked against the
   TypeScript tests' expected directions and hashes) or receives result grids from the web engine. It must not add its own
   uncalibrated physics.
3. **Embodiment.** OpenXR locomotion with comfort options (teleport, snap turn, vignette), spatial audio driven by the
   same wind heuristic, a hand-held probe showing value, proxy label and confidence.
4. **Provenance continuity.** The Unity client writes InteractionEvents with the same types and `designHash`, so the
   researcher console can replay XR sessions.
5. **Same human approval rule.** AI suggestions appear as ghost objects in XR and require explicit accept, edit or reject.

Preconditions: comfort and accessibility review for XR participants; ethics approval covering XR-specific risks
(cybersickness, falls).
