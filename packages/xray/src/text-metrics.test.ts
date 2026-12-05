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
    decls: { fallback: ['display: inline-block'], size: ['width: 100px', `height: ${height}px`] },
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
  it('gives a bar alone on its line the half-leading as block margin, with its size', () => {
    const node = bar(17)
    alignTextBar(node, false, 21)
    expect(node.decls.fallback).toEqual(['display: inline-block', 'vertical-align: top'])
    expect(node.decls.size).toEqual(['width: 100px', 'height: 17px', 'margin-block: 2px'])
  })

  it('adds no margin when the bar fills or exceeds its line box', () => {
    const node = bar(27)
    alignTextBar(node, false, 24.6)
    expect(node.decls.fallback).toEqual(['display: inline-block', 'vertical-align: top'])
    expect(node.decls.size).toEqual(['width: 100px', 'height: 27px'])
  })

  it('centres a bar that shares its line with other inline boxes', () => {
    const node = bar(17)
    alignTextBar(node, true, 21)
    expect(node.decls.fallback).toEqual(['display: inline-block', 'vertical-align: middle'])
    expect(node.decls.size).toEqual(['width: 100px', 'height: 17px'])
  })
})
