---
name: xray
description: Work with @hueest/xray, the Vite plugin and React <Skeleton> that captures skeleton loading screens (Plates) from the real DOM. Use when adding, moving, or styling a <Skeleton>, capturing or re-capturing a Plate (src/plates/*.ts, virtual:xray/plates/*), driving window.__XRAY__ from a browser tool, or fixing a skeleton that looks wrong, misses a width, or shifts when content loads.
---

# xray

xray captures skeletons from real components while the Vite dev server runs and saves each one as a Plate module in `src/plates/`. `<Skeleton plate={plate} loading={loading}>` renders the Plate while loading and its children once ready. Plates are generated and committed. Never write or edit a Plate by hand: update the component or `<Skeleton>` placement, then capture again.

## Read first

The guides in `references/` match the installed version of `@hueest/xray`. Trust them over prior memory, and read the relevant guide before changing code.

| Task                                                               | Read                                                               |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Decide what a Skeleton wraps, share a Plate, lazy routes           | `references/guides/placement.md`                                   |
| Capture or inspect Plates from a browser tool                      | `references/guides/agents.md`                                      |
| Cover every width, understand why a save dropped one               | `references/guides/responsive-views.md`                            |
| Nest a Skeleton inside another Skeleton                            | `references/guides/nested-skeletons.md`                            |
| Fix wrong shapes, refused captures, table rows, or long lists      | `references/guides/capture-customization.md`                       |
| Style colors, radius, dark mode, or animation                      | `references/guides/theming.md`                                     |
| Fix a skeleton that flashes or appears too late                    | `references/guides/display-timing.md`                              |
| Capture hard-to-reach states by recording and replaying data       | `references/guides/fixtures.md`                                    |
| Use the dev HUD and the browser extension                          | `references/guides/hud-light-box.md`, `references/guides/sweep.md` |
| Capture at runtime without the Vite plugin                         | `references/guides/core.md`                                        |
| Look up glossary terms (Plate, View, Bone, Frame, Stitch, Session) | `references/glossary.md`                                           |

## Capture

`MINIMAL` (default) combines compact controls into one Bone and hides small icon clusters while keeping their space. Use `BALANCED` to paint each cluster as one Bone, or `DETAILED` to preserve both. Import presets from `@hueest/xray/presets`, set `dev.capture` in Vite, or pass `capture={BALANCED}` on a `<Skeleton>`. See [Capture customization](references/guides/capture-customization.md) for overrides.

With the Vite dev server running and the page displaying real content, evaluate these calls in your browser tool:

```js
await __XRAY__.capture(['hero']) // { width: 1440, captured: ['hero'], remaining: [390] }
// Resize the viewport to each width in `remaining`, then call capture() again
await __XRAY__.capture(['hero']) // { width: 390, captured: ['hero'], remaining: [] }
await __XRAY__.stop() // [{ name: 'hero', status: 'changed', lost: [], gained: [] }]
```

Call `__XRAY__.status()` to inspect state as plain JSON, and `__XRAY__.lightbox(true, ['hero'])` to display the saved Plate in place of real content for visual checks or screenshots. Every call rejects with a reason when it cannot run.

## Rules

- Visit every width in `remaining` before calling `stop()`. Saving replaces the Plate's Views, so any skipped width is dropped from the Plate.
- Navigate to real content first. Capture records whatever is visible: an empty state, error state, or signed-out screen becomes the skeleton.
- Pass Plate names to `capture()`. Omitting names records every mounted `<Skeleton>` (including nested ones), and `stop()` rewrites all of them.
- Commit or stage existing Plates before re-capturing so `git diff` shows what changed and `git checkout` can revert it.
- Wrap only UI that waits on data. Keep headings, navigation, tabs, and actions outside `<Skeleton>`, and keep card shells mounted around their `<Skeleton>`.
- Capture every Plate from a `<Skeleton>` that renders real content. If a Plate is rendered as a fallback elsewhere, wrap the real content with the same Plate.
- Import each Plate in the module of the component that renders it. Importing Plates in route definitions pulls them into the entry chunk.
- Treat a refused capture as a signal that `<Skeleton>` sits too high in the tree. Move it down or split it before raising Collect limits.
- `vite build` fails on an imported Plate with no capture. Capture it first; only when it cannot be captured yet, commit `src/plates/<name>.ts` with `export const plate = 'uncaptured'` and say so.
- Treat `remaining: []` and empty `diagnostics` as Coverage signals, not proof of visual Fidelity. Check visible box geometry and horizontal overflow (`scrollWidth <= innerWidth`) in Light Box at every target width instead of checking only DOM presence.
- Never target or override generated `.xr-*` classes in app CSS to patch a misaligned skeleton. Fix the component, `<Skeleton>` placement, or capture Hints or Walkers, then capture again.
- Do not access `__XRAY__.internal`. It is reserved for the adapter and HUD and changes without notice.

## Done when

- `stop()` resolves and no Plate lists an unintended `lost` band.
- `git status` shows only the Plates you intended to change.
- With `lightbox(true, [name])`, screenshots and visible box geometry at every width align with the real content (same rows, same columns, no horizontal overflow, no layout shift when turned off).
- The project's format, lint, typecheck, and build commands pass.
