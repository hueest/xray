import { wordmark } from '../../../../assets/marks.ts'

const theme = `<style>@media (prefers-color-scheme: light) { svg { filter: invert(1) hue-rotate(180deg) } }</style>`

/** Serve the compact wordmark SVG with light-theme inversion for README embeds. */
export const GET = () =>
  new Response(wordmark.replace('</svg>', `${theme}</svg>`), {
    headers: { 'Content-Type': 'image/svg+xml' },
  })
