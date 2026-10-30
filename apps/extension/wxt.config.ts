import { defineConfig } from 'wxt'

// MV3 dev bridge (ADR 0010, ADR 0030): `debugger` drives CDP viewport emulation for Sweeps;
// `activeTab` + `scripting` allow per-tab toolbar injection on non-loopback dev origins.
export default defineConfig({
  manifest: {
    name: 'xray dev bridge',
    description: "Dev-only: sweep a skeleton's breakpoints and capture every view in one click.",
    permissions: ['debugger', 'activeTab', 'scripting'],
    action: {
      default_title: 'xray: connect this tab (dev bridge)',
    },
    icons: {
      16: '/icon/16.png',
      32: '/icon/32.png',
      48: '/icon/48.png',
      128: '/icon/128.png',
    },
  },
})
