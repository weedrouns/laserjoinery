# Architecture

LaserJoinery uses browser-native JavaScript modules, HTML and SVG. Node 22 or newer serves a fixed allowlist of static production assets on `127.0.0.1:4173`. The browser owns all project data, parsing, editing, preview, and export. Playwright Core is a development-only dependency packaged offline with its upstream license and notice.

| Module | Responsibility |
|---|---|
| `svg.js` | Detached XML parsing, SVG transform composition, physical units, shape normalization and diagnostics |
| `geometry.js` | Geometry primitives, joint profiles, region splicing, validation, and conservative contour offsets |
| `project.js` | Versioned project validation, history, stable editing operations and SVG export |
| `calibration.js` | Material-specific fabrication samples using the production geometry engine |
| `app.js` | Selection, hierarchy, canvas, inspector, import and download workflows |
| `server.js`, `stop.js` | Static loopback server and instance-specific graceful shutdown |

## Model and lineage

An import file stores the original text, filename, declared or chosen units, physical viewport and group tree. An object has UUIDs for itself and each contour and edge, an independent rigid transform, its source file ID, optional material/kerf and an original contour snapshot. Its shape edges are separately addressable even though they form one perimeter. Path endpoint identity follows segment ID and endpoint index. A closed contour has a hole flag and an optional parent shell ID. The canvas never inserts the source SVG DOM.

A joint stores two stable edge references, a normalized interval on each, direction flags, a profile ID and numeric settings. The generator returns replacements, slot contours and correspondence pairs. The compositor splices replacements into the original segment sequence, leaving its other intervals unchanged. The next preview derives new geometry from the model. Disabling a joint excludes its outputs. The compensated view re-derives nominal geometry before applying offsets, and annotated compensated imports are rejected for re-compensation.

Core edit functions operate on a cloned draft state. The undo stack saves bounded snapshots of up to 40 changes, and drag movement commits on release. Splitting an unrelated segment retains the first segment ID and creates new IDs for its subdivisions. Operations that would invalidate a joint refuse the change or ask before removing the affected joints. Original source text is embedded in saved projects and never treated as active markup.

Project schema 1 is validated at load. Unknown versions are rejected. Optional autosave, UI settings and reusable material profiles are scoped to this browser and loopback origin. SVG output is serialized from numeric points, retains independent subpaths inside compound cut paths, and stores a fabrication-operation tag independently of display colors.

## Extension points

Add a profile in the profile registry, define editable parameter defaults, and return validated male and female replacements and independent contours through the generator. A future offset engine can replace `offset()` while preserving nominal-versus-centerline semantics and validation. Curved-joint support needs a mating model that validates the developed geometry before release. A future editor can retain exact vector curves in addition to the sampled representation.
