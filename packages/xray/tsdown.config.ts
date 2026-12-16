import { defineConfig } from 'tsdown'
import solid from '@solidjs/vite-plugin'

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['esm'],
    platform: 'node',
    dts: true,
    // Remove stale skill copies so deleted root guides do not ship.
    clean: ['dist', 'skills'],
    failOnWarn: true,
    // Emit .js/.d.ts for type:module instead of platform:'node''s .mjs/.d.mts default.
    fixedExtension: false,
    copy: [
      // npm auto-includes LICENSE from the package root, while the canonical copy lives at repo root.
      { from: '../../LICENSE', to: '.' },
      // Bundle the root skill at the tarball root where pnpm discovers package skills.
      { from: '../../skills', to: '.' },
    ],
  },
  {
    entry: {
      core: 'src/core.ts',
      presets: 'src/presets.ts',
      react: 'src/react.tsx',
      'react.dev': 'src/react.dev.tsx',
      preamble: 'src/preamble.ts',
      // Internal dev bootstrap, imported via `./internal/client`.
      client: 'src/client.ts',
    },
    format: ['esm'],
    platform: 'browser',
    dts: true,
    clean: false,
    failOnWarn: true,
    fixedExtension: false,
    deps: {
      neverBundle: ['react', 'react/jsx-runtime'],
      // Inline browser-only capture/dev deps so internal chunks stay self-contained; prod react
      // chunks never reach them (ADR 0015, ADR 0019).
      alwaysBundle: ['devalue', '@chenglou/pretext'],
    },
  },
  {
    // Separate config isolates the Solid transform and runtime to the dev HUD chunk alone.
    entry: { hud: 'src/hud.tsx' },
    format: ['esm'],
    platform: 'browser',
    dts: true,
    clean: false,
    failOnWarn: true,
    fixedExtension: false,
    plugins: [solid()],
    // Run package checks on the final build entry so all exported dist files exist.
    publint: true,
    attw: { profile: 'esm-only', level: 'error' },
  },
])
