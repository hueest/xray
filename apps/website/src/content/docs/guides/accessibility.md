---
title: Accessibility
description: How xray handles screen readers, motion, and contrast, and what your app owns for loading announcements.
---

Hiding placeholder shapes is straightforward. Communicating loading states to assistive technology depends on your app.

## What xray handles

xray hides generated skeletons from assistive technology with `aria-hidden="true"`. Custom `fallback` content is left untouched.

Your application handles loading announcements, focus management, and update timing.

## Loading feedback

Common ARIA patterns behave differently than expected.

`aria-busy` lets assistive technology [defer updates](https://www.w3.org/TR/wai-aria-1.2/#aria-busy). It does not guarantee a loading announcement, and [screen reader testing](https://gerardkcohen.me/writing/2025/aria-busy-not-your-friend.html) shows inconsistent behavior.

Live regions also have tradeoffs. A status message mounted alongside its container [can go unannounced](https://tetralogical.com/blog/2024/05/01/why-are-my-live-regions-not-working/). On a page with many independent regions, separate announcements quickly get noisy.

[Understanding Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) is a good starting point.

## Motion and contrast

xray respects [reduced motion preferences](/guides/display-timing/#reduced-motion) and uses system colors in forced colors mode. By default, Bones pulse until content arrives.

Adrian Roselli's [More Accessible Skeletons](https://adrianroselli.com/2020/11/more-accessible-skeletons.html) covers contrast, animation duration, and screen reader behavior in detail.
