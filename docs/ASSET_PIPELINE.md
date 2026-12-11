# Product asset pipeline

The bottle is an original procedural Three.js model. The asset builder runs locally in Chromium. Blender MCP was unavailable in this workspace.

From `sports-drink/`, install the project dependencies and Playwright Chromium, then run:

```sh
node scripts/generate-product.mjs
```

This regenerates the GLB, reflection map, printed textures and transparent WebP packshots in `public/product/`. The checked-in assets are sufficient to run or build the website.

| Asset | Construction and editing |
| --- | --- |
| `bottle.glb` | Edit the molded body profile, closure ribs, neck band and wrap in `scripts/product-art.mjs`. The body uses a revolved profile. A seeded distribution places condensation beads that are combined into one mesh. Preserve the node names `printed_wrap` and `cap` for the live animation. |
| Flavor artwork | The generator draws the brand, diagonal bands and flavor names onto a separate sleeve for each variant. Update the packaging variants there, the live scene palette in `src/scene/sceneArt.ts` and the HTML copy in `src/App.tsx` together. |
| Lighting and packshots | A generated studio environment supplies reflection bands. The offline render uses the model, the same lighting direction and a transparent canvas for each 660 × 840 packshot. |
| Athletic environment | The generated night-track image is an original background plate exported as a local JPEG. Replace `public/product/night-track.jpg` to change the stadium photograph independently of the bottle. |

At runtime the renderer clones the deformable sleeve. Its free edge unwinds from the bottle surface as scroll progress advances. The pour locates the transformed mouth in world space and stretches a stream to the rising liquid surface. The liquid interior uses an analytic refraction shader and instanced bubbles. The scene needs neither a physics simulation nor a post-processing chain.
