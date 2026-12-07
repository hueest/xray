import {
  type Chunk,
  classBase,
  LEAF_CLASS,
  type GatedPlate,
  NODE_CLASS,
  type Plate,
  type RenderNode,
} from './plate.ts'

// Restore the Plate's class prefix stripped from stored trees (ADR 0007).
function contentClasses(cls: string, base: string): string {
  return cls
    .split(' ')
    .map((token) => base + token)
    .join(' ')
}

function nodeClass(node: RenderNode, base: string): string {
  // Append the leaf kind modifier so themes can style text, media, and box bones separately (ADR 0011).
  const leaf = node.leaf ? ` ${LEAF_CLASS} ${LEAF_CLASS}-${node.leaf}` : ''
  return NODE_CLASS + leaf + (node.cls ? ` ${contentClasses(node.cls, base)}` : '')
}

// Stitches (`ref`) and templates (`count`) expand at render time and cannot collapse into a static string.
function hasDynamic(node: RenderNode): boolean {
  return (
    node.ref !== undefined || node.count !== undefined || (node.kids?.some(hasDynamic) ?? false)
  )
}

function toHtml(node: RenderNode, base: string): string {
  const kids = node.kids ? node.kids.map((kid) => toHtml(kid, base)).join('') : ''
  return `<div class="${nodeClass(node, base)}">${kids}</div>`
}

/**
 * Flatten a `RenderNode` list into render Chunks (ADR 0008).
 *
 * Static runs become pre-serialized HTML strings so adapters avoid walking the tree on first paint;
 * stitches (`ref`) and template counts (`count`) stay structured for runtime expansion.
 */
export function toChunks(nodes: readonly RenderNode[], base: string): Chunk[] {
  const out: Chunk[] = []
  let buf = ''
  const flush = () => {
    if (buf) {
      out.push(buf)
      buf = ''
    }
  }
  for (const node of nodes) {
    if (!hasDynamic(node)) {
      buf += toHtml(node, base)
      continue
    }
    flush()
    if (node.ref !== undefined) out.push({ r: node.ref })
    else if (node.count !== undefined) out.push({ t: toHtml(node, base), n: node.count })
    else out.push({ c: nodeClass(node, base), k: toChunks(node.kids ?? [], base) })
  }
  flush()
  return out
}

/**
 * Lower a gated `RenderNode` tree into a tree-only `Plate`.
 *
 * Intentionally omits `css` to preserve the two-artifact split (ADR 0026) so each caller decides
 * how stylesheets travel.
 */
export function serializePlate(merged: GatedPlate, name: string = merged.name): Plate {
  const { v, tree } = merged
  if (!tree) return { v, name, chunks: null }
  // Match CSS class selectors, which use the Plate's captured name.
  const base = classBase(merged.name)
  const chunks = toChunks(tree.kids ?? [], base)
  return tree.cls
    ? { v, name, chunks, rootCls: contentClasses(tree.cls, base) }
    : { v, name, chunks }
}

/** Collect distinct stitch target plate names in first-seen order for the build-time import graph. */
export function collectRefs(tree: RenderNode | null): string[] {
  const names: string[] = []
  const seen = new Set<string>()
  const visit = (node: RenderNode) => {
    if (node.ref !== undefined && !seen.has(node.ref)) {
      seen.add(node.ref)
      names.push(node.ref)
    }
    for (const kid of node.kids ?? []) visit(kid)
  }
  if (tree) visit(tree)
  return names
}
