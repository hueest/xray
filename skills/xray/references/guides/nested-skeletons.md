---
title: Nested skeletons
description: Compose nested skeletons with Stitches for independent captures, zero layout shift, and continuous reveals.
---

Nesting works automatically. Place one `<Skeleton>` inside a component wrapped by another `<Skeleton>`, and Capture stops at the child boundary. The parent records a **Stitch** (a reference to the child Plate by name), and the child captures independently.

```tsx
// ProductPage.tsx: owns its own Plate
import { Skeleton } from '@hueest/xray/react'
import plate from 'virtual:xray/plates/product-page'

export function ProductPage({ productId }) {
  const { data: product, loading } = useProduct(productId)

  return (
    <Skeleton plate={plate} loading={loading}>
      <ProductHero product={product} />
      <ReviewsList productId={productId} />
    </Skeleton>
  )
}
```

```tsx
// ReviewsList.tsx: owns its own Plate and loading state
import { Skeleton } from '@hueest/xray/react'
import plate from 'virtual:xray/plates/reviews-list'

export function ReviewsList({ productId }) {
  const { data: reviews, loading } = useReviews(productId)

  return (
    <Skeleton plate={plate} loading={loading}>
      {reviews?.map((review) => (
        <Review key={review.id} review={review} />
      ))}
    </Skeleton>
  )
}
```

Here, `product-page` stores a Stitch referencing `reviews-list`. At render time, the Stitch mounts the `reviews-list` skeleton inside `product-page`.

## Benefits of Stitches

- **Independent captures:** Capture, edit, and Hot-swap each region on its own. Updating `reviews-list` automatically updates every parent Plate that stitches it in.
- **Small Plates:** A parent stores only its own structure plus child Plate names, never duplicate copies of child subtrees.
- **Code splitting:** Stitch references resolve as static imports between Plate modules, so each page chunk ships only the Plates it uses.

An uncaptured child renders an empty slot at its Stitch until captured once. Check the HUD to see which Plates exist on disk.

## Layout stability

While `product` loads, its skeleton reserves space for `reviews-list`. If `product` arrives first, the `reviews-list` skeleton keeps that space as surrounding content fills in.

## Continuous reveal

Keep the same parent `<Skeleton>` mounted across the swap with `loading` or `suspense` on that parent. If reviews are still pending when the product arrives, the child skeleton continues as a **Continuation**: it keeps its remaining grace delay, continues fading in, or stays visible. This works even when React streams the product before hydration.

An automatic parent with Stitches wraps both the skeleton and ready content in a `display: contents` `<div>`. It adds no layout box, though it affects direct-child selectors and HTML nesting. Use [a manual root](./capture-customization.md) if that wrapper breaks your markup. A manual parent or an external Suspense boundary that unmounts the parent resets Reveal timing across the swap.

Copies of the same Stitch under one parent share timing: a second `reviews-list` skeleton that mounts while the first is visible appears immediately. Separate parent hosts keep independent timing.
