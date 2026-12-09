# Geometry

## Coordinates and units

Local geometry uses millimeters and SVG's downward-positive Y axis. Group and viewport transforms apply during import. The workspace applies rigid translation and rotation after local geometry generation. SVG user units default to CSS pixels, so 96 px, 72 pt, 2.54 cm and 1 in each equal 25.4 mm. When source dimensions are unitless or missing, the operator supplies the unit. The viewBox applies its scale, alignment and meet/slice mapping to the declared or chosen viewport. SVG export has millimeter dimensions and retains negative coordinates in its viewBox.

A straight edge uses endpoints `A` and `B`, tangent `T = (B − A)/|B − A|`, and inward normal `N = sign(signedArea) × (−Ty, Tx)`. Reversing a reference reverses its tangent and moves its origin to the selected region's opposite end. It does not change the computed inward side. Mirroring maps longitudinal coordinate `s` to `L − s` on the mate. Objects can be positioned separately on the workspace.

Curve segments are individually retained and sampled using Chromium's SVG arc-length API and adaptive subdivision. The sample checks use 0.015 mm chord deviation, an 8 mm maximum tested chord, and a recursion cap. These values are sampling controls rather than a guaranteed global error bound. Subsequent selection and measurements use the sampled polyline. Joint generators reject curved segments.

## Joints

Each edge reference stores a segment ID and fractional start/end values. Physical entry converts distances to fractions using the original edge's measured length. The mating interval is the shorter region length, centered on each edge. The compatibility tolerance detects mismatch before generation; geometry is never resized.

Finger joints reserve `|clearance|/2 + 0.05 mm` at each region end. With usable length `U` and finger width `w`, the automatic count is `max(1, floor(U/(2w)))` and pitch is `U/(2N)`. Male protrusions are pitch minus half the total longitudinal clearance. Female recesses are pitch plus half of it, so recess width minus protrusion width equals the requested clearance. Male projection uses female thickness and female recess depth uses male thickness. Angled fingers model projected depths using `t/sin(θ)` for 45–135°, assuming planar sheets and straight mating edges. This accounts for projection and does not model edge bevels or multi-body mechanical interference. Interlocking uses flared profiles with mating throats for sliding engagement, and needs physical checks for the intended assembly.

For an enclosed perpendicular through-tab joint:
- Long slot dimension = male tab width + total long clearance.
- Short slot dimension = measured male thickness + total short clearance.
- Manual slot dimensions override automatic sizing.
- Nominal setback = distance to the slot boundary nearest the female exterior, measured on the inward normal. This default is 2 mm.
- Automatic projection = female thickness + extra engagement. Setback does not enter this expression.

Male and female center positions share the same local longitudinal coordinate subject to the direction and mirror controls. The receiving edge stays in place and the female gets separately closed slot contours. Slot validation checks strict containment, overlap, and minimum distance to the exterior and sibling holes. The geometric kernel rejects degenerate and intersecting closed polygons.

## Laser kerf

For uniform beam kerf `k`, the laser centerline is offset outward by `k/2` on shell contours and inward by `k/2` on holes. Classification uses compound-path containment and explicit slot ownership. The offset normal then accounts for signed winding. A rectangular slot `L × W` is cut on a centerline of `(L − k) × (W − k)`. Under the uniform-kerf model, adding the removed half-width on either side predicts the original nominal finished dimensions.

The implementation intersects shifted polygon edge lines to construct mitered corners. It uses a 20× miter limit and conservatively rejects self-intersection, winding inversion, collapse, and insufficient displacement. It cannot automatically change topology. Linear construction uses full JavaScript numeric precision and a 0.000001 mm coincidence threshold, with SVG formatting rounded to six decimals. The rounded finger feature uses sampled quadratic corners, so its setting describes a trim/rounding distance. Slot corners use sampled circular arcs.
