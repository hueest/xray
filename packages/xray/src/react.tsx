import { type ReactNode, type RefObject, Suspense, useRef } from 'react'
import type { Plate } from './plate.ts'
import {
  stitchHost,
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
  const skeleton = <PlateView plate={plate} css={css} fallback={fallback} rootRef={rootRef} />
  // Keep one Suspense fallback across both `loading` and lazy-chunk suspension to avoid remounts (ADR 0002).
  const view = suspense ? (
    <Suspense fallback={skeleton}>
      <SuspendWhileLoading loading={showSkeleton} />
      {resolveContent<T>(children, data)}
    </Suspense>
  ) : showSkeleton ? (
    skeleton
  ) : (
    resolveContent<T>(children, data)
  )
  const host = stitchHost(plate, props.root === 'manual')
  return host ? <div {...host}>{view}</div> : view
}

function PlateView({
  plate,
  css,
  fallback,
  rootRef,
}: {
  plate: Plate
  css?: string
  fallback?: ReactNode
  rootRef?: RefObject<HTMLDivElement | null>
}) {
  if (!plate.chunks) return <>{fallback ?? null}</>
  return renderStatic(plate, rootRef, css)
}

// Resolve Stitches statically via `refs` (ADR 0006); inline `css` applies to the outermost root only.
function renderStatic(
  plate: Plate,
  rootRef?: RefObject<HTMLDivElement | null>,
  css?: string,
): ReactNode {
  return renderPlate(
    plate,
    (name) => {
      const child = plate.refs?.[name]
      return child ? renderStatic(child) : null
    },
    rootRef,
    css,
  )
}
