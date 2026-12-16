---
title: Getting started
description: Set up xray in a React and Vite app, capture your first Plate in dev, and connect it to your data.
---

xray captures your rendered components during `vite dev` and saves each one as a **Plate** module in `src/plates/`. At runtime, `<Skeleton>` renders that Plate while data loads and swaps in your component once it is ready.

Requires React 18.2+ or 19, Vite 7+, and Node.js 22.18+ (or 23.6+ on the Node 23 line) so the dev server can read generated TypeScript Plate files directly.

## Install and register the plugin

```sh
pnpm add @hueest/xray
```

```ts title="vite.config.ts" ins={3,8}
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { xrayVitePlugin } from '@hueest/xray'

export default defineConfig({
  plugins: [
    react(),
    xrayVitePlugin({ dev: { hud: true } }),
  ],
})
```

Start `vite dev`. The [HUD](/guides/hud-light-box/) appears in the corner of your app. If you use a coding agent to wire and capture Plates for you, see [Agentic use](/guides/agents/).

## Wrap a loading region

Import a Plate from `virtual:xray/plates/<name>` and pass it to `<Skeleton>`. Pick any kebab-case name; the plugin resolves the virtual module even before the first capture.

```tsx title="ProductPage.tsx" ins={1,2,11,13}
import { Skeleton } from '@hueest/xray/react'
import plate from 'virtual:xray/plates/more-models'
import { MoreModels, type Product } from './MoreModels'

type Props = { products: Product[]; loading: boolean }

export function ProductPage({ products, loading }: Props) {
  return (
    <section>
      <h2>More models</h2>
      <Skeleton plate={plate} loading={loading}>
        <MoreModels products={products} />
      </Skeleton>
    </section>
  )
}
```

Keep static UI like the heading outside `<Skeleton>` so it renders right away. Until the first capture, the loading state is empty. After capture, `<Skeleton>` renders the Plate while `loading` is true. See [Accessibility](/guides/accessibility/) for loading announcements and screen reader behavior.

## Capture and inspect

1. Open the page in your dev tab with real data rendered.
2. Press **record** in the HUD, then resize the window across the breakpoints you care about to cover every [responsive View](/guides/responsive-views/).
3. Press **stop** to write `src/plates/more-models.ts`. With the [Sweep extension](/guides/sweep/), xray resizes and stops automatically.
4. Toggle **Light Box** to compare the Skeleton with the live component, even when data is already cached.

Commit `src/plates/more-models.ts` and the generated `src/plates/xray-env.gen.d.ts` (which types `virtual:xray/plates/*` imports). Production builds fail if an imported Plate has no capture.

When the layout changes, capture it again. Saving replaces the Plate's Views, so visit every width you want to keep before pressing **stop**.

## Connect your data

Pass `loading` for an explicit loading flag, or `suspense` when a child suspends. The examples below reuse the imports above with a `fetchModels(productId)` helper returning `Promise<Product[]>`.

### Plain fetch

Keep `products` as `null` while the request is pending so an empty array still renders as loaded. Pass `key={productId}` on `<Related>` to reset state when the product changes.

```tsx
import { useEffect, useState } from 'react'

export function Related({ productId }: { productId: string }) {
  const [products, setProducts] = useState<Product[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    fetchModels(productId).then(
      (models) => {
        if (active) setProducts(models)
      },
      () => {
        if (active) setFailed(true)
      },
    )
    return () => {
      active = false
    }
  }, [productId])

  if (failed) return <p>Couldn't load more models.</p>
  return (
    <Skeleton plate={plate} loading={products === null}>
      {products && <MoreModels products={products} />}
    </Skeleton>
  )
}
```

### TanStack Query

Use `isPending` so background refetches leave existing data on screen.

```tsx
import { useQuery } from '@tanstack/react-query'

export function Related({ productId }: { productId: string }) {
  const { data, isPending, isError } = useQuery({
    queryKey: ['more-models', productId],
    queryFn: () => fetchModels(productId),
  })

  if (isError && !data) return <p>Couldn't load more models.</p>
  return (
    <Skeleton plate={plate} loading={isPending}>
      {data && <MoreModels products={data} />}
    </Skeleton>
  )
}
```

### React use()

In React 19, pass a stable promise from your data source and read it inside a child component so the `suspense` boundary is already mounted when React suspends.

```tsx
import { use } from 'react'

type RelatedProps = { models: Promise<Product[]> }

export function Related({ models }: RelatedProps) {
  return (
    <Skeleton plate={plate} suspense>
      <Results models={models} />
    </Skeleton>
  )
}

function Results({ models }: RelatedProps) {
  return <MoreModels products={use(models)} />
}
```

### Server Components

If your Vite app uses React Server Components, put `'use client'` at the top of the `Related` module above and keep the Plate import and `<Skeleton>` in that client module. Start the request in the Server Component and pass the promise through without awaiting it.

```tsx title="ProductPage.tsx"
import { Related } from './Related'

export default function ProductPage({ productId }: { productId: string }) {
  const models = fetchModels(productId)
  return (
    <section>
      <h2>More models</h2>
      <Related models={models} />
    </section>
  )
}
```

The promise must resolve to [serializable data](https://react.dev/reference/react/use#streaming-data-from-server-to-client). See [Skeleton placement](/guides/placement/) for choosing boundaries when several parts of a page load independently.

## Server-rendered apps

If an SSR framework skips Vite's HTML transform and does not declare a browser entry in Vite's build inputs, the dev client only starts once the browser imports the React adapter. On a lazy route, that can happen too late to catch earlier `matchMedia` calls used to discover responsive breakpoints.

Put this import first in your browser entry so the dev client starts before your app loads:

```ts
import '@hueest/xray/client'
```

The client installs once. The import does nothing during SSR, in production builds, or with `dev: 'off'`.
