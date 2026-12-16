---
title: Placement
description: Find nested loading regions and preserve existing fallback behavior.
---

## Trace what can still be loading

The product title can appear before the price. Follow the outer boundary into `Product` to find the second wait:

```diff
+import { Skeleton } from '@hueest/xray/react'
+import productPlate from 'virtual:xray/plates/product'
+import pricePlate from 'virtual:xray/plates/price'

 function ProductPage() {
   return (
-    <Suspense fallback={<Spinner />}>
+    <Skeleton plate={productPlate} suspense>
       <Product />
-    </Suspense>
+    </Skeleton>
   )
 }

 function Product() {
   const product = useSuspenseProduct()
   return (
     <article>
       <h1>{product.name}</h1>
-      <Suspense fallback={<Spinner />}>
+      <Skeleton plate={pricePlate} suspense>
         <Price id={product.id} />
-      </Suspense>
+      </Skeleton>
     </article>
   )
 }
```

If `Price` also waits for stock inside another boundary, repeat there. [Capture](capture.md) both `product` and `price` with real content visible. The product Plate holds a Stitch for the price Plate. Keeping the parent mounted lets the price Skeleton [continue revealing](guides/nested-skeletons.md#continuous-reveal) when the title appears.

## Preserve app behavior

Keep error, retry and empty states distinct from pending states. The `fallback` prop on `<Skeleton>` only applies to an uncaptured Plate.

If an external boundary must stay, its fallback can render `<Skeleton plate={plate} loading />`. Wrap the ready content with the same Plate so there's something to capture. When several ready instances share a Plate, the first in document order supplies the capture.

If a wrapper breaks HTML nesting or direct-child selectors, see [Manual root](guides/capture-customization.md#manual-root).
