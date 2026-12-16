import {
  Fragment,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { cancelResize, resizeOnSwap } from './resize.ts'
import { escapeStyleText } from './css-escape.ts'
// Avoid importing `BASE_CSS` here so it stays out of consumer bundles (ADR 0026).
import {
  BOUNDARY_ATTR,
  type Chunk,
  ACTIVE,
  type Plate,
  ROOT_ATTR,
  ROOT_CLASS,
  classBase,
  pendingSelector,
} from './plate.ts'
import type { CaptureViewOptions } from './measure.ts'

/** Collect direct Stitch names referenced by a Plate's lowered `chunks` (ADR 0020). */
export function collectStitchNames(chunks: Chunk[] | null): string[] {
  if (!chunks) return []
  const names: string[] = []
  const walk = (cs: Chunk[]): void => {
    for (const chunk of cs) {
      if (typeof chunk === 'string') continue
      if ('t' in chunk) continue
      if ('r' in chunk) names.push(chunk.r)
      else if ('k' in chunk) walk(chunk.k)
    }
  }
  walk(chunks)
  return names
}

// Boundary wrapper props so Reveal progress survives Suspense and streamed swaps (ADR 0020).
function stitchHost(plate: Plate) {
  if (!plate.refs) return { style: DISPLAY_CONTENTS }
  const names = new Set<string>()
  function visit(current: Plate) {
    for (const [name, child] of Object.entries(current.refs ?? {})) {
      if (names.has(name)) continue
      names.add(name)
      visit(child)
    }
  }
  visit(plate)
  if (!names.size) return { style: DISPLAY_CONTENTS }
  // Removing an inactive property from transition-property resets it without a reverse fade.
  const channels = [...names]
    .map((name) => `var(--${classBase(name)}reveal-on, --xr-off)`)
    .join(',')
  return {
    'data-xr-host': [...names].join(' '),
    style: {
      display: 'contents',
      transitionProperty: `var(--xr-own, --xr-off),${channels}`,
      transitionDuration: 'var(--xr-skeleton-transition-duration, 150ms)',
      transitionTimingFunction: 'linear',
      transitionDelay: 'var(--xr-skeleton-delay, 250ms)',
    },
  }
}

/** Render the persistent automatic boundary wrapper around `view` (ADR 0040). */
export function boundary(plate: Plate, ref: RefObject<HTMLDivElement | null>, view: ReactNode) {
  return (
    <div {...stitchHost(plate)} data-xr-boundary={plate.name} className={plate.rootCls} ref={ref}>
      {view}
    </div>
  )
}

/**
 * Callback ref over `Element` for `root="manual"` capture roots (ADR 0014). Typed contravariantly
 * so consumers can attach it to any host element without casting.
 */
export type SkeletonRef = (el: Element | null) => void

/** Render-prop children form receiving `data` verbatim and an optional manual-root `ref` (ADR 0014). */
export type SkeletonRenderProp<T> = (ctx: { data: T; ref?: SkeletonRef }) => ReactNode

/**
 * Branded compile error intersected onto `plate` when a recorded Fixture's type `F` no longer
 * satisfies `data`'s type `T` (ADR 0031).
 */
export interface FixtureOutOfDate<F, T> {
  'xray-fixture-out-of-date': 'the recorded Fixture no longer satisfies this data type: re-record it'
  recorded: F
  expected: T
}

// Strip deep `readonly` from `as const` tuples while preserving built-ins, and map recorded `null`
// to `never` so GraphQL nullables satisfy both `?: T` and `: T | null` (ADR 0031).
type Recorded<T> = T extends null
  ? never
  : T extends Date | RegExp | ReadonlyMap<unknown, unknown> | ReadonlySet<unknown>
    ? T
    : T extends object
      ? { -readonly [K in keyof T]: Recorded<T[K]> }
      : T

// Skip drift checking when no Fixture (`unknown`/`any`) or no `data` (`undefined`) is present.
type FixtureCheck<F, T> = [unknown] extends [F]
  ? unknown
  : [T] extends [undefined]
    ? unknown
    : [Recorded<F>] extends [T]
      ? unknown
      : FixtureOutOfDate<F, T>

interface SkeletonBase<T, F> {
  /** Plate imported from `virtual:xray/plates/<name>`. Checked against `data` when a Fixture exists. */
  plate: Plate<F> & FixtureCheck<F, T>
  /**
   * Inline CSS for runtime-captured Plates (e.g. `composeCss(css)`). Omit for plugin-imported
   * Plates.
   */
  css?: string
  /** Render the Skeleton while true; render and capture children when false. */
  loading?: boolean
  /** Act as a Suspense boundary with the Plate as its fallback. */
  suspense?: boolean
  /** Fallback shown while loading before the Plate has a capture. */
  fallback?: ReactNode
  /** Dev-only Capture overrides. Each unset key inherits the Vite default. */
  capture?: Omit<CaptureViewOptions, 'captureRootIsBoundary'> & { delay?: number }
}

/**
 * Props for `<Skeleton>`, generic over render-prop `data` (`T`) and recorded Fixture type (`F`).
 * `root="manual"` drops the boundary wrapper and requires render-prop children (ADR 0014, ADR
 * 0031).
 */
export type SkeletonProps<T = undefined, F = unknown> = SkeletonBase<T, F> &
  (
    | {
        /** Auto capture root (default): inserts a `display:contents` boundary wrapper. */
        root?: 'auto'
        /** Render-prop payload passed through verbatim as `T`. */
        data?: T
        /** Ready content, either plain `ReactNode` or a render prop. */
        children?: ReactNode | SkeletonRenderProp<T>
      }
    | {
        /** Manual capture root: the consumer element carries the boundary marker (ADR 0014). */
        root: 'manual'
        /** Render-prop payload passed through verbatim as `T`. */
        data?: T
        /** Render prop receiving `ref` to attach to the root element. */
        children: SkeletonRenderProp<T>
      }
  )

/** Narrow `<Skeleton>` children to the render-prop form. */
export function isRenderProp<T>(
  children: ReactNode | SkeletonRenderProp<T>,
): children is SkeletonRenderProp<T> {
  return typeof children === 'function'
}

/** Invoke render-prop children with verbatim `data` and optional `ref`, or return plain children. */
export function resolveContent<T>(
  children: ReactNode | SkeletonRenderProp<T>,
  data: T | undefined,
  ref?: SkeletonRef,
): ReactNode {
  if (!isRenderProp<T>(children)) return children
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- data is the consumer's T pass-through (ADR 0014).
  return children({ data: data as T, ref })
}

// Mirror `BASE_CSS` fallback values for `--xr-skeleton-*` tokens (ADR 0016).
const DEFAULT_SKELETON_DELAY_MS = 250
const DEFAULT_SKELETON_MIN_DURATION_MS = 300

function timing(style: CSSStyleDeclaration, token: string, fallback: number): number {
  const text = style.getPropertyValue(`--xr-skeleton-${token}`).trim()
  const match = /^(-?[\d.]+)(ms|s)?$/.exec(text)
  if (!match?.[1]) return fallback
  const n = Number.parseFloat(match[1])
  if (!Number.isFinite(n)) return fallback
  return match[2] === 's' ? n * 1000 : n
}

const starts = Symbol('Stitch Reveal starts')
type StitchHost = Element & { [starts]?: Map<string, number> }

function revealHost(el: Element, name: string) {
  const host = `[data-xr-host~="${CSS.escape(name)}"]`
  return el.closest<StitchHost>(`${host}:not(${host} *)`)
}

const useClientLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect

/**
 * Track this Plate's Reveal start and space compensation on its boundary (ADR 0020, ADR 0041). Runs
 * inside the fallback because Suspense can mount it without rerendering the boundary (ADR 0040).
 */
export function usePlate(plate: Plate, rootRef?: RefObject<HTMLDivElement | null>, manual = false) {
  const local = useRef<HTMLDivElement>(null)
  const ref = rootRef ?? local
  const name = plate.name
  const captured = plate.chunks !== null
  useClientLayoutEffect(() => {
    if (!rootRef || manual || !captured) return undefined
    if (rootRef.current) cancelResize(rootRef.current)
    return () => {
      const el = rootRef.current
      if (!el?.isConnected) return
      const duration = timing(getComputedStyle(el), 'resize-duration', 200)
      if (duration > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        resizeOnSwap(el, duration)
    }
  }, [captured, manual, rootRef])
  useEffect(() => {
    const el = ref.current
    if (!captured || !el) return undefined
    const host = revealHost(el, name)
    if (!host || !el.matches(ACTIVE)) return undefined
    const clocks = (host[starts] ??= new Map())
    if (!clocks.has(name)) clocks.set(name, Date.now())
    return () => {
      // Passive cleanup sees the replacement committed in the same swap.
      if (!host.querySelector(pendingSelector(CSS.escape(name)))) clocks.delete(name)
    }
  }, [captured, name, ref])
  return ref
}

/**
 * Enforce the `--xr-skeleton-min-duration` visibility floor once the CSS Reveal delay has elapsed
 * (ADR 0016). Skips holding when `loading` resolves inside the grace delay or no skeleton root
 * mounted.
 */
export function useSkeletonTiming(loading: boolean, ref: RefObject<Element | null>): boolean {
  const [holding, setHolding] = useState(loading)
  const startRef = useRef<number | null>(null)
  useEffect(() => {
    if (loading) {
      // Pre-arm `holding` while loading so the true->false render never flashes content before the hold check.
      if (startRef.current === null) startRef.current = Date.now()
      setHolding(true)
      return undefined
    }

    const localStart = startRef.current
    startRef.current = null
    const el = ref.current
    let remaining = 0
    // Skip holding if no skeleton root was shown (e.g. empty Plate fallback or initial ready mount).
    if (el && localStart !== null && (!el.hasAttribute(BOUNDARY_ATTR) || el.matches(ACTIVE))) {
      const name = el.getAttribute(BOUNDARY_ATTR) ?? ''
      const host = name ? revealHost(el, name) : null
      const start = host?.[starts]?.get(name) ?? localStart
      const style = getComputedStyle(host ?? el)
      const visible = Date.now() - start - timing(style, 'delay', DEFAULT_SKELETON_DELAY_MS)
      // Resolved inside the grace delay while still invisible; swap without holding (ADR 0016).
      if (visible >= 0)
        remaining = timing(style, 'min-duration', DEFAULT_SKELETON_MIN_DURATION_MS) - visible
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    if (remaining > 0) timer = setTimeout(() => setHolding(false), remaining)
    else setHolding(false)
    return () => {
      clearTimeout(timer)
      if (el) cancelResize(el)
    }
  }, [loading, ref])

  // `loading` shows synchronously on false->true; `holding` covers the post-ready floor.
  return loading || holding
}

// Keep HTML chunk islands layout-neutral beside React Stitch siblings.
const DISPLAY_CONTENTS = { display: 'contents' } as const

/**
 * Render a lowered Plate's skeleton, delegating Stitch mounts to `resolveStitch`. Inline `css`
 * applies to the outermost root only.
 */
export function renderPlate(
  plate: Plate,
  resolveStitch: (name: string) => ReactNode,
  rootRef?: RefObject<HTMLDivElement | null>,
  css?: string,
  mode: 'auto' | 'manual' | 'stitch' = 'manual',
): ReactNode {
  if (!plate.chunks) return null
  const chunks = plate.chunks
  const content = (
    <>
      {css === undefined ? null : <style>{escapeStyleText(css)}</style>}
      {renderChunks(chunks, resolveStitch, mode === 'auto')}
    </>
  )
  if (mode === 'auto') return content
  const className = plate.rootCls ? `${ROOT_CLASS} ${plate.rootCls}` : ROOT_CLASS
  const rootAttrs = {
    [ROOT_ATTR]: plate.name,
    [BOUNDARY_ATTR]: plate.name,
    'data-xr-stitch': mode === 'stitch' ? '' : undefined,
    className,
    'aria-hidden': true,
    ref: rootRef,
  }
  return <div {...rootAttrs}>{content}</div>
}

function renderChunks(
  chunks: Chunk[],
  resolveStitch: (name: string) => ReactNode,
  direct = false,
): ReactNode[] {
  return chunks.map((chunk, i) => {
    if (typeof chunk === 'string' || 't' in chunk) {
      const html = typeof chunk === 'string' ? chunk : chunk.t.repeat(chunk.n)
      return (
        <div
          key={i}
          aria-hidden={direct || undefined}
          data-xr-piece={direct ? '' : undefined}
          style={DISPLAY_CONTENTS}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )
    }
    if ('r' in chunk) return <Fragment key={i}>{resolveStitch(chunk.r)}</Fragment>
    if ('h' in chunk) {
      const props = {
        className: chunk.c,
        'aria-hidden': direct || undefined,
        dangerouslySetInnerHTML: { __html: chunk.h },
      }
      return chunk.n === undefined ? (
        <div key={i} {...props} />
      ) : (
        Array.from({ length: chunk.n }, (_, j) => <div key={j} {...props} />)
      )
    }
    return (
      <div key={i} className={chunk.c} aria-hidden={direct || undefined}>
        {renderChunks(chunk.k, resolveStitch)}
      </div>
    )
  })
}

// Never settles; React retries the boundary when the parent re-renders with `loading=false`.
const SUSPEND_UNTIL_READY: Promise<never> = new Promise(() => {})

/**
 * Suspend while `loading` is true so `suspense`-mode `<Skeleton>` keeps one fallback across both
 * data loading and lazy-chunk suspension without committing content early (ADR 0002).
 */
export function SuspendWhileLoading({ loading }: { loading: boolean }): null {
  if (loading) throw SUSPEND_UNTIL_READY
  return null
}
