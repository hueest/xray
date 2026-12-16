import { type ReactNode, type RefObject, Suspense, useRef } from 'react'
import type { Plate } from './plate.ts'
import {
  boundary,
  type FixtureOutOfDate,
  renderPlate,
  resolveContent,
  type SkeletonProps,
  SuspendWhileLoading,
  usePlateClock,
  useSkeletonTiming,
} from './react.core.tsx'

export type { FixtureOutOfDate, SkeletonProps }

/**
 * Render a committed Plate while content loads (via `loading`, `suspense`, or bare). Aliased to the
 * dev adapter during `vite serve` for browse-time capture; production ships no capture client, HUD,
 * or store, resolving Stitches from static `refs`.
 */
export function Skeleton<T = undefined, F = unknown>(props: SkeletonProps<T, F>) {
  const { plate, css, loading = false, suspense = false, fallback, children, data } = props
  const rootRef = useRef<HTMLDivElement | null>(null)
  const showSkeleton = useSkeletonTiming(loading, rootRef)
  const manual = props.root === 'manual'
  const skeleton = (
    <PlateView plate={plate} css={css} fallback={fallback} rootRef={rootRef} manual={manual} />
  )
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
  return manual ? view : boundary(plate, rootRef, view)
}

function PlateView({
  plate,
  css,
  fallback,
  rootRef,
  manual,
}: {
  plate: Plate
  css?: string
  fallback?: ReactNode
  rootRef?: RefObject<HTMLDivElement | null>
  manual?: boolean
}) {
  const ref = usePlateClock(plate, rootRef)
  if (!plate.chunks) return <>{fallback ?? null}</>
  return renderPlate(
    plate,
    (name) => {
      const child = plate.refs?.[name]
      return child ? <PlateView plate={child} /> : null
    },
    ref,
    css,
    !rootRef ? 'stitch' : manual ? 'manual' : 'auto',
  )
}
