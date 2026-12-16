import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'
import solid from '@solidjs/vite-plugin'

// Scope the Solid transform to HUD files so React adapters keep the default TSX transform.
export default defineConfig({
  plugins: [solid({ include: ['**/hud.tsx', '**/hud.test.tsx'] })],
  // @solidjs/web's node condition points at the SSR build where `render` throws; HUD tests mount.
  resolve: { conditions: ['development', 'browser'] },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: ['src/**/*.browser.test.ts'],
        },
      },
      // Layout tests run in real engines because happy-dom has no layout, and after unit tests
      // so three browser engines do not starve CPU-heavy tests like the tsc check.
      {
        optimizeDeps: {
          include: ['react', 'react-dom/client', 'react-dom/server', 'react/jsx-dev-runtime'],
        },
        test: {
          name: 'browser',
          sequence: { groupOrder: 1 },
          include: ['src/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            viewport: { width: 1280, height: 800 },
            instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }],
          },
        },
      },
    ],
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
