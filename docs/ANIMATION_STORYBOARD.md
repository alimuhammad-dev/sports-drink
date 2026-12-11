# Animation storyboard

The controller passes a continuous chapter coordinate from 0 to 6 to the product scene. The table describes the art direction at each integer. Interpolate adjacent poses while scrolling and derive temporary effects from the current coordinate so they also resolve correctly when the visitor reverses direction.

| Position | Chapter | Product action and composition | Verification |
| --- | --- | --- | --- |
| 0 | Introduction | Establish the bottle’s shoulder, cap and acid sleeve against a dark studio field. A small pointer response gives the hero depth. | The product is identifiable before interacting, and pointer movement leaves the headline readable. |
| 1 | Exploration | Rotate and lift the bottle while opening the environment into a light editorial spread. | The original pose returns when scrolling back to the opening. |
| 2 | Anatomy | Pull a free edge from the sleeve. Let the label and nearby annotations explain the package construction and flavor cues. | The copy stays readable and the sleeve wraps back around the bottle on reverse. |
| 3 | Inside the drink | Move into a fluid-like field with a restrained particle layer and broad changes of light. | The interior remains readable on a small screen and clears as the pour begins. |
| 4 | Pour | Tilt the bottle over a glass. Link the stream and liquid surface to progress over the pour interval. | Stop partway, back up and advance. Fill height, stream and bottle pose must return to their earlier states. |
| 5 | Flavors | Settle into a product view. Switching flavors changes the pack, surrounding color and ingredient cues while retaining the silhouette. | Each control works from the keyboard and the selected name agrees with the packaging. |
| 6 | Finish line | Bring back an athletic setting and resolve the page on the selected bottle and a final action. | The action leads to a working destination and the visitor can return to a previous chapter. |

The HTML chapter structure also tells the story independently of the canvas. Use still product views and ordinary scrolling for reduced motion. Keep chapter navigation reachable throughout the sequence.

Chapter movement uses a 0.35-second ScrollTrigger catch-up when ordinary motion is enabled. The renderer wakes while that progress changes, including after native scrolling stops. Text, accent, border and header colors blend from the same continuous light levels as the environment. The liquid layer supplies its own fade without a chapter-switched stage mask. Chapter links scroll smoothly under ordinary motion.
