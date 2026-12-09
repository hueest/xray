---
status: accepted
---

# CSS custom-property taxonomy: `--xr-bone-*`, `--xr-skeleton-*`, and `--xrw-*`

Theming tokens need self-documenting names, display-timing tokens (ADR 0016) need a clear namespace, and the website's own design tokens must never collide with the runtime Skeleton API when rendering live `<Skeleton>` demos.

## Decision

- **Reserve `--xr-*` strictly for the runtime Skeleton API.** All website design tokens live under `--xrw-*`, while Starlight keeps `--sl-*`.
- **Group public runtime tokens into three families** using explicit names that mirror standard CSS properties:
  - **`--xr-bone-*`** for individual Bone appearance (ADR 0011): `--xr-bone-color`, `--xr-bone-highlight-color`, `--xr-bone-fill`, `--xr-bone-border-radius`, `--xr-bone-text-line-border-radius`, `--xr-bone-media-border-radius`, `--xr-bone-text-height`, `--xr-bone-animation`, `--xr-bone-animation-duration`, `--xr-bone-pulse-opacity-min`, and `--xr-bone-pulse-opacity-max`.
  - **`--xr-frame-*`** for container Frame appearance (ADR 0021): `--xr-frame-color`, falling back to `--xr-bone-color`.
  - **`--xr-skeleton-*`** for whole-skeleton display timing (ADR 0016): `--xr-skeleton-delay`, `--xr-skeleton-min-duration`, and `--xr-skeleton-transition-duration`.
- **Leave `--xr-bone-text-height` unregistered.** Its `em` resolves against the captured text's font size on each Bone, so `0.75em` tracks the type scale while lengths such as `10px` or `0.5lh` also work. Registering it as `<length>` would resolve `em` where the token is declared instead of on each Bone.
- **Keep private properties undocumented.** `--xr-o` (pulse), `--xr-reveal` (Reveal fade), `--xr-frame` (resolved Frame color), `--xr-frame-base` (default Frame color), the text channels of ADR 0021 (`--xr-s` font size, `--xr-w` font weight, `--xr-b` single-line box, and `--xr-h` resolved bar thickness), and `--xr-iw` (captured content width, ADR 0019) are internal plumbing, not part of the theming API.
- **Keep structural DOM classes on Leaf vocabulary (`glossary.md`).** A Bone is the rendered piece styled by `--xr-bone-*`, while a Leaf is the structural node it paints from. DOM classes therefore stay `xr-leaf` (`xr-leaf-text-line`, `xr-leaf-media`, `xr-leaf-box`).

## Considered alternatives

- **Flat, terse `--xr-*` names.** Rejected: unclear at call sites and prone to colliding with site-level variables.
- **Other site prefixes (`--site-*`, `--rr-*`).** Rejected: `--xrw-*` stays clearly within the xray family while remaining isolated from runtime tokens.
- **An ungrouped `--xr-transition-duration`.** Rejected in favor of `--xr-skeleton-transition-duration` so every public token belongs to one explicit family.

## Consequences

- Every `--xr-bone-*`, `--xr-frame-*`, and `--xr-skeleton-*` token is part of the public CSS API; renaming one is a breaking change (ADR 0011).
- Separating website tokens into `--xrw-*` prevents site styles from accidentally re-theming embedded Skeleton demos.
