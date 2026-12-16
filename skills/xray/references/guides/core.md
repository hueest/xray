---
title: The core API
description: Capture and render a Plate at runtime with @hueest/xray/core, without the Vite plugin.
---

`@hueest/xray/core` is the lower-level API underneath the Vite plugin and React adapter. It captures live elements into a Plate and renders a Plate to HTML with no dev server and nothing written to disk. Use it for demos, playgrounds, tests, or integrations with other frameworks. Apps using the Vite plugin do not need it.

```ts
import { captureElement, composeCss, renderPlateHtml } from '@hueest/xray/core'
import { BALANCED } from '@hueest/xray/presets'

const { plate, css } = captureElement([el], { name: 'demo', ...BALANCED })
host.innerHTML = renderPlateHtml(plate, composeCss(css))
```

`captureElement` accepts the content's root elements and returns `{ plate, css }`. `composeCss` prepends xray's base CSS (which paints and pulses Bones) to the Plate's CSS. Pass `css` directly if the base CSS is already loaded on the page.

You can pass the same pair to the React adapter:

```tsx
<Skeleton plate={plate} css={composeCss(css)} loading />
```

## Differences from the Vite plugin

- **Single View:** `captureElement` captures only the current viewport width. There is no multi-width [Session](https://xray-js.dev/guides/responsive-views/).
- **No Stitches in `renderPlateHtml`:** A Plate containing a nested `<Skeleton>` needs a framework adapter to mount child Plates, so `renderPlateHtml` throws if it encounters a Stitch.
- **Oversized captures throw:** `captureElement` throws `CaptureTooLargeError` when a subtree exceeds the [Collect limits](./capture-customization.md#collect-limits), whereas the Vite plugin skips the capture and reports it.

Pass `controls`, `ornaments`, `collect`, `crop`, and `walker` directly alongside `name`. Core captures immediately, so wait for content to settle before calling it. See [Capture options](./capture-customization.md).
