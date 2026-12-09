# Reference analysis

The reference is Clement Zheng's [Joinery](https://clementzheng.github.io/joinery/). The upstream [repository](https://github.com/clementzheng/joinery) contains the JavaScript, help and styles. Its [MIT license](https://github.com/clementzheng/joinery/blob/master/LICENSE.md) requires retaining the copyright and permission notice in copies or substantial portions. LaserJoinery uses an original implementation and does not package Joinery source, images or bundled libraries.

## Verified in REA MCP

- Target discovery on Edge's CDP endpoint — `ev_e0c58959774df66b72337a81643bb0616105c0fc8c3efa69d754bc538d0cb940`.
- Passive capture of delivered application and library scripts — `ev_7ae2e6afd1025827b27f333a3e7c31221577c0e56504b6ae2553f877ccdbcbe4`.
- Initial DOM and network capture — `ev_9edc573bb36f31d2738d7058123f6cf7bad003e4722dc1a16e0617d479e670fa`.
- Browser interaction adding a profile — `ev_772a0f4456d05f9cc718bf99a0fc81affd0f6eac6ac73f5fc27590dbe81a4f22`.

| Reference source | Observed behavior |
|---|---|
| `menu.js:4–22`, `main.js:97–206` | FileReader and Paper.js SVG import; independent drawing records with source and scale |
| `mousekey.js:12–24`, `main.js:555–615` | Pointer transforms and nearest whole-path selection |
| `main.js:710–807`, `joints.js:174–231` | Pairing independent path references, length checks, role signs, reversal and generated groups |
| `joints.js:439–606,1121–1454` | Chords, tangents and normals, thickness, fit tolerance, arc-length intervals and mating geometry |
| `joints.js:1581–1630` | Local SVG export and differentiated original, joint and fold geometry |

The reference uses Paper.js 0.9.25, jQuery 1.11.3, jQuery UI 1.11.4 and FileSaver.js 1.3.2. A global kerf compensation parameter did not appear in the captured application scripts. Source analysis establishes the delivered logic and the runtime capture only establishes the exercised profile interaction.

## New implementation

LaserJoinery selects segments and fractions of segments within closed shapes, retains original geometry, places enclosed receiving slots at a defined setback, and derives compensated centerlines independently of fit. The project uses standard browser APIs for importing SVG and an original geometry kernel. Playwright Core 1.65.1 is bundled for development tests under Apache-2.0, with its notices in the archive. Node and Edge are installed separately. None of these tools requires the reference site after setup.
