# PACEFORM · Liquid Velocity

An original, fictional sports drink told in seven scroll-controlled chapters. Explore the bottle, unwrap the sleeve, enter the liquid, pour a glass and choose a flavor. Each chapter has a direct URL fragment and remains readable with reduced motion or WebGL disabled.

## Local development

Run these commands from `sports-drink/` with Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Use the scroll wheel, keyboard or chapter links to navigate. The mobile footer advances to the next chapter. Flavor choices carry through the story.

## Verification

```sh
npx playwright install chromium
npm run quality
npm run build
npm run preview
```

The build runs TypeScript before creating the production bundle in `dist/`. Playwright starts a production preview and exercises the default and fallback experiences. Browser installation is a one-time setup.

## Editing the experience

- `src/App.tsx` owns the semantic chapters, keyboard-accessible links, flavor copy and the chapter coordinate derived from native scroll events.
- `src/App.css` and `src/index.css` define visual composition, responsive layouts and local Barlow Condensed faces.
- `src/scene/` holds the lazily loaded React Three Fiber scene, material changes, label deformation and reversible pour.
- `public/product/` contains the model, label variations, static packshots, reflection map and original generated night-track backdrop.

The [project brief](../PROJECT_BRIEF.md), [storyboard](../docs/ANIMATION_STORYBOARD.md), [asset pipeline](../docs/ASSET_PIPELINE.md), [skill inventory](../SKILLS.md) and [performance report](../docs/PERFORMANCE_REPORT.md) describe the design and verification conditions. Product names and flavor notes are provisional creative material.
