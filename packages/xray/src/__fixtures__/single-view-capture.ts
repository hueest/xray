import type { CaptureOptions, CaptureViewOptions } from '../measure.ts'
import { captureView, distilPlate } from '../measure.ts'
import { emit } from '../ir.ts'
import { serializePlateIR } from '../serialize.ts'
import type { GatedPlate, PlateNode, PlateRule } from '../plate.ts'
import type { CaptureDiagnostic } from '../diagnostics.ts'

// Single-View test helpers composing captureView, distilPlate, and Serialize
// so suites can inspect individual stages without a second production capture path.

/** Captures a single View into a GatedPlate. */
export function capture(roots: readonly Element[], options: CaptureOptions): GatedPlate {
  const plate = captureView(roots, {
    crop: options.crop,
    walker: options.walker,
    captureRootIsBoundary: options.captureRootIsBoundary,
  })
  plate.name = options.name
  distilPlate(plate)
  // `serializePlateIR` returns a `StoredPlate` (= GatedPlate + breakpoints); the
  // single-View branch classifies the one View with no gating, so `{ v, name, tree,
  // css }` is the whole persisted shape. Drop `breakpoints` to hand back the bare
  // GatedPlate this signature promises.
  const { v, name, tree, css } = serializePlateIR(plate)
  return { v, name, tree, css }
}

/** `captureIdForm(roots, options): { tree, rules, diagnostics? }` — the id-form single-View view. */
export function captureIdForm(
  roots: readonly Element[],
  options: CaptureViewOptions = {},
): { tree: PlateNode; rules: PlateRule[]; diagnostics?: CaptureDiagnostic[] } {
  const plate = captureView(roots, options)
  distilPlate(plate)
  const view = plate.views[0]
  if (!view) throw new Error('single-view-capture: captureView produced no View')
  const { tree, rules } = emit(view.bundle)
  return { tree, rules, ...(view.diagnostics ? { diagnostics: view.diagnostics } : {}) }
}
