import {
  type ReactNode,
  type RefObject,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react'
import { BOUNDARY_ATTR, type Plate } from './plate.ts'
import {
  collectStitchNames,
  type FixtureOutOfDate,
  isRenderProp,
  stitchHost,
  renderPlate,
  resolveContent,
  type SkeletonProps,
  type SkeletonRenderProp,
  SuspendWhileLoading,
  useSkeletonTiming,
} from './react.core.tsx'
import type { XrayCaptureWalker } from './measure.ts'

export type { FixtureOutOfDate, SkeletonProps }

// No-op store fallbacks so the dev adapter degrades to production when no dev client is installed.
const noSubscribe = () => () => {}
const alwaysFalse = () => false

// Check per-plate and global Light Box via `mode`, falling back to bare `lightbox` for partial hooks.
function useLightBox(name: string): boolean {
  const mode = globalThis.__XRAY__?.internal.mode
  const lightbox = globalThis.__XRAY__?.internal.lightbox
  const subscribe = useCallback(
    (onChange: () => void) =>
      mode?.subscribe(onChange) ?? lightbox?.subscribe(onChange) ?? noSubscribe(),
    [mode, lightbox],
  )
  return useSyncExternalStore(
    subscribe,
    () => (mode ? mode.lightboxed(name) : (lightbox?.get() ?? false)),
    alwaysFalse,
  )
}

function useReplayOn(): boolean {
  const replay = globalThis.__XRAY__?.internal.replay
  return useSyncExternalStore(
    replay?.subscribe ?? noSubscribe,
    replay?.get ?? alwaysFalse,
    alwaysFalse,
  )
}

// Record and Replay seam for render-prop Sites (ADR 0015). Registers live `data` (never replayed
// values) in an effect and substitutes the Fixture synchronously before `resolveContent`. Plain
// children have no `data` seam and bypass participation.
function useFixtureData<T>(name: string, data: T | undefined, renderProp: boolean): T | undefined {
  const replayOn = useReplayOn()
  const fixturesStore = globalThis.__XRAY__?.internal.fixtures
  const subscribe = useCallback(
    (onChange: () => void) => fixturesStore?.subscribe(onChange) ?? noSubscribe(),
    [fixturesStore],
  )
  const recordedFixture = useSyncExternalStore(
    subscribe,
    () => fixturesStore?.read(name),
    () => undefined,
  )

  // Register live `data` and run auto-record after commit so recording never re-triggers render;
  // cleanup drops unmounted Sites from `liveData`.
  useEffect(() => {
    if (!renderProp) return undefined
    const fx = globalThis.__XRAY__?.internal.fixtures
    if (!fx) return undefined
    const dispose = fx.register(name, data)
    const mode = globalThis.__XRAY__?.internal.recordMode ?? 'manual'
    if (mode === 'always' || (mode === 'first-ready' && !fx.has(name))) {
      void fx.record(name).catch((error: unknown) => {
        console.error(`[xray] fixture record failed for "${name}":`, error)
      })
    }
    return dispose
  }, [name, data, renderProp])

  if (!renderProp) return data
  if (!replayOn || !recordedFixture) return data
  const mode = globalThis.__XRAY__?.internal.replayMode ?? 'prefer'
  if (mode === 'missing-only' && data != null) return data
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the Fixture stores the same shape the consumer recorded for T (ADR 0015).
  return recordedFixture.data as T
}

// Prefer the live store's hot-swapped Plate over the static import.
function useLivePlate(plate: Plate): Plate {
  const store = globalThis.__XRAY__?.internal.plates
  const subscribe = useCallback(
    (onChange: () => void) => store?.subscribe(plate.name, onChange) ?? noSubscribe(),
    [store, plate.name],
  )
  const getSnapshot = () => store?.get(plate.name) ?? plate
  return useSyncExternalStore(subscribe, getSnapshot, () => plate)
}

/**
 * Dev `<Skeleton>`: adds Light Box, live-store Hot-swap, and browse-time Capture on top of the
 * production adapter. Aliased in place of `@hueest/xray/react` during `vite serve`.
 */
export function Skeleton<T = undefined, F = unknown>(props: SkeletonProps<T, F>) {
  const {
    plate,
    css,
    loading = false,
    suspense = false,
    fallback,
    delay,
    children,
    data,
    captureWalker,
    maxNodes,
    maxBreadth,
    maxDepth,
    cropHeight,
    cropWidth,
  } = props
  const manual = props.root === 'manual'
  const hostRef = useRef<HTMLDivElement>(null)
  const host = stitchHost(plate, manual)
  const lightBoxOn = useLightBox(plate.name)
  const livePlate = useLivePlate(plate)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const showSkeleton = useSkeletonTiming(loading, rootRef)
  // Track mounted presence independently of Content so light-boxed plates stay listed in the HUD
  // and fall back to highlighting the skeleton root.
  useEffect(
    () => globalThis.__XRAY__?.internal.mounted?.(plate.name, () => rootRef.current),
    [plate.name],
  )
  // Track Fixture participation across the Skeleton's lifetime so Light Box does not drop the Site.
  const renderProp = isRenderProp<T>(children)
  useEffect(() => {
    if (!renderProp) return undefined
    return globalThis.__XRAY__?.internal.fixtures?.registerSite?.(plate.name)
  }, [renderProp, plate.name])
  const skeleton = <PlateView plate={livePlate} css={css} fallback={fallback} rootRef={rootRef} />
  if (lightBoxOn) return skeleton
  const content = (
    <Content<T>
      plate={plate}
      delay={delay}
      manual={manual}
      hostRef={host ? hostRef : undefined}
      data={data}
      captureWalker={captureWalker}
      maxNodes={maxNodes}
      maxBreadth={maxBreadth}
      maxDepth={maxDepth}
      cropHeight={cropHeight}
      cropWidth={cropWidth}
    >
      {children}
    </Content>
  )
  // Keep one Suspense fallback across both `loading` and lazy-chunk suspension to avoid remounts (ADR 0002).
  const view = suspense ? (
    <Suspense fallback={skeleton}>
      <SuspendWhileLoading loading={showSkeleton} />
      {content}
    </Suspense>
  ) : showSkeleton ? (
    skeleton
  ) : (
    content
  )
  if (!host) return view
  const boundary = { [BOUNDARY_ATTR]: plate.name }
  return (
    <div {...host} {...boundary} ref={hostRef}>
      {view}
    </div>
  )
}

interface ContentProps<T> {
  plate: Plate
  hostRef?: RefObject<HTMLDivElement | null>
  delay?: number
  manual: boolean
  data?: T
  captureWalker?: XrayCaptureWalker
  maxNodes?: number
  maxBreadth?: number
  maxDepth?: number
  cropHeight?: number | string
  cropWidth?: number | string
  children?: ReactNode | SkeletonRenderProp<T>
}

function Content<T>(props: ContentProps<T>) {
  const { children, data } = props
  // Without a dev client, skip boundary wrappers and render like production.
  if (globalThis.__XRAY__ === undefined) {
    return <>{resolveContent<T>(children, data)}</>
  }
  if (props.manual) return <ManualBoundary {...props} />
  return <CaptureBoundary {...props} />
}

// Assemble flat Collect limit props inside the capture effect to keep render deps stable (ADR 0022).
function collectLimits(
  maxNodes?: number,
  maxBreadth?: number,
  maxDepth?: number,
): { maxNodes?: number; maxBreadth?: number; maxDepth?: number } | undefined {
  if (maxNodes === undefined && maxBreadth === undefined && maxDepth === undefined) return undefined
  return { maxNodes, maxBreadth, maxDepth }
}

// `root="auto"` marks the Stitch boundary with a `display:contents` wrapper (ADR 0006).
function CaptureBoundary<T>({
  plate,
  hostRef,
  delay,
  children,
  data,
  captureWalker,
  maxNodes,
  maxBreadth,
  maxDepth,
  cropHeight,
  cropWidth,
}: ContentProps<T>) {
  const ref = useRef<HTMLDivElement>(null)
  // Suspense cleans up layout effects when it hides content, even if the host stays mounted.
  useLayoutEffect(() => {
    const capture = (el: Element) =>
      globalThis.__XRAY__?.internal.captured(plate.name, el, {
        delay,
        walker: captureWalker,
        mode: 'auto',
        collect: collectLimits(maxNodes, maxBreadth, maxDepth),
        crop: { height: cropHeight, width: cropWidth },
      })
    if (!hostRef) return ref.current ? capture(ref.current) : undefined
    // The parent host's ref attaches after its children's layout effects.
    let active = true
    let dispose: (() => void) | undefined
    queueMicrotask(() => {
      if (active && hostRef.current) dispose = capture(hostRef.current)
    })
    return () => {
      active = false
      dispose?.()
    }
  }, [
    plate.name,
    hostRef,
    delay,
    captureWalker,
    maxNodes,
    maxBreadth,
    maxDepth,
    cropHeight,
    cropWidth,
  ])
  const effective = useFixtureData<T>(plate.name, data, isRenderProp<T>(children))
  const content = resolveContent<T>(children, effective)
  if (hostRef) return content
  const attrs = { [BOUNDARY_ATTR]: plate.name, style: { display: 'contents' } as const }
  return (
    <div {...attrs} ref={ref}>
      {content}
    </div>
  )
}

// `root="manual"` lets the consumer's own element carry `data-xr-boundary` via callback ref (ADR 0014).
function ManualBoundary<T>({
  plate,
  delay,
  children,
  data,
  captureWalker,
  maxNodes,
  maxBreadth,
  maxDepth,
  cropHeight,
  cropWidth,
}: ContentProps<T>) {
  const disposeRef = useRef<(() => void) | undefined>(undefined)
  const attachedRef = useRef(false)
  const ref = useCallback<(el: Element | null) => void>(
    (el) => {
      disposeRef.current?.()
      disposeRef.current = undefined
      if (!el) return
      el.setAttribute(BOUNDARY_ATTR, plate.name)
      attachedRef.current = true
      disposeRef.current = globalThis.__XRAY__?.internal.captured(plate.name, el, {
        delay,
        walker: captureWalker,
        // Capture the host element itself so its own box and layout styles survive (ADR 0014).
        mode: 'manual',
        collect: collectLimits(maxNodes, maxBreadth, maxDepth),
        crop: { height: cropHeight, width: cropWidth },
      })
    },
    [plate.name, delay, captureWalker, maxNodes, maxBreadth, maxDepth, cropHeight, cropWidth],
  )
  useEffect(() => () => disposeRef.current?.(), [])
  useEffect(() => {
    if (!attachedRef.current) {
      console.error(
        `[xray] <Skeleton root="manual" plate="${plate.name}"> never received its \`ref\`: ` +
          'spread it onto your root element, or capture leaks into the parent plate (ADR 0006).',
      )
    }
  }, [plate.name])
  const effective = useFixtureData<T>(plate.name, data, isRenderProp<T>(children))
  // Untyped JS callers may pass bare children; fall back cleanly rather than throwing.
  return <>{resolveContent<T>(children, effective, ref)}</>
}

// Seed the live store from static `refs` so Stitches survive parent hot-swaps without overwriting captures.
function PlateView({
  plate,
  css,
  fallback,
  nested = false,
  rootRef,
}: {
  plate: Plate
  css?: string
  fallback?: ReactNode
  nested?: boolean
  rootRef?: RefObject<HTMLDivElement | null>
}) {
  // Report visible direct Stitches to the HUD across loading, Suspense, and Light Box.
  useEffect(() => {
    if (nested) return undefined
    return globalThis.__XRAY__?.internal.stitched?.(plate.name, collectStitchNames(plate.chunks))
  }, [nested, plate.chunks, plate.name])
  useEffect(() => {
    const store = globalThis.__XRAY__?.internal.plates
    if (!store || !plate.refs) return
    for (const [name, child] of Object.entries(plate.refs)) store.seed(name, child)
  }, [plate.refs])
  if (!plate.chunks) return <>{fallback ?? null}</>
  return renderPlate(plate, (name) => <RefNode name={name} staticRefs={plate.refs} />, rootRef, css)
}

// Subscribe Stitches to the live store so child captures Hot-swap inside mounted parents.
function RefNode({ name, staticRefs }: { name: string; staticRefs?: Record<string, Plate> }) {
  const store = globalThis.__XRAY__?.internal.plates
  const subscribe = useCallback(
    (onChange: () => void) => store?.subscribe(name, onChange) ?? noSubscribe(),
    [store, name],
  )
  const fallback = staticRefs?.[name]
  const child = useSyncExternalStore(
    subscribe,
    () => store?.get(name) ?? fallback,
    () => fallback,
  )
  if (!child) return null
  return <PlateView plate={child} nested />
}
