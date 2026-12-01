# Simulation assumptions

**Everything here is an illustrative, deterministic proxy for rapid comparison and causal explanation.** No equation is
calibrated against measurements, UTCI, PET, CFD, EnergyPlus, Ladybug or Radiance. Coefficients live in
`src/lib/simulation/config.ts`; changing them changes every result, so they are versioned with `ENGINE_VERSION`.

## 1. Fast proxy vs imported reference

| | Built-in fast proxy | Imported reference |
|---|---|---|
| Produced by | FeltForm engine in a Web Worker | Another workflow, supplied as a file |
| Updates with edits | Yes, about 30 to 60 ms per run | No, fixed grid |
| Units | %, normalized proxy (0-1), comparative index, illustrative risk | Whatever the file declares |
| Explanations | Exact equation terms and local sensitivity | None (`explain.available = false`) |
| Verification | Directionality and determinism tests | Not verified by FeltForm; provenance retained |
| Display | Inferno / viridis / cividis ramps, "BUILT-IN PROXY" badge | Plan view only, separate ramp, amber dashed frame, "IMPORTED REFERENCE" badge |

The bundled `public/examples/reference/synthetic-import-format-example.json` is a diagonal ramp that only demonstrates the
format. It is marked `syntheticExample: true` and validation scores are hidden for it.

## 2. Grid and geometry

80 m x 80 m fictional site, 64 x 64 cells (1.25 m). Cells inside building footprints are masked and excluded. Local plan
metres: x east, z south, y up.

## 3. Sun

Cooper's declination and the hour angle at a generic latitude of 49 degrees north, local solar time. No equation of time,
refraction or diffuse sky. Direct-sun intensity = sin(elevation) / sin(65 degrees), capped at 1.

## 4. Shade and direct solar exposure

One ray per cell from 0.1 m toward the sun:
- buildings: opaque boxes (slab test), transmission 0;
- tree crowns: spheres of the canopy radius centred at trunk height (2.2 m) plus radius; transmission
  `exp(-2.2 x density x chord / diameter)` (Beer-Lambert-like);
- shade canopies: flat rotated rectangles at their height; transmission = the canopy's transmittance.

`shade = 1 - product of transmissions`; `solar = transmission x intensity`. A cell is "shaded" for % metrics at shade 0.5.

## 5. Surface-temperature proxy

`0.12 + 0.55 x solar x (1 - albedo) + 0.25 x heatStorage x preset.heatLoad - 1.0 x evaporation - canopyCooling`,
clamped to 0..1. Canopy cooling: each crown adds `0.12 x density x max(0, 1 - distance / (radius + 3 m))`, total capped at
0.2.

| Material | Albedo | Heat storage | Evaporation | Permeability |
|---|---|---|---|---|
| Dark paving | 0.08 | 0.85 | 0 | 0 |
| Standard concrete | 0.30 | 0.65 | 0 | 0.1 |
| Light permeable paving | 0.45 | 0.40 | 0.05 | 0.6 |
| Planted ground | 0.25 | 0.25 | 0.18 | 1.0 |

## 6. Wind-exposure heuristic (not CFD, not a speed)

Open-ground exposure = `preset.windStrength`. Each building shelters cells in its lee (within its cross-wind extent) by
`0.85 x (1 - d / (3 x height))`; each crown by `0.55 x density x (1 - d / (2.5 x crownTop))`. The strongest shelter applies.
Cells beside a building, within `0.4 x height` of its cross-wind edge, gain up to +0.22 ("corner acceleration"). It
ignores turbulence, channelling, gusts and vertical profiles and **cannot assess pedestrian wind safety**.

## 7. Human heat-stress proxy (not UTCI, not PET)

`0.05 + 0.30 x preset.baseHeat + 0.35 x solar + 0.25 x surfaceProxy - 0.20 x wind`, clamped 0..1. It is a relative index
for comparing design variants, not a comfort prediction.

## 8. Tree heat-stress risk proxy

Per cell: `0.10 + 0.45 x solar + 0.30 x meanStorage(5 x 5 cells) x heatLoad - 0.25 x meanPermeability + 0.15 x baseHeat`.
Per tree: the same with solar exposure sampled in the upper crown, excluding the tree's own crown. Bands: low < 0.4 <=
medium < 0.6 <= high (illustrative). No species, roots, irrigation or physiology.

## 9. Uncertainty heuristic

Base 0.12, plus 0.15 when two or more shading effects overlap, 0.08 when shade and canopy cooling combine, 0.25 in a
corner-acceleration band, 0.15 when the sun is below 15 degrees, 0.10 where a building above 24 m (calibrated
demonstration range) shades or shelters the point, and 0.12 within 4 m of the site edge. Confidence: high < 0.3 <=
medium < 0.5 <= low.

## 10. Presets (fictional)

| Preset | Day | Solar hour (range) | baseHeat | heatLoad | Wind from | windStrength |
|---|---|---|---|---|---|---|
| Summer Morning | 196 | 9 (7-11) | 0.45 | 0.50 | 340 | 0.35 |
| Summer Afternoon | 196 | 15 (10-18) | 0.75 | 0.90 | 340 | 0.50 |
| Warm Evening Event | 220 | 18 (16-19) | 0.55 | 0.85 | 250 | 0.40 |

## 11. Tested directionality (tests/engine.test.ts)

Adding opaque shade never increases direct solar exposure anywhere; a larger crown never shades fewer cells; dark to light
permeable paving never raises the surface proxy; denser upwind crowns never raise wind exposure in the sheltered cell;
identical input gives identical output and hash; runs complete well within 800 ms.

## 12. Causal language

The Inspector's "Why here?" lists the exact additive terms of these equations, worded "contributed within this proxy
model". Sensitivity bars are local perturbation results (engine re-runs), not causal effects in the world.
