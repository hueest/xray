---
title: Setup
description: Check browser access and troubleshoot dev client startup.
---

## Browser access

Reuse a running dev server or start one according to project instructions. Check the URL it reports. A production preview can't capture Plates.

Open the target route with representative data. If it requires sign-in, ask the user to sign in. For hard-to-reach states, see [Fixtures](guides/fixtures.md).

If you lack browser automation, offer a concrete choice: "Can I enable browser automation here, or would you prefer to capture the Plates yourself?" For manual capture, give the user the route, state and Plate names plus the [HUD instructions](https://xray-js.dev/guides/hud-light-box/).

## Missing `window.__XRAY__`

Check that the running app uses the Vite config with `xrayVitePlugin()` and that `dev` isn't `'off'`. Check browser errors and open the route that imports `<Skeleton>`.

If an SSR framework bypasses Vite's HTML transform and hides the browser entry, xray starts when the React adapter loads. To catch earlier `matchMedia` calls, put this first in the browser entry:

```diff
+import '@hueest/xray/client'
 import { hydrateRoot } from 'react-dom/client'
 import { App } from './App'
```

For apps without Vite, see the [Core API](guides/core.md).
