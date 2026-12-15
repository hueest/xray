---
title: Agent calls
description: Capture, save, and inspect Plates from an agent's browser tool or the console.
---

The dev client exposes five calls on `window.__XRAY__`. They mirror the [HUD controls](./hud-light-box.md), wait until the page settles, and return plain JSON so an agent can drive captures through its browser eval tool. These calls exist under `vite dev` by default, with or without `dev: { hud: true }` (unless `dev: 'off'` disables the dev client).

| Call                   | Action                                                                  | Returns                          |
| ---------------------- | ----------------------------------------------------------------------- | -------------------------------- |
| `status()`             | Reads the current state                                                 | The status object below          |
| `capture(names?)`      | Captures at the current width, starting a Session if none is running    | `{ width, captured, remaining }` |
| `stop()`               | Saves the Session to disk                                               | Per-Plate save report            |
| `sweep(names?)`        | Runs `capture()` at every width, then `stop()` (requires the extension) | Same report as `stop()`          |
| `lightbox(on, names?)` | Displays Plates as their skeletons                                      | Nothing                          |

`names` is an optional array of Plate names. Omit it to target every mounted `<Skeleton>`.

## Capture every width

```js
await __XRAY__.capture() // { width: 1440, captured: ['hero', 'nav'], remaining: [390] }
// resize the viewport to 390 with the browser tool
await __XRAY__.capture() // { width: 390, captured: ['hero', 'nav'], remaining: [] }
await __XRAY__.stop() // [{ name: 'hero', status: 'new', lost: [], gained: [] }, …]
```

Put the page in the target state first: real content visible, menus open, filters selected. The first `capture()` starts a Session and captures each ready `<Skeleton>` at the current viewport width. `remaining` lists one width for each band the Session has not visited yet. Resize to each width, call `capture()` again, and call `stop()` once `remaining` is empty. `captured` lists the Plates captured at the current width; any missing Plate was not showing real content (loading or unmounted).

Nothing writes to disk until you call `stop()`. Saving replaces a Plate's Views with the Views from the current Session, so calling `stop()` with widths still in `remaining` drops the unvisited bands and lists them under `lost`. Each Plate's `status` is `'new'`, `'changed'`, or `'unchanged'`.

Pass `names` to scope a Session: `capture(['hero'])` records only `hero`, and `stop()` then writes only `hero`.

With the [Sweep extension](./sweep.md) connected, the Session visits every width and saves automatically in one call:

```js
await __XRAY__.sweep() // [{ name: 'hero', status: 'changed', lost: [], gained: [{ min: 768 }] }, …]
```

Without the extension, `sweep()` rejects. Check `status().sweeps` to see whether the extension is connected.

## Status

```js
__XRAY__.status()
// {
//   mode: 'record',          // 'idle' | 'record' | 'lightbox'
//   names: ['hero'],         // only when the mode is limited to some Plates
//   width: 1440,
//   sweeps: false,           // the extension is connected
//   save: 'idle',            // the last save: 'idle' | 'writing' | 'saved' | 'failed'
//   remaining: [390],
//   plates: {
//     hero: {
//       coverage: { breakpoints: [768], spans: [{ max: 768 }, { min: 768 }] },
//       widths: [1440],
//       diagnostics: [],
//     },
//   },
// }
```

`plates` includes every Plate currently mounted on the page or captured in the Session. `coverage` reflects what the Plate has on disk and is omitted for uncaptured Plates. `widths` lists the widths captured in the Session. `diagnostics` contains the messages from the last capture, matching the console and HUD output. After a save, `report` holds the array returned by `stop()`, and `saveError` or `sweepError` explains why a save or Sweep failed.

## Light Box

```js
__XRAY__.lightbox(true) // every Skeleton shows its skeleton
__XRAY__.lightbox(true, ['hero']) // only hero
__XRAY__.lightbox(false)
```

Turn on Light Box and compare a saved Plate against the real content at every target viewport width. `remaining: []` and empty `diagnostics` confirm that widths were visited without warnings, not that the skeleton matches the layout. Check visible box geometry and horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`) instead of checking only DOM presence. Never target or style generated `.xr-*` classes in app CSS to patch a misaligned skeleton: fix the component markup, CSS, or `<Skeleton>` placement (or use [capture customization](./capture-customization.md)), then capture again.

## Errors

A call that cannot run rejects or throws with the reason, whereas the HUD logs a console warning. Recording and Light Box never run together: `capture()` rejects while Light Box is active, and `lightbox(true)` throws while a Session is running. `capture()` also rejects while a Sweep is under way, `stop()` rejects when the write fails, and `sweep()` rejects without the extension.

Everything else on `__XRAY__` lives under `__XRAY__.internal`. The React adapter and HUD depend on it, and its shape can change without notice.

## The agent skill

The xray agent skill directs coding agents to the right guide for each task, lists the rules that keep captures from losing work, and defines when a capture is complete. These guides ship inside the skill so the agent always reads docs matching the version it works with.

`@hueest/xray` ships the skill in `skills/xray`. pnpm 12.11 or later links skills from direct dependencies into your project's agent folders (such as `.claude/skills` and `.agents/skills`) once you approve the package:

```sh
pnpm approve @hueest/xray
```

With npm, run the `skills` CLI to link the skill from `node_modules` into `.agents/skills` (pass `-a claude-code` to add `.claude/skills`):

```sh
npx skills sync
```

Without the package installed, the `skills` CLI installs the latest skill from the docs site, and [llms.txt](https://xray-js.dev/llms.txt) lists its files:

```sh
pnpx skills add xray-js.dev
```
