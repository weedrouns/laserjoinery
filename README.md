# LaserJoinery

An offline parametric editor for laser-cut sheet parts. Import drawings independently, select edges inside closed or grouped geometry, generate mating profiles, and export the cutting paths at physical size.

Open the [instruction manual (PDF)](output/pdf/LaserJoinery-Manual.pdf) for illustrated workflows. The editor also links to it from Help and the canvas context menu.

## Install and launch
**If you're starting from scratch on Windows, you only need one installer. The Node.js installer also installs npm.
1. Go to the official Node.js download page. (https://nodejs.org/en/download) Choose the LTS version and download the Windows Installer (.msi).
2. Open the downloaded file from the Downloads folder. Click Next, accept the license, and leave the default options selected. Then click Install and Finish.
3. Open the extracted LaserJoinery folder. Double-click Install.bat once to set up the app. When it finishes, double-click Start.bat to launch it.
4. Double-click **Stop.bat** to stop this project's server. **Build.bat** produces `dist` and **Test.bat** runs the geometry and browser suites.
   
-- If Install.bat still says Node.js or npm is missing, restart Windows and try again.



The editor and export run in the browser. Node serves static files on IPv4 loopback. The application has no user accounts and uses no remote services.

## Start with the three-panel example

Open `samples/three-panel-assembly.laserjoinery` with **Open**. Alternatively import `front.svg`, `side.svg`, and `bottom.svg` together. Each has a grouped closed outline and an interior hole.

Use **Edge** mode and click close to one line. A colored overlay highlights the selected segment without changing the drawing. Hover over another segment to identify it. To constrain a joint, set **Start** and **End** in millimeters from the segment's original start, or switch **Region units** to percent. **Pick region** takes two points on the selected edge. Right-click for split, merge, separation, rejoin and deletion commands. Separating a closed edge intentionally creates open paths. Rejoin it or designate intentional open fabrication paths before exporting. Geometry changes can be undone.

Object mode supports drag translation. The properties pane provides precise position, rotation, name, material and kerf. Use Shift to add objects to the selection, and double-click a hierarchy group to select its members. **Measure** takes two points. Shift-selecting a second edge reports the chord angle. **Settings** controls original, nominal and compensated overlays, grid, correspondence, theme and optional local autosave.

## Make a finger joint

1. Select the front's right edge and click **Assign male**.
2. Select the side's left edge and click **Assign female**.
3. Choose **90° finger**. Set the thickness of each part, longitudinal fit clearance and a finger width or manual count.
4. Reverse either reference or mirror the placement if the colored correspondence runs in the wrong direction. Enable the correspondence overlay in Settings if needed.
5. Review the preview and click **Apply joint**. Click a joint in the left pane to edit, disable or delete it.

Dashed orange and violet lines show the draft's generated geometry. They become solid when applied. Assigning a role selects the edge for the draft. To modify just one edge, choose **Male edge only** or **Female edge only** under **Modify geometry**, then apply. A one-sided joint needs only the edge it modifies. Edges without a joint retain their original shape.

When entering a manual count, **Apply to all joints** shares the current numeric settings across existing and future joints in this project. Joint profiles, assigned edges and orientations stay in place. Choose **This joint only** for a local count change or **Stop sharing joint settings** to turn off project-wide updates. Review every joint for fit after applying shared settings.

## Make enclosed slots

1. Select another edge on the front. As an example, set its region to **20–80%**, then assign it male.
2. Select the bottom panel's matching edge and region. Assign it female and choose **Enclosed receiving slot**.
3. Set a setback of **2 mm** and a count of **3**. Set the measured thicknesses and fit clearance. Set slot sizes to zero for automatic dimensions. The setback is measured from the original female edge to the nearest nominal slot boundary.
4. Automatic male projection uses the female thickness plus extra engagement. For a manual projection, enter a positive value under **Tab depth**. Adjust corresponding positions using the reverse and mirror controls.
5. Apply after validation. The female keeps its outer cut loop. Each slot is a separate interior subpath. Save or use **Save as** to download the versioned project with embedded source files.

## Kerf and LightBurn

Set a measured global kerf in Settings or create a material with its own kerf. Object values override material values. Joint kerf overrides apply to the affected contours. The amber dashed overlay shows the centerline after compensation. Use **Export SVG** to choose nominal or compensated geometry, object scope, grouping, and cutting or marking operations.

The object Material menu includes 2, 3, and 4 mm presets for basswood, birch plywood, and acrylic. Presets use nominal thickness and inherit the project kerf. Measure your sheet and edit the material in the library before relying on it for fabrication.

Import the SVG into LightBurn. Compare known dimensions with its measurement tool, inspect all interior slots, and assign layers based on the operation colors you selected. Leave LightBurn's additional kerf offsets at zero for a compensated export. Cut interior features before exterior perimeters. Use **Calibration coupons** first to measure kerf and test fit on scrap of the same material. LightBurn import and physical fabrication require independent verification.

## Troubleshooting and limits

- **Missing physical units** prompts for the units to apply to the source coordinates. Use a known real-world dimension to verify the result.
- **No export** generally means validation found an open unintended line, invalid joint, compromised slot web, or offset failure. Read the message in the inspector or export dialog.
- **Port 4173 in use** means another service owns the loopback address. Stop that service through its own controls or change both the server and application tooling ports.
- **Unsupported SVG content** is reported. Use plain vector geometry. Text, linked assets, CSS-driven geometry, masks, clipping and symbols are outside the supported subset. Curves import and export as sampled geometry, and joint profiles accept straight segments.
- **Geometry editing** covers logical regions, subdivisions, collinear merge, straight-vertex move, and separating/rejoining one edge of a simple exterior. General endpoint joining, detached multi-edge editing, and advanced curve editing remain open.
- **Kerf offset** uses a conservative polygon miter calculation. It rejects failures on tight corners or changing topology. It cannot perform general Boolean repair or split a collapsed contour.
- **Calibration** provides vector cuts plus SVG text engraving labels. Verify how the target fabrication program imports text. A physically validated angled or interlocking assembly is still needed.

See [Architecture](ARCHITECTURE.md), [Geometry](GEOMETRY.md), [Reference analysis](REFERENCE_ANALYSIS.md), and [Test report](TEST_REPORT.md).
