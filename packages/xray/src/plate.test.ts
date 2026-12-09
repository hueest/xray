import { build } from 'vite'
import { describe, expect, it } from 'vitest'

import { xrayVitePlugin } from './index.ts'

describe('BASE_CSS', () => {
  it('keeps light-dark() and the leaf hint through a Vite build', async () => {
    // Pin Vite 8's default targets so lightningcss's light-dark() rewrite is exercised.
    // Unguarded light-dark() values break Bone fills when no rewritten color-scheme sits nearby.
    const output = await build({
      configFile: false,
      logLevel: 'silent',
      plugins: [xrayVitePlugin()],
      build: {
        write: false,
        cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
        rolldownOptions: { input: 'virtual:xray/base.css' },
      },
    })
    const files = (Array.isArray(output) ? output : [output]).flatMap((o) =>
      'output' in o ? o.output : [],
    )
    const css = files.map((file) => (file.type === 'asset' ? String(file.source) : '')).join('')
    expect(css).not.toContain('--lightningcss-')
    expect(css).toContain('light-dark(')
    expect(css).toMatch(/\.xr-leaf:before\{[^}]*--xr-iw/)
  })
})
