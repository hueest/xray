/**
 * Ambient wildcard declaration for `virtual:xray/plates/*` imports. Referenced automatically by the
 * generated `src/plates/xray-env.gen.d.ts` (ADR 0034). For manual setups, add `/// <reference
 * types="@hueest/xray/virtual" />` to a project `.d.ts` rather than setting tsconfig `types`, which
 * drops default ambient types like `vite/client`.
 */
declare module 'virtual:xray/plates/*' {
  import type { Plate } from '@hueest/xray'

  /**
   * Captured Plate for `virtual:xray/plates/<name>` (backed by `src/plates/<name>.ts`), or an empty
   * Plate until first Capture. Stitched child Plates are wired into `Plate.refs` via static
   * imports.
   */
  const plate: Plate
  export default plate
}
