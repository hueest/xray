import { act, createElement, Fragment, type ComponentType, type ReactNode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { serializePlate } from './chunk.ts'
import { ACTIVE, BASE_CSS, stitchCss, PLATE_VERSION, type Plate } from './plate.ts'
import type { SkeletonProps } from './react.core.tsx'
import { Skeleton as DevSkeleton } from './react.dev.tsx'
import { Skeleton as ProdSkeleton } from './react.tsx'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const stockPlate: Plate = serializePlate({
  v: PLATE_VERSION,
  name: 'stock',
  tree: { kids: [{ leaf: 'text-line', cls: '1' }] },
  css: '.xr-stock-1 { --xr-iw: 120px; --xr-b: 20px; display: inline-block }',
})

const purchasePlate: Plate = {
  ...serializePlate({
    v: PLATE_VERSION,
    name: 'purchase',
    tree: { kids: [{ leaf: 'text-line', cls: '1' }, { ref: 'stock' }] },
    css: '.xr-purchase-1 { --xr-iw: 80px; --xr-b: 24px; display: inline-block }',
  }),
  refs: { stock: stockPlate },
}

const productPlate: Plate = {
  ...serializePlate({
    v: PLATE_VERSION,
    name: 'product',
    tree: { kids: [{ leaf: 'text-line', cls: '1' }, { ref: 'purchase' }] },
    css: '.xr-product-1 { --xr-iw: 180px; --xr-b: 28px; display: inline-block }',
  }),
  refs: { purchase: purchasePlate },
}

const controlPlate: Plate = serializePlate({
  v: PLATE_VERSION,
  name: 'independent-control',
  tree: { kids: [{ leaf: 'text-line', cls: '1' }] },
  css: '.xr-independent-control-1 { --xr-iw: 100px; --xr-b: 20px; display: inline-block }',
})

let cleanup: (() => void) | null = null

afterEach(() => {
  cleanup?.()
  cleanup = null
  document.body.innerHTML = ''
  document.head.querySelectorAll('style[data-test-xray]').forEach((el) => el.remove())
})

function mountStyles(): void {
  const style = document.createElement('style')
  style.setAttribute('data-test-xray', '')
  style.textContent =
    // Pause pulse and keep a 200ms grace delay so the parent reveals first, then the Continuation
    // stays visible before a second delay elapses.
    `${BASE_CSS}${stitchCss('purchase')}${stitchCss('stock')}${stitchCss('independent-control')}\n:root { --xr-skeleton-delay: 200ms; --xr-skeleton-transition-duration: 0ms; --xr-skeleton-min-duration: 0ms; --xr-bone-animation: none }\n` +
    '.xr-stock-1 { --xr-iw: 120px; --xr-b: 20px; display: inline-block }\n' +
    '.xr-purchase-1 { --xr-iw: 80px; --xr-b: 24px; display: inline-block }\n' +
    '.xr-product-1 { --xr-iw: 180px; --xr-b: 28px; display: inline-block }\n' +
    '.xr-independent-control-1 { --xr-iw: 100px; --xr-b: 20px; display: inline-block }'
  document.head.appendChild(style)
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

async function waitForVisible(el: Element, timeoutMs = 1000): Promise<void> {
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    if (Number.parseFloat(getComputedStyle(el).opacity) > 0.9) return
    // eslint-disable-next-line no-await-in-loop -- poll animation frames until the grace delay finishes
    await nextFrame()
  }
}

const skeletonImplementations: [string, ComponentType<SkeletonProps<unknown>>][] = [
  ['production', ProdSkeleton],
  ['dev', DevSkeleton],
]

function makeResizePlate(roots: number) {
  return serializePlate({
    v: PLATE_VERSION,
    name: 'resize',
    tree: { kids: Array.from({ length: roots }, () => ({ cls: '1' })) },
    css: '',
  })
}

const resizePlate = makeResizePlate(1)

function mountResize(css = '') {
  mountStyles()
  document.querySelector('style[data-test-xray]')!.textContent +=
    `.xr-resize-1 { height: 80px; ${css} }`
  const host = document.createElement('div')
  host.style.display = 'flow-root'
  host.style.setProperty('--xr-skeleton-delay', '0ms')
  document.body.appendChild(host)
  const root = createRoot(host)
  cleanup = () => {
    act(() => root.unmount())
  }
  async function draw(view: ReactNode) {
    act(() => root.render(view))
    await nextFrame()
  }
  return { host, draw }
}

function block(child: ReactNode = createElement('div', { style: { height: 180 }, tabIndex: 0 })) {
  return createElement('div', { style: { boxSizing: 'content-box', padding: 10 } }, child)
}

function seekResize(boundary: Element, time: number) {
  expect(boundary.hasAttribute('data-xr-resizing')).toBe(true)
  const animations = boundary
    .getAnimations({ subtree: true })
    .filter(
      ({ effect }) =>
        effect instanceof KeyframeEffect &&
        effect.target === boundary &&
        effect.pseudoElement === '::after',
    )
  expect(animations).toHaveLength(1)
  const animation = animations[0]!
  animation.pause()
  animation.currentTime = time
  return animation
}

describe.each(skeletonImplementations)('<Skeleton> space resize (%s)', (_label, Skeleton) => {
  it.each([
    { layout: 'block', roots: 1, start: 80, end: 120 },
    { layout: 'block', roots: 2, start: 160, end: 120 },
    { layout: 'collapsed margins', roots: 1, start: 96, end: 132 },
    { layout: 'flex column', roots: 1, start: 90, end: 140 },
  ])(
    'moves the next sibling in $layout ($roots to 2 roots)',
    async ({ layout, roots, start, end }) => {
      const margins = layout === 'collapsed margins'
      const { host, draw } = mountResize(margins ? 'margin-bottom: 16px' : '')
      host.style.display = 'block'
      if (layout === 'flex column') {
        Object.assign(host.style, { display: 'flex', flexDirection: 'column', gap: '10px' })
      }
      const plate = makeResizePlate(roots)
      const view = (loading: boolean) =>
        createElement(
          Fragment,
          null,
          createElement(
            Skeleton,
            { plate, loading },
            createElement('div', { style: { height: 50 } }),
            createElement('div', { style: { height: 70, marginBottom: margins ? 8 : 0 } }),
          ),
          createElement('div', { style: { height: 10, marginTop: margins ? 12 : 0 } }),
        )
      await draw(view(true))
      const boundary = host.firstElementChild!
      const top = () =>
        host.lastElementChild!.getBoundingClientRect().top - host.getBoundingClientRect().top
      expect(top()).toBe(start)
      await draw(view(false))
      const animation = seekResize(boundary, 0)
      expect(top()).toBe(start)
      expect(Array.from(boundary.children, (el) => el.getBoundingClientRect().height)).toEqual([
        50, 70,
      ])
      animation.currentTime = 100
      expect(top()).toBeGreaterThan(Math.min(start, end))
      expect(top()).toBeLessThan(Math.max(start, end))
      animation.currentTime = 199
      expect(Math.abs(top() - end)).toBeLessThan(1)
      animation.finish()
      await nextFrame()
      expect(top()).toBe(end)
      expect(boundary.hasAttribute('data-xr-resizing')).toBe(false)
    },
  )

  it('distinguishes fractional row edges from overlapping rows', async () => {
    const { host, draw } = mountResize()
    host.style.position = 'absolute'
    host.style.top = '108px'
    const rows = (loading: boolean) =>
      [0, -8].map((marginTop) =>
        createElement(
          Skeleton,
          { key: marginTop, plate: resizePlate, loading },
          createElement('div', { style: { height: 150.033 } }),
          createElement('div', { style: { height: 70, marginTop } }),
        ),
      )
    await draw(rows(true))
    await draw(rows(false))
    seekResize(host.firstElementChild!, 0)
    expect(host.lastElementChild!.getAnimations({ subtree: true })).toHaveLength(0)
  })

  it('resizes siblings independently and releases the focused block immediately', async () => {
    const { host, draw } = mountResize()
    const pair = (loading: boolean) =>
      ['a', 'b'].map((key) =>
        createElement(Skeleton, { key, plate: resizePlate, loading }, block()),
      )
    await draw(pair(true))
    expect(host.offsetHeight).toBe(160)
    await draw(pair(false))
    const first = host.firstElementChild!
    const second = host.lastElementChild!
    seekResize(first, 0)
    const animation = seekResize(second, 100)
    const content = first.firstElementChild!
    expect(content.getBoundingClientRect().height).toBe(200)
    expect(getComputedStyle(content).overflow).toBe('visible')
    expect(getComputedStyle(content).boxSizing).toBe('content-box')
    expect(content.getAnimations()).toHaveLength(0)
    expect(
      second.firstElementChild!.getBoundingClientRect().top - content.getBoundingClientRect().top,
    ).toBe(80)
    const midway = host.offsetHeight - 80
    expect(midway).toBeGreaterThan(80)
    expect(midway).toBeLessThan(200)
    content.querySelector('div')!.focus()
    expect(first.getAnimations({ subtree: true })).toHaveLength(0)
    expect(host.offsetHeight).toBe(200 + midway)
    expect(animation.effect!.getTiming().duration).toBe(200)
    animation.finish()
    await nextFrame()
    expect(host.offsetHeight).toBe(400)
    second.querySelector<HTMLElement>('[tabindex]')!.style.height = '240px'
    expect(host.offsetHeight).toBe(460)
  })

  it('cancels the resize when ready Suspense content suspends again', async () => {
    const { host, draw } = mountResize()
    const pending = new Promise<never>(() => {})
    function Content({ waiting }: { waiting: boolean }) {
      if (waiting) throw pending
      return block()
    }
    const view = (waiting: boolean) =>
      createElement(
        Skeleton,
        { plate: resizePlate, suspense: true },
        createElement(Content, { waiting }),
      )
    await draw(view(true))
    expect(host.offsetHeight).toBe(80)
    await draw(view(false))
    const boundary = host.firstElementChild!
    const animation = seekResize(boundary, 0)
    expect(host.offsetHeight).toBe(80)
    animation.currentTime = 100
    expect(host.offsetHeight).toBeGreaterThan(80)
    expect(host.offsetHeight).toBeLessThan(200)
    await draw(view(true))
    expect(boundary.getAnimations({ subtree: true })).toHaveLength(0)
    expect(boundary.hasAttribute('data-xr-resizing')).toBe(false)
    expect(host.offsetHeight).toBe(80)
    await draw(view(false))
    seekResize(boundary, 0)
    expect(host.offsetHeight).toBe(80)
  })

  it('retargets an active outer resize from its current height when a child reveals', async () => {
    const { host, draw } = mountResize()
    const outer = { ...resizePlate, name: 'outer' }
    const view = (loading: boolean, child: boolean) =>
      createElement(
        Skeleton,
        { plate: outer, loading },
        block(createElement(Skeleton, { plate: resizePlate, loading: child }, block())),
      )
    await draw(view(true, true))
    await draw(view(false, true))
    const boundary = host.firstElementChild!
    seekResize(boundary, 100)
    const midway = host.getBoundingClientRect().height
    expect(midway).toBeGreaterThan(80)
    expect(midway).toBeLessThan(100)
    await draw(view(false, false))
    const animation = seekResize(boundary, 0)
    expect(host.getBoundingClientRect().height).toBeCloseTo(midway, 1)
    expect(boundary.firstElementChild!.getBoundingClientRect().height).toBe(220)
    animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) - 1
    expect(host.offsetHeight).toBeGreaterThan(215)
    animation.finish()
    await nextFrame()
    expect(host.offsetHeight).toBe(220)
  })

  it('animates vertical changes over 4px by default and respects duration overrides', async () => {
    const { host, draw } = mountResize()
    const cases: [string, string, number][] = [
      ['', 'block', 200],
      ['0ms', 'block', 200],
      ['200ms', 'grid', 200],
      ['200ms', 'flex', 200],
      ['200ms', 'block', 84],
      ['350ms', 'flow-root', 85],
    ]
    const view = (loading: boolean) =>
      cases.map(([duration, display, height], key) =>
        createElement(
          'div',
          { key, style: { display, '--xr-skeleton-resize-duration': duration } },
          createElement(
            Skeleton,
            { plate: resizePlate, loading },
            createElement('div', { style: { height } }),
          ),
        ),
      )
    await draw(view(true))
    await draw(view(false))
    const rows = Array.from(host.children)
    expect(rows.map((row) => row.getAnimations({ subtree: true }).length)).toEqual([
      1, 0, 0, 0, 0, 1,
    ])
    expect(seekResize(rows[0]!.firstElementChild!, 0).effect!.getTiming().duration).toBe(200)
    expect(seekResize(rows[5]!.firstElementChild!, 0).effect!.getTiming().duration).toBe(350)
    const top = host.getBoundingClientRect().top
    expect(rows.map((row) => row.getBoundingClientRect().top - top)).toEqual([
      0, 80, 280, 480, 680, 764,
    ])
    expect(host.offsetHeight).toBe(844)
  })
})

describe.each(skeletonImplementations)(
  '<Skeleton> Stitch Continuation (%s)',
  (_environment, Skeleton) => {
    it('distinguishes a ref-only fallback from a live child retained by Suspense', async () => {
      mountStyles()
      const container = document.createElement('div')
      document.body.appendChild(container)
      const root = createRoot(container)
      cleanup = () => {
        act(() => root.unmount())
      }
      const parent = { ...purchasePlate, chunks: [{ r: 'stock' }] }
      function draw(loading: boolean) {
        act(() =>
          root.render(
            createElement(
              Skeleton,
              { plate: parent, suspense: true, loading },
              createElement(Skeleton, { plate: stockPlate, loading: true }),
            ),
          ),
        )
      }
      draw(false)
      const boundary = container.firstElementChild!
      const live = boundary.firstElementChild!
      expect(boundary.matches(ACTIVE)).toBe(false)
      await nextFrame()
      await nextFrame()
      expect(getComputedStyle(live.querySelector('.xr-leaf')!).opacity).toBe('0')
      await waitForVisible(live.querySelector('.xr-leaf')!)
      draw(true)
      expect(boundary.matches(ACTIVE)).toBe(true)
      expect(getComputedStyle(live).display).toBe('none')
      expect(getComputedStyle(boundary.querySelector('[data-xr-stitch] .xr-leaf')!).opacity).toBe(
        '1',
      )
      draw(false)
      expect(boundary.matches(ACTIVE)).toBe(false)
      expect(boundary.firstElementChild).toBe(live)
      expect(getComputedStyle(live).display).toBe('contents')
      expect(getComputedStyle(live.querySelector('.xr-leaf')!).opacity).toBe('1')
    })

    it('restarts its own Reveal after ready content, without leaking captured context', async () => {
      mountStyles()
      const container = document.createElement('div')
      container.className = 'card'
      container.style.fontSize = '19px'
      document.body.appendChild(container)
      const root = createRoot(container)
      cleanup = () => {
        act(() => root.unmount())
      }
      const plate = { ...stockPlate, rootCls: 'xr-stock-context' }
      const style = document.querySelector('style[data-test-xray]')!
      style.textContent += `.card div { transition: opacity 200ms }
        [data-xr-boundary].xr-stock-context${ACTIVE} { font-size: 11px }`
      function draw(loading: boolean) {
        act(() => root.render(createElement(Skeleton, { plate, loading }, 'Ready')))
      }
      draw(false)
      const boundary = container.firstElementChild!
      async function cycle() {
        expect(getComputedStyle(boundary).fontSize).toBe('19px')
        draw(true)
        const bone = boundary.querySelector('.xr-leaf')!
        expect(getComputedStyle(boundary).fontSize).toBe('11px')
        expect(getComputedStyle(bone).opacity).toBe('0')
        await waitForVisible(bone)
        draw(false)
        expect(container.firstElementChild).toBe(boundary)
        expect(getComputedStyle(boundary).fontSize).toBe('19px')
        expect(boundary.getAnimations()).toHaveLength(0)
      }
      await cycle()
      await cycle()
    })

    it('counts an independently suspended child toward a controlled replacement’s hold', () => {
      mountStyles()
      const container = document.createElement('div')
      container.style.setProperty('--xr-skeleton-delay', '250ms')
      container.style.setProperty('--xr-skeleton-min-duration', '300ms')
      document.body.appendChild(container)
      const root = createRoot(container)
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
      cleanup = () => {
        act(() => root.unmount())
        vi.useRealTimers()
      }
      const pending = new Promise<never>(() => {})
      let suspend: () => void
      function Stock() {
        const [waiting, setWaiting] = useState(false)
        suspend = () => setWaiting(true)
        if (waiting) throw pending
        return 'Available'
      }
      function draw(loading?: boolean) {
        const child =
          loading === undefined
            ? createElement(
                Skeleton,
                { key: 'lazy', plate: stockPlate, suspense: true },
                createElement(Stock),
              )
            : createElement(Skeleton, { key: 'controlled', plate: stockPlate, loading }, 'In stock')
        act(() => root.render(createElement(Skeleton, { plate: purchasePlate }, child)))
      }
      function advance(ms: number) {
        act(() => {
          vi.advanceTimersByTime(ms)
        })
      }
      draw()
      expect(container.textContent).toBe('Available')
      act(() => suspend())
      expect(container.querySelector('.xr-stock-1')).not.toBeNull()
      advance(300)
      draw(true)
      advance(50)
      draw(false)
      advance(199)
      expect(container.querySelector('.xr-stock-1')).not.toBeNull()
      advance(1)
      expect(container.textContent).toBe('In stock')
    })

    it.each([
      [100, 200, 200],
      [100, 300, 550],
      [600, 900, 900],
    ])(
      'continues the controlled hold across a swap at %ims with Stock ready at %ims',
      async (swap, ready, release) => {
        mountStyles()
        const container = document.createElement('div')
        container.style.setProperty('--xr-skeleton-delay', '250ms')
        container.style.setProperty('--xr-skeleton-min-duration', '300ms')
        document.body.appendChild(container)
        const root = createRoot(container)
        vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
        cleanup = () => {
          act(() => root.unmount())
          vi.useRealTimers()
        }
        function draw(parent: boolean, stock: boolean) {
          act(() => {
            root.render(
              createElement(
                Skeleton,
                { plate: purchasePlate, loading: parent },
                createElement(Skeleton, { plate: stockPlate, loading: stock }, 'In stock'),
              ),
            )
          })
        }
        function advance(ms: number) {
          act(() => {
            vi.advanceTimersByTime(ms)
          })
        }
        draw(true, true)
        advance(swap)
        draw(false, true)
        expect(container.querySelector('.xr-purchase-1')).toBeNull()
        expect(container.querySelector('.xr-stock-1')).not.toBeNull()
        advance(ready - swap)
        draw(false, false)
        if (release > ready) {
          advance(release - ready - 1)
          expect(container.querySelector('.xr-stock-1')).not.toBeNull()
          advance(1)
        }
        expect(container.textContent).toBe('In stock')

        await nextFrame()
        await nextFrame()
        draw(false, true)
        await nextFrame()
        expect(getComputedStyle(container.querySelector('.xr-stock-1')!).opacity).toBe('0')
        advance(300)
        draw(false, false)
        advance(249)
        expect(container.querySelector('.xr-stock-1')).not.toBeNull()
        advance(1)
        expect(container.textContent).toBe('In stock')
      },
    )

    it('keeps a visible Stitch painted without repeating the grace delay on Continuation while delaying an independent child', async () => {
      mountStyles()
      const host = document.createElement('div')
      // Pure Suspense must release the parent even during a controlled load's hold window.
      host.style.setProperty('--xr-skeleton-min-duration', '5s')
      document.body.appendChild(host)
      const root = createRoot(host)
      cleanup = () => {
        act(() => root.unmount())
      }

      let resolvePrice!: () => void
      let priceReady = false
      const pricePromise = new Promise<void>((resolve) => {
        resolvePrice = () => {
          priceReady = true
          resolve()
        }
      })
      const stockPromise = new Promise<void>(() => {})
      const controlPromise = new Promise<void>(() => {})

      function Stock(): ReactNode {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
        throw stockPromise
      }

      function Independent(): ReactNode {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
        throw controlPromise
      }

      function Purchase() {
        if (!priceReady) {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
          throw pricePromise
        }
        return createElement(
          'div',
          { id: 'purchase-ready' },
          createElement('p', null, '$1,290'),
          createElement(Skeleton, { plate: stockPlate, suspense: true }, createElement(Stock)),
          createElement(
            Skeleton,
            { plate: controlPlate, suspense: true },
            createElement(Independent),
          ),
        )
      }

      await act(async () => {
        root.render(
          createElement(
            Skeleton,
            { plate: purchasePlate, suspense: true },
            createElement(Purchase),
          ),
        )
      })
      await nextFrame()

      expect(host.querySelector('[data-xr-boundary="purchase"] > .xr-purchase-1')).not.toBeNull()
      const stitchedStockLeaf = host.querySelector('[data-xr-root="stock"] .xr-leaf')
      expect(stitchedStockLeaf).not.toBeNull()
      expect(Math.abs(stitchedStockLeaf!.getBoundingClientRect().width - 120)).toBeLessThanOrEqual(
        2,
      )
      await waitForVisible(stitchedStockLeaf!)
      expect(Number.parseFloat(getComputedStyle(stitchedStockLeaf!).opacity)).toBeGreaterThan(0.9)

      // Measure immediately after resolving price to catch a restarted grace delay.
      await act(async () => {
        resolvePrice()
        await pricePromise
      })
      await nextFrame()
      await nextFrame()

      expect(host.querySelector('#purchase-ready')).not.toBeNull()

      const stockRoot = host.querySelector('[data-xr-boundary="stock"]')
      const controlRoot = host.querySelector('[data-xr-boundary="independent-control"]')
      const stockLeaf = stockRoot?.querySelector('.xr-leaf')
      const controlLeaf = controlRoot?.querySelector('.xr-leaf')
      expect(stockRoot).not.toBeNull()
      expect(controlRoot).not.toBeNull()
      expect(stockLeaf).not.toBeNull()
      expect(controlLeaf).not.toBeNull()

      expect(getComputedStyle(stockRoot!).getPropertyValue('--xr-reveal').trim()).toBe('1')
      expect(Number.parseFloat(getComputedStyle(stockLeaf!).opacity)).toBeGreaterThan(0.9)
      expect(Math.abs(stockLeaf!.getBoundingClientRect().width - 120)).toBeLessThanOrEqual(2)

      expect(getComputedStyle(controlRoot!).getPropertyValue('--xr-reveal').trim()).toBe('0')
      expect(Number.parseFloat(getComputedStyle(controlLeaf!).opacity)).toBeLessThan(0.1)
    })

    it('preserves grace and fade when streamed HTML replaces two levels before hydration', async () => {
      mountStyles()
      const container = document.createElement('div')
      container.className = 'card'
      const style = document.querySelector('style[data-test-xray]')!
      style.textContent += '.card div { transition: opacity 200ms }'
      container.style.setProperty('--xr-skeleton-transition-duration', '400ms')
      document.body.appendChild(container)
      const fallback = (plate: Plate) =>
        renderToStaticMarkup(createElement(Skeleton, { plate, loading: true }))
      container.innerHTML = fallback(productPlate)
      const host = container.firstElementChild!
      const opacity = () => Number(getComputedStyle(host.querySelector('.xr-stock-1')!).opacity)
      await nextFrame()
      await nextFrame()
      expect(opacity()).toBe(0)
      // Seek the browser's own transitions so the assertions do not depend on frame rate.
      const transitions = host.getAnimations()
      for (const transition of transitions) {
        transition.pause()
        transition.currentTime = 100
      }
      host.innerHTML = fallback(purchasePlate)
      await nextFrame()
      expect(opacity()).toBe(0)
      for (const transition of transitions) transition.currentTime = 400
      await nextFrame()
      expect(opacity()).toBeCloseTo(0.5, 1)
      host.innerHTML = fallback(stockPlate)
      await nextFrame()
      expect(opacity()).toBeCloseTo(0.5, 1)
      for (const transition of transitions) transition.finish()
      await nextFrame()
      expect(opacity()).toBe(1)
    })

    it('resets just the absent Stitch and isolates a second instance of the same host', async () => {
      mountStyles()
      const container = document.createElement('div')
      document.body.appendChild(container)
      const root = createRoot(container)
      cleanup = () => {
        act(() => root.unmount())
      }
      const pair = {
        ...serializePlate({
          v: PLATE_VERSION,
          name: 'pair',
          tree: { kids: [{ ref: 'purchase' }, { ref: 'independent-control' }] },
          css: '',
        }),
        refs: { purchase: purchasePlate, 'independent-control': controlPlate },
      }
      function draw(stock: boolean, second = false) {
        act(() => {
          root.render(
            createElement(
              'main',
              null,
              createElement(
                Skeleton,
                { plate: pair },
                createElement(Skeleton, { plate: purchasePlate, loading: true }),
                stock && createElement(Skeleton, { plate: controlPlate, loading: true }),
              ),
              second && createElement(Skeleton, { plate: pair, loading: true }),
            ),
          )
        })
      }
      draw(true)
      await nextFrame()
      await nextFrame()
      const first = container.querySelector('.xr-stock-1')!
      await waitForVisible(first)
      expect(getComputedStyle(container.querySelector('.xr-independent-control-1')!).opacity).toBe(
        '1',
      )
      draw(false)
      await nextFrame()
      draw(true, true)
      await nextFrame()
      await nextFrame()
      expect(getComputedStyle(first).opacity).toBe('1')
      expect(getComputedStyle(container.querySelectorAll('.xr-stock-1')[1]!).opacity).toBe('0')
      expect(getComputedStyle(container.querySelector('.xr-independent-control-1')!).opacity).toBe(
        '0',
      )
    })

    it('keeps nested Stitches visible inside a continuing intermediate Skeleton (Product -> Purchase -> Stock)', async () => {
      mountStyles()
      const host = document.createElement('div')
      document.body.appendChild(host)
      const root = createRoot(host)
      cleanup = () => {
        act(() => root.unmount())
      }

      let resolveProduct!: () => void
      let productReady = false
      const productPromise = new Promise<void>((resolve) => {
        resolveProduct = () => {
          productReady = true
          resolve()
        }
      })
      let resolvePurchase!: () => void
      let purchaseReady = false
      const purchasePromise = new Promise<void>((resolve) => {
        resolvePurchase = () => {
          purchaseReady = true
          resolve()
        }
      })
      const stockPromise = new Promise<void>(() => {})

      function Stock(): ReactNode {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
        throw stockPromise
      }

      function Purchase() {
        if (!purchaseReady) {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
          throw purchasePromise
        }
        return createElement(
          'div',
          { id: 'purchase-ready' },
          createElement('p', null, '$1,290'),
          createElement(Skeleton, { plate: stockPlate, suspense: true }, createElement(Stock)),
        )
      }

      function Product() {
        if (!productReady) {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
          throw productPromise
        }
        return createElement(
          'div',
          { id: 'product-ready' },
          createElement('h1', null, 'Curta Type I'),
          createElement(
            Skeleton,
            { plate: purchasePlate, suspense: true },
            createElement(Purchase),
          ),
        )
      }

      await act(async () => {
        root.render(
          createElement(Skeleton, { plate: productPlate, suspense: true }, createElement(Product)),
        )
      })
      await nextFrame()
      await nextFrame()
      const initialStockLeaf = host.querySelector('[data-xr-root="stock"] .xr-leaf')
      expect(initialStockLeaf).not.toBeNull()
      await waitForVisible(initialStockLeaf!)
      expect(Number.parseFloat(getComputedStyle(initialStockLeaf!).opacity)).toBeGreaterThan(0.9)

      await act(async () => {
        resolveProduct()
        await productPromise
      })
      await nextFrame()
      await nextFrame()

      const purchaseRoot = host.querySelector('[data-xr-boundary="purchase"]')
      const nestedStockRoot = host.querySelector('[data-xr-root="stock"]')
      const purchaseLeaf = purchaseRoot?.querySelector(':scope > .xr-leaf, .xr-purchase-1')
      const nestedStockLeaf = nestedStockRoot?.querySelector('.xr-leaf')
      expect(Number.parseFloat(getComputedStyle(purchaseLeaf!).opacity)).toBeGreaterThan(0.9)
      expect(getComputedStyle(nestedStockRoot!).getPropertyValue('--xr-reveal').trim()).toBe('1')
      expect(Number.parseFloat(getComputedStyle(nestedStockLeaf!).opacity)).toBeGreaterThan(0.9)

      await act(async () => {
        resolvePurchase()
        await purchasePromise
      })
      await nextFrame()
      await nextFrame()

      const standaloneStockRoot = host.querySelector('[data-xr-boundary="stock"]')
      const standaloneStockLeaf = standaloneStockRoot?.querySelector('.xr-leaf')
      expect(getComputedStyle(standaloneStockRoot!).getPropertyValue('--xr-reveal').trim()).toBe(
        '1',
      )
      expect(Number.parseFloat(getComputedStyle(standaloneStockLeaf!).opacity)).toBeGreaterThan(0.9)
    })
  },
)
