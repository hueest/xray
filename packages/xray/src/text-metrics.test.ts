import { describe, expect, it } from 'vitest'

import { EMPTY_STYLE, type IRNode } from './ir.ts'
import { alignTextBar } from './text-metrics.ts'

function bar(height: number): IRNode {
  return {
    id: 1,
    el: null,
    kind: 'text-line',
    kids: [],
    depth: 1,
    decls: { fallback: ['display: inline-block'], size: ['width: 100px'] },
    style: EMPTY_STYLE,
    ink: {
      lineRects: [{ x: 0, y: 0, width: 100, height }],
      lineCount: 1,
      maxLineWidth: 100,
      lineHeight: 21,
    },
  }
}

describe('alignTextBar', () => {
  it('holds the line box of a bar alone on its line', () => {
    const node = bar(17)
    alignTextBar(node, false, 24)
    expect(node.decls.fallback).toEqual(['display: inline-block', 'vertical-align: top'])
    expect(node.decls.size).toEqual(['width: 100px', '--xr-b: 24px'])
  })

  it('holds the glyph box of a bar that shares its line, capped at its line height', () => {
    const node = bar(27)
    alignTextBar(node, true, 24)
    expect(node.decls.fallback).toEqual(['display: inline-block', 'vertical-align: middle'])
    expect(node.decls.size).toEqual(['width: 100px', '--xr-b: 21px'])
  })

  it('leaves a run with a height of its own alone', () => {
    const node = bar(63)
    node.decls.size?.push('height: 63px')
    alignTextBar(node, false, 21)
    expect(node.decls.size).toEqual(['width: 100px', 'height: 63px'])
  })
})
