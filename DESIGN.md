---
version: 'alpha'
name: xray
description: A framework to capture and preview lightweight, responsive skeleton screens right in your app.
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

## The Reading Room

**xray should feel like a beautifully made vintage medical instrument translated into a modern web interface.** Picture a dark radiology reading room. A switch clicks, the lamp catches, and the fine structure of a hand appears on film. You can count the joints. The rest of the room falls away.

That moment of recognition is the point of xray. A developer sees a familiar component stripped down to its Skeleton and can still pick out the exact line where the title wraps.

### Art direction

**The instrument is precise.** Give controls clear positions, short labels and a visible response. Line up the readouts so the eye can spot a change. Reserve metal for the [website Light Box](#website-light-box). Leave fake screws, decorative gauges and distressed type behind.

**The subject is organic.** A bone bows a little. A wire bends around a mounting post. A long product name wraps before the price. Keep these irregularities. A precise frame makes the character of the thing inside it easier to see.

**The room is quiet.** Give the brightest object enough space to draw the eye. Let the slightly unsettling quality come from seeing inside something familiar. A little dry humor belongs here. Gore, horror lettering and a smiling skeleton mascot don't.

### Where to put the detail

Frontend developers often arrive mid-task from a Vite dev server. Give them a short path from seeing xray work to using `<Skeleton>` in their own code.

- **Homepage:** Lead with a working example. Let the visitor inspect a claim before asking them to read about it.
- **HUD:** Keep the component under inspection in view. Put the current state beside the control that changes it.
- **Documentation:** Let the atmosphere recede. Make the next step, the relevant code and the way back easy to find. A developer should be able to copy a working example without learning the whole vocabulary first.

## Identity

### Wordmark and symbol

Use the [display wordmark](apps/website/src/assets/logo.svg) where xray is the subject: the homepage, the GitHub README and the project's social preview. Keep the custom lowercase lettering and the two distinct bones. The rounded head on the left sits higher than the flatter joint on the right. Their shafts curve independently and cross a little off center. That uneven **x** is the part to recognize from across the room.

At display size, the bone rising to the right is denser. Its uneven walls show up brighter than the hollow core. The ridges break up at the porous ends. The crossing is the brightest point. A grainy bloom drifts down and left with a slight clockwise turn around the top-left corner. The trail reaches furthest below the **y**.

The lettering sits flat on the film. Bow the stems slightly and keep the ends uneven. Give the strokes weight through subtle changes in density. Two short ridges fade into the grain at the joins of the **r** and **y**. Keep the edges soft enough that the bones and letters look like one exposure.

Use the [compact wordmark](assets/marks.ts) as a nameplate in the navbar, the HUD and the npm README. At `56px`, broader shafts balance the weight of the lettering. Flat tones keep the bones distinct, with the brightest point at the crossing. Both wordmarks invert with the website and follow the host theme in the READMEs.

The favicon and extension icons use the compact wordmark's crossed bones alone. The favicon follows the browser theme. The extension uses steel blue on both light and dark toolbars. Keep the silhouette solid at `16px` and `32px`. At `48px` and larger, the crossing is light enough to suggest an exposure. Keep the space between the four ends open and the two heads distinct.

### Social previews

The homepage and repository share a dark exposure with the display wordmark centered above the [package description](packages/xray/package.json). Set the description in two balanced lines of JetBrains Mono.

On a documentation link, the page title is the subject. Set it in Bricolage Grotesque below the compact wordmark and section name. Include the entry point on API pages because several export the same names. Check the composition at `320px` wide.

### Illustration

Choose a familiar object with a reason to look inside it. On a keyboard, let the eye follow the rows of switches beneath the keycaps. Leave room around a single subject. Add a second view only if it reveals something else.

Start with a silhouette that reads at the intended size. Draw the inner structure as carefully as the outline. Vary the thickness of a bone wall. Trace a cable all the way to its socket. Use translucent interiors, bright thin edges and a stronger exposure where dense parts overlap. Keep the outline sharp. Grain belongs in the film and bloom around the light source.

The [wordmark](#wordmark-and-symbol) sets the level of detail. Aim for enough anatomical or mechanical truth to reward a second look, with enough simplification to read at a glance. A glowing outline of an opaque object misses the pleasure of a radiograph.

## Demonstrations

Use real xray captures for demonstrations, loading and empty states, and Light Box comparisons. Keep the live component and its Skeleton at the same scale and in the same position. Give the eye something specific to track across the Reveal: a photo corner, the last word of a two-line title, the price beside a button.

Treat the live example as a small product in its own right. In a shop selling calculating machines, show the brass gears, name the model, write a plausible description and give the related machines their own photographs. Warmth can come from the subject while the instrument stays cool. Empty image boxes make both sides look like they're loading.

Let the example do some of the explaining. To show responsive behavior, give the reader a way to narrow the component and watch its Skeleton wrap with it. If the interaction makes the point, cut the paragraph repeating it.

## Accessibility

- **WCAG 2.2 AA:** Body text maintains at least 4.5:1 contrast; large text maintains at least 3:1; full keyboard navigation works everywhere; coarse-pointer hit targets meet a 44px minimum.
- **Reduced motion is mandatory:** Every animation (button strike, capture Blink, exposure reveal, nav slide, slider cue) provides a `prefers-reduced-motion: reduce` crossfade or instant fallback.
- **Color never carries meaning alone:** Every color-coded state pairs color with text, shape, or an icon (as in the HUD coverage segments).

## Colors

The two themes are a radiograph and its **negative**. Follow the system color preference without a site toggle. Author one dark palette in OKLCH. In light mode, `invert(1) hue-rotate(180deg)` on the root turns the backlit film into dark structure on cool near-white. Photographs and video keep their natural colors. Check contrast in both themes.

### Roles

- **Radiograph Steel (`oklch(0.62 0.11 246)`):** Primary accent for links, primary actions, focus rings, display glow, and captured coverage states. Tuned as x-ray plate blue rather than web blue or cyan.
- **Contrast Crimson (`oklch(0.62 0.17 25)`):** Secondary accent reserved for genuine danger, error states, the HUD record dot, the Light Box lamp and the rare macabre wink. Never decorative.
- **Film Black (`oklch(0.09 0.02 256)`):** Page canvas representing unexposed film. Always cold; never warm grey or cream.
- **Film Surface (`oklch(0.13 0.02 254)`):** Raised panels such as cards and navigation bars, one step above the page.
- **Film Surface-2 (`oklch(0.17 0.02 252)`):** Highest raised surface for inline code and nested panels.
- **Bone White (`oklch(0.95 0.012 244)`):** Primary headings and skeleton bone fills (body ink sits at `oklch(0.94 0.012 245)`). Brightest text tokens carry subtle alpha (`bone /0.78`, `ink /0.9`) so the dark field and grain show through the glyphs like exposure on film. Alpha survives inversion because inversion flips RGB, not alpha. Muted tokens remain opaque to preserve contrast.
- **Bone Muted (`oklch(0.69 0.02 251)`):** Secondary text, captions, and mono labels. Verified above 4.5:1 against Film Black.
- **Film Line (`oklch(0.28 0.02 253)`):** Hairline borders, dividers, and chart rules.

Keep the interface to cool film-blue neutrals, steel and crimson. Build hierarchy with luminance before reaching for an accent. A single crimson dot should be easy to find when recording starts.

## Typography

- **Display:** Bricolage Grotesque (`system-ui, sans-serif` fallback)
- **Body:** Public Sans (`system-ui, sans-serif` fallback)
- **Label / Mono:** JetBrains Mono (`ui-monospace, monospace` fallback)

Bricolage Grotesque brings uneven widths and blunt ink traps for large headings. Public Sans provides institutional clarity for everything at title size and below. Because both are grotesques, size and weight separate them; they never appear at the same scale.

### Hierarchy

- **Display:** Bricolage Grotesque 700 (`--xrw-display`, with section `h2` at `--xrw-text-3xl`, up to `2.6rem`) for hero catchphrases and top-level section titles. Never tracked out or italic.
- **Headline:** Public Sans 700 (`clamp(1.5rem, 3vw, 2.25rem)`, line-height `1.15`) for subsection heads in docs and long pages.
- **Title:** Public Sans 600 (`1.25rem`, line-height `1.3`) for card titles and callout headings.
- **Body:** Public Sans 400 (`1.125rem` / `--xrw-text-md`, base line-height `1.5`) site-wide. Long-form prose increases line-height to `1.6` for readability on dark backgrounds. Code blocks step down to `1rem`. Keep reading measure between `65ch` and `75ch`.
- **Label:** JetBrains Mono 500 (`0.8125rem`, letter-spacing `0.02em`) for machine-produced or code-adjacent values.

Reserve monospace for code, filenames, Plate names, Coverage states and keyboard shortcuts. Set instructions in sentence case. Avoid gradient text, italic display serifs and letter-spaced labels above section headings.

Self-host the fonts through the Astro Fonts API (`fontProviders.fontsource()`). Preload the display and body faces. Use metric-matched fallbacks (`size-adjust`, `ascent-override`) to keep the layout steady as fonts load.

## Layout

Group things a reader needs to see together. Keep a demo's controls close to the image and leave a wider gap before the next subject. Align repeated values so the reader can compare them down a column. Use a frame when it defines the area under inspection. Prose rarely needs one.

Page rhythm uses a `rem` spacing scale (`2xs: 0.25rem`, `xs: 0.5rem`, `sm: 0.75rem`, `md: 1rem`, `lg: 1.5rem`) paired with two fluid vertical steps: `--xrw-block` (`clamp(1.75rem, 4vw, 2.75rem)`) within sections and `--xrw-section` (`clamp(3rem, 7vw, 5rem)`) between sections.

- **Breakpoints:** `sm` at `640px`, `md` at `800px`, `lg` at `1280px`.
- **Reading measure:** Cap long-form prose at `65ch` to `75ch`.
- **Touch targets:** Enforce a `44px` minimum hit target (`--xrw-touch-min`) for interactive controls on coarse pointers.
- **Surface framing:** Keep panels flat and aligned on clean grids. Skip metric grids, trust badges and walls of identical feature cards.

## Lighting

Decide what emits light. Film glows from behind. An indicator lights up when recording starts. The label beside it stays sharp enough to read. Leave the space between them dark. If the eye goes to a panel border before the image it holds, dim the border.

Start with flat surfaces and get the hierarchy right with all glows off. Give the strongest light to the subject. Keep changes around controls brief and local. Avoid offset shadows, glass effects, repeating stripes and pools of color behind unrelated content.

### Film texture

Keep the page texture quiet enough to read a code sample for several minutes. Use two fixed, `pointer-events: none` body overlays without `mix-blend-mode`, `backdrop-filter` or `background-attachment: fixed`:

- **Grain:** Static `feTurbulence` white-alpha noise at ~`0.11` opacity (`--xrw-grain`) for subtle quantum mottle behind text.
- **Vignette:** A single fixed radial gradient darkening the outer film edge.

### Glow

Use the [website lighting tokens](apps/website/src/styles/theme.css) for the interface:

- **Type:** Keep the grain visible through the ink and the edges sharp. Text casts no glow.
- **Wordmark:** A faint pool of cool light is strongest behind the crossed bones. The top rim catches a narrow reflection that fades as the wordmark scrolls away. Soften both effects on the light negative.
- **Frames:** Combine `--xrw-glow-box-out` and `--xrw-glow-box-in` for backlit edges. Use the outer glow alone on code frames so adjacent examples stay distinct.
- **Controls:** A soft bone-white glow can invite interaction. Keyboard focus always has a crisp steel outline.

## Shapes

Geometry stays crisp and clinical, using only two rectangular radii plus a pill radius for true tags:

- **`sm` (`3px`):** Film corners for buttons, inputs, and compact markers.
- **`md` (`8px`):** Maximum box radius for cards, panels, code frames, and the hero demo. Never round boxes beyond `8px`.
- **`full` (`999px`):** Reserved exclusively for chips, tags, and circular HUD icon controls.

Containers use a single hairline `1px` Film Line border on all four sides. Avoid thick colored accent stripes (`border-left`) and pill-shaped buttons.

## Interaction

Give each control a physical logic. A switch holds its position. A comparison seam follows the pointer exactly and stops when the hand stops. A lamp can take a moment to catch. A button should respond immediately.

Distinguish a lasting state from a brief event. The HUD recording indicator stays lit throughout a Session. Blink confirms a change to a Plate once. A reader who missed the animation should still be able to tell what state the instrument is in.

Use crisp deceleration (`cubic-bezier(0.22, 1, 0.36, 1)`) without bounce for transitions. Keep direct manipulation free of easing.

- **State transitions (`160ms`):** Color, border, and glow updates on buttons, inputs, and navigation links.
- **Edge strike (`200ms`, stepped):** Button hover lights the border to Radiograph Steel with a quick stepped backlight flicker (`xr-edge-strike`). No `translateY` hover lift. Borderless chrome buttons (search, copy, sidebar) show only the glow strike.
- **Exposure (`420ms`):** A brief bloom for Blink or a Reveal from Skeleton to content.
- **Comparison cue:** The grip pulses once when it comes into view to invite dragging.
- **Wordmark:** The lamp warms up in `700ms`, then flickers twice per `52s` cycle. The film behind the mark and the reflection on the rim follow the same steps.

Under `prefers-reduced-motion: reduce`, show the lit wordmark and hover states immediately, skip the slider cue and open navigation panels instantly. Blink uses only its ring. Reveal content with a quiet crossfade or instant swap.

## Voice

Write like an engineer showing a colleague something worth seeing. Speak directly to the reader. Use short sentences and active verbs. Leave out superlatives and words like "just," "simply" and "obviously."

"The skeleton _is_ your component" works as a headline because the demonstration can prove it. In a guide, say what to do: "Resize the window to capture another View." In an error, name the problem and the next step. Save the dry anatomical jokes for headlines, captions and the occasional detail in a demo. Nobody wants a diagnosis pun while debugging a build.

Use the [glossary](apps/website/src/content/docs/glossary.md) for product terms. A developer commits a Plate and renders a Skeleton. If the metaphor needs explaining, introduce the action first. Everyday controls can keep everyday names like Search and Copy.

## Components

### Buttons

- **Ghost (default):** Translucent Film Surface fill, hairline Film Line border, Bone label, `3px` corners, ~`2.5rem` minimum height. Standard choice for primary site actions (GitHub, install chip, `llms.txt`).
- **Install command:** Reserve enough space for `COPIED` so the row stays still when `COPY` changes.
- **Solid (exceptional):** Solid Radiograph Steel fill with Film Black text and `12px 24px` padding. Reserved for a single high-emphasis action or illustrative product UI inside demos.
- **Deck controls (HUD):** Circular icon-only controls pairing the crimson-dot record button beside the steel Light Box play button.
- **Hover and focus:** Buttons light their edges to Radiograph Steel via the stepped `xr-edge-strike` glow. The comparison handle, Light Box switch and decorative demo buttons are exceptions. Give keyboard focus a crisp `2px` outline.

### Chips and Tags

Transparent pills (`999px` radius) with Bone Muted JetBrains Mono labels and hairline Film Line borders. Coverage states always combine color, shape, and text: captured bands use steel tint with solid borders, missing bands use muted labels with dashed hollow borders, and fresh session captures add an ambient glow.

### Cards and Containers

Film Surface background, `8px` corners, `24px` padding, and a `1px` Film Line border on all sides. Keep cards flat at rest. Reserve a subtle backlit edge for framed panels and a soft bone-white glow on hover for interactive cards.

### Inputs and Fields

Inset Film Black background, hairline Film Line border, `3px` corners, and `10px 14px` padding. Focus transitions the border to Radiograph Steel with an ambient steel backlight glow. Errors apply Contrast Crimson to the border and helper text alongside an explicit icon and message.

### Navigation

In the docs header, center the `88px` compact wordmark, search and GitHub icon on the Light Box switch axis. Leave room between GitHub and the curved housing. On phones, center the search and menu icons in adjacent `44px` targets. Mark the current page with a steel underline.

### Tabs

No full-width divider under the tablist. Active tabs use Radiograph Steel text and a centered `1px` gradient hairline underline that fades at both ends (no box shadow). Never change font weight on active tabs so labels do not reflow horizontally.

### Comparison stage

The [comparison stage](apps/website/src/components/ComparisonDemo.astro) captures the server-rendered product card in the browser with `captureElement` and renders its Skeleton with `renderPlateHtml`. A bright steel seam clips the Skeleton over the live component. Two small solid triangles mark the `44px` grip. At rest, the seam crosses the first third of the photograph so the brass crank stays visible.

### Website Light Box

The viewport is the light box. A satin aluminium rim curves inward at the top right to hold a [chrome toggle and ruby lamp](apps/website/src/components/LightBoxSwitch.astro). The rim is `6px` wide on phones and `8px` from `50rem` up. The metal catches the light from the film below and to the left. In dark mode, dim the rim and soften the reflections so only the lamp looks lit. Give the switch an accessible name and leave the face free of text.

The lever points left when off and snaps right when on. Web Audio gives it a dry `32ms` click. The spring releases `9ms` before the lever hits the stop. The return click is lower in pitch. Each manual toggle gives one short tactile tap on supported devices.

The lamp lights and the page dims as soon as the lever moves. The [Light Box](apps/website/src/components/LightBox.astro) reveals a live capture of each section in place with a brief flicker. Skip the dimming and flicker for reduced motion. The wordmark stays lit. Keep the page scrollable so readers can inspect the whole Skeleton. Switching it off or pressing Escape restores the content at the same scroll position.
