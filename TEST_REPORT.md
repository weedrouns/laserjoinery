# Test report

## Environment and result

Windows 11, Node.js 26.14.0, npm 11.21.3, installed Microsoft Edge, and locally packaged Playwright Core 1.65.1. An offline dependency install with `npm ci --offline --ignore-scripts --no-audit --no-fund` succeeded. Running `npm test` rebuilt production assets and reported **14 passed, 0 failed, 0 skipped**.

The updated tests verify the canvas transition from preview to applied geometry, stock material assignment, single-sided joint output, a rectangle with three modified sides and its fourth side preserved, and inheritance of global kerf for stock materials.

The browser acceptance test imported three separate grouped SVGs in one picker selection, selected segments from closed outlines, created and edited a finger joint, removed and recreated it, made a second joint on two partial regions, changed slot parameters, enabled compensation, saved and verified a reopened project, downloaded SVG, and parsed the SVG again. The round trip retained three parts and six holes. A second assertion set inside that test covered SVG arcs, quadratic and cubic segments, rounded rectangles, circles, ellipses, nested transformations, reflection, inches, pixels, ambiguous-unit prompting, and exclusion of an embedded script.

The geometry tests cover partial/disjoint and conflicting regions, edits and undo/redo, mismatch and curve rejection, hole intersection and material web checks, profile output, negative clearance, kerf collapse, repeated compensation, duplicate cut lines, calibration export, persistence, and negative/rotated export bounds.

## Enclosed-slot dimensional validation

The fixture uses two 2.0 mm sheets, three 10.0 mm male tabs, a 2.0 mm setback, total 0.10 mm clearance in both slot dimensions, and 0.15 mm kerf.

| Quantity | Verified value |
|---|---:|
| Nominal setback to the closest slot boundary | 2.00 mm |
| Nominal slot | 10.10 × 2.10 mm |
| Compensated centerline | 9.95 × 1.95 mm |
| Predicted finished slot under the uniform-kerf model | 10.10 × 2.10 mm |

The tests also verified that the female exterior and pre-existing hole were unchanged in the nominal design, every new slot was closed and inside the female shell, the corresponding assembly coordinates matched, and the male contour remained a valid simple polygon.

## Scope limits

The tests do not exhaust the SVG specification or all possible degenerate, near-touching or high-curvature polygons. They verify selected profile behavior and a representative workflow. They do not cover arbitrary endpoint welding, advanced curve editing, multi-edge separation, or automatic nesting. Common offset failures are rejected rather than repaired. No LightBurn runtime or physical laser was used.

For fabrication acceptance, import the example into LightBurn, compare a known dimension using its measurement tools, check operation layers and inside-first cut ordering, then measure the scrap calibration gauge. Cut and assemble finger and enclosed-slot coupons at several clearances. Inspect the smallest remaining web, and physically validate bevels, material compression, and assembly movements for angled and interlocking profiles before committing material.
