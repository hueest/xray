import { expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { expectBones, expectNear, mount, overflow, place } from './__fixtures__/browser-harness.ts'
import { ROWS, svg, WIDTHS } from './__fixtures__/browser-rows.ts'
import { serializePlate } from './chunk.ts'
import { captureElement, composeCss, renderPlateHtml } from './core.ts'
import { captureView, distilPlate } from './measure.ts'
import { BASE_CSS } from './plate.ts'
import { MINIMAL, BALANCED, DETAILED, type CapturePolicy } from './presets.ts'
import { serializePlateIR } from './serialize.ts'

for (const { name, html, css, bones, widths = WIDTHS, checkY, gap } of ROWS) {
  const test = gap ? it.fails : it
  test(name, async () => expectBones(await mount(html, css), bones, widths, { checkY }))
}

it('keeps the same space for grouped and hidden ornaments and outlined controls', async () => {
  const icon = '<svg width="16" height="16"></svg>'
  const c = await mount(
    `<div class="row"><strong>Title</strong><span class="stars">${icon.repeat(5)}</span></div>
     <div class="row"><span class="control">${icon}Save</span><span class="control">Options</span></div>
     <div class="next"></div>`,
    `.row { display:flex; flex-wrap:wrap; gap:8px; align-items:center }
     .stars { display:flex }
     .control { display:inline-flex; height:40px; padding:0 12px; border:1px solid; gap:8px; align-items:center }
     .next { height:10px; background:gray }`,
  )
  for (const [options, visible] of [
    [{}, 4],
    [MINIMAL, 4],
    [BALANCED, 5],
    [DETAILED, 10],
    [{ ...DETAILED, controls: 'solid' }, 9],
  ] as const) {
    c.resize(480)
    const { plate, css } = captureElement([c.real], { name: 'case', ...options })
    c.skel.innerHTML = renderPlateHtml(plate, composeCss(css))
    const bones = c.skel.querySelectorAll('.xr-leaf:not(.xr-leaf-hidden)')
    expect(bones.length).toBe(visible)
    for (const width of [480, 150, 100]) {
      c.resize(width)
      expectNear(
        place(bones[bones.length - 1]!, c.skel).y,
        place(c.real.querySelector('.next')!, c.real).y,
        `next at ${width}`,
      )
    }
  }
})

it('reserves the metadata row under media when its label and rating are hidden', async () => {
  const c = await mount(
    `<article><img src="${svg(200, 150)}" alt="">
      <div class="meta"><span>Edition</span><div class="rating"><svg width="16" height="16"></svg>4.5</div></div>
      <strong>Title</strong></article>`,
    `article { display:grid; gap:4px }
     img { width:100%; height:auto }
     .meta { display:flex; flex-wrap:wrap; justify-content:space-between }
     .rating { display:flex; align-items:center; gap:4px }`,
  )
  expect(c.skel.querySelectorAll('.xr-leaf-hidden')).toHaveLength(2)
  for (const width of [480, 80]) {
    c.resize(width)
    expectNear(
      c.skel.getBoundingClientRect().height,
      c.real.getBoundingClientRect().height,
      `card at ${width}`,
    )
  }
})

it('keeps explicit Bones and responsive icons inside compact controls', async () => {
  const c = await mount(
    `<div class="row">${['data-xr-bone-kind="media"', 'class="custom"', 'class="responsive"']
      .map((attr) => `<div class="control"><svg width="16" height="16" ${attr}></svg>Save</div>`)
      .join('')}</div>`,
    `.row { display:flex }
     .control { display:flex; padding:8px; border:1px solid; align-items:center }
     @media(min-width:1px) { .responsive { display:block } }`,
  )
  const { plate, css } = captureElement([c.real], {
    name: 'case',
    walker: {
      element: (ctx) => (ctx.el.matches('.custom') ? ctx.bone({ kind: 'box' }) : ctx.keep()),
    },
  })
  c.skel.innerHTML = renderPlateHtml(plate, composeCss(css))
  expect(c.skel.querySelectorAll('.xr-leaf-media')).toHaveLength(2)
  expect(c.skel.querySelectorAll('.xr-leaf-box')).toHaveLength(1)
  expect(c.skel.querySelectorAll('.xr-leaf-text-line')).toHaveLength(3)
})

it('absorbs varied outlined controls while guarding non-controls and shared inline lines', async () => {
  const icon = '<svg width="16" height="16"></svg>'
  const c = await mount(
    `<div class="bar">
       <button class="btn-margin"><svg width="16" height="16" style="margin-right:8px"></svg><span>Share</span></button>
       <button class="btn-wrap"><span>${icon}<span>Export</span></span></button>
       <button class="btn-select">${icon}<span>Sort</span>${icon}</button>
       <button class="btn-icon">${icon}</button>
       <button class="btn-grid">${icon}<span>Grid</span></button>
     </div>
     <div class="kv"><span>Price</span><span>$42</span></div>
     <div class="underline"><span>Row</span></div>
     <div class="chip"><img width="40" height="40" src="${svg(40, 40)}" alt=""><span>Alice</span></div>
     <p class="inline-line">Read <a class="inline-ctl">${icon}<span>Docs</span></a> next</p>`,
    `.bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center }
     .btn-margin, .btn-wrap, .btn-select, .btn-icon { display:inline-flex; align-items:center; padding:6px 12px; border:1px solid #ccc; border-radius:6px; background:#fff; font:inherit }
     .btn-select { justify-content:space-between; width:140px }
     .btn-icon { padding:8px }
     .btn-grid { display:inline-grid; grid-template-columns:auto auto; gap:6px; align-items:center; padding:6px 12px; border:1px solid #ccc; background:#fff; font:inherit }
     .kv { display:flex; justify-content:space-between; padding:6px 12px; border:1px solid #ccc }
     .underline { display:flex; padding:6px 12px; border-bottom:1px solid #ccc }
     .chip { display:inline-flex; align-items:center; gap:8px; padding:4px 10px; border:1px solid #ccc; border-radius:999px }
     .inline-ctl { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border:1px solid #ccc; border-radius:4px }`,
  )
  // Five controls in `.bar` become solid box Bones; kv, underline, avatar chip, and shared-line link stay unabsorbed.
  expect(c.skel.querySelectorAll('.xr-leaf-box')).toHaveLength(5)
  expect(c.skel.querySelectorAll('.xr-leaf-media')).toHaveLength(1)
  expect(c.skel.querySelectorAll('.xr-leaf-text-line')).toHaveLength(7)
  expectNear(
    c.skel.getBoundingClientRect().height,
    c.real.getBoundingClientRect().height,
    'shared-line inline control total height',
  )

  // A wrapping flex control stays unabsorbed so its height grows when narrowed.
  const wrap = await mount(
    `<div class="wrap-ctl">${icon}<span>Wrapping</span></div><div class="next"></div>`,
    `.wrap-ctl { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:6px 12px; border:1px solid #ccc }
     .next { height:10px; background:#ccc }`,
  )
  expect(wrap.skel.querySelectorAll('.xr-leaf-media')).toHaveLength(1)
  expect(wrap.skel.querySelectorAll('.xr-leaf-text-line')).toHaveLength(1)
  for (const width of [480, 90]) {
    wrap.resize(width)
    expectNear(
      place(wrap.skel.querySelector('.xr-leaf-box')!, wrap.skel).y,
      place(wrap.real.querySelector('.next')!, wrap.real).y,
      `wrapping control next y at ${width}px`,
    )
  }
})

it('hides standalone icon clusters and visually-trailing icons under ornaments: hide', async () => {
  const icon = '<svg width="16" height="16"></svg>'
  const c = await mount(
    `<div class="stars">${icon.repeat(5)}</div>
     <div class="rating">${icon}<span>4.5</span></div>
     <div class="ltr"><span class="grow">Account</span>${icon}</div>
     <div class="wrapped"><span>Details</span><span>${icon}</span></div>
     <div class="rtl" dir="rtl"><span class="grow">Account</span>${icon}</div>
     <div class="ordered"><span class="first">${icon}</span><span class="second">Ordered</span></div>
     <div class="leading">${icon}<span>Leading</span></div>
     <div class="between"><span>Left</span>${icon}<span>Right</span></div>`,
    `.stars, .ltr, .wrapped, .rtl, .ordered, .leading, .between { display:flex; align-items:center; gap:16px }
     .stars { gap:4px }
     .rating { display:inline-flex; align-items:center; gap:4px }
     .grow { flex:1 }
     .ordered .first { order:2 }
     .ordered .second { order:1 }`,
  )
  const run = (policy: CapturePolicy) => {
    const { plate, css } = captureElement([c.real], { name: 'case', ...policy })
    c.skel.innerHTML = renderPlateHtml(plate, composeCss(css))
    return {
      hidden: c.skel.querySelectorAll('.xr-leaf-hidden').length,
      media: c.skel.querySelectorAll('.xr-leaf-media').length,
      boxes: c.skel.querySelectorAll('.xr-leaf-box').length,
    }
  }
  // MINIMAL hides full-width standalone icon-only stars + 4 visually-trailing icons (ltr, wrapped, rtl, ordered),
  // groups standalone icon+label rating as a box, and keeps leading + sandwiched icons visible.
  expect(run(MINIMAL)).toEqual({ hidden: 5, media: 2, boxes: 1 })
  // BALANCED groups compact rating as a box, leaves full-width stars ungrouped, and leaves all 6 unfolded icons visible.
  expect(run(BALANCED)).toEqual({ hidden: 0, media: 11, boxes: 1 })
  // DETAILED leaves every non-folded icon visible (`.rating`'s icon folds into its `<span>` label).
  expect(run(DETAILED)).toEqual({ hidden: 0, media: 11, boxes: 0 })
})

it('applies frames: none, outer, and all while preserving layout boxes', async () => {
  const c = await mount(
    `<div class="grid">
       <section class="card"><div class="inner"><strong>A</strong></div><div class="row"><span>B</span></div></section>
       <section class="card"><div class="inner"><strong>C</strong></div></section>
     </div>
     <div class="next"></div>`,
    `.grid { display:grid; grid-template-columns:1fr 1fr; gap:12px }
     .card { border:1px solid #999; padding:8px }
     .inner { border:1px solid #999; padding:6px }
     .row { border-bottom:1px solid #999; padding:6px }
     .next { height:12px; background:#ccc }`,
  )
  const countFrames = (frames: 'none' | 'outer' | 'all') => {
    const { plate, css } = captureElement([c.real], { name: 'case', ...BALANCED, frames })
    c.skel.innerHTML = renderPlateHtml(plate, composeCss(css))
    const boxes = c.skel.querySelectorAll('.xr-leaf-box')
    expectNear(
      place(boxes[boxes.length - 1]!, c.skel).y,
      place(c.real.querySelector('.next')!, c.real).y,
      `next y under frames: ${frames}`,
    )
    return [...c.skel.querySelectorAll('.xr-node')].filter((el) => {
      const cs = getComputedStyle(el)
      return cs.borderTopColor !== 'rgba(0, 0, 0, 0)' || cs.borderBottomColor !== 'rgba(0, 0, 0, 0)'
    }).length
  }
  expect(countFrames('none')).toBe(0)
  expect(countFrames('outer')).toBe(2)
  expect(countFrames('all')).toBe(5)
})

it('paints paragraphs solid under MINIMAL while preserving @container height reflow', async () => {
  const prose =
    'Skeleton screens stand in for content while a page loads. Each block keeps the place and rough size of the thing it replaces, so the layout holds still when real text arrives.'
  const c = await mount(
    `<p class="auto">${prose}</p><div class="hinted" data-xr-bone-kind="text-block">${prose}</div>`,
    `p, .hinted { margin:0; font:16px/24px Arial }`,
  )
  const captureMask = (paragraphs: 'solid' | 'lines') => {
    c.resize(480)
    const { plate, css } = captureElement([c.real], { name: 'case', paragraphs })
    c.skel.innerHTML = renderPlateHtml(plate, composeCss(css))
    const blocks = [...c.skel.querySelectorAll('.xr-leaf-text-block')]
    expect(blocks).toHaveLength(2)
    return blocks.map((el) => getComputedStyle(el).maskImage)
  }
  const [solidAuto, solidHinted] = captureMask('solid')
  expect(solidAuto).toBe('none')
  expect(solidHinted).not.toBe('none')
  // Verify solid paragraphs still step height across @container widths.
  const autoBone = c.skel.querySelectorAll('.xr-leaf-text-block')[0]!
  for (const width of [480, 260, 160]) {
    c.resize(width)
    expectNear(
      place(autoBone, c.skel).height,
      place(c.real.querySelector('.auto')!, c.real).height,
      `solid paragraph height at ${width}px`,
    )
  }
  const [linedAuto, linedHinted] = captureMask('lines')
  expect(linedAuto).not.toBe('none')
  expect(linedHinted).not.toBe('none')
})

it.each([
  ['dot', 8, 8, 'Arial'],
  ['pill', 48, 24, 'system-ui'],
] as const)('centers a text bar on the glyphs beside a %s', async (_, width, height, font) => {
  const c = await mount(
    '<div><i></i><span>Available</span></div>',
    `i { display: inline-block; vertical-align: middle; width: ${width}px; height: ${height}px; background: green }`,
  )
  const box = c.real.parentElement!
  box.style.fontFamily = font
  const label = place(c.real.querySelector('span')!, c.real)
  for (const thickness of ['0.75em', '0.5em']) {
    box.style.setProperty('--xr-bone-text-height', thickness)
    const bar = place(c.bones[1]!, c.skel)
    expect(Math.abs(bar.y + bar.height / 2 - (label.y + label.height / 2))).toBeLessThanOrEqual(1)
    expect(c.skel.getBoundingClientRect().height).toBe(c.real.getBoundingClientRect().height)
  }
})

it('keeps nowrap tabs as wide as their labels in a scroller', async () => {
  const names = ['Whitfield', 'Van der Berg', 'Lindqvist', 'Castellanos', 'Nakamura']
  const tab = (name: string) =>
    `<div class="tab"><img alt="" src="${svg(64, 64)}"><div><span class="name">${name}</span><div>34% Progress</div></div></div>`
  const c = await mount(
    `<div class="scroll">${names.map(tab).join('')}</div>`,
    `.scroll { display: flex; overflow-x: scroll }
      .tab { display: flex; align-items: center; gap: 8px; padding: 8px 24px; white-space: nowrap; font: 12px/18px Arial }
      .tab img { width: 32px; height: 32px }
      .name { display: inline-block; font-size: 16px; line-height: 20px }`,
    // Wide enough that no tab is squeezed at capture with any engine's fonts.
    1200,
  )
  const scroller = [...c.skel.querySelectorAll('.xr-node')].find(
    (node) => getComputedStyle(node).overflowX === 'scroll',
  )!
  const widths = () => c.bones.map((bone) => place(bone, c.skel).width)
  const captured = widths()
  for (const width of [640, 480, 320]) {
    c.resize(width)
    expect(widths(), `Bone widths at ${width}px`).toEqual(captured)
    expect(overflow(scroller), `scrolls at ${width}px`).toBeGreaterThan(0)
    expectNear(
      scroller.clientHeight,
      c.real.querySelector('.scroll')!.clientHeight,
      `height at ${width}px`,
    )
  }
})

// Summed gzipped Plate size across ROWS in the largest engine; update on deliberate changes.
const PLATE_BYTES = 22_145

it('keeps the Plates within a quarter of their recorded size', async () => {
  let bytes = 0
  for (const { html, css } of ROWS) {
    // eslint-disable-next-line no-await-in-loop -- one case on the page at a time
    const { shipped } = await mount(html, css)
    const gzip = new Blob([shipped]).stream().pipeThrough(new CompressionStream('gzip'))
    // eslint-disable-next-line no-await-in-loop
    bytes += (await new Response(gzip).arrayBuffer()).byteLength
  }
  expect(bytes).toBeLessThanOrEqual(PLATE_BYTES * 1.25)
})

it('shows the View captured on each side of a breakpoint', async () => {
  document.body.innerHTML = `<style>
    .grid { display: grid; grid-auto-flow: column; gap: 8px } .cell { height: 40px; background: #ccc }
  </style><div class="real"></div><div class="skel"></div>`
  const real = document.querySelector('.real')!
  const skel = document.querySelector('.skel')!
  // Mutate DOM structure via script so copied @media rules cannot satisfy the breakpoint switch.
  const resize = async (width: number) => {
    await page.viewport(width, 800)
    real.innerHTML = `<div class="grid">${'<div class="cell"></div>'.repeat(width < 768 ? 1 : 3)}</div>`
  }

  const views = []
  for (const width of [400, 1000]) {
    // eslint-disable-next-line no-await-in-loop -- one viewport at a time
    await resize(width)
    const view = captureView([real])
    distilPlate(view)
    views.push(...view.views)
  }
  const stored = serializePlateIR({ name: 'case', views, breakpoints: [768] })
  skel.innerHTML = renderPlateHtml(serializePlate(stored), composeCss(stored.css))

  for (const width of [360, 767, 768, 1200]) {
    // eslint-disable-next-line no-await-in-loop -- one viewport at a time
    await resize(width)
    const cells = [...real.querySelectorAll('.cell')]
    const bones = [...skel.querySelectorAll('.xr-leaf')].filter((el) => el.checkVisibility())
    expect(bones, `Bones at ${width}px`).toHaveLength(cells.length)
    for (const [i, cell] of cells.entries()) {
      const want = place(cell, real)
      const got = place(bones[i]!, skel)
      expectNear(got.x, want.x, `cell ${i} left at ${width}px`)
      expectNear(got.width, want.width, `cell ${i} width at ${width}px`)
    }
  }
})

function placeXY(el: Element, half: Element) {
  const box = el.getBoundingClientRect()
  const origin = half.getBoundingClientRect()
  return { x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height }
}

it('preserves escaped responsive utility classes across a breakpoint', async () => {
  const saved = { width: window.innerWidth, height: window.innerHeight }
  try {
    await page.viewport(1000, 800)
    document.body.style.margin = '0'
    document.body.innerHTML = `<style>
      .row { display: flex; gap: 16px }
      .grid { display: grid; gap: 12px }
      .gallery { flex: 1; min-width: 0 }
      .details { flex: 1; min-width: 0 }
      .thumb { height: 48px; background: #ccc; box-sizing: border-box }
      .info { height: 64px; background: #ccc }
      .after { margin-top: 16px; height: 40px; background: #bbb }
      .w-1\\/6 { width: 16.6667% }
      .py-1\\.5 { padding-block: 6px }
      @media (width < 48rem) {
        .max-md\\:flex-col { flex-direction: column }
      }
      @media (width >= 48rem) {
        .md\\:grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)) }
      }
    </style>
    <div class="real">
      <div class="row max-md:flex-col">
        <div class="gallery grid md:grid-cols-2">
          <div class="thumb py-1.5 t1"></div>
          <div class="thumb py-1.5 t2"></div>
        </div>
        <div class="details">
          <div class="info d1"></div>
          <div class="thumb w-1/6 d2"></div>
        </div>
      </div>
      <div class="after sib"></div>
    </div>
    <div class="skel"></div>`

    const real = document.querySelector('.real')!
    const skel = document.querySelector('.skel')!
    // Capture one View at desktop width so the breakpoint switch relies on copied CSS.
    const { plate, css } = captureElement([real], { name: 'escaped-media' })
    skel.innerHTML = renderPlateHtml(plate, composeCss(css))

    const targets = ['.t1', '.t2', '.d1', '.d2', '.sib']
    for (const width of [1000, 390]) {
      // eslint-disable-next-line no-await-in-loop -- one viewport at a time
      await page.viewport(width, 800)
      expect(overflow(document.documentElement), `doc overflow at ${width}px`).toBeLessThanOrEqual(
        0,
      )
      expectNear(overflow(skel), overflow(real), `skel overflow at ${width}px`)
      const bones = [...skel.querySelectorAll('.xr-leaf')]
      expect(bones, `Bone count at ${width}px`).toHaveLength(targets.length)
      for (const [i, sel] of targets.entries()) {
        const want = placeXY(real.querySelector(sel)!, real)
        const got = placeXY(bones[i]!, skel)
        expectNear(got.x, want.x, `${sel} x at ${width}px`)
        expectNear(got.y, want.y, `${sel} y at ${width}px`)
        expectNear(got.width, want.width, `${sel} width at ${width}px`)
        expectNear(got.height, want.height, `${sel} height at ${width}px`)
      }
    }
  } finally {
    await page.viewport(saved.width, saved.height)
  }
})

it('lifts native nested @media and child rules across a breakpoint', async () => {
  const saved = { width: window.innerWidth, height: window.innerHeight }
  try {
    await page.viewport(1000, 800)
    document.body.style.margin = '0'
    const nestedCss = `
      .layout {
        display: flex;
        gap: 16px;
        & .pane {
          flex: 1;
          padding: 8px;
          box-sizing: border-box;
        }
        & .box {
          height: 40px;
          background: #ccc;
        }
        @media (width < 48rem) {
          flex-direction: column;
          gap: 8px;
          & .pane {
            flex: none;
            padding: 16px;
          }
        }
      }
      .after { margin-top: 12px; height: 32px; background: #bbb }
    `
    const flatCss = `
      .layout { display: flex; gap: 16px }
      .layout .pane { flex: 1; padding: 8px; box-sizing: border-box }
      .layout .box { height: 40px; background: #ccc }
      @media (width < 48rem) {
        .layout { flex-direction: column; gap: 8px }
        .layout .pane { flex: none; padding: 16px }
      }
      .after { margin-top: 12px; height: 32px; background: #bbb }
    `
    const markup = `
      <div class="layout">
        <div class="pane p1"><div class="box b1"></div></div>
        <div class="pane p2"><div class="box b2"></div></div>
      </div>
      <div class="after sib"></div>`

    const runCase = async (cssText: string, name: string) => {
      document.body.innerHTML = `<style>${cssText}</style><div class="real">${markup}</div><div class="skel"></div>`
      const real = document.querySelector('.real')!
      const skel = document.querySelector('.skel')!
      // Capture one View at desktop width so the breakpoint switch relies on copied CSS.
      const { plate, css } = captureElement([real], { name })
      skel.innerHTML = renderPlateHtml(plate, composeCss(css))

      const boxes: Record<number, ReturnType<typeof placeXY>[]> = {}
      const targets = ['.b1', '.b2', '.sib']
      for (const width of [1000, 390]) {
        // eslint-disable-next-line no-await-in-loop -- one viewport at a time
        await page.viewport(width, 800)
        expectNear(overflow(skel), overflow(real), `${name} overflow at ${width}px`)
        const bones = [...skel.querySelectorAll('.xr-leaf')]
        expect(bones, `${name} Bone count at ${width}px`).toHaveLength(targets.length)
        boxes[width] = targets.map((sel, i) => {
          const want = placeXY(real.querySelector(sel)!, real)
          const got = placeXY(bones[i]!, skel)
          expectNear(got.x, want.x, `${name} ${sel} x at ${width}px`)
          expectNear(got.y, want.y, `${name} ${sel} y at ${width}px`)
          expectNear(got.width, want.width, `${name} ${sel} width at ${width}px`)
          expectNear(got.height, want.height, `${name} ${sel} height at ${width}px`)
          return got
        })
      }
      return boxes
    }

    const nestedBoxes = await runCase(nestedCss, 'nested-media')
    await page.viewport(1000, 800)
    const flatBoxes = await runCase(flatCss, 'flat-media')

    for (const width of [1000, 390]) {
      for (const [i, got] of nestedBoxes[width]!.entries()) {
        const want = flatBoxes[width]![i]!
        expectNear(got.x, want.x, `nested vs flat box ${i} x at ${width}px`)
        expectNear(got.y, want.y, `nested vs flat box ${i} y at ${width}px`)
        expectNear(got.width, want.width, `nested vs flat box ${i} width at ${width}px`)
        expectNear(got.height, want.height, `nested vs flat box ${i} height at ${width}px`)
      }
    }
  } finally {
    await page.viewport(saved.width, saved.height)
  }
})

it('keeps base CSS and @layer statements quiet while warning on @scope', () => {
  document.body.innerHTML = `<style>
    @layer theme, base, components, utilities;
    ${BASE_CSS}
    @keyframes blink-test { from { opacity: 1 } to { opacity: 0.5 } }
    .card { display: flex; gap: 8px }
    .item { width: 80px; height: 24px; background: #ccc }
  </style>
  <div class="real"><div class="card"><div class="item"></div></div></div>`

  const real = document.querySelector('.real')!
  const clean = captureView([real])
  expect(clean.views[0]?.diagnostics?.filter((d) => d.code === 'unsupported-rule') ?? []).toEqual(
    [],
  )

  const scopeStyle = document.createElement('style')
  scopeStyle.textContent = '@scope (.card) { .item { width: 120px } }'
  document.body.append(scopeStyle)

  const withScope = captureView([real])
  const unsupported = withScope.views[0]?.diagnostics?.find((d) => d.code === 'unsupported-rule')
  expect(unsupported).toBeDefined()
  expect(unsupported?.detail).toContain('@scope')
})

it('preserves mixed static/dynamic nested parents, nested :root tokens, and trailing nested declarations', async () => {
  const saved = { width: window.innerWidth, height: window.innerHeight }
  try {
    await page.viewport(800, 800)
    document.body.style.margin = '0'
    document.body.innerHTML = `<style>
      :root {
        & {
          --tok-w: 100px;
          @media (width < 600px) {
            --tok-w: 200px;
          }
        }
      }
      .card, .card:hover {
        padding-left: 8px;
        & .item {
          width: 160px;
          height: 24px;
          background: #ccc;
        }
        padding-left: 32px;
        @media (width < 600px) {
          & .item {
            width: 80px;
          }
        }
      }
      .tok {
        width: var(--tok-w);
        height: 24px;
        background: #bbb;
      }
    </style>
    <div class="real">
      <div class="card"><div class="item"></div></div>
      <div class="tok"></div>
    </div>
    <div class="skel"></div>`

    const real = document.querySelector('.real')!
    const skel = document.querySelector('.skel')!
    // Capture one View at 800px so the breakpoint switch relies on copied CSS.
    const { plate, css } = captureElement([real], { name: 'nested-edges' })
    skel.innerHTML = renderPlateHtml(plate, composeCss(css))

    const targets = ['.item', '.tok']
    for (const width of [800, 500]) {
      // eslint-disable-next-line no-await-in-loop -- one viewport at a time
      await page.viewport(width, 800)
      const bones = [...skel.querySelectorAll('.xr-leaf')]
      expect(bones, `Bone count at ${width}px`).toHaveLength(targets.length)
      for (const [i, sel] of targets.entries()) {
        const want = placeXY(real.querySelector(sel)!, real)
        const got = placeXY(bones[i]!, skel)
        expectNear(got.x, want.x, `${sel} x at ${width}px`)
        expectNear(got.y, want.y, `${sel} y at ${width}px`)
        expectNear(got.width, want.width, `${sel} width at ${width}px`)
        expectNear(got.height, want.height, `${sel} height at ${width}px`)
      }
    }
  } finally {
    await page.viewport(saved.width, saved.height)
  }
})

it('preserves responsive display: none and author vertical-align on inline Bones', async () => {
  const saved = { width: window.innerWidth, height: window.innerHeight }
  try {
    await page.viewport(800, 800)
    document.body.style.margin = '0'
    document.body.innerHTML = `<style>
      :root { --badge-display: inline }
      .line { font: 16px/36px Arial }
      .hide-sm { display: inline }
      .tok-badge { display: var(--badge-display) }
      .top-img { width: 16px; height: 16px; vertical-align: top }
      @media (width < 600px) {
        :root { --badge-display: none }
        .hide-sm { display: none }
      }
    </style>
    <div class="real">
      <div class="line"><span class="hide-sm" data-xr-bone-kind="media">BADGE</span><span class="tok-badge" data-xr-bone-kind="media">TAG</span><img class="top-img" alt="" src="${svg(16, 16)}"><span class="after">Label</span></div>
    </div>
    <div class="skel"></div>`

    const real = document.querySelector('.real')!
    const skel = document.querySelector('.skel')!
    await Promise.all([...real.querySelectorAll('img')].map((img) => img.decode()))
    const { plate, css } = captureElement([real], { name: 'inline-responsive' })
    skel.innerHTML = renderPlateHtml(plate, composeCss(css))

    const bones = [...skel.querySelectorAll('.xr-leaf')]
    expect(bones).toHaveLength(4)

    // At 800px, all inline Bones are visible with non-zero width and the image respects `vertical-align: top`.
    const topImgWant = placeXY(real.querySelector('.top-img')!, real)
    const topImgGot = placeXY(bones[2]!, skel)
    expectNear(topImgGot.y, topImgWant.y, 'top-img y at 800px')
    expect(placeXY(bones[0]!, skel).width).toBeGreaterThan(20)
    expect(placeXY(bones[1]!, skel).width).toBeGreaterThan(20)

    // At 500px, both the direct `@media` and carried `var(--badge-display)` hide their inline Bones.
    await page.viewport(500, 800)
    expect(getComputedStyle(bones[0]!).display).toBe('none')
    expect(getComputedStyle(bones[1]!).display).toBe('none')
    const afterWant = placeXY(real.querySelector('.after')!, real)
    const afterGot = placeXY(bones[3]!, skel)
    expectNear(afterGot.x, afterWant.x, 'after text x at 500px')
  } finally {
    await page.viewport(saved.width, saved.height)
  }
})

it('preserves token inheritance precedence and multi-hop display token chains on inline Bones', async () => {
  const saved = { width: window.innerWidth, height: window.innerHeight }
  try {
    await page.viewport(800, 800)
    document.body.style.margin = '0'
    document.body.innerHTML = `<style>
      :root {
        --base: inline;
        --chain: var(--base);
      }
      #outer {
        --scoped: inline;
      }
      .inner {
        --scoped: block;
      }
      .chain-badge { display: var(--chain) }
      .scoped-badge { display: var(--scoped) }
      @media (width < 600px) {
        :root { --base: none }
        #outer { --scoped: none }
      }
    </style>
    <div class="real">
      <div id="outer">
        <span class="chain-badge" data-xr-bone-kind="media">CHAIN</span>
        <div class="inner"><span class="scoped-badge" data-xr-bone-kind="media">SCOPED</span></div>
      </div>
    </div>
    <div class="skel"></div>`

    const real = document.querySelector('.real')!
    const skel = document.querySelector('.skel')!
    const { plate, css } = captureElement([real], { name: 'inline-token-chains' })
    skel.innerHTML = renderPlateHtml(plate, composeCss(css))

    const bones = [...skel.querySelectorAll('.xr-leaf')]
    expect(bones).toHaveLength(2)

    // At 800px: two-hop `--chain -> --base: inline` renders as inline-block with real width;
    // `.inner`'s `--scoped: block` beats `#outer`'s higher-specificity `--scoped: inline`.
    expect(placeXY(bones[0]!, skel).width).toBeGreaterThan(20)
    expect(getComputedStyle(bones[1]!).display).toBe('block')

    // At 500px: two-hop `--base: none` hides the chain Bone, while `.inner`'s `--scoped: block`
    // still overrides `#outer`'s responsive `--scoped: none` by inheritance.
    await page.viewport(500, 800)
    expect(getComputedStyle(bones[0]!).display).toBe('none')
    expect(getComputedStyle(bones[1]!).display).toBe('block')
  } finally {
    await page.viewport(saved.width, saved.height)
  }
})

it('keeps outer flex, margins, and line-box height on folded icon-label rows', async () => {
  const iconSvg =
    '<svg width="14" height="14" viewBox="0 0 14 14" style="flex: none"><rect width="14" height="14" rx="2" fill="#8ac"/></svg>'
  const c = await mount(
    `<div class="row r1">${iconSvg}<p class="grow reset">Account settings</p><div class="btn"></div></div>
     <div class="row r2">${iconSvg}<p class="spaced reset">Notification preferences</p></div>
     <div class="row r3">${iconSvg}<p class="tight reset">Tight heading</p></div>
     <div class="after"></div>`,
    `.row { display: flex; align-items: center; gap: 8px }
     .reset { margin: 0 }
     .grow { flex: 1; font: 16px/24px Arial }
     .btn { flex: none; width: 80px; height: 24px; background: #ccc }
     .spaced { margin-bottom: 12px; font: 16px/24px Arial }
     .tight { font: 24px/20px Arial }
     .after { height: 20px; background: #bbb }`,
    600,
  )

  expect(c.bones.map((b) => b.className.match(/xr-leaf-([\w-]+)/)?.[1])).toEqual([
    'text-line',
    'box',
    'text-line',
    'text-line',
    'box',
  ])

  for (const width of [600, 900, 1440]) {
    c.resize(width)
    // Outer flex growth keeps the following button pinned to the right edge at every width.
    const btnWant = place(c.real.querySelector('.btn')!, c.real)
    const btnGot = place(c.bones[1]!, c.skel)
    expectNear(btnGot.x, btnWant.x, `btn x at ${width}px`)
    expectNear(btnGot.width, btnWant.width, `btn width at ${width}px`)

    // Row 1 keeps its 24px line-box height even when sharing `p.reset { margin: 0 }`.
    const r1Want = place(c.real.querySelector('.r1')!, c.real)
    const r1Got = place(c.bones[1]!.parentElement!, c.skel)
    expectNear(r1Got.height, r1Want.height, `r1 height at ${width}px`)

    const r3Want = place(c.real.querySelector('.r3')!, c.real)
    const afterWant = place(c.real.querySelector('.after')!, c.real)
    const afterGot = place(c.bones[4]!, c.skel)
    expectNear(afterGot.y, afterWant.y, `after y at ${width}px`)
    expectNear(place(c.bones[3]!, c.skel).y, r3Want.y, `tight row y at ${width}px`)
  }
})

it('declines glyph-fold when dropping the icon would break pair footprint or grid tracks', async () => {
  const iconSvg =
    '<svg width="16" height="16" viewBox="0 0 16 16" style="flex: none"><rect width="16" height="16" rx="2" fill="#8ac"/></svg>'

  // Trailing chevron beside a flex: 1 label stays separate instead of folding across empty space.
  const chevron = await mount(
    `<div class="row"><p class="grow">Account</p>${iconSvg}</div>`,
    '.row { display: flex; align-items: center; gap: 8px } .grow { flex: 1; margin: 0 }',
    480,
  )
  expect(chevron.bones).toHaveLength(2)
  chevron.resize(900)
  expectNear(
    place(chevron.bones[1]!, chevron.skel).x,
    place(chevron.real.querySelector('svg')!, chevron.real).x,
    'trailing chevron x at 900px',
  )

  // Fixed-width label beside icon: dropping icon would shift following button left.
  const fixed = await mount(
    `<div class="row">${iconSvg}<p class="fixed">Label</p><div class="btn"></div></div>`,
    '.row { display: flex; align-items: center; gap: 8px } .fixed { width: 100px; margin: 0 } .btn { width: 60px; height: 20px; background: #ccc }',
    480,
  )
  expect(fixed.bones).toHaveLength(3)
  expectNear(
    place(fixed.bones[2]!, fixed.skel).x,
    place(fixed.real.querySelector('.btn')!, fixed.real).x,
    'button x after fixed-width label',
  )

  // Multiple growing siblings: dropping icon would redistribute freed space to the other grower.
  const multiGrow = await mount(
    `<div class="row">${iconSvg}<p class="g1">Label</p><div class="g2"></div></div>`,
    '.row { display: flex; align-items: center; gap: 8px } .g1 { flex: 1; margin: 0 } .g2 { flex: 1; height: 20px; background: #ccc }',
    480,
  )
  expect(multiGrow.bones).toHaveLength(3)
  multiGrow.resize(900)
  expectNear(
    place(multiGrow.bones[2]!, multiGrow.skel).x,
    place(multiGrow.real.querySelector('.g2')!, multiGrow.real).x,
    'second grower x at 900px',
  )

  // CSS Grid row: dropping icon would shift label into column 1 (`20px` track).
  const grid = await mount(
    `<div class="grid">${iconSvg}<p class="lbl">Grid label</p></div>`,
    '.grid { display: grid; grid-template-columns: 20px 1fr; align-items: center; gap: 8px } .lbl { margin: 0 }',
    480,
  )
  expect(grid.bones).toHaveLength(2)
  expectNear(
    place(grid.bones[1]!, grid.skel).x,
    place(grid.real.querySelector('.lbl')!, grid.real).x,
    'grid label x in column 2',
  )

  // Fractional flex-grow (< 1): sole grower only absorbs part of freed icon+gap width.
  const frac = await mount(
    `<div class="row">${iconSvg}<p class="half">Label</p><div class="btn"></div></div>`,
    '.row { display: flex; align-items: center; gap: 8px } .half { flex: 0.5; margin: 0 } .btn { flex: none; width: 60px; height: 20px; background: #ccc }',
    480,
  )
  expect(frac.bones).toHaveLength(3)
  expectNear(
    place(frac.bones[2]!, frac.skel).x,
    place(frac.real.querySelector('.btn')!, frac.real).x,
    'button x after fractional flex-grow',
  )

  // Wrapping flex row: icon and label must still wrap independently when narrowed.
  const wrap = await mount(
    `<div class="row">${iconSvg}<p class="lbl">Label</p><div class="btn"></div></div>`,
    '.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px } .lbl { margin: 0 } .btn { width: 60px; height: 20px; background: #ccc }',
    480,
  )
  expect(wrap.bones).toHaveLength(3)
  wrap.resize(80)
  expectNear(
    place(wrap.bones[2]!, wrap.skel).y,
    place(wrap.real.querySelector('.btn')!, wrap.real).y,
    'wrapped button y at 80px',
  )

  // Percentage gap: resizing the container scales the gap, so folding cannot freeze it in px.
  const pctGap = await mount(
    `<div class="row">${iconSvg}<p class="lbl">Label</p><div class="btn"></div></div>`,
    '.row { display: flex; align-items: center; gap: 2% } .lbl { margin: 0 } .btn { width: 60px; height: 20px; background: #ccc }',
    480,
  )
  expect(pctGap.bones).toHaveLength(3)
  pctGap.resize(900)
  expectNear(
    place(pctGap.bones[2]!, pctGap.skel).x,
    place(pctGap.real.querySelector('.btn')!, pctGap.real).x,
    'button x after percentage gap resize',
  )
})
