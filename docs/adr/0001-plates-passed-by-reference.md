---
status: accepted
---

# Plates are passed to one `<Skeleton>` by reference, not resolved by name

A component imports its Plate from `virtual:xray/plates/<name>` and passes it to `<Skeleton plate={plate}>`. The same component renders the Skeleton while loading and, in dev, captures the real subtree once ready. The Plate carries its own identity, so no `name` string is wired across call sites.

A global runtime registry keyed by a `name` string was rejected for two reasons: it pulls every Plate into the initial bundle (breaking per-chunk code-splitting), and it turns the render-to-capture link into an unchecked string match that can silently drift or typo. Passing the Plate by reference gives per-chunk bundling automatically and lets module resolution verify the wiring.

The accepted trade-off is that `<Skeleton>{realContent}</Skeleton>` also renders the real content once ready, so the component name describes its loading role rather than both branches.
