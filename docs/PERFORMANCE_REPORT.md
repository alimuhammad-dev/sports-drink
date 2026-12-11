# Performance and QA

## Local measurements

Production preview on Windows, Chromium 159.0.8154.6, loopback network, fresh browser contexts and no network throttling. The desktop test used ANGLE with SwiftShader software rendering. The mobile viewport requested reduced motion and loaded the static product. The largest contentful element in both cases was the local product image.

| Profile | Largest contentful paint | Cumulative layout shift | Load event | Initial bytes transferred |
| --- | ---: | ---: | ---: | ---: |
| Desktop, 1440 × 900, WebGL | 376 ms | 0 | 131 ms | 1,297,014 |
| Mobile, 390 × 844, static | 236 ms | 0 | 103 ms | 296,961 |

A scripted reverse traversal recorded 60 animation-frame intervals. The median was **150 ms** and the 95th percentile was **316.6 ms**. This software-rendered run fell short of the 16.7 ms frame budget. The figures above are single-run local observations.

## Desktop hardware timing

On December 11, 2026, headless Chromium 159.0.8154.6 rendered the production scene on Intel HD Graphics 520 through ANGLE Direct3D 11. The Windows test used a 1440 × 900 viewport, device scale factor 1, ordinary motion, a loopback preview and no artificial throttling. Software rasterization was disabled. The test checked the renderer on the live product canvas.

| Traversal | Animation-frame intervals | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| First pass, opening to finish | 60 | 16.7 ms | 100.9 ms |
| Immediate return to opening | 60 | 16.7 ms | 16.9 ms |

Each pass used one scripted scroll step per animation frame after the browser regression cases finished. Median timing met the 16.7 ms target in both directions. The longest first-pass interval was 500 ms. The reverse pass peaked at 18.1 ms. An [earlier run during other verification](qa/hardware-timing-concurrent.json) also showed first-pass spikes, reaching 599.7 ms. The intervals include browser scheduling and rendering. Physical phone performance, field Core Web Vitals and representative interaction-to-next-paint measurements remain open.

To reproduce on Windows, run `npm run build`, install the full Chromium browser with `npx playwright install chromium`, then run `node tests/hardware-timing.mjs` from `sports-drink/`. The script starts a local preview and saves the [renderer and frame intervals](qa/hardware-timing.json).

## Rendering budget

Transition verification used Chromium 159 on Windows at 390 × 844 and 1800 × 1000 with ordinary motion and WebGL enabled. Scripted forward and reverse scroll samples crossed the opening color boundary at chapter coordinates 0.45, 0.50 and 0.55, then traversed the liquid, pour and finish transitions. The light blend advanced through intermediate values and returned to zero at the opening. This checks continuity, with no new frame-rate measurement.

The subsequent control consistency review used the same Chromium browser in reduced-motion mode at 320 × 568, 390 × 844, 768 × 800, 844 × 390 and 1800 × 1000. Flavor controls now share three equal-width columns and equal heights within each viewport. Header and primary actions share a 44 px minimum height, anatomy rows have consistent spacing and a closing border, and desktop footer content uses a centered chapter column. Captures are saved as `qa/consistency-<width>.png`.

Responsive review on December 11, 2026 used Chromium 159 on Windows with reduced motion and static product imagery at 320 × 568, 360 × 640, 390 × 844, 600 × 800, 760 × 800, 768 × 800, 1024 × 768, 1280 × 720, 1440 × 900 and 1800 × 1000. Landscape checks used 667 × 375 and 844 × 390. All seven chapters were traversed and flavor selection exercised at every size with no horizontal page overflow. Fixes reserve room around fixed controls, prevent the compact header action wrapping, enlarge flavor and chapter targets, account for safe areas and use a compact side-by-side composition on short screens. Browser viewport emulation was used. Physical touch devices remain unverified.

The original GLB is 546,244 bytes. All flavors share geometry. The hero first paints a 43 KB WebP packshot. WebGL loads separately after the capability and motion-preference checks. The optional scene chunk is about 268 KB gzipped and triggers Vite's default uncompressed chunk-size advisory. The renderer sleeps between interactions, caps pixel density on narrow screens, lowers resolution after repeated slow frames and starts software renderers at a lower pixel density. Native scrolling needs no continuous smoothing loop.

## Verification and reproduction

Run `npm run lint`, `npm run build` and `npm test` from `sports-drink/`. The build includes TypeScript checks. Browser coverage includes all seven chapter anchors in both directions, finish navigation, skip-link focus, flavor selection, tablet and compact phone layouts, reduced motion, unavailable WebGL and an interrupted scene download.

For checkpoint images and measurements, start `npm run preview -- --host 127.0.0.1 --port 4183` and run `node tests/capture.mjs` in a second terminal. The script writes the [raw observations](qa/measurements.json), seven desktop checkpoints and three mobile checkpoints. Compare the [opening](qa/desktop-start.jpg), [unwrapped label](qa/desktop-anatomy.jpg), [pour](qa/desktop-pour.jpg) and [mobile flavor controls](qa/mobile-flavors.jpg).

Independent browser review identified low contrast where the stadium light crossed the header control and renderer errors on devices without WebGL. The dark header button now has an opaque backing, and the scene loader checks WebGL availability before importing the renderer. The final liquid shader updates the material's live uniforms, and its edges blend into the environment.
