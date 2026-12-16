import { expect } from 'vitest'
import { captureElement, composeCss, renderPlateHtml } from '../core.ts'

// Engines round sub-pixels differently; allow 2px tolerance.
const PX = 2

export type Case = Awaited<ReturnType<typeof mount>>

/** Render markup and its captured skeleton in one resizable box. */
export async function mount(html: string, css = '', width = 480) {
  const box = document.createElement('div')
  // Clear prior cases so reused class names do not leak rules.
  document.body.replaceChildren(box)
  box.style.cssText = `width: ${width}px; font: 16px/24px Arial`
  box.innerHTML = `<style>${css}</style><div class="real">${html}</div><div class="skel"></div>`
  const real = box.querySelector('.real')!
  const skel = box.querySelector('.skel')!
  // Wait for image decode so capture does not freeze a zero height.
  await Promise.all([...real.querySelectorAll('img')].map((img) => img.decode()))
  const { plate, css: plateCss } = captureElement([real], { name: 'case' })
  skel.innerHTML = renderPlateHtml(plate, composeCss(plateCss))
  return {
    real,
    skel,
    /** The Plate as it ships: its chunks and its CSS. */
    shipped: JSON.stringify(plate) + plateCss,
    bones: [...skel.querySelectorAll('.xr-leaf')],
    resize: (px: number) => void (box.style.width = `${px}px`),
  }
}

type Box = { x: number; y: number; width: number; height: number }

/** Measure a box relative to its half so real elements and Bones compare directly. */
export function place(el: Element | Range, half: Element): Box {
  const box = el.getBoundingClientRect()
  const origin = half.getBoundingClientRect()
  return { x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height }
}

function content(el: Element, half: Element): Box {
  const box = place(el, half)
  const style = getComputedStyle(el)
  const inset = (side: string) =>
    Number.parseFloat(style.getPropertyValue(`padding-${side}`)) +
    Number.parseFloat(style.getPropertyValue(`border-${side}-width`))
  return {
    x: box.x + inset('left'),
    y: box.y + inset('top'),
    width: box.width - inset('left') - inset('right'),
    height: box.height - inset('top') - inset('bottom'),
  }
}

function ink(el: Element, half: Element): Box {
  const range = document.createRange()
  range.selectNodeContents(el)
  return place(range, half)
}

/** Measure horizontal content overflow in px. */
export function overflow(el: Element): number {
  return el.scrollWidth - el.clientWidth
}

export function expectNear(actual: number, expected: number, message: string) {
  expect(Math.abs(actual - expected), `${message}: ${actual} vs ${expected}`).toBeLessThanOrEqual(
    PX,
  )
}

/**
 * Assert each Bone in order against `bones` (`"<kind> <selector>"`) across `widths`. Call at the
 * capture width before resizing so captured ink widths are recorded first.
 */
export function expectBones(
  c: Case,
  bones: readonly string[],
  widths: readonly number[],
  options?: { checkY?: boolean },
) {
  const kinds = c.bones.map((bone) => bone.className.match(/xr-leaf-([\w-]+)/)?.[1])
  expect(kinds).toEqual(bones.map((spec) => spec.slice(0, spec.indexOf(' '))))
  const targets = bones.map((spec) => spec.slice(spec.indexOf(' ') + 1))
  const elements = targets.map((target) => c.real.querySelector(target)!)
  const captured = elements.map((el) => ink(el, c.real).width)
  for (const width of widths) {
    c.resize(width)
    expectNear(overflow(c.skel), overflow(c.real), `overflow at ${width}px`)
    for (const [i, el] of elements.entries()) {
      const bone = place(c.bones[i]!, c.skel)
      const at = `${targets[i]} at ${width}px`
      if (!kinds[i]!.startsWith('text')) {
        const real = place(el, c.real)
        expectNear(bone.x, real.x, `${at}, left`)
        if (options?.checkY) expectNear(bone.y, real.y, `${at}, top`)
        expectNear(bone.width, real.width, `${at}, width`)
        expectNear(bone.height, real.height, `${at}, height`)
        continue
      }
      const text = ink(el, c.real)
      const box = content(el, c.real)
      expectNear(bone.x, text.x, `${at}, left`)
      if (options?.checkY) {
        // Block margins center the thin bar inside the captured line box.
        const margin =
          kinds[i] === 'text-line' ? Number.parseFloat(getComputedStyle(c.bones[i]!).marginTop) : 0
        expectNear(bone.y - margin, box.y, `${at}, top`)
      }
      expect(bone.width, `${at}, width`).toBeGreaterThanOrEqual(
        Math.min(captured[i]!, box.width) - PX,
      )
      expect(bone.x + bone.width, `${at}, right`).toBeLessThanOrEqual(
        Math.max(box.x + box.width, text.x + text.width) + PX,
      )
      if (kinds[i] === 'text-line')
        expect(bone.width, `${at}, width`).toBeLessThanOrEqual(captured[i]! + PX)
      else expectNear(bone.height, box.height, `${at}, height`)
    }
  }
}
