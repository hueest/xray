import { expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { expectBones, expectNear, mount, overflow, place } from './__fixtures__/browser-harness.ts'
import { ROWS, svg, WIDTHS } from './__fixtures__/browser-rows.ts'
import { serializePlate } from './chunk.ts'
import { composeCss, renderPlateHtml } from './core.ts'
import { captureView, distilPlate } from './measure.ts'
import { serializePlateIR } from './serialize.ts'

for (const { name, html, css, bones, widths = WIDTHS, gap } of ROWS) {
  const test = gap ? it.fails : it
  test(name, async () => expectBones(await mount(html, css), bones, widths))
}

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
const PLATE_BYTES = 17_640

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
