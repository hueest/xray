---
version: 'alpha'
name: xray
description: Auto-captured skeleton loading screens for Vite. A radiograph of your UI.
colors:
  radiograph-steel: 'oklch(0.62 0.11 246)'
  contrast-crimson: 'oklch(0.62 0.17 25)'
  film-black: 'oklch(0.09 0.02 256)'
  film-surface: 'oklch(0.13 0.02 254)'
  film-surface-2: 'oklch(0.17 0.02 252)'
  bone-white: 'oklch(0.95 0.012 244)'
  bone-muted: 'oklch(0.69 0.02 251)'
  film-line: 'oklch(0.28 0.02 253)'
typography:
  display:
    fontFamily: "'Bricolage Grotesque', system-ui, sans-serif"
    fontSize: 'clamp(1.5rem, 1rem + 2.4vw, 2.5rem)'
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: '-0.02em'
  headline:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: 'clamp(1.5rem, 3vw, 2.25rem)'
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: '-0.01em'
  title:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '1.25rem'
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 'normal'
  body:
    fontFamily: "'Public Sans', system-ui, sans-serif"
    fontSize: '1.125rem'
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 'normal'
  label:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: '0.8125rem'
    fontWeight: 500
    letterSpacing: '0.02em'
spacing:
  2xs: '0.25rem'
  xs: '0.5rem'
  sm: '0.75rem'
  md: '1rem'
  lg: '1.5rem'
  block: 'clamp(1.75rem, 4vw, 2.75rem)'
  section: 'clamp(3rem, 7vw, 5rem)'
rounded:
  sm: '3px'
  md: '8px'
  full: '999px'
motion:
  state:
    duration: '160ms'
    delay: '0ms'
    timingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)'
  strike:
    duration: '200ms'
    delay: '0ms'
    timingFunction: 'steps(4, end)'
  expose:
    duration: '420ms'
    delay: '0ms'
    timingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)'
components:
  button-primary:
    backgroundColor: '{colors.radiograph-steel}'
    textColor: '{colors.film-black}'
    rounded: '{rounded.sm}'
    padding: '12px 24px'
  button-ghost:
    backgroundColor: 'transparent'
    textColor: '{colors.radiograph-steel}'
    rounded: '{rounded.sm}'
    padding: '12px 24px'
  card:
    backgroundColor: '{colors.film-surface}'
    textColor: '{colors.bone-white}'
    rounded: '{rounded.md}'
    padding: '24px'
  input:
    backgroundColor: '{colors.film-black}'
    textColor: '{colors.bone-white}'
    rounded: '{rounded.sm}'
    padding: '10px 14px'
  chip:
    backgroundColor: 'transparent'
    textColor: '{colors.bone-muted}'
    rounded: '{rounded.full}'
    padding: '4px 12px'
---

# Design System: xray

## Overview

**Creative North Star: "The Reading Room"**

A darkened radiology reading room. A film hangs on the negatoscope and glows from behind, with bones reading as luminous blue-white against near-black. xray captures the real skeleton of a UI and renders it faithfully, so the brand feels like reading a radiograph: clinical, exact, quietly luminous, and faintly unnerving. Playful, with a hint of doom.

### Single Palette, Dual Theme

The two themes are a radiograph and its **negative**. The DOM is always painted as the dark film. Light mode inverts the entire root (`invert(1) hue-rotate(180deg)`), with raster media (`img`, `video`, `canvas`, `[data-xr-keep]`) re-inverted so photographs read normally. Dark is the canonical backlit film; light is that exact image flipped into cool, sterile near-white with dark structure printed on it. The site follows the system color preference with no theme toggle.

### Audience and Role

xray is built for frontend developers using Vite (starting with React, with additional framework adapters planned) who are tired of hand-maintaining skeleton placeholders that drift from their components. Visitors arrive mid-task from their own dev server. They skim, want proof that captures are real, and want the API immediately.

The website is **docs-led with a thin persuasive front door**. Its job is to teach the radiographic mental model (Plate, Capture, Stitch, View, Projection, Light Box) and take a developer from first impression to a working `<Skeleton>` with minimal friction.

### Anti-References

This system explicitly rejects four saturated categories:

- **Generic dev-tool SaaS:** Clean dark gradients, glow-blob backgrounds, hero metric grids, and interchangeable dark-mode clones.
- **Editorial-magazine:** Italic display serifs, ruled multi-column layouts, and lowercase track-spaced mono eyebrows above every section.
- **Cutesy mascot-heavy:** Hand-drawn doodles, sketchy illustrations, or sticker energy. The doctor mark is a deadpan caricature, never a cuddly mascot.
- **Enterprise-corporate:** Stock-photo teams, trust badges, and repeating grids of identical icon-heading-text feature cards.

### Design Principles

1. **Show the bones.** Prove capture fidelity live instead of describing it. Demos over adjectives.
2. **Practice what you preach.** Dogfood xray's own skeletons on the site itself.
3. **The metaphor is the map.** Use the radiographic vocabulary consistently so the language teaches the architecture.
4. **Macabre with a wink, never gore.** Skeletal wit and clinical restraint create character without turning into a horror poster.
5. **Respect the reader's time.** Keep prose concise, scannable, and copy-pasteable, with the path to a working `<Skeleton>` always one click away.

### Accessibility Invariants

- **WCAG 2.2 AA:** Body text maintains at least 4.5:1 contrast; large text maintains at least 3:1; full keyboard navigation works everywhere; coarse-pointer hit targets meet a 44px minimum.
- **Reduced motion is mandatory:** Every animation (button strike, capture Blink, exposure reveal, nav slide, slider cue) provides a `prefers-reduced-motion: reduce` crossfade or instant fallback.
- **Color never carries meaning alone:** Every color-coded state pairs color with text, shape, or an icon (as in the HUD coverage segments).

## Colors

A cool film-blue neutral ramp centered near hue 250 carries two real accents: a desaturated steel blue and a rare arterial crimson. All token values are canonical dark-mode OKLCH; light mode inherits them through page inversion, preserving contrast ratios.

### Roles

- **Radiograph Steel (`oklch(0.62 0.11 246)`):** Primary accent for links, primary actions, focus rings, display glow, and captured coverage states. Tuned as x-ray plate blue rather than web blue or cyan. Its lightness matches Contrast Crimson (`L 0.62`) so light-mode inversion (`L -> 1 - L`) preserves their relative balance.
- **Contrast Crimson (`oklch(0.62 0.17 25)`):** Secondary accent reserved for genuine danger, error states, the HUD record dot, and the rare macabre wink. Never decorative.
- **Film Black (`oklch(0.09 0.02 256)`):** Page canvas representing unexposed film. Always cold; never warm grey or cream.
- **Film Surface (`oklch(0.13 0.02 254)`):** Raised panels such as cards and navigation bars, one step above the page.
- **Film Surface-2 (`oklch(0.17 0.02 252)`):** Highest raised surface for inline code and nested panels.
- **Bone White (`oklch(0.95 0.012 244)`):** Primary headings and skeleton bone fills (body ink sits at `oklch(0.94 0.012 245)`). Brightest text tokens carry subtle alpha (`bone /0.78`, `ink /0.9`) so the dark field and grain show through the glyphs like exposure on film. Alpha survives inversion because inversion flips RGB, not alpha. Muted tokens remain opaque to preserve contrast.
- **Bone Muted (`oklch(0.69 0.02 251)`):** Secondary text, captions, and mono labels. Verified above 4.5:1 against Film Black.
- **Film Line (`oklch(0.28 0.02 253)`):** Hairline borders, dividers, and chart rules.

### Color Rules

- **The Three-Hue Rule:** Stick to one cool film-blue neutral, Radiograph Steel, and Contrast Crimson. Do not introduce a fourth hue; build hierarchy through luminance and glow.
- **The Negative Rule:** Maintain one dark palette. Never author a separate hand-tuned light palette.
- **The Bloodless Rule:** Keep Contrast Crimson on a vanishingly small fraction of any view. If crimson is the first color you notice, it has overstayed.

## Typography

- **Display:** Bricolage Grotesque (`system-ui, sans-serif` fallback)
- **Body:** Public Sans (`system-ui, sans-serif` fallback)
- **Label / Mono:** JetBrains Mono (`ui-monospace, monospace` fallback)

Bricolage Grotesque brings uneven widths and blunt ink traps for large headings. Public Sans provides institutional clarity for everything at title size and below. Because both are grotesques, size and weight separate them; they never appear at the same scale.

### Hierarchy

- **Display:** Bricolage Grotesque 700 (`--xrw-display`, with section `h2` at `--xrw-text-3xl`, up to `2.6rem`) for hero catchphrases and top-level section titles. Never tracked out or italic. The navbar wordmark is the lone 800-weight use.
- **Headline:** Public Sans 700 (`clamp(1.5rem, 3vw, 2.25rem)`, line-height `1.15`) for subsection heads in docs and long pages.
- **Title:** Public Sans 600 (`1.25rem`, line-height `1.3`) for card titles and callout headings.
- **Body:** Public Sans 400 (`1.125rem` / `--xrw-text-md`, base line-height `1.5`) site-wide. Long-form prose increases line-height to `1.6` for readability on dark backgrounds. Code blocks step down to `1rem`. Keep reading measure between `65ch` and `75ch`.
- **Label:** JetBrains Mono 500 (`0.8125rem`, letter-spacing `0.02em`) for machine-produced or code-adjacent values.

### Typography Rules

- **The Blunt-Not-Tasteful Rule:** Use Bricolage Grotesque big and heavy for its bluntness, never tracked out or italicized over ruled columns.
- **The Mono-Means-Machine Rule:** Reserve JetBrains Mono for code, filenames, plate names, coverage states, and keyboard shortcuts. Never set prose in monospace.
- **The No-Shift Rule:** Self-host and preload all three families through the Astro Fonts API (`fontProviders.fontsource()`) with automatic metric-matched fallbacks (`size-adjust`, `ascent-override`) so web-font swaps produce zero layout shift (CLS 0). Do not import raw `@fontsource` stylesheets that reflow on swap.

## Layout

Page rhythm uses a `rem` spacing scale (`2xs: 0.25rem`, `xs: 0.5rem`, `sm: 0.75rem`, `md: 1rem`, `lg: 1.5rem`) paired with two fluid vertical steps: `--xrw-block` (`clamp(1.75rem, 4vw, 2.75rem)`) for intra-section spacing and `--xrw-section` (`clamp(3rem, 7vw, 5rem)`) between sections.

- **Breakpoints:** `sm` at `640px`, `md` at `800px`, `lg` at `1280px`.
- **Reading measure:** Cap long-form prose at `65ch` to `75ch`.
- **Touch targets:** Enforce a `44px` minimum hit target (`--xrw-touch-min`) for interactive controls on coarse pointers.
- **Surface framing:** Keep panels flat and aligned on clean grids without decorative staggered stacks or dense feature-card walls.

## Elevation & Depth

Surfaces sit flat by default, like film on a light panel. Depth comes from **light** (inward and outward steel or bone glow), never from offset grey drop shadows.

### The Film Filter

Two fixed, `pointer-events: none` body overlays provide subtle radiographic atmosphere on dedicated compositor layers without `mix-blend-mode`, `backdrop-filter`, or `background-attachment: fixed` (which force full-viewport repaints on scroll):

- **Grain:** Static `feTurbulence` white-alpha noise at ~`0.11` opacity (`--xrw-grain`) for subtle quantum mottle behind text.
- **Vignette:** A single fixed radial gradient darkening the outer film edge.

### Glow Vocabulary

- **Text:** Faint cool halo (`--xrw-glow-text`) inherited across body text at full contrast.
- **Display:** Medium bloom (`--xrw-glow-head`) on headings; wide bone-to-steel bloom (`--xrw-glow-hero`) reserved for the hero wordmark. Keep the small navbar wordmark at medium bloom so it does not blur into a rectangle.
- **Box:** Combined outer (`backlight-ambient`: `0 0 14px -3px oklch(0.62 0.11 246 / 0.34)`) and inner (`backlight-inset`: `inset 0 0 18px -6px oklch(0.62 0.11 246 / 0.32)`) steel glows on cards and asides so boxes read as backlit film edges. Code frames take a single soft outer glow only so stacked code blocks do not haze.
- **Focus ring:** Crisp steel halo (`backlight-focus`: `0 0 0 2px oklch(0.62 0.11 246)`) on focused controls.
- **Exposure hover:** Soft bone-white bloom (`exposure-hover`: `0 0 32px -6px oklch(0.95 0.012 244 / 0.25)`) on interactive cards and tiles.

### Elevation Rule

- **The Backlight Rule:** Every elevation is a luminous glow toward steel or bone-white. Offset grey drop shadows and 1px-border ghost cards with soft grey shadows are prohibited.

## Shapes

Geometry stays crisp and clinical, using only two rectangular radii plus a pill radius for true tags:

- **`sm` (`3px`):** Film corners for buttons, inputs, and compact markers.
- **`md` (`8px`):** Maximum box radius for cards, panels, code frames, and the hero demo. Never round boxes beyond `8px`.
- **`full` (`999px`):** Reserved exclusively for chips, tags, and circular HUD icon controls.

Containers use a single hairline `1px` Film Line border on all four sides. Avoid thick colored accent stripes (`border-left`) and pill-shaped buttons.

## Motion & Micro-interaction

Motion reinforces the radiographic instrument metaphor with crisp exponential deceleration (`cubic-bezier(0.22, 1, 0.36, 1)`) and zero bounce:

- **State transitions (`160ms`):** Color, border, and glow updates on buttons, inputs, and navigation links.
- **Edge strike (`200ms`, stepped):** Button hover lights the border to Radiograph Steel with a quick stepped backlight flicker (`xr-edge-strike`). No `translateY` hover lift. Borderless chrome buttons (search, copy, sidebar) show only the glow strike.
- **Exposure (`420ms`):** Capture Blink bloom and skeleton-to-content reveal transitions.
- **Comparison cue:** The hero comparison slider grip pulses once to invite dragging.

Under `prefers-reduced-motion: reduce`, drop the hover flicker (apply the resting hover state immediately), replace exposure blooms with a quiet crossfade or instant swap, disable the slider cue pulse, and make mobile navigation panels appear instantly.

## Voice & Content Strategy

The voice is confident, plain, and technically exact, with dry skeletal wit.

- **Personality:** Playful and slightly macabre without crossing into gore or horror clichés. Charming, deadpan, and engineering-first.
- **Radiographic vocabulary:** Use the canonical terms consistently across UI, docs, and code: **Plate** (stored capture), **Skeleton** (rendered placeholder), **Bone** (individual shape), **Capture**, **Stitch**, **View**, **Projection**, **Blink**, **Sweep**, **Fixture**, and **Light Box**. Never interchange the stored artifact and the rendered UI.
- **Documentation tone:** Active voice, second person ("you"), short sentences, no marketing superlatives, no filler phrases, and no condescending adverbs ("just", "simply", "obviously").
- **Machine labels:** Keep technical identifiers, plate names, coverage statuses, and shortcuts concise and in monospace.

## Components

### Buttons

- **Ghost (default):** Translucent Film Surface fill, hairline Film Line border, Bone label, `3px` corners, ~`2.5rem` minimum height. Standard choice for primary site actions (GitHub, install chip, `llms.txt`).
- **Solid (exceptional):** Solid Radiograph Steel fill with Film Black text and `12px 24px` padding. Reserved for a single high-emphasis action or illustrative product UI inside demos.
- **Deck controls (HUD):** Circular icon-only controls pairing the crimson-dot record button beside the steel Light Box play button.
- **Hover and focus:** Every button lights its edge to Radiograph Steel via the stepped `xr-edge-strike` glow (excluding the comparison slider handle and decorative demo buttons). Focus uses a `2px` solid Radiograph Steel outline at `3px` offset and is never removed.

### Chips and Tags

Transparent pills (`999px` radius) with Bone Muted JetBrains Mono labels and hairline Film Line borders. Coverage states always combine color, shape, and text: captured bands use steel tint with solid borders, missing bands use muted labels with dashed hollow borders, and fresh session captures add an ambient glow.

### Cards and Containers

Film Surface background, `8px` corners, `24px` padding, and a `1px` Film Line border on all sides. Flat at rest (or subtle backlit inner/outer edge glow for framed panels), brightening with `exposure-hover` on interactive hover.

### Inputs and Fields

Inset Film Black background, hairline Film Line border, `3px` corners, and `10px 14px` padding. Focus transitions the border to Radiograph Steel with an ambient steel backlight glow. Errors apply Contrast Crimson to the border and helper text alongside an explicit icon and message.

### Navigation

Flat Film Surface bar with hairline bottom Film Line and JetBrains Mono links. Default links use Bone Muted, brighten to Bone White on hover, and mark the active item with a steel underline glow rather than a filled pill. On mobile, collapse to a mono menu toggle with a sliding film drawer (instant under reduced motion).

### Tabs

No full-width divider under the tablist. Active tabs use Radiograph Steel text, heading glow, and a centered `1px` gradient hairline underline that fades at both ends (no box shadow). Never change font weight on active tabs so labels do not reflow horizontally.

### Signature: Comparison Stage, Light Box, and Dogfooding

The hero stage runs a live before/after comparison slider. The server-rendered product card is captured in the browser via `@hueest/xray/core` (`captureElement` and `renderPlateHtml`), rendering Bone White skeleton shapes over the dark film clipped to a draggable seam with zero client framework overhead.

**The Dogfood Rule:** Use real xray captures for site demonstrations, loading and empty states, and Light Box toggles rather than hand-drawn placeholder shapes.

## Do's and Don'ts

### Do

- Follow the system color scheme with no toggle; treat light mode as the inverted dark film (the Negative Rule).
- Restrict the palette to cool film-blue neutrals, Radiograph Steel, and rare Contrast Crimson (the Three-Hue and Bloodless Rules).
- Convey depth with steel and bone glows plus the subtle film filter rather than shadows (the Backlight Rule).
- Dogfood real xray captures on the site (the Dogfood Rule).
- Pair every color-coded state with text, shape, or an icon (WCAG 2.2 AA).
- Provide a `prefers-reduced-motion: reduce` fallback for every animation and transition.
- Load all fonts through the Astro Fonts API with metric-matched fallbacks (the No-Shift Rule) and keep body prose between `65ch` and `75ch`.

### Don't

- Ship generic dev-tool SaaS tropes (dark gradients, hero-metric templates, glow-blob backgrounds).
- Drift into editorial-magazine styling (italic display serifs, ruled multi-column layouts, track-spaced mono eyebrows).
- Add cutesy mascots, hand-drawn doodles, or sticker-style illustrations.
- Add enterprise-corporate clutter (stock-photo teams, trust badges, grids of identical feature cards).
- Use offset grey drop shadows or 1px-border ghost cards with soft grey blur.
- Round boxes past `8px`, add thick colored `border-left` stripes, apply gradient text, use glassmorphism, or draw repeating-stripe backgrounds.
- Set body copy in monospace or all-caps (the Mono-Means-Machine Rule).
