import { boxOf } from './blink.ts'

const STYLE_ID = 'xr-highlight-style'

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .xr-highlight {
      position: fixed; pointer-events: none; z-index: 2147483645;
      border-radius: 4px;
      border: 2px solid oklch(0.62 0.11 246);
      box-shadow: 0 0 14px oklch(0.62 0.11 246 / 0.5), inset 0 0 10px oklch(0.62 0.11 246 / 0.25);
      transition: opacity 120ms ease-out;
    }
    @media (prefers-reduced-motion: reduce) {
      .xr-highlight { transition: none }
    }
  `
  ;(document.head ?? document.documentElement).append(style)
}

/**
 * Create the dev boundary highlight controller for a plate-name-to-Site resolver. Re-reads the
 * target box every frame so scrolling, resizes, and writer transfers stay tracked.
 */
export function createHighlighter(resolve: (name: string) => Element | undefined): {
  set: (name: string, on: boolean) => void
  dispose: () => void
} {
  let active: { name: string; overlay: HTMLDivElement; raf: number } | undefined

  const clear = (): void => {
    if (!active) return
    cancelAnimationFrame(active.raf)
    active.overlay.remove()
    active = undefined
  }

  const set = (name: string, on: boolean): void => {
    if (typeof document === 'undefined') return
    if (!on) {
      // Ignore stale mouseleave events after hover already moved to another row.
      if (active?.name === name) clear()
      return
    }
    if (active?.name === name) return
    clear()
    ensureStyle()
    const overlay = document.createElement('div')
    overlay.className = 'xr-highlight'
    overlay.style.opacity = '0'
    ;(document.body ?? document.documentElement).append(overlay)
    const entry = { name, overlay, raf: 0 }
    active = entry
    const track = (): void => {
      if (active !== entry) return
      const el = resolve(name)
      const box = el?.isConnected ? boxOf(el) : null
      if (box) {
        overlay.style.opacity = '1'
        overlay.style.left = `${box.left - 2}px`
        overlay.style.top = `${box.top - 2}px`
        overlay.style.width = `${box.width}px`
        overlay.style.height = `${box.height}px`
      } else {
        overlay.style.opacity = '0'
      }
      entry.raf = requestAnimationFrame(track)
    }
    track()
  }

  return { set, dispose: clear }
}
