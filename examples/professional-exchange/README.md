# Professional exchange examples (synthetic)

Generated from code by `tests/examples.test.ts` (`UPDATE_EXAMPLES=1 npx vitest run tests/examples.test.ts`). They describe
the **fictional** North Campus Commons with a synthetic intervention: one canopy, one new tree, the seating terrace in light
permeable paving, and one existing tree marked `aiEditable: false`.

| File | Format |
|---|---|
| `north-campus-commons.example.feltform.json` | `feltform-exchange` v1: all objects with stable IDs, CRS label, units |
| `north-campus-commons.example.geojson` | FeatureCollection in local plan metres `[x, north]`, `feltformId` and `kind` on every feature |

Import either in FeltForm with File > Import design. The test also checks both files import without errors. The reference
grid format example is at `public/examples/reference/synthetic-import-format-example.json` (values are a synthetic ramp).
