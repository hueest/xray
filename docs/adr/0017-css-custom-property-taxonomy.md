---
status: accepted
---

# CSS custom-property taxonomy: `--xr-bone-*`, `--xr-skeleton-*`, and `--xrw-*`

Theming tokens need self-documenting names, display-timing tokens (ADR 0016) need a clear namespace, and the website's own design tokens must never collide with the runtime Skeleton API when rendering live `<Skeleton>` demos.

## Decision

- **Reserve `--xr-*` strictly for the runtime Skeleton API.** All website design tokens live under `--xrw-*`, while Starlight keeps `--sl-*`.
- **Group public runtime tokens into three families** using explicit names that mirror standard CSS properties:
  - **`--xr-bone-*`** for individual Bone appearance (ADR 0011): `--xr-bone-color`, `--xr-bone-highlight-color`, `--xr-bone-fill`, `--xr-bone-border-radius`, `--xr-bone-text-line-border-radius`, `--xr-bone-media-border-radius`, `--xr-bone-animation`, `--xr-bone-animation-duration`, `--xr-bone-pulse-opacity-min`, and `--xr-bone-pulse-opacity-max`.
  - **`--xr-frame-*`** for container Frame appearance (ADR 0021): `--xr-frame-color`, falling back to `--xr-bone-color`.
  - **`--xr-skeleton-*`** for whole-skeleton display timing (ADR 0016): `--xr-skeleton-delay`, `--xr-skeleton-min-duration`, and `--xr-skeleton-transition-duration`.
- **Keep private properties undocumented.** `--xr-o` (pulse), `--xr-reveal` (Reveal fade), `--xr-frame` (resolved Frame color), and `--xr-frame-base` (default Frame color) are internal plumbing, not part of the theming API.
- **Keep structural DOM classes on Leaf vocabulary (`glossary.md`).** A Bone is the rendered piece styled by `--xr-bone-*`, while a Leaf is the structural node it paints from. DOM classes therefore stay `xr-leaf` (`xr-leaf-text-line`, `xr-leaf-media`, `xr-leaf-box`).

## Considered alternatives

- **Flat, terse `--xr-*` names.** Rejected: unclear at call sites and prone to colliding with site-level variables.
- **Other site prefixes (`--site-*`, `--rr-*`).** Rejected: `--xrw-*` stays clearly within the xray family while remaining isolated from runtime tokens.
- **An ungrouped `--xr-transition-duration`.** Rejected in favor of `--xr-skeleton-transition-duration` so every public token belongs to one explicit family.

## Consequences

- Every `--xr-bone-*`, `--xr-frame-*`, and `--xr-skeleton-*` token is part of the public CSS API; renaming one is a breaking change (ADR 0011).
- Separating website tokens into `--xrw-*` prevents site styles from accidentally re-theming embedded Skeleton demos.
