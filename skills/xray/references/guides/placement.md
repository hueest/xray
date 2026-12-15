---
title: Skeleton placement
description: Choose what a Skeleton wraps, share Plates across loading gates, and place imports for lazy routes.
---

A `<Skeleton>` stands in for content that is loading. Everything inside it renders as Bones until the content is ready, and everything inside it gets recorded in the Plate. Wrap only the part that waits on data and leave the rest of the page mounted.

## Keep ready UI outside

Headings, labels, navigation, tabs, and actions that do not depend on loading data belong outside `<Skeleton>`. Users can interact with them immediately while data loads, and the resulting Plate stays small.

```tsx
<section aria-busy={loading}>
  <h2>Recent orders</h2>
  <Tabs value={tab} onChange={setTab} />
  <Skeleton plate={plate} loading={loading}>
    <OrderList orders={orders} />
  </Skeleton>
</section>
```

## Keep the shell mounted

Place `<Skeleton>` inside a card rather than around it. A Plate keeps a card's border as a Frame, not its background fill or shadow. Keeping the card mounted lets it paint its own fill and shadow continuously while only its inner content swaps.

## Several small Skeletons

Prefer one `<Skeleton>` per data source over a single one wrapping the entire page. Each region reveals its content as soon as its own data arrives instead of waiting for the slowest request. Smaller Plates are also easier to review in diffs and faster to re-capture. A `<Skeleton>` rendered inside another `<Skeleton>` becomes a [Stitch](./nested-skeletons.md).

A capture that exceeds the [Collect limits](./capture-customization.md#collect-limits) is refused, which usually means the `<Skeleton>` sits too high in the tree.

## Mark the region busy

The skeleton root sets `aria-hidden`, hiding it from assistive technology. Put `aria-busy` on the container element that stays mounted around `<Skeleton>`, as shown in the example above.

## Background refetches

When data is already on screen and a query refetches (for example after changing a filter, sort, or page), keep `loading` `false` so the existing content stays mounted instead of swapping back to Bones. Use the persistent container around `<Skeleton>` to signal the refresh with `aria-busy={isFetching}` and subtle dimming, leaving focus and interactivity under your app's control.

## Share a Plate across a loading gate

A Plate is captured from a `<Skeleton>` displaying real content. A Plate rendered only as a fallback has nothing to capture from, which commonly happens with a session or auth gate rendered before a screen mounts.

Wrap the real content in a `<Skeleton>` using that Plate, and render the same Plate at the gate:

```tsx
// At the gate, before the screen mounts
<Skeleton plate={accountPlate} loading />

// Inside the screen
<Skeleton plate={accountPlate} loading={loading}>
  <Account data={data} />
</Skeleton>
```

Multiple `<Skeleton>` components can share a Plate. The one rendering real content performs the capture; if several are mounted with real content, the first in document order writes.

Because these are separate instances, unmounting the gate's `<Skeleton>` and mounting the screen's resets the [display timing delay](./display-timing.md), causing the skeleton to disappear for up to 250ms before fading back in. Whenever the gate and screen can share a single mounted `<Skeleton>` by folding the gate check into `loading`, there is no visual gap.

## Import the Plate next to its component

Import each Plate in the same module as the component that renders it. A Plate bundles markup and CSS into whichever chunk imports it:

- Imported in a lazy route or component, the Plate loads with that chunk.
- Imported where routes are declared, every Plate lands in the entry chunk.

The one exception is a Plate rendered as the fallback for a lazy screen. Because that fallback displays before the screen loads, import it in the chunk that renders the fallback.

## A Plate with no capture

`vite build` fails when an imported Plate has no capture, and the error names the Plate. A Skeleton with nothing to show renders a blank loading state, so the build catches it before shipping. The dev server only warns because the capture comes next.

Capture the Plate, or commit its module with a single opt-out line if it has to ship first:

```ts
// src/plates/checkout.ts
export const plate = 'uncaptured'
```

With that line in place, the build passes and `<Skeleton>` renders its `fallback` for that Plate. Inside another Skeleton's Plate, its Stitch stays empty. The first capture replaces the opt-out line.
