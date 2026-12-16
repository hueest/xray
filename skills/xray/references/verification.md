---
title: Verification
description: Compare skeletons with content and isolate layout shifts during loading.
---

## Compare the same state

Use the same data, scroll position and viewport with Light Box on and off. Wait for fonts, images, and CSS transitions to finish. Check widths on both sides of each breakpoint. Complete coverage only tells you which width bands were visited.

Measure a stable element below the loading region. For example, if a summary follows the orders list, evaluate this once per state:

```js
;({
  top: document.querySelector('#summary').getBoundingClientRect().top,
  overflow: document.documentElement.scrollWidth - innerWidth,
})
```

If `top` changes from 480 to 512, compare the screenshots for a missing row, a wrapped label or a different gap. If `overflow` is positive, find the element wider than the viewport.

## Watch the transition

Test a fast response and a slow one. Let a parent finish before its children, then reverse the order. Try a direct page load and client navigation. A page can end in the right place and still jump between responses.

If a shift coincides with a child resolving, inspect its [placement](placement.md). For a flash or gap, check [timing & motion](guides/display-timing.md). For color or animation, use [theming](guides/theming.md).

Check the affected region itself. A generic assertion that some Skeleton exists can miss a blank region or a Skeleton outside the viewport. Preserve the intent of existing tests.
