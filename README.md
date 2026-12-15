# @hueest/xray

Auto-captured skeleton loading screens for [Vite](https://vite.dev). Capture the structure, ship the plate.

xray captures the **real rendered DOM** of your components as you browse your dev server, then renders faithful skeleton loading states from those captures. No hand-drawn placeholders, no separate headless browser, and no fixed-height hacks.

Visit [xray-js.dev](https://xray-js.dev) for docs, guides, and the API reference.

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
