import { type ReactNode, type Ref, Suspense, useEffect, useRef, useState } from 'react'
import type { Plate } from './plate.ts'
import {
  collectStitchNames,
  isStitchLive,
  markStitchesLive,
  type FixtureOutOfDate,
  renderPlate,
  resolveContent,
  type SkeletonProps,
  SuspendWhileLoading,
  useSkeletonTiming,
} from './react.core.tsx'

export type { FixtureOutOfDate, SkeletonProps }

/**
 * Render a committed Plate while content loads (via `loading`, `suspense`, or bare). Aliased to the
 * dev adapter during `vite serve` for browse-time capture; production ships no capture client, HUD,
 * or store, resolving Stitches from static `refs`.
 */
export function Skeleton<T = undefined, F = unknown>(props: SkeletonProps<T, F>) {
  // Capture-only props (`captureWalker`, Collect limits) are intentionally unused in production.
  const { plate, css, loading = false, suspense = false, fallback, children, data } = props
  const rootRef = useRef<HTMLDivElement | null>(null)
  const showSkeleton = useSkeletonTiming(loading, rootRef)
  // Read once on mount before the parent's unmark effect clears a live Stitch (ADR 0020).
  const [instant] = useState(() => isStitchLive(plate.name))
  // Keyed on `showSkeleton` so direct Stitches stay marked through the min-duration hold (ADR 0016).
  useEffect(() => {
    if (!showSkeleton) return undefined
    return markStitchesLive(collectStitchNames(plate.chunks))
  }, [showSkeleton, plate.chunks])
  const skeleton = (
    <PlateView plate={plate} css={css} fallback={fallback} rootRef={rootRef} instant={instant} />
  )
  // Keep one Suspense fallback across both `loading` and lazy-chunk suspension to avoid remounts (ADR 0002).
  if (suspense)
    return (
      <Suspense fallback={skeleton}>
        <SuspendWhileLoading loading={showSkeleton} />
        {resolveContent<T>(children, data)}
      </Suspense>
    )
  if (showSkeleton) return skeleton
  return <>{resolveContent<T>(children, data)}</>
}

function PlateView({
  plate,
  css,
  fallback,
  rootRef,
  instant,
}: {
  plate: Plate
  css?: string
  fallback?: ReactNode
  rootRef?: Ref<HTMLDivElement>
  instant?: boolean
}) {
  if (!plate.chunks) return <>{fallback ?? null}</>
  return renderStatic(plate, false, rootRef, instant, css)
}

// Resolve Stitches statically via `refs` (ADR 0006); `instant` and inline `css` apply to the outermost root only.
function renderStatic(
  plate: Plate,
  nested: boolean,
  rootRef?: Ref<HTMLDivElement>,
  instant?: boolean,
  css?: string,
): ReactNode {
  return renderPlate(
    plate,
    (name) => {
      const child = plate.refs?.[name]
      return child ? renderStatic(child, true) : null
    },
    nested,
    rootRef,
    instant,
    css,
  )
}
