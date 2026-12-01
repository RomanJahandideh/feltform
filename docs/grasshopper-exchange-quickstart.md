# Grasshopper exchange quickstart

A future Grasshopper definition can round-trip FeltForm designs using standard JSON parsing components (for example a
JSON plug-in or a GhPython/C# script component). Nothing below is a shipped Grasshopper file; it is a mapping guide.

## 1. Read a FeltForm design

1. In FeltForm: File > Export design (.feltform.json).
2. In Grasshopper: read the file, parse JSON, and branch by `objects.buildings`, `objects.trees`, `objects.canopies`,
   `objects.surfaces`, `objects.zones`.
3. Map to geometry (Rhino units: metres; Rhino Y = FeltForm -z if you want north up):

| FeltForm field | Rhino geometry |
|---|---|
| `buildings[].footprint {minX,minZ,maxX,maxZ}`, `height`, `setback`, `setbackEdge` | Box from the footprint (apply the setback to the named edge) extruded by `height` |
| `trees[] {x, z, canopyDiameter, density}` | Point at (x, -z, 0); sphere radius `canopyDiameter / 2` at height `2.2 + radius` |
| `canopies[] {x, z, width, depth, rotationDeg, height, transmittance}` | Rectangle centred at (x, -z) rotated by `-rotationDeg` about Z, moved to `height` |
| `surfaces[] {rect, material}` | Planar rectangle tagged with the material ID |
| `zones[] {rect, kind}` | Analysis boundary rectangles |

Keep `id` as a user-text attribute on every Rhino object.

## 2. Edit and write back

Change parameters in Grasshopper, then write the same structure back with the same IDs and `format`, `formatVersion`,
`scenarioId`, `scenarioVersion`, `crsLabel`, `units`. In FeltForm: File > Import design (.feltform.json). The import report
lists every rejected object with a reason (for example "Canopy diameter out of range"). Imports are undoable and logged.

## 3. Bring in a validated analysis

Export a grid with the scenario bounds (-40..40 m in x and z) as `feltform-reference-grid` JSON (see
`public/examples/reference/synthetic-import-format-example.json` for the format; its values are synthetic). Fill
`metadata.sourceTool` with the tool and version, `units` honestly, and `comparableProxyLayer` only when the quantity is
meant to be compared with a FeltForm proxy. Rows run north to south (z ascending), columns west to east.

## 4. GeoJSON alternative

File > Export design (GeoJSON) gives the same objects as Features with `feltformId` and `kind` properties, in local plan
metres. GeoJSON consumers that expect WGS84 must be told the coordinates are local (see the `feltform.axisNote` member).
