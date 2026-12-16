// @vitest-environment happy-dom
import { type ComponentType, type ReactNode, StrictMode, Suspense, act } from 'react'
import { createRoot, hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, assert, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'

// The min-duration hold (ADR 0016) now sits in both adapters. The shared-surface
// tests below assert the un-held swap behavior, so pin min-duration to 0 (the
// synchronous-swap path: no timer, content shows the instant loading flips
// false). happy-dom has no real computed `--xr-skeleton-*` tokens anyway. The
// dedicated "min-duration hold" describe block overrides this with a real value
// to exercise the held path.
function mockSkeletonTokens(minDurationMs: number) {
  vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
    () =>
      // eslint-disable-next-line typescript/no-unsafe-type-assertion -- a stub CSSStyleDeclaration; only getPropertyValue is read
      ({
        getPropertyValue: (prop: string) =>
          prop === '--xr-skeleton-min-duration'
            ? `${minDurationMs}ms`
            : prop === '--xr-skeleton-delay'
              ? '250ms'
              : '',
      }) as unknown as CSSStyleDeclaration,
  )
}

import { PLATE_VERSION, type Plate, composeCss } from './plate.ts'
import { serializePlate } from './chunk.ts'
import { Skeleton as ProdSkeleton, type SkeletonProps } from './react.tsx'
import { Skeleton as DevSkeleton } from './react.dev.tsx'
import { MINIMAL, DETAILED, type CapturePolicy } from './presets.ts'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const plate: Plate = serializePlate({
  v: PLATE_VERSION,
  name: 'my-banner',
  tree: { kids: [{ cls: 'flex', kids: [{ leaf: 'text-line' }] }] },
  css: '[data-xr-boundary] .xr-my-banner-flex { display: flex }',
})

const bare: Plate = serializePlate({ v: PLATE_VERSION, name: 'my-banner', tree: null, css: '' })

function defined<T>(value: T | null | undefined, label: string): T {
  if (value == null) throw new Error(`missing ${label}`)
  return value
}

const child: Plate = serializePlate({
  v: PLATE_VERSION,
  name: 'news-feed',
  tree: { kids: [{ cls: 'child1', leaf: 'box' }] },
  css: '',
})
const parent: Plate = {
  ...serializePlate({
    v: PLATE_VERSION,
    name: 'dashboard',
    tree: { kids: [{ cls: 'own', leaf: 'text-line' }, { ref: 'news-feed' }] },
    css: '',
  }),
  refs: { 'news-feed': child },
}

let container: HTMLElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  // Default: synchronous swap (min-duration 0) so loading→false reveals content
  // immediately, matching pre-hold behavior.
  mockSkeletonTokens(0)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  globalThis.__XRAY__ = undefined
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function render(ui: ReactNode) {
  act(() => root.render(ui))
}

// A minimal fake of the dev hook's replay toggle + fixtures store (ADR 0015),
// enough to drive the dev adapter's record/replay seam without the full client.
function installFixtureHook(opts: {
  replayOn?: boolean
  replayMode?: 'prefer' | 'missing-only'
  recordMode?: 'manual' | 'first-ready' | 'always'
  recorded?: Record<string, { data: unknown }>
}): {
  register: Mock<(name: string, data: unknown) => () => void>
  record: Mock<(name: string) => Promise<void>>
  recordAll: Mock<() => Promise<void>>
  recorded: Map<string, { data: unknown }>
  liveData: Map<string, { data: unknown }>
} {
  const recorded = new Map(Object.entries(opts.recorded ?? {}))
  // Mirror the real client's `liveData` registry (client.ts) so the loud-throw
  // contract — `record`/`recordAll` only know names that actually registered —
  // is exercised faithfully: plain-children Skeletons must never register here.
  const liveData = new Map<string, { data: unknown }>()
  const register = vi.fn<(name: string, data: unknown) => () => void>((name, data) => {
    liveData.set(name, { data })
    return () => liveData.delete(name)
  })
  const record = vi.fn<(name: string) => Promise<void>>(async (name) => {
    if (!liveData.has(name)) {
      throw new Error(
        `[xray] cannot record fixture for "${name}": no render-prop \`data\` is in scope.`,
      )
    }
  })
  const recordAll = vi.fn<() => Promise<void>>(async () => {
    await Promise.all([...liveData.keys()].map((name) => record(name)))
  })
  let replayValue = opts.replayOn ?? false
  const listeners = new Set<() => void>()
  globalThis.__XRAY__ = {
    internal: {
      captured: () => undefined,
      replay: {
        get: () => replayValue,
        set: (next: boolean) => {
          replayValue = next
          for (const l of listeners) l()
        },
        subscribe: (onChange: () => void) => {
          listeners.add(onChange)
          return () => listeners.delete(onChange)
        },
      },
      replayMode: opts.replayMode ?? 'prefer',
      recordMode: opts.recordMode ?? 'manual',
      fixtures: {
        register,
        registerSite: () => () => {},
        has: (name: string) => recorded.has(name),
        recordedCount: () => recorded.size,
        status: (name: string) => ({
          participates: liveData.has(name),
          recordable: liveData.has(name),
          recorded: recorded.has(name),
          replaying: replayValue && recorded.has(name),
        }),
        read: (name: string) => recorded.get(name),
        record,
        recordAll,
        seed: () => {},
        subscribe: (onChange: () => void) => {
          listeners.add(onChange)
          return () => listeners.delete(onChange)
        },
      },
    },
  }
  return { register, record, recordAll, recorded, liveData }
}

// Rendering is identical for both adapters when no dev client is installed —
// the dev adapter only adds behavior once `__XRAY__` is present. Run the shared
// surface against both so the production adapter is held to the same contract.
describe.each([
  ['production', ProdSkeleton],
  ['dev', DevSkeleton],
] as [string, ComponentType<SkeletonProps>][])('Skeleton (%s)', (_label, Skeleton) => {
  it('renders the plate while loading, children unmounted (no inline <style>)', () => {
    render(
      <Skeleton plate={plate} loading>
        <p id="content">real</p>
      </Skeleton>,
    )
    expect(container.querySelector('#content')).toBeNull()
    const skeletonRoot = container.querySelector('[data-xr-boundary="my-banner"]')
    expect(skeletonRoot).not.toBeNull()
    expect(skeletonRoot?.hasAttribute('aria-hidden')).toBe(false)
    expect(skeletonRoot?.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
    expect(skeletonRoot?.querySelector('.xr-leaf')).not.toBeNull()
    // the leaf carries its kind modifier so text/media/box can be themed apart
    expect(skeletonRoot?.querySelector('.xr-leaf-text-line')).not.toBeNull()
    // Two-artifact contract: a plugin plate carries no css and the adapter
    // injects none — styling is entirely the Vite CSS pipeline's job.
    expect(skeletonRoot?.querySelector('style')).toBeNull()
  })

  it('keeps a leaf boundary across swaps and hides only the loading Bones', () => {
    const cards = serializePlate({
      v: PLATE_VERSION,
      name: 'cards',
      tree: { kids: [{ leaf: 'media' }, { leaf: 'text-line' }] },
      css: '',
    })
    const view = (loading: boolean) => (
      <Skeleton plate={cards} loading={loading}>
        <button>Open</button>
      </Skeleton>
    )
    render(view(false))
    const boundary = container.firstElementChild
    assert(boundary instanceof HTMLDivElement)
    expect(boundary.getAttribute('data-xr-boundary')).toBe('cards')
    expect(boundary.style.display).toBe('contents')
    expect(boundary.firstElementChild?.localName).toBe('button')

    render(view(true))
    expect(container.firstElementChild).toBe(boundary)
    expect(container.querySelector('[data-xr-root], [data-xr-host]')).toBeNull()
    expect(boundary.hasAttribute('aria-hidden')).toBe(false)
    expect(boundary.children).toHaveLength(2)
    for (const bone of boundary.children) {
      expect(bone.matches('.xr-node.xr-leaf[aria-hidden="true"]')).toBe(true)
    }

    render(view(false))
    expect(container.firstElementChild).toBe(boundary)
    expect(boundary.firstElementChild?.localName).toBe('button')
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
  })

  it('hides a raw HTML chunk inside a display:contents piece', () => {
    const raw: Plate = { v: PLATE_VERSION, name: 'raw', chunks: ['<div class="xr-node"></div>'] }
    render(<Skeleton plate={raw} loading />)
    const piece = container.querySelector<HTMLElement>(
      '[data-xr-boundary="raw"] > div[data-xr-piece]',
    )
    expect(piece?.style.display).toBe('contents')
    expect(piece?.getAttribute('aria-hidden')).toBe('true')
    expect(piece?.querySelector('.xr-node')).not.toBeNull()
  })

  it('injects the explicit css prop for a runtime-captured plate (vanilla-core path)', () => {
    // A `core.ts` `captureElement` consumer composes the css themselves
    // (`composeCss(css)`) and hands it to the adapter — the ONE inline-styling
    // path under the two-artifact contract (ADR 0026).
    render(
      <Skeleton
        plate={plate}
        css={composeCss('[data-xr-boundary] .xr-flex { display: flex }')}
        loading
      >
        <p id="content">real</p>
      </Skeleton>,
    )
    const skeletonRoot = container.querySelector('[data-xr-boundary="my-banner"]')
    const styleText = skeletonRoot?.querySelector('style')?.textContent ?? ''
    expect(styleText).toContain('display: flex')
    expect(styleText).toContain('@keyframes xr-pulse')
  })

  it('neutralizes a </style> raw-text break-out in a corrupt css prop', () => {
    const evil: Plate = serializePlate({
      v: PLATE_VERSION,
      name: 'evil',
      tree: { kids: [{ leaf: 'text-line' }] },
      css: '',
    })
    render(
      <Skeleton
        plate={evil}
        css={'.x { width: 1px }</style><img src=x onerror="globalThis.__xrPwned=1">'}
        loading
      >
        <p>real</p>
      </Skeleton>,
    )
    const skeletonRoot = container.querySelector('[data-xr-boundary="evil"]')
    // The injected <img> must NOT have escaped into the DOM as a real element.
    expect(skeletonRoot?.querySelector('img')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    // The literal terminator text stays inside the <style>, harmless.
    const styleText = skeletonRoot?.querySelector('style')?.textContent ?? ''
    expect(styleText).toContain('width: 1px')
  })

  it('renders the fallback while loading when nothing is captured yet', () => {
    render(
      <Skeleton plate={bare} loading fallback={<span id="spin" />}>
        <p id="content">real</p>
      </Skeleton>,
    )
    expect(container.querySelector('[data-xr-boundary="my-banner"] > #spin')).not.toBeNull()
    expect(container.querySelector('#content')).toBeNull()
    expect(container.querySelector('[data-xr-root]')).toBeNull()
  })

  it('renders ready children without a browser client', () => {
    render(
      <Skeleton plate={plate} loading={false}>
        <p id="content">real</p>
      </Skeleton>,
    )
    expect(container.querySelector('#content')).not.toBeNull()
    expect(container.querySelector('[data-xr-root]')).toBeNull()
    expect(container.querySelector('[data-xr-boundary="my-banner"] > #content')).not.toBeNull()
  })

  it('acts as a suspense boundary when opted in', () => {
    render(
      <Skeleton plate={plate} suspense>
        <p id="content">real</p>
      </Skeleton>,
    )
    expect(container.querySelector('#content')).not.toBeNull()
  })

  it('shows the skeleton as the suspense fallback while suspended', async () => {
    let resolve!: () => void
    const gate = new Promise<void>((r) => {
      resolve = r
    })
    let ready = false
    function Suspends() {
      if (!ready) throw gate
      return <p id="content">real</p>
    }
    render(
      <Suspense>
        <Skeleton plate={plate} suspense>
          <Suspends />
        </Skeleton>
      </Suspense>,
    )
    const boundary = defined(container.firstElementChild, 'Suspense boundary')
    expect(boundary.getAttribute('data-xr-boundary')).toBe('my-banner')
    expect(boundary.firstElementChild?.matches('.xr-node[aria-hidden="true"]')).toBe(true)
    expect(container.querySelector('#content')).toBeNull()

    ready = true
    resolve()
    await act(async () => {
      await gate
    })
    expect(container.firstElementChild).toBe(boundary)
    expect(boundary.firstElementChild?.id).toBe('content')
    expect(container.querySelector('.xr-node')).toBeNull()
  })

  it('shows the skeleton while loading even in suspense mode — loading gates mount (ADR 0002 amended)', () => {
    render(
      <Skeleton plate={plate} suspense loading>
        <p id="content">real</p>
      </Skeleton>,
    )
    // `loading` and `suspense` are orthogonal and compose: `loading` gates whether
    // the children MOUNT, so the skeleton shows and the children never render even
    // with suspense opted in. (Before the amendment, suspense mode dropped `loading`
    // and mounted the children — the data-loading skeleton never showed for a
    // non-suspending data layer.)
    expect(container.querySelector('[data-xr-boundary="my-banner"] > .xr-node')).not.toBeNull()
    expect(container.querySelector('#content')).toBeNull()
  })

  it('renders children in suspense mode once loading is false', () => {
    render(
      <Skeleton plate={plate} suspense loading={false}>
        <p id="content">real</p>
      </Skeleton>,
    )
    expect(container.querySelector('#content')).not.toBeNull()
  })

  it('keeps the plate as ONE Suspense fallback across the data-loading phase and a suspending child (no remount flicker)', async () => {
    let resolve!: () => void
    const gate = new Promise<void>((r) => {
      resolve = r
    })
    let ready = false
    function LazyChild() {
      if (!ready) throw gate
      return <p id="content">real</p>
    }

    // Data phase: `loading` makes the internal suspender throw → the plate shows as
    // the Suspense fallback; the child is never committed.
    render(
      <Skeleton plate={plate} suspense loading>
        <LazyChild />
      </Skeleton>,
    )
    const bone = defined(
      container.querySelector('[data-xr-boundary="my-banner"] > .xr-node'),
      'fallback Bone',
    )
    expect(container.querySelector('#content')).toBeNull()

    // Chunk phase: data is ready (loading=false) but the child still suspends. The
    // SAME Suspense fallback (the plate) keeps showing — the old code would have
    // remounted here (top-level skeleton -> Suspense-fallback skeleton).
    render(
      <Skeleton plate={plate} suspense loading={false}>
        <LazyChild />
      </Skeleton>,
    )
    expect(container.querySelector('.xr-node')).toBe(bone)
    expect(container.querySelector('#content')).toBeNull()

    // Child resolves → content, plate gone.
    ready = true
    resolve()
    await act(async () => {
      await gate
    })
    expect(container.querySelector('#content')).not.toBeNull()
    expect(container.querySelector('.xr-node')).toBeNull()
  })

  it('mounts the referenced child plate at a stitch (static refs)', () => {
    render(<Skeleton plate={parent} loading />)
    // The parent's own leaf renders…
    expect(
      container.querySelector('[data-xr-boundary="dashboard"] > .xr-dashboard-own'),
    ).not.toBeNull()
    // …and the stitch mounts the child plate's own root + leaf.
    const childRoot = container.querySelector(
      '[data-xr-boundary="dashboard"] > .xr-root[data-xr-root="news-feed"][data-xr-stitch]',
    )
    expect(childRoot?.getAttribute('data-xr-boundary')).toBe('news-feed')
    expect(childRoot?.getAttribute('aria-hidden')).toBe('true')
    expect(childRoot?.querySelector('.xr-news-feed-child1')).not.toBeNull()
  })

  it('emits no <style> anywhere in a stitched tree (styling is the CSS pipeline’s job)', () => {
    // Two-artifact contract: plates are tree-only, so neither the parent nor
    // the stitched child injects any inline css — BASE_CSS + plate rules reach
    // the page via `virtual:xray/base.css` / `virtual:xray/plates/<name>.css`
    // (deduped by module identity: that is the once-per-page mechanism now).
    render(<Skeleton plate={parent} loading />)
    expect(container.querySelectorAll('style')).toHaveLength(0)
  })

  it('the css prop styles the OUTERMOST root only, never a nested stitch', () => {
    render(<Skeleton plate={parent} css={composeCss('')} loading />)
    const styles = Array.from(container.querySelectorAll('style'))
    expect(styles).toHaveLength(1)
    expect(styles[0]?.textContent).toContain('@keyframes xr-pulse')
    const childRoot = container.querySelector('[data-xr-root="news-feed"]')
    expect(childRoot?.querySelector('style')).toBeNull()
  })

  it('renders nothing at a stitch whose child plate is missing', () => {
    const orphan: Plate = serializePlate({
      v: PLATE_VERSION,
      name: 'dashboard',
      tree: { kids: [{ ref: 'never-captured' }] },
      css: '',
    })
    render(<Skeleton plate={orphan} loading />)
    expect(container.querySelector('[data-xr-boundary="dashboard"]')).not.toBeNull()
    expect(container.querySelector('[data-xr-root="never-captured"]')).toBeNull()
  })
})

describe('Skeleton (dev) — capture', () => {
  it('cancels queued capture if loading restarts before the microtask runs', async () => {
    const captured = vi.fn(() => undefined)
    globalThis.__XRAY__ = { internal: { captured } }
    render(
      <DevSkeleton plate={plate}>
        <p>real</p>
      </DevSkeleton>,
    )
    render(<DevSkeleton plate={plate} loading />)
    await Promise.resolve()
    expect(captured).not.toHaveBeenCalled()
  })

  it('disposes capture while Suspense hides ready content and resumes on the same host', async () => {
    const dispose = vi.fn()
    const captured = vi.fn((_name: string, _el: Element) => dispose)
    globalThis.__XRAY__ = { internal: { captured } }
    const pending = Promise.withResolvers<void>()
    let ready = true
    function Content() {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
      if (!ready) throw pending.promise
      return <article>Real content</article>
    }
    const view = () => (
      <DevSkeleton plate={parent} suspense>
        <Content />
      </DevSkeleton>
    )
    await act(async () => root.render(view()))
    const host = container.firstElementChild
    expect(captured.mock.calls[0]?.[1]).toBe(host)
    ready = false
    await act(async () => root.render(view()))
    expect(host?.querySelector('.xr-dashboard-own')).not.toBeNull()
    expect(dispose).toHaveBeenCalledOnce()
    await act(async () => {
      ready = true
      pending.resolve()
      await pending.promise
    })
    expect(captured.mock.calls[1]?.[1]).toBe(host)
    expect(host?.querySelector('.xr-dashboard-own')).toBeNull()
  })

  it('notifies the capture hook when content becomes ready, and disposes on unmount', async () => {
    const dispose = vi.fn()
    const captured = vi.fn<(name: string, el: Element, opts?: { delay?: number }) => () => void>(
      () => dispose,
    )
    globalThis.__XRAY__ = { internal: { captured } }

    render(
      <DevSkeleton plate={plate} loading>
        <p>real</p>
      </DevSkeleton>,
    )
    expect(captured).not.toHaveBeenCalled()

    const walker = { element: () => ({ type: 'keep' as const }) }
    const ready = (policy: CapturePolicy) => (
      <DevSkeleton
        plate={plate}
        capture={{
          ...policy,
          delay: 50,
          walker,
          collect: { maxDepth: 5 },
          crop: { width: '80vw' },
        }}
      >
        <p>real</p>
      </DevSkeleton>
    )
    render(ready(MINIMAL))
    expect(captured).not.toHaveBeenCalled()
    render(ready(MINIMAL))
    await Promise.resolve()
    expect(captured).toHaveBeenCalledTimes(1)
    const [name, el, opts] = defined(captured.mock.calls[0], 'capture call')
    expect(name).toBe('my-banner')
    expect(el).toBe(container.firstElementChild)
    expect(el.querySelector('p')).not.toBeNull()
    expect(opts).toMatchObject({
      ...MINIMAL,
      delay: 50,
      walker,
      collect: { maxDepth: 5 },
      crop: { width: '80vw' },
    })

    render(ready(DETAILED))
    expect(dispose).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    expect(captured.mock.calls[1]?.[2]).toMatchObject(DETAILED)
    render(<div />)
    expect(dispose).toHaveBeenCalledTimes(2)
  })

  it('ignores the capture hook in production', async () => {
    const captured = vi.fn(() => undefined)
    globalThis.__XRAY__ = { internal: { captured } }
    render(
      <ProdSkeleton plate={plate} loading={false}>
        <p id="content">real</p>
      </ProdSkeleton>,
    )
    expect(container.querySelector('#content')).not.toBeNull()
    await Promise.resolve()
    expect(captured).not.toHaveBeenCalled()
    expect(container.querySelector('[data-xr-boundary="my-banner"] > #content')).not.toBeNull()
  })
})

// The additive render-prop children form: `({ data, ref }) => ReactNode`, called
// at loading=false with `data` passed through verbatim (ADR 0014). `data` and the
// plain-children path are shared by both adapters.
describe.each([
  ['production', ProdSkeleton],
  ['dev', DevSkeleton],
] as [string, ComponentType<SkeletonProps<unknown>>][])(
  'Skeleton render-prop data (%s)',
  (_label, Skeleton) => {
    it('calls the render prop with the verbatim data once ready', () => {
      render(
        <Skeleton plate={plate} loading={false} data={{ id: 7 }}>
          {({ data }) => <p id="content">{JSON.stringify(data)}</p>}
        </Skeleton>,
      )
      expect(container.querySelector('#content')?.textContent).toBe('{"id":7}')
    })

    it('passes null data through (data presence is not folded into readiness)', () => {
      render(
        <Skeleton plate={plate} loading={false} data={null}>
          {({ data }) => <p id="content">{data === null ? 'null' : 'other'}</p>}
        </Skeleton>,
      )
      expect(container.querySelector('#content')?.textContent).toBe('null')
    })

    it('does not call the render prop while loading', () => {
      const fn = vi.fn(() => <p id="content">real</p>)
      render(
        <Skeleton plate={plate} loading data={1}>
          {fn}
        </Skeleton>,
      )
      expect(fn).not.toHaveBeenCalled()
      expect(container.querySelector('#content')).toBeNull()
    })
  },
)

describe('Skeleton render-prop (dev, root="manual")', () => {
  it('writes the boundary marker onto the consumer element and registers it as the capture root', () => {
    const dispose = vi.fn()
    const captured = vi.fn<(name: string, el: Element, opts?: { delay?: number }) => () => void>(
      () => dispose,
    )
    globalThis.__XRAY__ = { internal: { captured } }

    render(
      <DevSkeleton
        plate={plate}
        root="manual"
        loading={false}
        capture={{ ...DETAILED, delay: 20 }}
        data={{ id: 9 }}
      >
        {({ data, ref }) => (
          <section id="content" ref={ref}>
            {data.id}
          </section>
        )}
      </DevSkeleton>,
    )

    const host = container.querySelector('#content')
    assert(host, 'render-prop content should mount')
    // No display:contents wrapper — the consumer's element carries the marker.
    expect(host.getAttribute('data-xr-boundary')).toBe('my-banner')
    expect(container.querySelector('div[style]')).toBeNull()
    expect(captured).toHaveBeenCalledTimes(1)
    const call = captured.mock.calls[0]
    assert(call, 'capture call should be recorded')
    const [name, el, opts] = call
    expect(name).toBe('my-banner')
    expect(el).toBe(host)
    expect(opts).toMatchObject({ ...DETAILED, delay: 20, mode: 'manual' })

    render(<div />)
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('console.errors when the ref is never spread (capture would leak into the parent)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const captured = vi.fn(() => undefined)
    globalThis.__XRAY__ = { internal: { captured } }

    render(
      <DevSkeleton plate={plate} root="manual" loading={false}>
        {() => <section id="content">forgot the ref</section>}
      </DevSkeleton>,
    )

    expect(container.querySelector('#content')).not.toBeNull()
    expect(captured).not.toHaveBeenCalled()
    expect(container.querySelector('[data-xr-boundary]')).toBeNull()
    expect(spy).toHaveBeenCalledTimes(1)
    const errCall = spy.mock.calls[0]
    assert(errCall, 'console.error should have been called')
    expect(errCall[0]).toContain('root="manual"')
    expect(errCall[0]).toContain('my-banner')
    spy.mockRestore()
  })
})

describe('Skeleton render-prop (dev, root="auto")', () => {
  it('hydrates server content in place when only the browser has a capture client', async () => {
    const ui = (
      <DevSkeleton plate={plate} suspense>
        <p>real</p>
      </DevSkeleton>
    )
    act(() => root.unmount())
    container.innerHTML = renderToString(ui)
    const content = container.querySelector('p')
    const captured = vi.fn(() => undefined)
    globalThis.__XRAY__ = { internal: { captured } }
    const onRecoverableError = vi.fn()
    await act(async () => {
      root = hydrateRoot(container, ui, { onRecoverableError })
    })
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(container.querySelector('p')).toBe(content)
    expect(captured).toHaveBeenCalledOnce()
  })

  it('renders the render-prop result inside the display:contents boundary wrapper', async () => {
    const captured = vi.fn(() => undefined)
    globalThis.__XRAY__ = { internal: { captured } }
    render(
      <DevSkeleton plate={plate} loading={false} data={{ id: 3 }}>
        {({ data }) => <p id="content">{data.id}</p>}
      </DevSkeleton>,
    )
    // The wrapper still carries the marker; the consumer's element does not.
    const wrapper = container.querySelector<HTMLElement>('[data-xr-boundary="my-banner"]')
    assert(wrapper, 'auto root should keep its display:contents boundary wrapper')
    expect(wrapper.style.display).toBe('contents')
    expect(wrapper.querySelector('#content')?.textContent).toBe('3')
    expect(container.querySelector('#content')?.getAttribute('data-xr-boundary')).toBeNull()
    await Promise.resolve()
    expect(captured).toHaveBeenCalledTimes(1)
  })

  it('keeps the production render prop inside the boundary without capturing', async () => {
    const captured = vi.fn(() => undefined)
    globalThis.__XRAY__ = { internal: { captured } }
    render(
      <ProdSkeleton plate={plate} loading={false} data={{ id: 1 }}>
        {({ data }) => <p id="content">{data.id}</p>}
      </ProdSkeleton>,
    )
    expect(container.querySelector('#content')?.textContent).toBe('1')
    await Promise.resolve()
    expect(captured).not.toHaveBeenCalled()
    expect(container.querySelector('[data-xr-boundary="my-banner"] > #content')).not.toBeNull()
  })
})

describe('Skeleton fixtures (dev, ADR 0015)', () => {
  it('registers the live data for recording at loading=false', () => {
    const { register } = installFixtureHook({})
    render(
      <DevSkeleton plate={plate} loading={false} data={{ id: 7 }}>
        {({ data }) => <p id="content">{data.id}</p>}
      </DevSkeleton>,
    )
    expect(register).toHaveBeenCalledWith('my-banner', { id: 7 })
    // No auto-record in manual mode.
    expect(container.querySelector('#content')?.textContent).toBe('7')
  })

  it('replays the recorded fixture in place of live data when Replay is on (prefer)', () => {
    installFixtureHook({ replayOn: true, recorded: { 'my-banner': { data: { id: 99 } } } })
    render(
      <DevSkeleton plate={plate} loading={false} data={{ id: 1 }}>
        {({ data }) => <p id="content">{data.id}</p>}
      </DevSkeleton>,
    )
    // The render prop saw the fixture, not the live data.
    expect(container.querySelector('#content')?.textContent).toBe('99')
  })

  it('does not replay when Replay is off, even with a fixture present', () => {
    installFixtureHook({ replayOn: false, recorded: { 'my-banner': { data: { id: 99 } } } })
    render(
      <DevSkeleton plate={plate} loading={false} data={{ id: 1 }}>
        {({ data }) => <p id="content">{data.id}</p>}
      </DevSkeleton>,
    )
    expect(container.querySelector('#content')?.textContent).toBe('1')
  })

  it('missing-only replays only when live data is nullish (missing ≡ nullish)', () => {
    // Present (non-nullish, even empty) → live data wins.
    installFixtureHook({
      replayOn: true,
      replayMode: 'missing-only',
      recorded: { 'my-banner': { data: { id: 99 } } },
    })
    render(
      <DevSkeleton plate={plate} loading={false} data={{ id: 5 }}>
        {({ data }) => <p id="content">{data?.id ?? 'none'}</p>}
      </DevSkeleton>,
    )
    expect(container.querySelector('#content')?.textContent).toBe('5')

    // Nullish live data → fixture fills in.
    installFixtureHook({
      replayOn: true,
      replayMode: 'missing-only',
      recorded: { 'my-banner': { data: { id: 99 } } },
    })
    render(
      <DevSkeleton<{ id: number } | null> plate={plate} loading={false} data={null}>
        {({ data }) => <p id="content">{data?.id ?? 'none'}</p>}
      </DevSkeleton>,
    )
    expect(container.querySelector('#content')?.textContent).toBe('99')
  })

  it('auto-records on first-ready only when no fixture exists yet', () => {
    const { record } = installFixtureHook({ recordMode: 'first-ready' })
    render(
      <DevSkeleton plate={plate} loading={false} data={{ id: 1 }}>
        {({ data }) => <p id="content">{data.id}</p>}
      </DevSkeleton>,
    )
    expect(record).toHaveBeenCalledWith('my-banner')

    // With a fixture already present, first-ready records nothing.
    const second = installFixtureHook({
      recordMode: 'first-ready',
      recorded: { 'my-banner': { data: { id: 1 } } },
    })
    render(
      <DevSkeleton plate={plate} loading={false} data={{ id: 1 }}>
        {({ data }) => <p id="content">{data.id}</p>}
      </DevSkeleton>,
    )
    expect(second.record).not.toHaveBeenCalled()
  })

  it('a plain-children Skeleton never registers, is not recorded, and record() throws loudly', async () => {
    // Only the render-prop form is the `data` seam (ADR 0014/0015). A plain-children
    // Skeleton has no `data`, so it must NOT register: recordAll() writes nothing for
    // it, and record(name) for its never-registered name throws the loud "no
    // render-prop data" error. (Against the unfixed path, useFixtureData registered
    // unconditionally — `{ data: undefined }` — so this name WOULD appear in
    // liveData, recordAll would record it, and the throw would not fire.)
    const { register, recordAll, record, liveData } = installFixtureHook({})
    render(
      <DevSkeleton plate={plate} loading={false}>
        <p id="content">plain</p>
      </DevSkeleton>,
    )
    expect(container.querySelector('#content')?.textContent).toBe('plain')
    // Never registered: the live store has no entry for this name.
    expect(register).not.toHaveBeenCalled()
    expect(liveData.has('my-banner')).toBe(false)
    // The HUD "Record fixture" sweep writes nothing for a plain-children Skeleton.
    await recordAll()
    expect(record).not.toHaveBeenCalled()
    // The store contract is restored: recording it by name throws loudly.
    await expect(record('my-banner')).rejects.toThrow(/no render-prop `data` is in scope/)
  })

  it('a render-prop Skeleton with data={undefined} still registers and records', () => {
    // `data={undefined}` is still the render-prop seam: it must participate exactly
    // like any other render prop (register the live `undefined`, auto-record per
    // mode). The gate keys off the children form, NOT off `data !== undefined`.
    const { register, record } = installFixtureHook({ recordMode: 'first-ready' })
    render(
      <DevSkeleton plate={plate} loading={false} data={undefined}>
        {({ data }) => <p id="content">{data === undefined ? 'undef' : 'other'}</p>}
      </DevSkeleton>,
    )
    expect(container.querySelector('#content')?.textContent).toBe('undef')
    expect(register).toHaveBeenCalledWith('my-banner', undefined)
    expect(record).toHaveBeenCalledWith('my-banner')
  })
})

describe('light box (dev toggle)', () => {
  it('renders the skeleton in place of ready content while light box is on, and back', () => {
    let value = false
    const listeners = new Set<() => void>()
    globalThis.__XRAY__ = {
      internal: {
        captured: () => undefined,
        lightbox: {
          get: () => value,
          set: (next: boolean) => {
            value = next
            for (const listener of listeners) listener()
          },
          subscribe: (onChange: () => void) => {
            listeners.add(onChange)
            return () => listeners.delete(onChange)
          },
        },
      },
    }

    render(
      <DevSkeleton plate={plate} loading={false}>
        <p id="content">real</p>
      </DevSkeleton>,
    )
    const boundary = defined(container.firstElementChild, 'Light Box boundary')
    expect(boundary.firstElementChild?.id).toBe('content')

    act(() => globalThis.__XRAY__?.internal.lightbox?.set(true))
    expect(container.firstElementChild).toBe(boundary)
    expect(container.querySelector('#content')).toBeNull()
    expect(container.querySelector('[data-xr-boundary="my-banner"] > .xr-node')).not.toBeNull()

    act(() => globalThis.__XRAY__?.internal.lightbox?.set(false))
    expect(container.firstElementChild).toBe(boundary)
    expect(container.querySelector('#content')).not.toBeNull()
    expect(container.querySelector('.xr-node')).toBeNull()
  })

  it('keeps the presence registration through Light Box, and disposes it only on unmount', () => {
    // Presence keeps the HUD row and Light Box shortcut active while capture is paused.
    const disposeMounted = vi.fn()
    const mounted = vi.fn<(name: string, el?: () => Element | null) => () => void>(
      () => disposeMounted,
    )
    let value = false
    const listeners = new Set<() => void>()
    globalThis.__XRAY__ = {
      internal: {
        captured: () => undefined,
        mounted,
        lightbox: {
          get: () => value,
          set: (next: boolean) => {
            value = next
            for (const listener of listeners) listener()
          },
          subscribe: (onChange: () => void) => {
            listeners.add(onChange)
            return () => listeners.delete(onChange)
          },
        },
      },
    }

    render(
      <DevSkeleton plate={plate} loading={false}>
        <p id="content">real</p>
      </DevSkeleton>,
    )
    expect(mounted).toHaveBeenCalledWith('my-banner', expect.any(Function))

    act(() => globalThis.__XRAY__?.internal.lightbox?.set(true))
    expect(disposeMounted).not.toHaveBeenCalled()
    const resolve = mounted.mock.calls[0]?.[1]
    expect(resolve?.()).toBe(container.querySelector('[data-xr-boundary="my-banner"]'))

    act(() => globalThis.__XRAY__?.internal.lightbox?.set(false))
    expect(disposeMounted).not.toHaveBeenCalled()

    act(() => root.unmount())
    expect(disposeMounted).toHaveBeenCalledTimes(1)
  })

  it('reports stitch presence whenever the skeleton shows — loading and Light Box alike', () => {
    // The stitched plates' bones are on the page while the parent's skeleton
    // shows; the report keeps them in the HUD's list (stitch-only rows). Keyed on
    // BOTH show paths: `showSkeleton` (loading) and the Light Box override.
    const disposeStitched = vi.fn()
    const stitched = vi.fn<(parent: string, names: readonly string[]) => () => void>(
      () => disposeStitched,
    )
    let value = false
    const listeners = new Set<() => void>()
    globalThis.__XRAY__ = {
      internal: {
        captured: () => undefined,
        stitched,
        lightbox: {
          get: () => value,
          set: (next: boolean) => {
            value = next
            for (const listener of listeners) listener()
          },
          subscribe: (onChange: () => void) => {
            listeners.add(onChange)
            return () => listeners.delete(onChange)
          },
        },
      },
    }

    // Loading: the parent skeleton shows, its stitch reports.
    render(
      <DevSkeleton plate={parent} loading>
        <p id="content">real</p>
      </DevSkeleton>,
    )
    expect(stitched).toHaveBeenCalledWith('dashboard', ['news-feed'])

    // Content ready: the report disposes with the skeleton.
    render(
      <DevSkeleton plate={parent} loading={false}>
        <p id="content">real</p>
      </DevSkeleton>,
    )
    expect(disposeStitched).toHaveBeenCalledTimes(1)

    // Light Box: the skeleton shows again WITHOUT loading — the reported bug path.
    act(() => globalThis.__XRAY__?.internal.lightbox?.set(true))
    expect(stitched).toHaveBeenCalledTimes(2)
    act(() => globalThis.__XRAY__?.internal.lightbox?.set(false))
    expect(disposeStitched).toHaveBeenCalledTimes(2)
  })

  it('reports stitch presence while a <Skeleton suspense> boundary is suspended', () => {
    const disposeStitched = vi.fn()
    const stitched = vi.fn<(parent: string, names: readonly string[]) => () => void>(
      () => disposeStitched,
    )
    globalThis.__XRAY__ = {
      internal: {
        captured: () => undefined,
        stitched,
      },
    }
    const pending = new Promise<void>(() => {})
    function Suspended(): ReactNode {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Suspense protocol.
      throw pending
    }

    render(
      <DevSkeleton plate={parent} suspense>
        <Suspended />
      </DevSkeleton>,
    )
    expect(stitched).toHaveBeenCalledWith('dashboard', ['news-feed'])
    expect(disposeStitched).not.toHaveBeenCalled()

    act(() => root.render(<div />))
    expect(disposeStitched).toHaveBeenCalledTimes(1)
  })
})

describe('live plate store (dev hot-swap without remount)', () => {
  it('renders the store plate over the prop, and updates in place', () => {
    const live = new Map<string, Plate>()
    const listeners = new Map<string, Set<() => void>>()
    globalThis.__XRAY__ = {
      internal: {
        captured: () => undefined,
        plates: {
          get: (name) => live.get(name),
          subscribe: (name, cb) => {
            const set = listeners.get(name) ?? new Set()
            listeners.set(name, set)
            set.add(cb)
            return () => set.delete(cb)
          },
          seed: (name, seeded) => {
            if (!live.has(name)) live.set(name, seeded)
          },
        },
        updatePlate: (name, next) => {
          live.set(name, next)
          for (const cb of listeners.get(name) ?? []) cb()
          return true
        },
      },
    }

    render(
      <DevSkeleton plate={plate} loading>
        <p>real</p>
      </DevSkeleton>,
    )
    // Initially the store is empty → the prop plate renders (its `.xr-my-banner-flex` node).
    expect(container.querySelector('.xr-my-banner-flex')).not.toBeNull()
    expect(container.querySelector('.xr-my-banner-fresh')).toBeNull()

    // A capture lands: the store plate renders in place, no remount.
    const fresh: Plate = serializePlate({
      v: PLATE_VERSION,
      name: 'my-banner',
      tree: { kids: [{ cls: 'fresh', leaf: 'box' }] },
      css: '',
    })
    act(() => {
      globalThis.__XRAY__?.internal.updatePlate?.('my-banner', fresh)
    })
    expect(container.querySelector('.xr-my-banner-fresh')).not.toBeNull()
    expect(container.querySelector('.xr-my-banner-flex')).toBeNull()
  })
})

function installStore() {
  const live = new Map<string, Plate>()
  const listeners = new Map<string, Set<() => void>>()
  globalThis.__XRAY__ = {
    internal: {
      captured: () => undefined,
      plates: {
        get: (name) => live.get(name),
        subscribe: (name, cb) => {
          const set = listeners.get(name) ?? new Set()
          listeners.set(name, set)
          set.add(cb)
          return () => set.delete(cb)
        },
        seed: (name, seeded) => {
          if (!live.has(name)) live.set(name, seeded)
        },
      },
      updatePlate: (name, next) => {
        live.set(name, next)
        for (const cb of listeners.get(name) ?? []) cb()
        return true
      },
    },
  }
}

describe('stitches — store hot-swap (dev)', () => {
  it('resolves a stitch from the live store (seeded from refs) and hot-swaps it in place', () => {
    installStore()
    render(<DevSkeleton plate={parent} loading />)
    // Seeded from the parent's refs → the child renders even though the store
    // started empty.
    expect(
      container.querySelector('[data-xr-root="news-feed"] .xr-news-feed-child1'),
    ).not.toBeNull()

    // Re-capturing the child hot-swaps it inside the parent, no remount.
    const freshChild: Plate = serializePlate({
      v: PLATE_VERSION,
      name: 'news-feed',
      tree: { kids: [{ cls: 'child7', leaf: 'media' }] },
      css: '',
    })
    act(() => {
      globalThis.__XRAY__?.internal.updatePlate?.('news-feed', freshChild)
    })
    expect(
      container.querySelector('[data-xr-root="news-feed"] .xr-news-feed-child7'),
    ).not.toBeNull()
    expect(container.querySelector('[data-xr-root="news-feed"] .xr-news-feed-child1')).toBeNull()
  })
})

// The min-duration hold (ADR 0016) is wired into BOTH adapters via the shared
// useSkeletonTiming hook. With a real (>0) min-duration the skeleton is held past
// loading=false for the floor window, then the real content swaps in. Run against
// both adapters so prod and dev keep identical timing.
describe.each([
  ['production', ProdSkeleton],
  ['dev', DevSkeleton],
] as [string, ComponentType<SkeletonProps>][])(
  'Skeleton min-duration hold (%s)',
  (_label, Skeleton) => {
    it('holds the skeleton briefly past loading=false, then reveals content', () => {
      vi.useFakeTimers()
      vi.setSystemTime(0)
      // delay 250ms + min-duration 600ms → hold to 850ms.
      mockSkeletonTokens(600)

      render(
        <Skeleton plate={plate} loading>
          <p id="content">real</p>
        </Skeleton>,
      )
      expect(container.querySelector('[data-xr-boundary="my-banner"] > .xr-node')).not.toBeNull()
      expect(container.querySelector('#content')).toBeNull()

      // Content "arrives" at t=400ms — past the 250ms delay, so the skeleton is
      // visible and owes the min-duration floor; still held. (Arriving INSIDE the
      // delay swaps immediately instead — the hook test pins that path.)
      vi.setSystemTime(400)
      act(() => {
        root.render(
          <Skeleton plate={plate} loading={false}>
            <p id="content">real</p>
          </Skeleton>,
        )
      })
      expect(container.querySelector('[data-xr-boundary="my-banner"] > .xr-node')).not.toBeNull()
      expect(container.querySelector('#content')).toBeNull()

      // Past the 850ms floor → swap to the real content.
      act(() => {
        vi.advanceTimersByTime(850)
      })
      expect(container.querySelector('[data-xr-boundary="my-banner"] > .xr-node')).toBeNull()
      expect(container.querySelector('#content')).not.toBeNull()
    })
  },
)

describe.each([
  ['production', ProdSkeleton],
  ['dev', DevSkeleton],
] as [string, ComponentType<SkeletonProps<unknown>>][])('Stitch host (%s)', (_label, Skeleton) => {
  it('keeps the host on the parent boundary across controlled swaps in Strict Mode', () => {
    const view = (loading: boolean) => (
      <StrictMode>
        <Skeleton plate={parent} loading={loading}>
          <Skeleton plate={child} loading />
        </Skeleton>
      </StrictMode>
    )
    render(view(true))
    const host = defined(container.firstElementChild, 'host')
    expect(host.getAttribute('data-xr-boundary')).toBe('dashboard')
    expect(host.getAttribute('data-xr-host')).toBe('news-feed')
    expect(host.hasAttribute('data-xr-root')).toBe(false)
    render(view(false))
    expect(container.firstElementChild).toBe(host)
    expect(host.firstElementChild?.getAttribute('data-xr-boundary')).toBe('news-feed')
    expect(host.querySelector('[data-xr-host], [data-xr-root]')).toBeNull()
    render(view(true))
    expect(container.firstElementChild).toBe(host)
    expect(host.querySelector('[data-xr-stitch]')).not.toBeNull()
  })

  it('keeps the static Plate root while a manual Skeleton loads', () => {
    render(
      <Skeleton plate={plate} root="manual" loading>
        {() => <section />}
      </Skeleton>,
    )
    const el = defined(container.firstElementChild, 'manual root')
    expect(el.matches('.xr-root[data-xr-root="my-banner"]')).toBe(true)
    expect(el.getAttribute('data-xr-boundary')).toBe('my-banner')
    expect(el.getAttribute('aria-hidden')).toBe('true')
  })

  it('keeps manual roots wrapper-free', () => {
    render(
      <Skeleton plate={parent} root="manual">
        {({ ref }) => <section ref={ref} />}
      </Skeleton>,
    )
    expect(container.firstElementChild?.localName).toBe('section')
  })
})
