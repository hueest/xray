<h1 align="center">
  <a href="https://xray-js.dev"><img src="apps/website/src/assets/logo.svg" width="420" alt="@hueest/xray"></a>
</h1>

<p align="center">Auto-captured skeleton loading screens for <a href="https://vite.dev">Vite</a>.</p>

```sh
pnpm add @hueest/xray
```

xray captures the **real rendered DOM** of your components as you browse your dev server. It uses those captures to render loading states that match your layout, down to where a title wraps.

[Try the demo](https://xray-js.dev) or browse the [guides](https://xray-js.dev/guides/placement/) and [API reference](https://xray-js.dev/reference/api/xray/readme/).

> Beta: APIs may change before 1.0. Read [Architecture](https://xray-js.dev/architecture/) for how xray works and the [Roadmap](https://xray-js.dev/roadmap/) for planned work.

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

To inspect skeletons without waiting on loading states, turn on **Light Box** in the HUD (or open the page with `?xray-lightbox`). Every mounted `<Skeleton>` renders its skeleton until you turn Light Box off.

Capture starts off. Turn on **Capture** in the HUD (or pass `dev: { capture: true }` to `xrayVitePlugin`) to write Plates as you browse. Captured files land in `src/plates/`. Commit them with your code. Resize the window to capture additional Views: each width band is stored in the same Plate and toggled by `@media display:none` (JavaScript-driven structure differences become separate Projections).

The dev server generates `src/plates/xray-env.gen.d.ts` to type `virtual:xray/plates/*` imports. Commit this file; no `tsconfig.json` changes are required. The dev server requires Node 22.18 or later (or 23.6+ on the Node 23 line).

## Develop

```sh
pnpm install
pnpm --filter @hueest/xray exec playwright install --only-shell chromium firefox webkit
pnpm build        # tsdown
pnpm test         # vitest, unit tests in Node and browser tests in the three engines
pnpm lint         # oxlint
pnpm format       # oxfmt
pnpm typecheck    # wxt prepare + oxlint + astro check
```
