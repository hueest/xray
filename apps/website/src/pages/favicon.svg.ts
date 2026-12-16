import { icon } from '../../../../assets/marks.ts'

/** Serve the theme-adaptive crossed-bones favicon SVG. */
export const GET = () =>
  new Response(icon('favicon'), { headers: { 'Content-Type': 'image/svg+xml' } })
