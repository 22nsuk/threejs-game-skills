# Release Checks

What to check beyond the QA pass in this skill's `SKILL.md`, and the traps that repeatedly ship broken games.

Apply the full list for a release or a complete game. For a narrow change select the affected behavior and shared risks, and reuse the lead's checks from the same code/asset revision. Mobile checks apply when mobile is a supported target. Changes to animated models need the motion pass in `visual-test-harness.md`.

## Mobile

- Touch controls emit game intents, not just visual press states.
- Pointer release, cancel, and blur cannot leave a control stuck down.
- Safe areas respected; touch targets reachable and separated.
- Page scroll does not steal gameplay input.
- Orientation change and resize preserve canvas and HUD.
- DPR and frame time acceptable on the mobile tier.
- Desktop input still works unless it was intentionally removed.

## Access and comfort

- HUD and banner text stays readable over the brightest and darkest scene content that reaches it during play.
- Menus, pause, settings, and end screens work from the keyboard with visible focus, and a focused control does not also fire on a gameplay key.
- Live regions announce discrete events only; values that change every frame or second sit outside them.
- With the player's reduced-motion preference set, shake, flashes, and impact frames are damped and the state they signal stays readable.

## Core-loop coverage

Verify the actual declared loop and its applicable outcomes, including the next legal action. Discrete-action and untimed games use the state and interaction checks in `threejs-gameplay-systems/references/genre-design.md`; use the corresponding real-input bot assertions for release-ready claims. Do not add timers, loss, or numerical score just for QA, and do not excuse missing required checks by calling them inapplicable.

## Production release

- Production build passes, and the production preview or static server is the thing actually tested.
- Vite `base` and asset URLs match the target host; public assets load under the static-hosting assumption.
- Debug GUI, diagnostics overlays, verbose logging, and test shortcuts are gated or removed from the player-facing build.
- Bundle and large assets reviewed.
- No API keys in client code, checked-in files, built assets, or browser-visible environment.
- Deployment command or static artifact location and browser support assumptions documented.

## Performance evidence

When draw calls, asset counts, shaders, shadows, or post-processing changed: renderer calls, triangles, geometries, textures; FPS or frame time where available; DPR cap and post/shadow settings; physics engine, timestep, body and collider counts, active sensors, CCD bodies when physics changed. Measure during active gameplay, not the idle view, and compare before/after when performance work was the request.

## Traps

These are the failures that actually reach players:

- Dev server tested, production build shipped untested.
- Static host base path breaks every asset.
- Debug UI visible to players.
- Mobile UI passes a screenshot but the controls do not work.
- Canvas is non-blank but the wrong app is running on that port.
- Physics looks right on screen while collision proxies, sensors, or restart cleanup were never exercised.
- Screenshots are title or idle views rather than active play.
- A capture was labeled with a requested state that its hook never applied, or old inspector reports were reused as current-run evidence.
- A premium claim with no scorecard and no renderer diagnostics.
- A generation API key or a temporary provider URL left in client code.
