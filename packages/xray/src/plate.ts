import type { CapturePolicy } from './presets.ts'

/**
 * Bumped on breaking `StoredPlate` format or base-CSS contract changes; mismatched plate files are
 * rejected until recaptured (ADR 0021, ADR 0022).
 */
export const PLATE_VERSION = 2

/** Virtual-module prefix for importing Plates (`virtual:xray/plates/<name>`). */
export const VIRTUAL_PREFIX = 'virtual:xray/plates/'

/** Marks a standalone generated root (manual fallback, static Stitch or HTML renderer). */
export const ROOT_ATTR = 'data-xr-root'

/** Identifies the Plate for Capture, theming and Reveal. */
export const BOUNDARY_ATTR = 'data-xr-boundary'
/** Selector matching direct generated Skeleton branches under an automatic boundary. */
export const PIECE = ':is(.xr-node,[data-xr-stitch],[data-xr-piece])'
const SIGNAL = `[${ROOT_ATTR}],:has(> ${PIECE})`
/** Selector matching a boundary while it displays its own Skeleton. */
export const ACTIVE = `:where(${SIGNAL})`

/**
 * Bone paint kinds (ADR 0021). `hidden` is explicit-only (Hint or Walker) and holds layout space
 * without painting.
 */
export type LeafKind = 'text-line' | 'text-block' | 'media' | 'box' | 'hidden'

/**
 * Shipped structural Plate artifact lowered to render chunks (ADR 0008, ADR 0026). Carries tree
 * structure only; its scoped CSS travels as an independent sibling artifact.
 */
export interface Plate<F = unknown> {
  v: number
  /** Plate name derived from its virtual-module specifier. */
  name: string
  /**
   * Phantom Fixture type anchor for compile-time drift checks (ADR 0031). Never present at runtime;
   * uses a string key so it unifies across bundled `.d.ts` entry points.
   */
  readonly '~fixture'?: F
  /** Lowered render chunks for the root's children, or `null` before first Capture (ADR 0008). */
  chunks: Chunk[] | null
  /** Root node's own content-addressed classes (inherited font context), if any. */
  rootCls?: string
  /** Static import graph of child Plates referenced by Stitches (ADR 0006). */
  refs?: Record<string, Plate>
}

/**
 * Framework-neutral render unit: pre-serialized HTML (`string`), Stitch (`{ r }`), Stitch-bearing
 * wrapper (`{ c, k }`), nested Template repeat (`{ t, n }`), or direct branch with static inner
 * HTML and optional repeat count (`{ c, h, n? }`) (ADR 0008, ADR 0022).
 */
export type Chunk =
  | string
  | { r: string }
  | { c: string; k: Chunk[] }
  | { t: string; n: number }
  | { c: string; h: string; n?: number }

/**
 * Serialized Plate before chunk lowering: post-Classify `RenderNode` tree plus scoped CSS. Never
 * shipped directly to the client.
 */
export interface GatedPlate {
  v: number
  name: string
  tree: RenderNode | null
  css: string
}

/** Pre-Classify Plate tree node addressed by numeric `id`. */
export interface PlateNode {
  /** Plate-local id referenced by `PlateRule` before Classify strips it. */
  id: number
  /** Present on paint Leaves; absent on layout containers. */
  leaf?: LeafKind
  /** Stitch referencing a child Plate by name, mutually exclusive with `leaf`/`kids` (ADR 0006). */
  ref?: string
  /** Template repeat count expanded by the adapter at render (ADR 0022). */
  count?: number
  kids?: PlateNode[]
}

/**
 * Post-Classify tree node carrying content-addressed class tokens in `cls` instead of an `id` (ADR
 * 0007).
 */
export interface RenderNode {
  leaf?: LeafKind
  ref?: string
  cls?: string
  /** Template repeat count expanded by the adapter at render (ADR 0022). */
  count?: number
  kids?: RenderNode[]
}

/**
 * Captured style rule in id form so Serialize can remap ids without selector surgery; `ids: []`
 * targets the root.
 */
export interface PlateRule {
  ids: number[]
  decls: string[]
  /** Outermost-first `@media` condition stack, combined with AND. */
  media?: string[]
  /** Outermost-first `@container` condition stack, combined with AND. */
  container?: string[]
  layered?: boolean
  spec: number
  order: number
}

/** Specificity tier for inherited root context rules, sitting below all author CSS. */
export const SPEC_CONTEXT = -2
/** Specificity tier for fallback layout rules, sitting below layered and unlayered author CSS. */
export const SPEC_FALLBACK = -1
/**
 * Specificity tier for measured Leaf sizing and display, beating author overrides like `display:
 * inline`.
 */
export const SPEC_LEAF = 9_000_000
/** Specificity tier for captured inline styles. */
export const SPEC_INLINE = 10_000_000
/** Highest specificity tier for View Gate `display:none` rules. */
export const SPEC_GATE = 20_000_000

/** Single-View capture in pre-Classify `{ tree, rules }` form spanning `[min, max)` px (ADR 0004). */
export interface ViewCapture {
  /** Viewport width in px at Capture time. */
  width: number
  min?: number
  max?: number
  tree: PlateNode
  rules: PlateRule[]
  /**
   * Transient dev-only capture Diagnostics; logged and posted out-of-band, never persisted (ADR
   * 0024).
   */
  diagnostics?: import('./diagnostics.ts').CaptureDiagnostic[]
}

/**
 * Committed `plate` export of `src/plates/<name>.ts` (ADR 0022, ADR 0034): a gated, classified
 * `GatedPlate` plus Coverage metadata.
 */
export interface StoredPlate extends GatedPlate {
  /** Pruned responsive width thresholds used to derive Coverage bands (ADR 0029). */
  breakpoints: number[]
  /** Captured width spans for Coverage; partial sessions record only visited bands (ADR 0029). */
  spans: Span[]
}

/**
 * Injective per-Plate class prefix (`xr-<name>-`) that isolates stitched Plates (ADR 0007).
 * Encoding `/` as `--` stays injective because `isValidPlateName` bans `--` and edge hyphens.
 */
export function classBase(plateName: string): string {
  return `xr-${plateName.replace(/\//g, '--')}-`
}

/** Renderer-owned class applied to standalone generated roots. */
export const ROOT_CLASS = 'xr-root'
/** Renderer-owned class applied to every structural Skeleton container node. */
export const NODE_CLASS = 'xr-node'
/** Renderer-owned class applied to every painted Skeleton Bone leaf. */
export const LEAF_CLASS = 'xr-leaf'

/** Selector matching any active or Stitch-rendered Skeleton for `name`. */
export function pendingSelector(name: string) {
  const root = `[${BOUNDARY_ATTR}="${name}"]`
  // Firefox can retain a removed branch's channel when the child selector uses :is().
  return `[${ROOT_ATTR}="${name}"],${root} > .xr-node,${root} > [data-xr-stitch],${root} > [data-xr-piece]`
}

/**
 * Per-Stitch Reveal CSS owned by the outermost `[data-xr-host]` listing `name` so intermediate
 * Suspense swaps preserve Reveal progress (ADR 0020).
 */
export function stitchCss(name: string): string {
  const channel = `--${classBase(name)}reveal`
  const host = `[data-xr-host~="${name}"]`
  const owner = `${host}:not(${host} *)`
  const root = `[${BOUNDARY_ATTR}="${name}"]`
  const pending = `${owner}:has(${pendingSelector(name)})`
  return `@property ${channel} { syntax: "<number>"; inherits: true; initial-value: 1 }
@supports selector(:has(*)) {
  ${host} { ${channel}-on: --xr-off }
  ${owner} { ${channel}: 0 }
  ${pending} { ${channel}: 1; ${channel}-on: ${channel} }
  @starting-style { ${pending} { ${channel}: 0 } }
  ${host} ${root}:is(${SIGNAL}) { --xr-reveal: var(${channel}); --xr-own: --xr-off }
}`
}

const generated = `.${ROOT_CLASS}, [${BOUNDARY_ATTR}]${ACTIVE}`

/**
 * Renderer-owned base styles emitted once before plate rules so captured classes win by source
 * order (ADR 0007, ADR 0011, ADR 0016, ADR 0017). Plain template literal (no `.trim()`) so
 * tree-shakers drop it when unreferenced (ADR 0026).
 */
export const BASE_CSS = `/* Animate one inherited opacity property on the root instead of per-leaf animations. */
@property --xr-o { syntax: "<number>"; inherits: true; initial-value: 1 }
/* Separate reveal channel (ADR 0016) avoids colliding with the pulse animation; initial-value 1
   keeps skeletons visible in browsers without @starting-style. */
@property --xr-reveal { syntax: "<number>"; inherits: true; initial-value: 1 }
[data-xr-resizing]::after { content: ""; display: block; height: 0; flex: none; pointer-events: none }
${generated} {
  --xr-bone-highlight-color: #f4f4f5;
  --xr-frame-base: #e4e4e7;
  display: contents;
  animation: var(--xr-bone-animation, xr-pulse) var(--xr-bone-animation-duration, 1.2s) ease-in-out infinite alternate;
}
/* Keep pointer-events default for devtools inspection and suppress list markers. Clear captured
   border paint by default; resolve --xr-frame per node so ancestor theme overrides apply and
   Frames follow Reveal without pulsing. */
.${NODE_CLASS} {
  --xr-frame: color-mix(in srgb, var(--xr-frame-color, var(--xr-bone-color, var(--xr-frame-base))) calc(var(--xr-reveal) * 100%), transparent);
  border-color: transparent;
  list-style: none;
}
.${NODE_CLASS}.${LEAF_CLASS} {
  /* Application opacity transitions would animate each frame of the inherited Reveal again. */
  transition: none;
}
.${LEAF_CLASS} {
  background: var(--xr-bone-fill, var(--xr-bone-color, #e4e4e7));
  border-radius: var(--xr-bone-border-radius, 4px);
  /* Multiply pulse and reveal channels instead of transitioning opacity directly (ADR 0016). */
  opacity: calc(var(--xr-o) * var(--xr-reveal));
}
/* Size text bars from captured --xr-s via unregistered --xr-bone-text-height so em resolves per Bone; hold each single line's captured box (--xr-b) with margins so thickness changes never shift layout. */
.${LEAF_CLASS}-text-line, .${LEAF_CLASS}-text-block { font-size: var(--xr-s) }
/* Per-kind radius defaults: pill bars for single text lines, soft rects for blocks and media. */
.${LEAF_CLASS}-text-line {
  --xr-h: var(--xr-bone-text-height, 0.75em);
  height: var(--xr-h);
  margin-block: calc((var(--xr-b, var(--xr-h)) - var(--xr-h)) / 2);
  border-radius: var(--xr-bone-text-line-border-radius, 999px);
}
.${LEAF_CLASS}-text-block { border-radius: var(--xr-bone-text-block-border-radius, var(--xr-bone-border-radius, 4px)) }
/* Mask text blocks into per-line bars tiled by line-height; engines without lh fall back to a solid block. */
.${LEAF_CLASS}-text-block {
  --xr-h: min(var(--xr-bone-text-height, 0.75em), 1lh);
  mask:
    radial-gradient(circle closest-side, #000 96%, #0000) 0 0 / var(--xr-h) 1lh repeat-y,
    radial-gradient(circle closest-side, #000 96%, #0000) 100% 0 / var(--xr-h) 1lh repeat-y,
    linear-gradient(#0000 calc(50% - var(--xr-h) / 2), #000 0 calc(50% + var(--xr-h) / 2), #0000 0) 50% 0 / calc(100% - var(--xr-h)) 1lh repeat-y;
}
.${LEAF_CLASS}-media { border-radius: var(--xr-bone-media-border-radius, var(--xr-bone-border-radius, 4px)) }
/* Hidden bones preserve layout geometry via visibility rather than display:none. */
.${LEAF_CLASS}-hidden { visibility: hidden }
/* Give empty Bones an intrinsic max-width hint (--xr-iw) via a collapsible grid track so author rules still size them. */
.${LEAF_CLASS}::before {
  content: "";
  display: grid;
  grid-template-columns: minmax(0, var(--xr-iw, 0px));
}
/* Match a replaced element's bottom baseline instead of an empty grid's top edge. */
.${LEAF_CLASS}-media::before { height: 100% }
/* Align shared text-line Bones to the font baseline with a zero-width space that adds no width. */
.${LEAF_CLASS}-text-line::before { content: var(--xr-baseline, ""); line-height: var(--xr-h) }
@keyframes xr-pulse {
  from { --xr-o: var(--xr-bone-pulse-opacity-max, 1) }
  to { --xr-o: var(--xr-bone-pulse-opacity-min, 0.5) }
}
/* Progressive reveal delay-hide (ADR 0016): guarded so unsupported browsers keep --xr-reveal at 1. */
@supports (selector(:has(*))) {
  [${BOUNDARY_ATTR}] { --xr-reveal: 0; --xr-own: --xr-off }
  [${BOUNDARY_ATTR}]:is(${SIGNAL}) {
    --xr-reveal: 1;
    --xr-own: --xr-reveal;
    transition: var(--xr-own) var(--xr-skeleton-transition-duration, 150ms) linear var(--xr-skeleton-delay, 250ms);
  }
  @starting-style { [${BOUNDARY_ATTR}]:is(${SIGNAL}) { --xr-reveal: 0 } }
}
/* Reduced motion drops pulse and fade while keeping the grace delay and min-duration hold. */
@media (prefers-reduced-motion: reduce) {
  ${generated}, [data-xr-host] { animation: none; --xr-skeleton-transition-duration: 0s }
}
/* Guard light-dark() so older engines do not drop declarations and CSS transformers do not rewrite it into broken var() toggles (ADR 0011). */
@supports (color: light-dark(#000, #fff)) {
  ${generated} {
    --xr-bone-highlight-color: light-dark(#f4f4f5, #52525b);
    --xr-frame-base: light-dark(#e4e4e7, #3f3f46);
  }
  .${LEAF_CLASS} { background: var(--xr-bone-fill, var(--xr-bone-color, light-dark(#e4e4e7, #3f3f46))) }
  @media (prefers-contrast: more) {
    ${generated} { --xr-frame-base: light-dark(#d4d4d8, #52525b) }
    .${LEAF_CLASS} { background: var(--xr-bone-fill, var(--xr-bone-color, light-dark(#d4d4d8, #52525b))) }
  }
}
/* Opt out of forced-colors background stripping and transparent-border painting so Bones and Frames stay visible in GrayText. */
@media (forced-colors: active) {
  ${generated} { forced-color-adjust: none; --xr-bone-color: GrayText; --xr-frame-color: GrayText }
}
/* Derive sheen highlight from --xr-bone-color when relative color syntax is supported. */
@supports (color: oklch(from red l c h)) {
  ${generated} { --xr-bone-highlight-color: oklch(from var(--xr-bone-color, #e4e4e7) calc(l + 0.08) c h) }
}`

/**
 * Prepend `BASE_CSS` ahead of a Plate's scoped CSS so plate rules win at equal specificity. Use
 * outside the Vite plugin (ADR 0026); pass raw CSS for nested Stitches where base styles already
 * exist.
 */
export function composeCss(css: string): string {
  return `${BASE_CSS}\n${css}`
}

/** Empty uncaptured `GatedPlate` returned before first Capture. */
export function emptyPlate(name: string): GatedPlate {
  return { v: PLATE_VERSION, name, tree: null, css: '' }
}

/** Dev-only sticky boolean toggle persisted per tab (Light Box, Capture, Replay). */
export interface ToggleStore {
  get: () => boolean
  set: (value: boolean) => void
  subscribe: (onChange: () => void) => () => void
}

/**
 * Dev-only store of latest Plates per name. `<Skeleton>` reads through it to Hot-swap in place
 * without reloading modules and re-triggering Capture.
 */
export interface PlateStore {
  get: (name: string) => Plate | undefined
  subscribe: (name: string, onChange: () => void) => () => void
  /** Seed a Plate from static `refs` without overwriting a fresher live capture. */
  seed: (name: string, plate: Plate) => void
}

/** View width interval `[min, max)` in px; undefined marks an open bound (ADR 0004). */
export interface Span {
  min?: number
  max?: number
}

/**
 * Dev-only store for recorded render-input Fixtures per Plate (ADR 0015, ADR 0034). Holds live
 * values in memory; only the wire transport uses devalue strings.
 */
export interface FixtureStore {
  /** Register current live `data` for a ready render-prop Site; dispose removes it on unmount. */
  register: (name: string, data: unknown) => () => void
  /** Track mounted render-prop Site participation across loading and Light Box states. */
  registerSite: (name: string) => () => void
  /** True when a recorded Fixture exists for `name`. */
  has: (name: string) => boolean
  /** Total recorded Fixture count across all plates so the HUD footer stays visible. */
  recordedCount: () => number
  /** Per-plate Fixture state for the HUD (`participates`, `recordable`, `recorded`, `replaying`). */
  status: (name: string) => {
    participates: boolean
    recordable: boolean
    recorded: boolean
    replaying: boolean
  }
  /** Read the recorded Fixture `data` for `name`, or `undefined` if none exists. */
  read: (name: string) => { data: unknown } | undefined
  /** Serialize and POST the registered live `data` for `name` via devalue; throws if unrecordable. */
  record: (name: string) => Promise<void>
  /** Record every mounted render-prop Site that currently has live `data` in scope. */
  recordAll: () => Promise<void>
  /**
   * Seed live Fixture values from `virtual:xray/fixtures` (ADR 0033). Pass `force: true` on HMR
   * reloads to overwrite entries and remove deleted Fixtures.
   */
  seed: (values: Record<string, unknown>, force?: boolean) => void
  /** Subscribe to Fixture registrations, recordings, seeds, and Replay changes. */
  subscribe: (onChange: () => void) => () => void
}

/** Exclusive dev HUD action state: `idle`, `record`, or `lightbox`, globally or for a named set. */
export type XrayModeState =
  | { action: 'idle' }
  | { action: 'record'; scope: 'global' | ReadonlySet<string> }
  | { action: 'lightbox'; scope: 'global' | ReadonlySet<string> }

/**
 * Dev-only mode state machine for recording Sessions and Light Box (ADR 0027). Recording always
 * accumulates Views while engaged and writes on stop; an extension amplifies it with a Sweep.
 */
export interface ModeStore {
  get: () => XrayModeState
  subscribe: (onChange: () => void) => () => void
  /** Engage or disengage global recording; resolves once triggered writes settle. */
  setRecord: (on: boolean) => Promise<void>
  /** Engage or disengage global Light Box. */
  setLightbox: (on: boolean) => void
  /** Toggle one plate inside a scoped recording Session; resolves once triggered writes settle. */
  recordName: (name: string, on: boolean) => Promise<void>
  /** Toggle one plate inside a scoped Light Box. */
  lightboxName: (name: string, on: boolean) => void
  /** True when `name` is covered by global or scoped Light Box. */
  lightboxed: (name: string) => boolean
}

/** Per-plate summary of mounted `<Skeleton>` Sites for the HUD plate list. */
export interface MountedPlate {
  /** Mounted Site count (`0` for Stitch-only rows rendered inside a showing parent Skeleton). */
  instances: number
  /** Capture-root mode of the writing Site (ADR 0014). */
  captureRoot: 'auto' | 'manual'
  /** True when Capture was refused by Collect limits (ADR 0022). */
  tooLarge: boolean
  /** Parent plate names currently rendering this plate as a live Stitch (ADR 0006). */
  stitchedUnder?: readonly string[]
}

/** Dev-only store of mounted and stitched plate Sites keyed by plate name. */
export interface SitesStore {
  get: () => ReadonlyMap<string, MountedPlate>
  subscribe: (onChange: () => void) => () => void
}

/** Per-Plate outcome returned by the dev server after a Session save. */
export interface SaveReport {
  name: string
  status: 'new' | 'changed' | 'unchanged'
  /** Coverage bands present on disk before the save that the saved Plate omits. */
  lost: Span[]
  /** Coverage bands present in the saved Plate that were absent on disk before. */
  gained: Span[]
}

/** Live recording Session state for the HUD ticker and progress ring. */
export interface SessionSnapshot {
  /** Viewport widths captured in the current Session, keyed by plate name. */
  views: ReadonlyMap<string, readonly number[]>
  /** Write lifecycle of the last stop; on `failed`, buffered Views stay in memory for retry. */
  save: 'idle' | 'writing' | 'saved' | 'failed'
  /** Number of plates written by the last successful stop. */
  savedCount: number
  /** Per-Plate save outcomes from the last stop; cleared when the next Session starts. */
  report?: readonly SaveReport[]
  /** Error message from the last failed write. */
  saveError?: string
  /** In-flight extension Sweep progress. */
  sweep?: { width: number; index: number; total: number }
  /** Last Sweep failure message. */
  sweepError?: string
}

/** Dev-only recording Session store. */
export interface SessionStore {
  get: () => SessionSnapshot
  subscribe: (onChange: () => void) => () => void
}

/** Dev-only store of the latest capture Diagnostics per plate name. */
export interface DiagnosticsStore {
  get: (name: string) => readonly string[]
  subscribe: (onChange: () => void) => () => void
}

/**
 * Dev-only companion extension presence and capability flags from the `hello` handshake (ADR 0010,
 * ADR 0030).
 */
export interface ExtensionStore {
  get: () => { present: boolean; version?: string; caps: readonly string[] }
  subscribe: (onChange: () => void) => () => void
}

/** Stored breakpoints and captured spans for a Plate on disk. */
export interface PlateCoverage {
  breakpoints: number[]
  spans: Span[]
}

/** Dev-only Coverage store sourced from committed plate files to render HUD bands and plan Sweeps. */
export interface CoverageStore {
  get: () => ReadonlyMap<string, PlateCoverage>
  set: (name: string, coverage: PlateCoverage) => void
  delete: (name: string) => void
  subscribe: (onChange: () => void) => () => void
}

/**
 * Plate-level Crop bounds down and across from the Plate's top-left corner (ADR 0022). Numbers are
 * px, strings are CSS lengths resolved at capture, and `Infinity` disables cropping on that axis.
 * Defaults: `height: 2400`, `width: '150vw'`.
 */
export interface CropLimits {
  height?: number | string
  width?: number | string
}

/** Dev-only global hook installed by the client before app boot. Absent in production builds. */
export interface CaptureHook {
  captured: (
    name: string,
    el: Element,
    // Keep `walker` and `collect` loosely typed so `plate.ts` avoids importing `measure.ts`.
    opts?: CapturePolicy & {
      delay?: number
      walker?: unknown
      mode?: 'auto' | 'manual'
      collect?: { maxNodes?: number; maxBreadth?: number; maxDepth?: number }
      crop?: CropLimits
    },
  ) => (() => void) | undefined
  /** Global Light Box toggle facade over `mode`. */
  lightbox?: ToggleStore
  /** Global Capture toggle facade over `mode`. */
  capture?: ToggleStore
  /** Live Plate store read by `<Skeleton>`. */
  plates?: PlateStore
  /** Update the live Plate store from HMR events. */
  updatePlate?: (name: string, plate: Plate) => void
  /** Disk-backed Coverage store seeded by the dev bootstrap. */
  coverage?: CoverageStore
  /** Per-tab Fixture Replay toggle (ADR 0015). */
  replay?: ToggleStore
  /** Replay substitution policy (`prefer` or `missing-only`, ADR 0015). */
  replayMode?: 'prefer' | 'missing-only'
  /** Automatic Fixture Record policy (`manual`, `first-ready`, or `always`, ADR 0015). */
  recordMode?: 'manual' | 'first-ready' | 'always'
  /** Dev-only Fixture Record/Replay store (ADR 0015). */
  fixtures?: FixtureStore
  /** Exclusive recording/Light Box mode state machine (ADR 0027). */
  mode?: ModeStore
  /** Mounted and stitched plate Sites for the HUD list. */
  sites?: SitesStore
  /** Live recording Session and Sweep snapshot. */
  session?: SessionStore
  /** Latest per-plate capture Diagnostics. */
  diagnostics?: DiagnosticsStore
  /** Companion extension presence and capabilities. */
  extension?: ExtensionStore
  /** Toggle the boundary highlight overlay on a mounted plate's writing Site. */
  highlight?: (name: string, on: boolean) => void
  /**
   * Register a mounted `<Skeleton>` independently of readiness or Light Box so light-boxed plates
   * remain listed and highlightable; returns an unmount disposer.
   */
  mounted?: (name: string, el?: () => Element | null) => () => void
  /**
   * Report direct Stitch names currently rendered by a showing Skeleton so Stitch-only rows stay
   * visible in the HUD; returns a disposer.
   */
  stitched?: (parent: string, names: readonly string[]) => () => void
}

/** Plain JSON status snapshot returned by `__XRAY__.status()`. */
export interface XrayStatus {
  mode: XrayModeState['action']
  /** Scoped Plate names; omitted when idle or covering every Plate. */
  names?: string[]
  width: number
  /** Whether the browser extension can emulate widths for `sweep()`. */
  sweeps: boolean
  save: SessionSnapshot['save']
  saveError?: string
  sweepError?: string
  /** Per-Plate save results from the last stop. */
  report?: readonly SaveReport[]
  /** Unvisited widths in the active Session; empty when idle. */
  remaining: number[]
  /** Every Plate mounted on the page or captured in the Session. */
  plates: Record<
    string,
    {
      /** Coverage on disk; omitted for Plates without a capture. */
      coverage?: PlateCoverage
      /** Widths captured in the active Session. */
      widths: readonly number[]
      diagnostics: readonly string[]
    }
  >
}

/**
 * Dev eval surface for agents. Resolves once the page settles, returns plain JSON, and rejects on
 * blocked transitions.
 */
export interface XrayAgent {
  status: () => XrayStatus
  /**
   * Capture the named Plates (or every mounted Plate) at the current width, starting a Session if
   * idle. With the browser extension, runs a full Sweep and stops automatically.
   */
  capture: (
    names?: readonly string[],
  ) => Promise<{ width: number; captured: string[]; remaining: number[] }>
  /** Stop the active Session and return per-Plate save reports. */
  stop: () => Promise<readonly SaveReport[]>
  /** Run `capture()` across every width via the extension, then `stop()`. */
  sweep: (names?: readonly string[]) => Promise<readonly SaveReport[]>
  /** Toggle Light Box on the named Plates (or every Plate). */
  lightbox: (on: boolean, names?: readonly string[]) => void
}

declare global {
  // Optional agent methods let tests and embedders install only `internal`.
  // eslint-disable-next-line no-var
  var __XRAY__: (Partial<XrayAgent> & { internal: CaptureHook }) | undefined
}
