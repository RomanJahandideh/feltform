# Grasshopper / Rhino integration (file-based adapter design)

**Status:** the exchange formats are implemented and tested in FeltForm (`src/lib/exchange`, examples in
`examples/professional-exchange`). **No live Rhino or Grasshopper connection exists.** This document describes how a
Grasshopper definition can read and write those files. It deliberately does not let a language model drive Grasshopper:
FeltForm's contribution is the human interaction and evidence loop, not LLM control of a CAD model.

## What travels

| Direction | File | Content |
|---|---|---|
| FeltForm to Grasshopper | `.feltform.json` or `.geojson` | Object IDs, building footprints, heights and setbacks, tree positions, crown diameters and densities, canopy rectangles (centre, width, depth, rotation, height, transmittance), surface rectangles and materials, analysis zones, `aiEditable` flags, CRS label, units |
| Grasshopper to FeltForm (geometry) | Same formats | Edited parameters keyed by the same IDs; FeltForm re-validates every object through its action rules before accepting |
| Validated analysis to FeltForm | `feltform-reference-grid` JSON | A grid layer computed by a validated workflow, with filename, source tool and version, timestamp, units, resolution, CRS label and provenance notes |

## Rules

1. IDs are the join key and must survive round trips (tested). New objects need new unique IDs.
2. Units are metres; axes are x east, z south (GeoJSON uses [x, north] with north = -z).
3. Imported analysis layers stay separate from the built-in proxy: separate adapter, separate badge, separate colour
   treatment, plan view only. They are never blended into proxy values.
4. Each imported layer must state its tool and version. FeltForm does not verify the values.
5. Anything FeltForm cannot represent (free polygons for canopies, curved footprints, species) is reported in the import
   report, not approximated silently.

See [grasshopper-exchange-quickstart.md](grasshopper-exchange-quickstart.md) for a component-level walkthrough.
