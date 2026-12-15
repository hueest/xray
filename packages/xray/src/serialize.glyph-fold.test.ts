// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'

import { cropIR, foldGlyphRowsIR, supersetIR, templateIR } from './distil.ts'
import { createDiagnostics } from './diagnostics.ts'
import {
  emit,
  EMPTY_STYLE,
  type IRBundle,
  type IRNode,
  type IRRect,
  type LiteStyleDeclaration,
} from './ir.ts'

function box(x: number, y: number, width: number, height: number): IRRect {
  return { x, y, width, height }
}

function style(over: Partial<LiteStyleDeclaration> = {}): LiteStyleDeclaration {
  return { ...EMPTY_STYLE, ...over }
}

function el(): Element {
  return document.createElement('span')
}

function icon(id: number, b: IRRect, over: Partial<IRNode> = {}): IRNode {
  return {
    id,
    el: el(),
    kind: 'media',
    kids: [],
    depth: 1,
    decls: { fallback: ['display: block'] },
    style: style(),
    box: b,
    ...over,
  }
}

function textUnit(
  unitId: number,
  textId: number,
  b: IRRect,
  opts: {
    unit?: Partial<IRNode>
    text?: Partial<IRNode>
  } = {},
): { unit: IRNode; text: IRNode } {
  const text: IRNode = {
    id: textId,
    el: null,
    kind: 'text-line',
    kids: [],
    depth: 2,
    decls: {
      fallback: ['display: inline-block', '--xr-s: 16px', '--xr-w: 400', 'vertical-align: top'],
      size: [`--xr-iw: ${b.width}px`, `--xr-b: ${b.height}px`],
    },
    style: style(),
    box: b,
    ...opts.text,
  }
  const unit: IRNode = {
    id: unitId,
    el: el(),
    kind: 'container',
    kids: [text],
    depth: 1,
    decls: { fallback: [], author: [] },
    style: style(),
    box: b,
    ...opts.unit,
  }
  return { unit, text }
}

function flexRow(
  id: number,
  kids: IRNode[],
  styleOver: Partial<LiteStyleDeclaration> = {},
): IRNode {
  return {
    id,
    el: el(),
    kind: 'container',
    kids,
    depth: 0,
    decls: { fallback: [] },
    style: style({ display: 'flex', lineHeight: '20px', fontSize: '16px', ...styleOver }),
    box: box(0, 0, 240, 20),
  }
}

function root(kids: IRNode[]): IRNode {
  return { id: 0, el: null, kind: 'root', kids, depth: 0, decls: { fallback: [] }, style: style() }
}

const ICON_RECT = box(0, 0, 18, 18)
const TEXT_RECT = box(22, 0, 200, 18)
const UNION = box(0, 0, 222, 18)

describe('foldGlyphRowsIR', () => {
  it('folds the icon onto the inner synthetic text-line bar and keeps the outer unit intact', () => {
    const ic = icon(1, ICON_RECT)
    const { unit, text } = textUnit(2, 20, TEXT_RECT)
    const tree = root([flexRow(3, [ic, unit])])
    foldGlyphRowsIR(tree)

    expect(tree.kids[0]?.kids).toHaveLength(2)
    expect(ic.dropped).toEqual({ reason: 'folded' })
    expect(unit.dropped).toBeUndefined()
    expect(unit.folded).toBeUndefined()
    expect(text.dropped).toBeUndefined()
    expect(text.folded).toEqual({
      box: UNION,
      decls: {
        fallback: ['display: inline-block', '--xr-s: 16px', '--xr-w: 400', 'vertical-align: top'],
        size: ['--xr-iw: 222px', '--xr-b: 18px'],
      },
    })
    expect(text.box).toEqual(TEXT_RECT)
  })

  it('keeps outer unit author rules while projecting the folded inner text bar', () => {
    const ic = icon(1, ICON_RECT)
    const { unit, text } = textUnit(2, 20, TEXT_RECT, {
      unit: {
        decls: {
          fallback: [],
          author: [{ ids: [2], decls: ['flex: 1', 'margin-bottom: 12px'], spec: 1, order: 9 }],
        },
        style: style({ flexGrow: '1', margin: '0px 0px 12px 0px' }),
      },
    })
    const tree = root([flexRow(3, [ic, unit])])
    foldGlyphRowsIR(tree)

    const bundle: IRBundle = { root: tree, extraRules: [] }
    const { tree: plate, rules } = emit(bundle)

    const rowNode = plate.kids?.[0]
    expect(rowNode?.kids).toHaveLength(1)
    const unitNode = rowNode?.kids?.[0]
    expect(unitNode?.id).toBe(2)
    expect(unitNode?.leaf).toBeUndefined()
    expect(unitNode?.kids).toHaveLength(1)
    const bar = unitNode?.kids?.[0]
    expect(bar?.id).toBe(20)
    expect(bar?.leaf).toBe('text-line')

    expect(rules.some((r) => r.ids.includes(2) && r.decls.includes('flex: 1'))).toBe(true)
    expect(rules.some((r) => r.ids.includes(2) && r.decls.includes('margin-bottom: 12px'))).toBe(
      true,
    )
    expect(rules.some((r) => r.ids.includes(20) && r.decls.includes('--xr-iw: 222px'))).toBe(true)
    expect(rules.some((r) => r.ids.includes(1))).toBe(false)
    expect(text.folded?.box).toEqual(UNION)
  })

  it('preserves a tight line-height cap on --xr-b instead of using the tall glyph box', () => {
    const ic = icon(1, box(0, 3, 14, 14))
    const { unit, text } = textUnit(2, 20, box(22, 0, 120, 27), {
      text: {
        decls: {
          fallback: ['display: inline-block', '--xr-s: 24px', '--xr-w: 400', 'vertical-align: top'],
          size: ['--xr-iw: 120px', '--xr-b: 20px'],
        },
      },
    })
    const tree = root([flexRow(3, [ic, unit], { lineHeight: '20px', fontSize: '24px' })])
    foldGlyphRowsIR(tree)

    expect(ic.dropped).toEqual({ reason: 'folded' })
    expect(text.folded?.decls.size).toContain('--xr-b: 20px')
  })

  it('leaves an icon alone when the label beside it is dropped', () => {
    const ic = icon(1, ICON_RECT)
    const { unit, text } = textUnit(2, 20, TEXT_RECT, {
      unit: { dropped: { reason: 'invisible' } },
    })
    const tree = root([flexRow(3, [ic, unit])])
    foldGlyphRowsIR(tree)
    expect(ic.dropped).toBeUndefined()
    expect(text.folded).toBeUndefined()
  })

  it('prefers the left neighbour and folds each icon into at most one unit', () => {
    const { unit: u0, text: t0 } = textUnit(1, 10, box(0, 0, 80, 18))
    const ic = icon(2, box(82, 0, 18, 18))
    const { unit: u2, text: t2 } = textUnit(3, 30, box(104, 0, 80, 18))
    const tree = root([flexRow(4, [u0, ic, u2])])
    foldGlyphRowsIR(tree)

    expect(t0.folded?.box).toEqual(box(0, 0, 100, 18))
    expect(ic.dropped).toEqual({ reason: 'folded' })
    expect(t2.folded).toBeUndefined()
  })

  it('does not re-use a folded text bar as a second icon neighbour', () => {
    const i0 = icon(1, box(0, 0, 18, 18))
    const { unit: u1, text: t1 } = textUnit(2, 20, box(22, 0, 60, 18))
    const i2 = icon(3, box(84, 0, 18, 18))
    const tree = root([flexRow(4, [i0, u1, i2])])
    foldGlyphRowsIR(tree)

    expect(i0.dropped).toEqual({ reason: 'folded' })
    expect(t1.folded?.box).toEqual(box(0, 0, 82, 18))
    expect(i2.dropped).toBeUndefined()
  })

  it('declines non-flex containers, row-reverse, wrapping rows, space-distributed rows, and variable gaps', () => {
    for (const styleOver of [
      { display: 'grid' },
      { display: 'table-row' },
      { display: 'flex', flexDirection: 'row-reverse' },
      { display: 'flex', flexDirection: 'column' },
      { display: 'flex', flexWrap: 'wrap' },
      { display: 'flex', flexWrap: 'wrap-reverse' },
      { display: 'flex', justifyContent: 'space-between' },
      { display: 'flex', justifyContent: 'space-around' },
      { display: 'flex', justifyContent: 'space-evenly' },
    ]) {
      const ic = icon(1, ICON_RECT)
      const { unit, text } = textUnit(2, 20, TEXT_RECT)
      const tree = root([flexRow(3, [ic, unit], styleOver)])
      foldGlyphRowsIR(tree)
      expect(ic.dropped).toBeUndefined()
      expect(text.folded).toBeUndefined()
    }

    for (const gapDecl of ['gap: 2%', 'column-gap: 2vw', 'gap: 8px clamp(4px, 2cqi, 16px)']) {
      const ic = icon(1, ICON_RECT)
      const { unit, text } = textUnit(2, 20, TEXT_RECT)
      const row = flexRow(3, [ic, unit])
      row.decls.author = [{ ids: [3], decls: [gapDecl], spec: 1, order: 1 }]
      foldGlyphRowsIR(root([row]))
      expect(ic.dropped).toBeUndefined()
      expect(text.folded).toBeUndefined()
    }
  })

  it('declines childless element-backed text-line hints', () => {
    const ic = icon(1, ICON_RECT)
    const hint: IRNode = {
      id: 2,
      el: el(),
      kind: 'text-line',
      kids: [],
      depth: 1,
      decls: { fallback: ['display: block'], author: [] },
      style: style(),
      box: TEXT_RECT,
    }
    const tree = root([flexRow(3, [ic, hint])])
    foldGlyphRowsIR(tree)
    expect(ic.dropped).toBeUndefined()
    expect(hint.folded).toBeUndefined()
  })

  it('declines units with painted surfaces, padding, border, fixed sizing, or horizontal margin', () => {
    const cases: Partial<IRNode>[] = [
      { paint: { surface: true } },
      { style: style({ paddingLeft: '8px' }) },
      { style: style({ borderLeftWidth: '1px' }) },
      { style: style({ margin: '0px 8px' }) },
      { style: style({ transform: 'translateX(4px)' }) },
      {
        decls: { fallback: [], author: [{ ids: [2], decls: ['width: 120px'], spec: 1, order: 1 }] },
      },
      {
        decls: {
          fallback: [],
          author: [{ ids: [2], decls: ['flex-basis: 120px'], spec: 1, order: 1 }],
        },
      },
      { decls: { fallback: [], author: [{ ids: [2], decls: ['order: 2'], spec: 1, order: 1 }] } },
    ]
    for (const unitOver of cases) {
      const ic = icon(1, ICON_RECT)
      const { unit, text } = textUnit(2, 20, TEXT_RECT, { unit: unitOver })
      const tree = root([flexRow(3, [ic, unit])])
      foldGlyphRowsIR(tree)
      expect(ic.dropped).toBeUndefined()
      expect(text.folded).toBeUndefined()
    }
  })

  it('declines growing units with fractional flex-grow, another grower, or a trailing icon', () => {
    // Fractional flex-grow (< 1) absorbs only part of the freed icon+gap footprint.
    const ic0 = icon(10, ICON_RECT)
    const { unit: frac, text: t0 } = textUnit(11, 110, TEXT_RECT, {
      unit: {
        style: style({ flexGrow: '0.5' }),
        decls: { fallback: [], author: [{ ids: [11], decls: ['flex: 0.5'], spec: 1, order: 1 }] },
      },
    })
    foldGlyphRowsIR(root([flexRow(12, [ic0, frac])]))
    expect(ic0.dropped).toBeUndefined()
    expect(t0.folded).toBeUndefined()

    // Two growing siblings: dropping the icon would redistribute freed space to the second grower.
    const ic1 = icon(1, ICON_RECT)
    const { unit: g1, text: t1 } = textUnit(2, 20, TEXT_RECT, {
      unit: { style: style({ flexGrow: '1' }) },
    })
    const g2: IRNode = {
      id: 3,
      el: el(),
      kind: 'box',
      kids: [],
      depth: 1,
      decls: { fallback: [] },
      style: style({ flexGrow: '1' }),
      box: box(230, 0, 80, 18),
    }
    foldGlyphRowsIR(root([flexRow(4, [ic1, g1, g2])]))
    expect(ic1.dropped).toBeUndefined()
    expect(t1.folded).toBeUndefined()

    // Trailing icon right of a growing unit stays unfolded even if close at capture width.
    const { unit: g3, text: t3 } = textUnit(5, 50, box(0, 0, 80, 18), {
      unit: { style: style({ flexGrow: '1' }), box: box(0, 0, 80, 18) },
    })
    const trailing = icon(6, box(84, 0, 16, 16))
    foldGlyphRowsIR(root([flexRow(7, [g3, trailing])]))
    expect(trailing.dropped).toBeUndefined()
    expect(t3.folded).toBeUndefined()
  })

  it('allows flex: 1 with min-width: 0 on a sole growing label', () => {
    const ic = icon(1, ICON_RECT)
    const { unit, text } = textUnit(2, 20, TEXT_RECT, {
      unit: {
        style: style({ flexGrow: '1' }),
        decls: {
          fallback: [],
          author: [{ ids: [2], decls: ['flex: 1', 'min-width: 0'], spec: 1, order: 1 }],
        },
      },
    })
    foldGlyphRowsIR(root([flexRow(3, [ic, unit])]))
    expect(ic.dropped).toEqual({ reason: 'folded' })
    expect(text.folded?.box).toEqual(UNION)
  })
})

describe('a folded inner text bar stays an effective leaf for Superset and Crop', () => {
  it('Superset reads the folded bar at its union box, not its raw text box', () => {
    const ic = icon(1, box(40, 40, 18, 18))
    const { unit, text } = textUnit(2, 20, box(62, 40, 120, 18))
    const card = {
      id: 3,
      el: el(),
      kind: 'box' as const,
      kids: [ic, unit],
      depth: 1,
      decls: { fallback: [] },
      style: style({ display: 'flex', lineHeight: '20px', fontSize: '16px' }),
      box: box(50, 0, 250, 300),
    } satisfies IRNode
    const tree = root([card])
    foldGlyphRowsIR(tree)
    expect(text.folded?.box).toEqual(box(40, 40, 142, 18))

    const diagnostics = createDiagnostics()
    supersetIR(tree, diagnostics)
    expect(diagnostics.list().find((d) => d.code === 'dropped-subset')?.count ?? 0).toBe(0)
    expect(text.dropped).toBeUndefined()
    expect(unit.dropped).toBeUndefined()
  })

  it('Superset drops a folded bar wholly inside a solid card and orphan-prunes its wrapper', () => {
    const ic = icon(1, box(60, 40, 18, 18))
    const { unit, text } = textUnit(2, 20, box(82, 40, 120, 18))
    const card = {
      id: 3,
      el: el(),
      kind: 'box' as const,
      kids: [ic, unit],
      depth: 1,
      decls: { fallback: [] },
      style: style({ display: 'flex', lineHeight: '20px', fontSize: '16px' }),
      box: box(0, 0, 300, 300),
    } satisfies IRNode
    const tree = root([card])
    foldGlyphRowsIR(tree)
    expect(text.folded?.box).toEqual(box(60, 40, 142, 18))

    const diagnostics = createDiagnostics()
    supersetIR(tree, diagnostics)
    expect(diagnostics.list().find((d) => d.code === 'dropped-subset')?.count).toBe(1)
    expect(text.dropped).toEqual({ reason: 'subset', by: 3 })
    expect(unit.dropped).toEqual({ reason: 'orphaned' })
    expect(ic.dropped).toEqual({ reason: 'folded' })
  })

  it('Crop tests the folded bar by its union box top and orphan-prunes its wrapper', () => {
    const ic = icon(1, box(0, 900, 18, 18))
    const { unit, text } = textUnit(2, 20, box(22, 900, 200, 18))
    const row = flexRow(3, [ic, unit])
    row.box = box(0, 0, 240, 920)
    const tree = root([row])
    foldGlyphRowsIR(tree)
    expect(text.folded?.box).toEqual(box(0, 900, 222, 18))

    const diagnostics = createDiagnostics()
    cropIR(tree, { height: 750, width: Number.POSITIVE_INFINITY }, diagnostics)
    expect(text.dropped).toEqual({ reason: 'cropped' })
    expect(unit.dropped).toEqual({ reason: 'orphaned' })
    expect(ic.dropped).toEqual({ reason: 'folded' })
  })
})

describe('a folded inner text bar templates with median union dims', () => {
  function cell(
    cellId: number,
    iconId: number,
    unitId: number,
    textId: number,
    unionW: number,
  ): IRNode {
    const ic = icon(iconId, box(0, 0, 18, 18))
    const { unit } = textUnit(unitId, textId, box(22, 0, unionW - 22, 18), {
      unit: {
        decls: {
          fallback: [],
          author: [{ ids: [unitId], decls: ['flex: 1'], spec: 1, order: 1 }],
        },
        style: style({ flexGrow: '1' }),
      },
    })
    return flexRow(cellId, [ic, unit])
  }

  it('templates a run of folded icon-label rows and computes median union width', () => {
    const c0 = cell(10, 11, 12, 13, 200)
    const c1 = cell(20, 21, 22, 23, 220)
    const c2 = cell(30, 31, 32, 33, 240)
    const tree = root([c0, c1, c2])
    foldGlyphRowsIR(tree)

    expect(c0.kids[1]?.kids[0]?.folded?.box).toEqual(box(0, 0, 200, 18))
    expect(c0.kids[1]?.folded).toBeUndefined()

    const bundle: IRBundle = { root: tree, extraRules: [] }
    templateIR(bundle)

    expect(tree.kids).toHaveLength(1)
    const template = tree.kids[0]
    expect(template?.count).toBe(3)

    const bar = template?.kids[1]?.kids[0]
    expect(bar?.folded?.decls.size).toEqual(['--xr-iw: 220px', '--xr-b: 18px'])
  })
})
