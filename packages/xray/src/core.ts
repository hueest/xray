export { CaptureTooLargeError, defineXrayCaptureWalker } from './measure.ts'
export type {
  CaptureOptions,
  CaptureWalkerContext,
  WalkerDecision,
  XrayCaptureWalker,
  CollectLimits,
  CaptureSize,
  CollectAxis,
} from './measure.ts'
export { serializePlate, collectRefs } from './chunk.ts'
export { BASE_CSS, composeCss, emptyPlate } from './plate.ts'
export type { Plate, GatedPlate, ViewCapture, PlateNode, LeafKind, CropLimits } from './plate.ts'

import { captureView, distilPlate, type CaptureOptions } from './measure.ts'
import { serializePlateIR } from './serialize.ts'
import { serializePlate } from './chunk.ts'
import { escapeStyleText } from './css-escape.ts'
import { type Chunk, type Plate, ROOT_ATTR, ROOT_CLASS } from './plate.ts'

/**
 * Capture a live DOM subtree into a lowered `Plate` and its independent scoped `css` string (ADR
 * 0026). Pair with `renderPlateHtml(plate, composeCss(css))` or pass both to `<Skeleton>`.
 */
export function captureElement(
  roots: readonly Element[],
  options: CaptureOptions,
): { plate: Plate; css: string } {
  const plateIR = captureView(roots, {
    collect: options.collect,
    crop: options.crop,
    walker: options.walker,
    captureRootIsBoundary: options.captureRootIsBoundary,
  })
  plateIR.name = options.name
  distilPlate(plateIR)
  const stored = serializePlateIR(plateIR)
  return { plate: serializePlate(stored), css: stored.css }
}

/**
 * Render a stitch-free Plate and its explicit CSS string to HTML, for plain DOM or server output
 * without a framework adapter. Pass `composeCss(css)` unless `BASE_CSS` is already on the page.
 * Throws on stitched plates, which need an adapter to mount child plates.
 */
export function renderPlateHtml(plate: Plate, css: string): string {
  const chunks = plate.chunks
  if (!chunks) return ''
  const className = plate.rootCls ? `${ROOT_CLASS} ${plate.rootCls}` : ROOT_CLASS
  // Untrusted css may come from hand-edited plates; neutralize </style> and comment terminators.
  return `<div ${ROOT_ATTR}="${plate.name}" class="${className}" aria-hidden="true" aria-busy="true"><style>${escapeStyleText(css)}</style>${chunksToHtml(chunks)}</div>`
}

function chunksToHtml(chunks: readonly Chunk[]): string {
  let html = ''
  for (const chunk of chunks) {
    if (typeof chunk === 'string') html += chunk
    else if ('t' in chunk) html += chunk.t.repeat(chunk.n)
    else if ('r' in chunk)
      throw new Error(
        'xray: renderPlateHtml renders stitch-free plates only — use a framework adapter for stitched plates',
      )
    else html += `<div class="${chunk.c}">${chunksToHtml(chunk.k)}</div>`
  }
  return html
}
