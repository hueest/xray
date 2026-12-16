---
status: accepted
---

# Start the dev client before app imports

SSR frameworks can serve HTML without Vite's `transformIndexHtml`. Waiting for a React component to mount misses `matchMedia` calls made during module evaluation.

In dev, xray keeps the HTML hook and prepends a static client import to browser JS/TS entries declared in Vite's top-level or client environment build input. When neither path applies, apps can put `import '@hueest/xray/client'` first in the browser entry. The import is inert during SSR, in builds, and with `dev: 'off'`.

The dev React adapter also imports the client statically in the browser. This fallback can start as late as the first lazy route that imports the adapter. All paths share one installation.

Automatic capture boundaries render the same markup on the server and in the browser in dev. Their presence cannot depend on whether the browser client has started.
