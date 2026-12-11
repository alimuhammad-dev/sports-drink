# Working on PACEFORM

The project root owns the brief, skills and production notes. The Vite application and its npm lockfile live in `sports-drink/`. Run app commands from that directory. Start with [the brief](PROJECT_BRIEF.md), [the storyboard](docs/ANIMATION_STORYBOARD.md) and [current progress](docs/PROGRESS.md).

## Implementation

- Keep headings, chapter links, flavor controls and the final action in semantic HTML. The narrative should remain readable when WebGL fails or motion is reduced.
- Drive scene transforms from normalized scroll progress. Check the same positions moving forward and backward. Keep continuous values outside React render state and dispose owned GPU resources on teardown.
- Keep model artwork, flavor colors, labels and static product imagery consistent. Product copy describes the fictional concept and its sensory character. Nutritional or health claims require approved product information.
- Choose the smallest relevant set of [project skills](SKILLS.md). Use the performance skills when measurements identify a bottleneck.

## Collaboration and verification

Project agent roles live in `.codex/agents/`. Delegate distinct work when useful. The product artist owns geometry and material assets, the experience engineer owns scroll and DOM integration, and the QA reviewer independently exercises the assembled experience.

Run lint, TypeScript checks, the production build and Playwright after integration. Include at least one narrow viewport, reverse scroll, direct navigation, flavor changes, reduced motion and a WebGL-unavailable run. Record the browser, viewport, rendering mode and test conditions beside measurements in [the performance report](docs/PERFORMANCE_REPORT.md).
