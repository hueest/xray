import { Fragment, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { escapeStyleText } from './css-escape.ts'
// Avoid importing `BASE_CSS` here so it stays out of consumer bundles (ADR 0026).
import { type Chunk, type Plate, ROOT_ATTR, ROOT_CLASS, classBase } from './plate.ts'
import type { XrayCaptureWalker } from './measure.ts'

/** Collect direct Stitch names referenced by a Plate's lowered `chunks` (ADR 0020). */
export function collectStitchNames(chunks: Chunk[] | null): string[] {
  if (!chunks) return []
  const names: string[] = []
  const walk = (cs: Chunk[]): void => {
    for (const chunk of cs) {
      if (typeof chunk === 'string') continue
      if ('t' in chunk) continue
      if ('r' in chunk) names.push(chunk.r)
      else walk(chunk.k)
    }
  }
  walk(chunks)
  return names
}

/**
 * Return host wrapper props for an automatic `<Skeleton>` with Stitches so Reveal progress survives
 * Suspense and streamed swaps (ADR 0020), or `undefined` for manual roots and leaf Plates.
 */
export function stitchHost(plate: Plate, manual: boolean) {
  if (manual || !plate.refs) return undefined
  const names = new Set<string>()
  function visit(current: Plate) {
    for (const [name, child] of Object.entries(current.refs ?? {})) {
      if (names.has(name)) continue
      names.add(name)
      visit(child)
    }
  }
  visit(plate)
  if (!names.size) return undefined
  // Removing an inactive property from transition-property resets it without a reverse fade.
  const transitionProperty = [...names]
    .map((name) => `var(--${classBase(name)}reveal-on, --xr-off)`)
    .join(',')
  return {
    'data-xr-host': [...names].join(' '),
    style: {
      display: 'contents',
      transitionProperty,
      transitionDuration: 'var(--xr-skeleton-transition-duration, 150ms)',
      transitionTimingFunction: 'linear',
      transitionDelay: 'var(--xr-skeleton-delay, 250ms)',
    },
  }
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
  /** Per-Site Settle delay override in milliseconds (dev only). */
  delay?: number
  /** Per-Site programmable capture Walker (ADR 0018, dev only). */
  captureWalker?: XrayCaptureWalker
  /** Per-Site Collect node limit override (ADR 0022, dev only). */
  maxNodes?: number
  /** Per-Site Collect breadth limit override (ADR 0022, dev only). */
  maxBreadth?: number
  /** Per-Site Collect depth limit override (ADR 0022, dev only). */
  maxDepth?: number
  /** Per-Site vertical Crop limit override in px, CSS length, or `Infinity` (ADR 0022, dev only). */
  cropHeight?: number | string
  /** Per-Site horizontal Crop limit override in px, CSS length, or `Infinity` (ADR 0022, dev only). */
  cropWidth?: number | string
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

function parseMs(value: string, fallback: number): number {
  const text = value.trim()
  if (text === '') return fallback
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

function plateRef(name: string, ref?: RefObject<HTMLDivElement | null>) {
  let host: StitchHost | null
  return (el: HTMLDivElement | null) => {
    if (ref) ref.current = el
    if (el) {
      host = revealHost(el, name)
      if (!host) return
      const clocks = (host[starts] ??= new Map())
      if (!clocks.has(name)) clocks.set(name, Date.now())
    } else if (host) {
      // React detaches the Stitch before attaching its replacement in the same commit.
      const owner = host
      queueMicrotask(() => {
        if (!owner.querySelector(`[${ROOT_ATTR}="${CSS.escape(name)}"]`))
          owner[starts]?.delete(name)
      })
    }
  }
}

/**
 * Enforce the `--xr-skeleton-min-duration` visibility floor once the CSS Reveal delay has elapsed
 * (ADR 0016). Skips holding when `loading` resolves inside the grace delay or no skeleton root
 * mounted.
 */
export function useSkeletonTiming(loading: boolean, ref: RefObject<Element | null>): boolean {
  const [holding, setHolding] = useState(loading)
  const startRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const clear = () => {
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current)
        timerRef.current = undefined
      }
    }

    if (loading) {
      // Pre-arm `holding` while loading so the true->false render never flashes content before the hold check.
      clear()
      if (startRef.current === null) startRef.current = Date.now()
      setHolding(true)
      return clear
    }

    const localStart = startRef.current
    startRef.current = null
    const el = ref.current
    // Skip holding if no skeleton root was shown (e.g. empty Plate fallback or initial ready mount).
    if (el === null || localStart === null) {
      clear()
      setHolding(false)
      return clear
    }
    const name = el.getAttribute(ROOT_ATTR) ?? ''
    const host = name ? revealHost(el, name) : null
    const start = host?.[starts]?.get(name) ?? localStart
    const style = getComputedStyle(host ?? el)
    const delay = parseMs(style.getPropertyValue('--xr-skeleton-delay'), DEFAULT_SKELETON_DELAY_MS)
    const minDuration = parseMs(
      style.getPropertyValue('--xr-skeleton-min-duration'),
      DEFAULT_SKELETON_MIN_DURATION_MS,
    )

    if (minDuration <= 0) {
      clear()
      setHolding(false)
      return clear
    }

    // Resolved inside the grace delay while still invisible; swap without holding (ADR 0016).
    if (Date.now() < start + delay) {
      clear()
      setHolding(false)
      return clear
    }

    const remaining = start + delay + minDuration - Date.now()
    if (remaining <= 0) {
      clear()
      setHolding(false)
      return clear
    }
    clear()
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined
      setHolding(false)
    }, remaining)
    return clear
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
): ReactNode {
  if (!plate.chunks) return null
  const className = plate.rootCls ? `${ROOT_CLASS} ${plate.rootCls}` : ROOT_CLASS
  const rootAttrs = {
    [ROOT_ATTR]: plate.name,
    className,
    'aria-hidden': true,
    ref: plateRef(plate.name, rootRef),
  }
  const chunks = plate.chunks
  // Fast path: stitch-free Plates inject a single HTML blob directly on the root.
  if (chunks.length === 1 && typeof chunks[0] === 'string') {
    if (css === undefined)
      return <div {...rootAttrs} dangerouslySetInnerHTML={{ __html: chunks[0] }} />
    // Neutralize raw-text `<style>` terminators before interpolating untrusted `css`.
    const html = `<style>${escapeStyleText(css)}</style>${chunks[0]}`
    return <div {...rootAttrs} dangerouslySetInnerHTML={{ __html: html }} />
  }
  return (
    <div {...rootAttrs}>
      {css === undefined ? null : <style>{css}</style>}
      {renderChunks(chunks, resolveStitch)}
    </div>
  )
}

function renderChunks(chunks: Chunk[], resolveStitch: (name: string) => ReactNode): ReactNode[] {
  return chunks.map((chunk, i) => {
    if (typeof chunk === 'string') {
      return <div key={i} style={DISPLAY_CONTENTS} dangerouslySetInnerHTML={{ __html: chunk }} />
    }
    if ('t' in chunk) {
      return (
        <div
          key={i}
          style={DISPLAY_CONTENTS}
          dangerouslySetInnerHTML={{ __html: chunk.t.repeat(chunk.n) }}
        />
      )
    }
    if ('r' in chunk) return <Fragment key={i}>{resolveStitch(chunk.r)}</Fragment>
    return (
      <div key={i} className={chunk.c}>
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
