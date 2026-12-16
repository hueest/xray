import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { defineConfig } from 'wxt'
import { icon } from '../../assets/marks.ts'

const icons = [16, 32, 48, 128].map((size) => [size, `icons/${size}.png`] as const)

// MV3 dev bridge (ADR 0010, ADR 0030): `debugger` drives CDP viewport emulation for Sweeps;
// `activeTab` + `scripting` allow per-tab toolbar injection on non-loopback dev origins.
export default defineConfig({
  hooks: {
    async 'build:done'({ config }, output) {
      await mkdir(join(config.outDir, 'icons'), { recursive: true })
      await Promise.all(
        icons.map(([size, fileName]) =>
          sharp(Buffer.from(icon(size)))
            .resize(size)
            .toFile(join(config.outDir, fileName)),
        ),
      )
      for (const [, fileName] of icons) output.publicAssets.push({ type: 'asset', fileName })
    },
  },
  manifest: {
    icons: Object.fromEntries(icons),
    name: 'xray dev bridge',
    description: "Dev-only: sweep a skeleton's breakpoints and capture every view in one click.",
    permissions: ['debugger', 'activeTab', 'scripting'],
    action: {
      default_title: 'xray: connect this tab (dev bridge)',
    },
  },
})
