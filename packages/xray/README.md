# <a href="https://xray-js.dev"><img src="https://xray-js.dev/wordmark.svg" width="112" alt="@hueest/xray"></a>

A framework to capture and preview lightweight, responsive skeleton screens right in your app.

```sh
pnpm add @hueest/xray
```

xray captures the **real rendered DOM** of your components as you browse your dev server. It uses those captures to render loading states that match your layout, down to where a title wraps.

> Beta: APIs may change before 1.0. Read docs, guides, and the API reference at [xray-js.dev](https://xray-js.dev), or browse source and issues on [GitHub](https://github.com/hueest/xray).

## Use

```ts
// vite.config.ts
import { xrayVitePlugin } from '@hueest/xray'

export default defineConfig({
  plugins: [xrayVitePlugin({ dev: { hud: true } })],
})
```

```tsx
import { Skeleton } from '@hueest/xray/react'
import plate from 'virtual:xray/plates/my-banner'

// Renders the skeleton while loading, and real content (+ dev capture) when ready
;<Skeleton plate={plate} loading={loading} fallback={<Spinner />}>
  <RealBanner data={data} />
</Skeleton>
```

With the banner visible in your dev tab, press **record** in the HUD. Resize the window to capture each responsive View, then press **stop** to save `src/plates/my-banner.ts`. Inspect the skeleton with **Light Box** and commit the generated files in `src/plates/`.

See [Getting started](https://xray-js.dev/guides/getting-started/) for the full setup and data fetching examples. `vite build` fails on an imported Plate with no capture; commit `export const plate = 'uncaptured'` in its module to opt a Plate out.

The dev server generates `src/plates/xray-env.gen.d.ts` to type `virtual:xray/plates/*` imports. Commit this file; no `tsconfig.json` changes are required. The dev server requires Node 22.18 or later (or 23.6+ on the Node 23 line) so Node can execute committed TypeScript plate modules directly with built-in type stripping.

## Agents

`@hueest/xray` ships a [coding agent skill](https://xray-js.dev/guides/agents/) with the capture workflow and technical references for the installed version. With pnpm 12.11 or later, run `pnpm approve @hueest/xray` after installing so pnpm links the skill into your project's agent folders. With npm, run `npx skills sync`. Without installing the package, run `pnpx skills add xray-js.dev` to install the latest skill from the site.

## Learn more

- [xray-js.dev](https://xray-js.dev): documentation, the radiographic mental model (Plate, Capture, Stitch, View, Projection, Light Box), and guides for responsive Views, the HUD and Light Box, Sweep, and theming.
- [API reference](https://xray-js.dev/reference/api/xray/readme/): generated TypeScript API documentation.
- [GitHub](https://github.com/hueest/xray): source code, issues, and architecture decision records.
