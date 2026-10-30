import { defineConfig } from 'vitest/config'
import solid from '@solidjs/vite-plugin'

// Scope the Solid transform to HUD files so React adapters keep the default TSX transform.
export default defineConfig({
  plugins: [solid({ include: ['**/hud.tsx', '**/hud.test.tsx'] })],
  // @solidjs/web's node condition points at the SSR build where `render` throws; HUD tests mount.
  resolve: { conditions: ['development', 'browser'] },
  test: {
    // vite-plugin-solid defaults to jsdom (uninstalled); pin back to node for per-file pragmas.
    environment: 'node',
    server: {
      deps: {
        // Inline Solid so its browser/dev conditions resolve consistently under vitest.
        inline: [/solid-js/, /@solidjs/],
        // Route test tmp plate imports (`?t=` cache-busters, ADR 0034) to Node's native loader
        // instead of vitest's runner, which strips the timestamp and misparses TS `as const`.
        external: [/[\\/]xray-[^\\/]*[\\/]/],
      },
    },
  },
})
