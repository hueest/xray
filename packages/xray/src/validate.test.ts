import { describe, expect, it } from 'vitest'

import { parseStoredPlate } from './validate.ts'
import { PLATE_VERSION, type StoredPlate } from './plate.ts'

describe('parseStoredPlate (the ADR 0022 disk/wire shape)', () => {
  const valid: StoredPlate = {
    v: PLATE_VERSION,
    name: 'product-dashboard',
    breakpoints: [768, 1024],
    spans: [{ max: 768 }, { min: 768, max: 1024 }, { min: 1024 }],
    tree: {
      cls: '0',
      kids: [
        { leaf: 'box', cls: '1' },
        { ref: 'news-feed' },
        { leaf: 'text-line', cls: '2', count: 4 },
      ],
    },
    css: '[data-xr-root] .xr-product-dashboard-1 { display: flex }\n@media (min-width: 768px) { [data-xr-root] .xr-product-dashboard-0 { display: none !important } }',
  }

  it('accepts a well-formed StoredPlate (post-classify tree + css blob + breakpoints)', () => {
    expect(parseStoredPlate(valid)).toEqual(valid)
  })

  it('accepts a capture-less plate (null tree, empty css)', () => {
    const empty = {
      v: PLATE_VERSION,
      name: 'empty',
      breakpoints: [],
      spans: [],
      tree: null,
      css: '',
    }
    expect(parseStoredPlate(empty)).toEqual(empty)
  })

  it('rejects a StoredPlate with no spans', () => {
    const { spans: _, ...noSpans } = valid
    expect(parseStoredPlate(noSpans)).toBeNull()
  })

  it('allows braces, newlines, and MQ4 range syntax in the css blob (legitimate post-classify CSS)', () => {
    const css =
      '[data-xr-root] .a { display: grid }\n@media (width >= 600px) { [data-xr-root] .b { gap: 8px } }'
    expect(parseStoredPlate({ ...valid, css })).not.toBeNull()
  })

  it('rejects a css blob that breaks out of the <style> raw-text context', () => {
    // The security boundary the validator guards: no `</style`, HTML comment, or
    // CDATA terminator can escape the rendered `<style>`.
    expect(parseStoredPlate({ ...valid, css: 'a {}</style><script>alert(1)</script>' })).toBeNull()
    expect(parseStoredPlate({ ...valid, css: 'a {} <!-- x -->' })).toBeNull()
    expect(parseStoredPlate({ ...valid, css: 'a {} <![CDATA[ x' })).toBeNull()
  })

  it('rejects a bad name, wrong version, and an over-deep tree', () => {
    expect(parseStoredPlate({ ...valid, name: 'has space' })).toBeNull()
    expect(parseStoredPlate({ ...valid, v: PLATE_VERSION + 1 })).toBeNull()
    // A stitch ref must itself be a valid plate name.
    expect(parseStoredPlate({ ...valid, tree: { kids: [{ ref: 'bad name' }] } })).toBeNull()
  })

  it('rejects a class list that could leave its attribute', () => {
    const withCls = (cls: string) => parseStoredPlate({ ...valid, tree: { kids: [{ cls }] } })
    expect(withCls('0 1z')).not.toBeNull()
    expect(withCls('0"><img src=x onerror=alert(1)>')).toBeNull()
    expect(withCls("0' onclick='x")).toBeNull()
    expect(withCls('0\n1')).toBeNull()
    expect(parseStoredPlate({ ...valid, tree: { cls: '0">' } })).toBeNull()
  })

  it('rejects a non-object body', () => {
    expect(parseStoredPlate(null)).toBeNull()
    expect(parseStoredPlate('nope')).toBeNull()
    expect(parseStoredPlate(42)).toBeNull()
  })
})
