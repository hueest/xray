import { viewSpanFor } from './breakpoints.ts'
import {
  type PlateNode,
  type PlateRule,
  PLATE_VERSION,
  SPEC_FALLBACK,
  SPEC_GATE,
  type StoredPlate,
} from './plate.ts'
import { emit, type PlateIR } from './ir.ts'
import { classify } from './classify.ts'

/**
 * Serialize a distilled `PlateIR` into a gated, content-addressed `StoredPlate` (ADR 0022).
 *
 * Folds identical adjacent Views (ADR 0029), wraps each surviving View in a `display: contents`
 * island so a single off-range Gate hides stitches too (stitches carry no class slot of their own),
 * and runs `classify`.
 */
export function serializePlateIR(plate: PlateIR): StoredPlate {
  const projected = plate.views
    .map((view) => emit(view.bundle))
    .map((proj, i) => ({ width: plate.views[i]?.width ?? 0, ...proj }))
    .toSorted((a, b) => a.width - b.width)

  // Fold identical adjacent Views (ADR 0029). Breakpoints come from the page-wide
  // union, so unaffected plates would otherwise ship duplicate islands. Require
  // adjacency because an unswept band between two identical Views proves nothing
  // about the gap.
  const signatures = projected.map((view) => viewSignature(view))
  interface Run {
    view: (typeof projected)[number]
    signature: string
    min?: number
    max?: number
    // Internal boundaries absorbed into this run, pruned from stored breakpoints.
    internal: number[]
  }
  const runs: Run[] = []
  for (const [i, view] of projected.entries()) {
    const span = viewSpanFor(view.width, plate.breakpoints)
    const prev = runs.at(-1)
    if (
      prev &&
      prev.signature === signatures[i] &&
      prev.max !== undefined &&
      prev.max === span.min
    ) {
      prev.max = span.max
      prev.internal.push(span.min)
    } else {
      runs.push({
        view,
        signature: signatures[i] ?? '',
        min: span.min,
        max: span.max,
        internal: [],
      })
    }
  }
  const views = runs.map((run) => run.view)
  const pruned = new Set(runs.flatMap((run) => run.internal))
  const breakpoints = plate.breakpoints.filter((b) => !pruned.has(b))
  const spans = runs.map((run) => ({
    ...(run.min !== undefined ? { min: run.min } : {}),
    ...(run.max !== undefined ? { max: run.max } : {}),
  }))

  // Single surviving View needs no Gate; keep any unpruned breakpoints so Coverage
  // still reports unswept bands.
  if (views.length <= 1) {
    const only = views[0]
    if (!only)
      return {
        v: PLATE_VERSION,
        name: plate.name,
        breakpoints: plate.breakpoints,
        spans: [],
        tree: null,
        css: '',
      }
    const { tree, css } = classify(only.rules, only.tree, plate.name)
    return { v: PLATE_VERSION, name: plate.name, breakpoints, spans, tree, css }
  }

  // Gate each View contiguously up to the next View's start so rendering has no
  // blank gaps at unswept widths, while `spans` keeps Coverage accurate.
  const starts = runs.map((run) => run.min ?? 0)

  let nextId = 1
  const islands: PlateNode[] = []
  const rules: PlateRule[] = []

  views.forEach((view, i) => {
    const idMap = new Map<number, number>()
    const kids = (view.tree.kids ?? []).map((kid) => cloneWithIds(kid, idMap, () => nextId++))
    rules.push(...remapRules(view.rules, idMap))

    // Wrap the View in one `display: contents` island so a single off-range Gate
    // hides nested stitches (which have no class slot of their own) while staying
    // layout-neutral when active.
    const islandId = nextId++
    islands.push({ id: islandId, kids })

    rules.push({
      ids: [islandId],
      decls: ['display: contents'],
      spec: SPEC_FALLBACK,
      order: islandId,
    })

    const lo = i === 0 ? 0 : (starts[i] ?? 0)
    const hi = i === views.length - 1 ? Number.POSITIVE_INFINITY : (starts[i + 1] ?? 0)
    if (lo > 0) rules.push(gate(islandId, `(max-width: ${lo - 0.02}px)`))
    if (hi !== Number.POSITIVE_INFINITY) rules.push(gate(islandId, `(min-width: ${hi}px)`))
  })

  const { tree, css } = classify(rules, { id: 0, kids: islands }, plate.name)
  return { v: PLATE_VERSION, name: plate.name, breakpoints, spans, tree, css }
}

// Renumber ids from 1 so structurally and geometrically identical Views compare equal.
function viewSignature(view: { tree: PlateNode; rules: PlateRule[] }): string {
  let next = 1
  const idMap = new Map<number, number>()
  const kids = (view.tree.kids ?? []).map((kid) => cloneWithIds(kid, idMap, () => next++))
  return JSON.stringify({ t: kids, r: remapRules(view.rules, idMap) })
}

function gate(id: number, condition: string): PlateRule {
  return {
    ids: [id],
    decls: ['display: none !important'],
    media: [condition],
    spec: SPEC_GATE,
    order: id,
  }
}

function cloneWithIds(
  node: PlateNode,
  idMap: Map<number, number>,
  allocate: () => number,
): PlateNode {
  const id = allocate()
  idMap.set(node.id, id)
  const kids = node.kids?.map((kid) => cloneWithIds(kid, idMap, allocate))
  return {
    id,
    ...(node.leaf ? { leaf: node.leaf } : {}),
    ...(node.ref !== undefined ? { ref: node.ref } : {}),
    ...(node.count !== undefined ? { count: node.count } : {}),
    ...(kids ? { kids } : {}),
  }
}

// Drop unmapped ids (from Distil-dropped nodes) so they never alias another View's
// nodes in the shared id space. Root id 0 maps to the shared plate root; empty `ids`
// already targets the root in `classify`.
function remapRules(rules: readonly PlateRule[], idMap: Map<number, number>): PlateRule[] {
  const out: PlateRule[] = []
  for (const rule of rules) {
    if (rule.ids.length === 0) {
      out.push(rule)
      continue
    }
    const ids: number[] = []
    for (const id of rule.ids) {
      const mapped = idMap.get(id)
      if (mapped !== undefined) ids.push(mapped)
      else if (id === 0) ids.push(0)
    }
    if (ids.length > 0) out.push({ ...rule, ids })
  }
  return out
}
