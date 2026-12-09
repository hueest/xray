// @vitest-environment happy-dom

// Mock pretext and canvas metrics so the `@container` text-reflow wiring and fallback
// gates run deterministically in happy-dom without a layout engine.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Ascending [minWidth, lines] steps; longestWord marks the width below which pretext breaks words.
interface Scenario {
  bands: Array<[minWidth: number, lines: number]>
  longestWord: number
}
let scenario: Scenario = { bands: [[0, 1]], longestWord: 0 }

vi.mock('@chenglou/pretext', () => ({
  prepareWithSegments: (text: string) => ({ __text: text }),
  layout: (_prepared: unknown, maxWidth: number, lineHeight: number) => {
    let lines = scenario.bands[0]?.[1] ?? 1
    for (const [minWidth, n] of scenario.bands) {
      if (maxWidth >= minWidth) lines = n
    }
    return { lineCount: lines, height: lines * lineHeight }
  },
  measureNaturalWidth: () => scenario.bands.find(([, lines]) => lines === 1)?.[0] ?? 1000,
  walkLineRanges: (
    _prepared: unknown,
    maxWidth: number,
    onLine: (line: { start: { graphemeIndex: number }; end: { graphemeIndex: number } }) => void,
  ) => {
    onLine({
      start: { graphemeIndex: 0 },
      end: { graphemeIndex: maxWidth < scenario.longestWord ? 1 : 0 },
    })
    return 1
  },
}))

import { capture, captureIdForm } from './__fixtures__/single-view-capture.ts'

// ---------------------------------------------------------------------------
// happy-dom has no canvas/layout, so the rep's environment is faked: a working
// `getContext('2d').measureText` (the feature gate) and Range geometry where the
// run's bounding rect is `lines × lh` tall and getClientRects yields one rect per
// line at distinct tops (the rendered-line-count agreement check). All runs in a
// given test share the same line count, so one Range spy per test suffices.
// ---------------------------------------------------------------------------
const originalGetContext = Object.getOwnPropertyDescriptor(
  HTMLCanvasElement.prototype,
  'getContext',
)

function enableCanvasMetrics(): void {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: () => ({ measureText: (s: string) => ({ width: s.length * 8 }) }),
  })
}

function restoreCanvas(): void {
  if (originalGetContext)
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', originalGetContext)
}

const rect = (width: number, height: number, top = 0): DOMRect => ({
  width,
  height,
  top,
  left: 0,
  right: width,
  bottom: top + height,
  x: 0,
  y: top,
  toJSON: () => ({}),
})

/**
 * Make every `Range` in this test report `lines` line-fragment rects (distinct tops) in a
 * `blockWidth`-wide run `lines × lineHeight` tall. The rep reads this as the rendered geometry; the
 * per-element content box is stubbed per fixture.
 */
function stubRangeGeometry(blockWidth: number, lines: number, lineHeight: number): void {
  const proto = Object.getPrototypeOf(document.createRange())
  vi.spyOn(proto, 'getBoundingClientRect').mockReturnValue(rect(blockWidth, lines * lineHeight))
  const lineRects = Array.from({ length: lines }, (_, i) =>
    rect(blockWidth, lineHeight, i * lineHeight),
  )
  // `measure.ts` only iterates `Array.from(range.getClientRects())`, so an
  // array stands in for the live `DOMRectList` (typed loosely to avoid asserting
  // the richer DOM type the rep never touches).
  const list: DOMRect[] = lineRects
  vi.spyOn(proto, 'getClientRects').mockReturnValue(list)
}

/** Stub an element's content box (no padding/border in these fixtures). */
function stubBlock(el: Element, blockWidth: number, height: number): void {
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => rect(blockWidth, height),
  })
}

/**
 * Make `el` report an active `-webkit-line-clamp: n` in computed style. happy-dom doesn't compute
 * the `-webkit-box` clamp idiom, so the clamp is injected by wrapping `getComputedStyle` for this
 * one element (everything else passes through unchanged). Mirrors what REAL Chrome reports for the
 * idiom — crucially `display: flow-root` (Chrome normalizes an active `-webkit-box` clamp to
 * flow-root in computed style), with `-webkit-box-orient` / `-webkit-line-clamp` exposed — so
 * detection must key on the box-orient + line-clamp pair, not on `display === -webkit-box` (which
 * never matches in Chrome).
 */
function stubLineClamp(el: Element, n: number): void {
  const real = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (target: Element, pseudo?: string | null) => {
      const cs = real(target, pseudo ?? undefined)
      if (target !== el) return cs
      return new Proxy(cs, {
        get(t, prop) {
          if (prop === 'display') return 'flow-root'
          if (prop === 'getPropertyValue') {
            return (name: string) =>
              name === '-webkit-line-clamp'
                ? String(n)
                : name === '-webkit-box-orient'
                  ? 'vertical'
                  : t.getPropertyValue(name)
          }
          const v = Reflect.get(t, prop)
          return typeof v === 'function' ? v.bind(t) : v
        },
      })
    },
  )
}

const NAMED_FONT = "font-family: 'Helvetica Neue'; font-size: 16px"

/**
 * Mount a single `<p>` run with a named font + px line-height, and stub its geometry + the Range
 * geometry to render `lines` lines at `blockWidth`.
 */
function mountRun(opts: {
  text: string
  blockWidth: number
  lines: number
  lineHeight: number
  style?: string
}): Element {
  const { text, blockWidth, lines, lineHeight, style = '' } = opts
  document.body.innerHTML = `<p style="${NAMED_FONT}; line-height: ${lineHeight}px; ${style}">${text}</p>`
  const p = firstChild()
  stubBlock(p, blockWidth, lines * lineHeight)
  stubRangeGeometry(blockWidth, lines, lineHeight)
  return p
}

/** The body's first element child, asserted present (the just-mounted fixture). */
function firstChild(): Element {
  const el = document.body.firstElementChild
  if (!el) throw new Error('no mounted fixture')
  return el
}

/** Assert a captured run kept the EXISTING measured pill bar (a bare text leaf, no rep). */
function expectPillBar(p: Element): void {
  const plate = capture([p], { name: 'x' })
  const kid = plate.tree?.kids?.[0]?.kids?.[0]
  // The pill-bar fallback (no rep): a measured text bar — a LINE or a multi-line
  // BLOCK depending on the run's height; either is fine, the point is "no rep."
  expect(['text-line', 'text-block']).toContain(kid?.leaf)
  expect(kid?.kids).toBeUndefined()
  expect(plate.css).not.toContain('container-type')
}

beforeEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
  document.body.innerHTML = ''
  scenario = { bands: [[0, 1]], longestWord: 0 }
})

afterEach(() => {
  vi.restoreAllMocks()
  restoreCanvas()
})

describe('@container line-count text rep (ADR 0019 §2)', () => {
  describe('the rep, with canvas metrics + pretext mocked', () => {
    beforeEach(enableCanvasMetrics)

    // 3 lines at the 300px capture width; 4 lines under 280px, 5 under 200px. Past
    // the capture width it would step to 2 at 320 and 1 at 480.
    const threeLine = (): Element => {
      scenario = {
        bands: [
          [0, 5],
          [200, 4],
          [280, 3],
          [320, 2],
          [480, 1],
        ],
        longestWord: 80,
      }
      return mountRun({
        text: 'a paragraph that wraps to three lines here',
        blockWidth: 300,
        lines: 3,
        lineHeight: 24,
      })
    }

    it('replaces a multi-line run with a leaf-scoped @container wrapper + text bone', () => {
      const plate = capture([threeLine()], { name: 'x' })
      // The <p>'s child is the injected wrapper (a branch node), not a bare text
      // leaf; it holds the query container, which holds exactly one text bone.
      const wrapper = plate.tree?.kids?.[0]?.kids?.[0]
      expect(wrapper?.leaf).toBeUndefined()
      expect(wrapper?.kids).toHaveLength(1)
      expect(wrapper?.kids?.[0]?.kids).toHaveLength(1)
      expect(wrapper?.kids?.[0]?.kids?.[0]?.leaf).toBe('text-block')
    })

    it("fills the run's box with a column no wider than the run on one line", () => {
      const { css } = capture([threeLine()], { name: 'x' })
      expect(css).toContain('container-type: inline-size')
      expect(css).toMatch(/container-name: xr-t\d+/)
      // Empty bone stands in for text inside content-sized boxes without fixing width.
      expect(css).toContain('display: inline-grid')
      expect(css).toContain('width: 100%')
      expect(css).toContain('grid-template-columns: minmax(80px, 480px)')
      expect(css).not.toContain('width: 300px')
    })

    it('emits @container (min-width) bands with calc(N × lh) and a baseline', () => {
      const { css } = capture([threeLine()], { name: 'x' })
      // Baseline (narrowest, most lines) ungated; the two steps gated by min-width.
      expect(css).toContain('height: calc(5 * 24px)')
      expect(css).toMatch(
        /@container xr-t\d+ \(min-width: 200px\) \{[^}]*height: calc\(4 \* 24px\)/,
      )
      expect(css).toMatch(
        /@container xr-t\d+ \(min-width: 280px\) \{[^}]*height: calc\(3 \* 24px\)/,
      )
      // No frozen text height (the pill bar's `width: …px; height: …px` form) on
      // the bone — every height it carries is a `calc(N × lh)` band. (Matched with
      // a leading `; ` so the parent's legitimate `line-height: 24px` is excluded.)
      expect(css).not.toMatch(/; height: \d+(\.\d+)?px/)
    })

    it('orders the bands so the widest matching min-width wins (ascending source order)', () => {
      const { css } = capture([threeLine()], { name: 'x' })
      // Emit the 280px band after the 200px band so the wider match wins by source order.
      expect(css.indexOf('min-width: 200px')).toBeLessThan(css.indexOf('min-width: 280px'))
      // And the ungated baseline is emitted before any gated band.
      expect(css.indexOf('calc(5 * 24px)')).toBeLessThan(css.indexOf('min-width: 200px'))
    })

    it('starts the bands at the longest word', () => {
      // Under 80px pretext breaks the longest word, so its 7 lines under 60px are
      // not the page's: the baseline is the 6 lines the run has at 80px.
      scenario = {
        bands: [
          [0, 7],
          [60, 6],
          [200, 4],
          [280, 3],
        ],
        longestWord: 80,
      }
      const p = mountRun({
        text: 'a paragraph that wraps to three lines here',
        blockWidth: 300,
        lines: 3,
        lineHeight: 24,
      })
      const { css } = capture([p], { name: 'x' })
      expect(css).toContain('height: calc(6 * 24px)')
      expect(css).not.toContain('calc(7 * 24px)')
      expect(css).not.toContain('min-width: 60px')
      expect(css).toContain('min-width: 200px')
    })

    it('runs the bands up to the width the run fits on one line', () => {
      // The wrapper grows with its box past the 300px it was captured at.
      const { css } = capture([threeLine()], { name: 'x' })
      expect(css).toMatch(
        /@container xr-t\d+ \(min-width: 320px\) \{[^}]*height: calc\(2 \* 24px\)/,
      )
      expect(css).toMatch(
        /@container xr-t\d+ \(min-width: 480px\) \{[^}]*height: calc\(1 \* 24px\)/,
      )
    })

    it('falls back when the run had more lines than the cap where it was captured', () => {
      // The capped baseline would be short at the capture width.
      scenario = {
        bands: [
          [0, 20],
          [600, 2],
        ],
        longestWord: 80,
      }
      expectPillBar(
        mountRun({ text: 'a very long paragraph', blockWidth: 300, lines: 20, lineHeight: 24 }),
      )
    })

    it('caps the bands at an active -webkit-line-clamp (clamped text is never taller)', () => {
      // The run would wrap to 6 lines at the narrow end / 3 at the 300px capture,
      // but a `-webkit-line-clamp: 4` ancestor clips it at 4 — so no band may be
      // taller than 4.
      scenario = {
        bands: [
          [0, 6],
          [200, 5],
          [280, 3],
        ],
        longestWord: 80,
      }
      const p = mountRun({
        text: 'a long paragraph that a line clamp clips when it gets narrow',
        blockWidth: 300,
        lines: 3,
        lineHeight: 24,
      })
      stubLineClamp(p, 4)
      const { css } = capture([p], { name: 'x' })
      expect(css).toContain('height: calc(4 * 24px)')
      expect(css).toMatch(
        /@container xr-t\d+ \(min-width: 280px\) \{[^}]*height: calc\(3 \* 24px\)/,
      )
      expect(css).not.toContain('calc(5 * 24px)')
      expect(css).not.toContain('calc(6 * 24px)')
    })

    it('the container-name is plate-local-unique across two multi-line runs', () => {
      // Two sibling paragraphs, each a 2-line run at 200px (3 lines under 150).
      scenario = {
        bands: [
          [0, 3],
          [150, 2],
        ],
        longestWord: 60,
      }
      const host = document.createElement('div')
      const mk = (t: string): void => {
        const p = document.createElement('p')
        p.setAttribute('style', `${NAMED_FONT}; line-height: 24px`)
        p.textContent = t
        host.append(p)
        stubBlock(p, 200, 48)
      }
      mk('first paragraph wrapping to two lines')
      mk('second paragraph wrapping to two lines')
      document.body.append(host)
      stubRangeGeometry(200, 2, 24)
      const { css } = capture([host], { name: 'x' })
      const names = [...css.matchAll(/container-name: (xr-t\d+)/g)].map((m) => m[1])
      expect(names).toHaveLength(2)
      expect(new Set(names).size).toBe(2)
    })

    it('a contrasting-fill control with a multi-line label collapses to one box, no orphan bands', () => {
      // A filled control whose sole content is a multi-line run that qualified for
      // the rep still collapses to one box bone (the fill IS the visual), and the
      // rep's bands are dropped with it — no rule may reference the dropped bone.
      scenario = {
        bands: [
          [0, 3],
          [150, 2],
        ],
        longestWord: 60,
      }
      document.body.innerHTML = `<button style="background: rgb(20,40,200); ${NAMED_FONT}; line-height: 24px">a wrapping label across two lines</button>`
      const btn = firstChild()
      stubBlock(btn, 200, 48)
      stubRangeGeometry(200, 2, 24)
      const plate = capture([btn], { name: 'x' })
      // The control became ONE box leaf (no descent into the label).
      expect(plate.tree?.kids?.[0]?.leaf).toBe('box')
      expect(plate.tree?.kids?.[0]?.kids).toBeUndefined()
      // No leftover @container bands / container metadata from the dropped rep.
      expect(plate.css).not.toContain('@container')
      expect(plate.css).not.toContain('container-name')
    })
  })

  describe('fallback to the existing pill bar (no regression)', () => {
    it('falls back when there is no usable canvas (the default no-layout env)', () => {
      // No enableCanvasMetrics(): getContext is null here, exactly like prod
      // happy-dom — the rep is skipped and the run stays a single text leaf.
      scenario = {
        bands: [
          [0, 3],
          [320, 2],
        ],
        longestWord: 80,
      }
      const p = mountRun({
        text: 'three line paragraph that would qualify',
        blockWidth: 300,
        lines: 3,
        lineHeight: 24,
      })
      const plate = capture([p], { name: 'x' })
      const kid = plate.tree?.kids?.[0]?.kids?.[0]
      // 3-line run, rep declined → the fallback bar is a multi-line text-block.
      expect(kid?.leaf).toBe('text-block')
      expect(kid?.kids).toBeUndefined()
      expect(plate.css).not.toContain('container-type')
    })

    describe('with canvas metrics, the rep still declines for unsafe cases', () => {
      beforeEach(enableCanvasMetrics)

      it('a single-line run stays the pill bar', () => {
        scenario = { bands: [[0, 1]], longestWord: 40 }
        expectPillBar(mountRun({ text: 'one line', blockWidth: 300, lines: 1, lineHeight: 24 }))
      })

      it('line-height: normal (not a px length) falls back to a block of its rendered lines', () => {
        scenario = {
          bands: [
            [0, 3],
            [320, 2],
          ],
          longestWord: 80,
        }
        // The fixture geometry is 3 lines tall, but CSS line-height is `normal`,
        // so the exact `lines × lh` identity does not hold — fall back.
        const p = mountRun({
          text: 'three line paragraph here ok',
          blockWidth: 300,
          lines: 3,
          lineHeight: 24,
          style: 'line-height: normal',
        })
        const plate = capture([p], { name: 'x' })
        expect(plate.tree?.kids?.[0]?.kids?.[0]?.leaf).toBe('text-block')
        expect(plate.css).not.toContain('container-type')
        expect(plate.css).toContain('height: 72px')
        expect(plate.css).toContain('line-height: 24px')
      })

      it('a single line records its font size and weight and holds its line box', () => {
        scenario = { bands: [[0, 1]], longestWord: 40 }
        const p = mountRun({
          text: 'one line',
          blockWidth: 300,
          lines: 1,
          lineHeight: 18,
          style: 'font-weight: 600; line-height: 24px',
        })
        const plate = capture([p], { name: 'x' })
        expect(plate.tree?.kids?.[0]?.kids?.[0]?.leaf).toBe('text-line')
        expect(plate.css).toContain('--xr-s: 16px')
        expect(plate.css).toContain('--xr-w: 600')
        expect(plate.css).toContain('--xr-iw: 300px')
        expect(plate.css).toContain('min-width: 300px')
        expect(plate.css).toContain('--xr-b: 24px')
      })

      it('a generic (system-ui) font with no named face falls back', () => {
        scenario = {
          bands: [
            [0, 3],
            [320, 2],
          ],
          longestWord: 80,
        }
        document.body.innerHTML = `<p style="font-family: system-ui; font-size: 16px; line-height: 24px">three line paragraph here ok</p>`
        const p = firstChild()
        stubBlock(p, 300, 72)
        stubRangeGeometry(300, 3, 24)
        expectPillBar(p)
      })

      it('text-align: justify falls back (out of pretext model)', () => {
        scenario = {
          bands: [
            [0, 3],
            [320, 2],
          ],
          longestWord: 80,
        }
        expectPillBar(
          mountRun({
            text: 'three line justified paragraph',
            blockWidth: 300,
            lines: 3,
            lineHeight: 24,
            style: 'text-align: justify',
          }),
        )
      })

      it('word-break: break-all falls back (out of pretext model)', () => {
        scenario = {
          bands: [
            [0, 3],
            [320, 2],
          ],
          longestWord: 80,
        }
        expectPillBar(
          mountRun({
            text: 'three line break-all paragraph',
            blockWidth: 300,
            lines: 3,
            lineHeight: 24,
            style: 'word-break: break-all',
          }),
        )
      })

      it('an unbreakable token wider than the container falls back (the spike failure)', () => {
        // The longest word exceeds the 300px container.
        scenario = {
          bands: [
            [0, 3],
            [320, 2],
          ],
          longestWord: 360,
        }
        expectPillBar(
          mountRun({
            text: 'https://example.com/a/very/long/unbreakable/url',
            blockWidth: 300,
            lines: 3,
            lineHeight: 24,
          }),
        )
      })

      it('a run whose line count holds across its whole range falls back', () => {
        // A two-line clamp holds it at two lines from its longest word up.
        scenario = {
          bands: [
            [0, 5],
            [60, 3],
            [320, 2],
          ],
          longestWord: 80,
        }
        const p = mountRun({
          text: 'two lines at every width it can have',
          blockWidth: 300,
          lines: 3,
          lineHeight: 24,
        })
        stubLineClamp(p, 2)
        expectPillBar(p)
      })

      it('falls back when pretext disagrees with the rendered line count at capture', () => {
        // pretext predicts 2 lines at 300px, but the geometry rendered 3 — the
        // agreement check fails, so the rep declines rather than ship a wrong profile.
        scenario = { bands: [[0, 2]], longestWord: 80 }
        expectPillBar(
          mountRun({
            text: 'rendered three lines but pretext says two',
            blockWidth: 300,
            lines: 3,
            lineHeight: 24,
          }),
        )
      })
    })
  })

  describe('persisted plate shape', () => {
    beforeEach(enableCanvasMetrics)

    it('captureIdForm surfaces the band rules with their @container condition', () => {
      scenario = {
        bands: [
          [0, 3],
          [150, 2],
        ],
        longestWord: 60,
      }
      const p = mountRun({
        text: 'two line wrapping paragraph here now',
        blockWidth: 200,
        lines: 2,
        lineHeight: 24,
      })
      const view = captureIdForm([p])
      const banded = view.rules.filter((r) => r.container && r.container.length > 0)
      expect(banded.length).toBeGreaterThan(0)
      expect(banded[0]?.container?.[0]).toMatch(/^xr-t\d+ \(min-width: \d/)
      expect(banded[0]?.decls?.[0]).toMatch(/^height: calc\(/)
    })

    it('produces byte-identical JSON across repeat captures of the same wrapping text DOM', () => {
      scenario = {
        bands: [
          [0, 3],
          [320, 2],
          [480, 1],
        ],
        longestWord: 80,
      }
      const p = mountRun({
        text: 'a paragraph that wraps to three lines here',
        blockWidth: 300,
        lines: 3,
        lineHeight: 24,
      })
      const first = JSON.stringify(capture([p], { name: 'x' }))
      const second = JSON.stringify(capture([p], { name: 'x' }))
      expect(second).toBe(first)
    })
  })
})
