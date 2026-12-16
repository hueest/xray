const femur =
  'M2.4 4.1C2.8 2.4 5.2 2 5.5 4c.2 1-.2 1.2.3 2.1C8 9.4 13.4 15 16.3 16.7c2 .8 1.4 2.5.2 2.9-1.6.5-1.6 2.2-3.3 1.6-1.2-.5-.7-1.8-1.5-3.1C9.1 14.8 5.5 10 3 7.9 2 7.3.4 7.6.5 5.8c0-1 .9-1.6 1.9-1.7Z'
const tibia =
  'M12.5 4.4c.3-1.1 1.4 0 2.6-.1 1.2-.1 1.6-1.2 2.4.2 1.5 2.2-.8 2.4-2.2 3.9C11.8 12.6 7 18.6 7 19.8c0 1.1-.6 1.4-1.4 1.4-1.2 0-1.4.5-2.2-.6-.5-.7-1.7-.5-1.7-1.8 0-1.1 1.3-1.4 2.3-2.3C7 13.2 12.5 6.7 12.5 5.3Z'

const crossing = `<clipPath id="xr-overlap"><path d="${femur}"/></clipPath>
  <path clip-path="url(#xr-overlap)" d="${tibia}"/>`

/** Compact 56x25 SVG wordmark for navbar and HUD surfaces. */
export const wordmark = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="25" viewBox="0 0 56 25" fill="#f3fbff">
  <path fill="#b4cfe0" d="${femur}"/>
  <path fill="#c9e2f1" d="${tibia}"/>
  ${crossing}
  <path fill-rule="evenodd" fill="#d2e7f4" d="M19.5 6h3.2v2.5Q24 5.5 27.5 5.8v3.5Q23 9 23 13v5h-3.5Z
    M28.6 9.3Q29.5 5.7 34.4 5.7 40 5.7 40 10.6V18h-3.3v-1.7q-1.3 2-4.3 2-4.2 0-4.2-3.6 0-3.1 4.6-3.8l2.8-.5q1-.2 1-1 0-1.2-2.1-1.2-2.1 0-2.6 1.8Z
    M36.6 12.1l-2.9.55q-2.1.35-2.1 1.75 0 1.5 1.9 1.5 3.1 0 3.1-3.2Z
    M42 6h3.5v5.9q0 2.7 2.4 2.7 2.8 0 2.8-3.3V6h3.5v10.1q0 6.4-6.7 6.4-3.3 0-5.6-1.6l1.3-2.6q2 1.3 4.3 1.3 3.2 0 3.2-3v-1.2q-1.4 2.1-4.2 2.1-4.5 0-4.5-4.8Z"/>
</svg>`

/** Data URI of the compact wordmark for CSS backgrounds and shadow roots. */
export const wordmarkUri = `data:image/svg+xml,${encodeURIComponent(wordmark)}`

/** Crossed-bones SVG icon for the browser favicon or extension toolbar sizes. */
export function icon(size: number | 'favicon') {
  const adaptive = size === 'favicon'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 32 32" fill="${adaptive ? '#162635' : '#70899f'}">
  ${adaptive ? '<style>@media (prefers-color-scheme: dark) { svg { fill: #dceef9 } }</style>' : ''}
  <g transform="translate(1.43 -3.2) scale(1.59)">
    <path d="${femur}"/>
    <path d="${tibia}"/>
    ${!adaptive && size >= 48 ? `<g fill="#acc7dc">${crossing}</g>` : ''}
  </g>
</svg>`
}
