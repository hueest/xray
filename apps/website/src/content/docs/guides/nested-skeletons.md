---
title: Nested skeletons
description: Compose nested skeletons with Stitches for independent captures, zero layout shift, and seamless reveals.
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

Because every skeleton matches its real content's geometry, nested async regions can resolve in any order without shifting the page. While `product` loads, the parent skeleton holds the frame including `reviews-list`. Once `product` arrives while `reviews` is still loading, the reviews slot keeps its dimensions as surrounding content fills in.

## Continuous reveal

While the parent is loading, stitched children inherit the parent's Reveal: parent and child bones appear together on one grace delay.

When the parent finishes loading and a child `<Skeleton>` is still loading, the child's own `<Skeleton>` takes over in place as a **Continuation**. Because those bones were already visible as a Stitch, the standalone skeleton reveals immediately with no grace delay or second fade.
