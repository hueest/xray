import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { dirname, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { stringify as devalueStringify } from 'devalue'
import type { Plugin } from 'vite'
import type { CapturePolicy } from './presets.ts'
import {
  BASE_CSS,
  type CropLimits,
  emptyPlate,
  type GatedPlate,
  type SaveReport,
  type Span,
  type StoredPlate,
  stitchCss,
  VIRTUAL_PREFIX,
} from './plate.ts'
import { describeSave, spansMinus } from './breakpoints.ts'
import { collectRefs, serializePlate } from './chunk.ts'
import {
  type CaptureDiagnostic,
  diagnosticsHeader,
  formatDiagnostic,
  makeDiagnostic,
} from './diagnostics.ts'
import { renderEnvFile, renderPlateSourceModule, UNCAPTURED } from './plate-source.ts'
import { isValidPlateName } from './name.ts'
import { parseStoredPlate, storedPlateIssue } from './validate.ts'

export type {
  CropLimits,
  Plate,
  PlateNode,
  PlateRule,
  LeafKind,
  StoredPlate,
  ViewCapture,
} from './plate.ts'
export { collectRefs } from './chunk.ts'
export { isValidPlateName } from './name.ts'

/** Mutually exclusive dev-only Fixture boot policy (ADR 0015, ADR 0034). Omit for manual mode. */
export type XrayFixturesOptions =
  | {
      /** Record live `data` automatically (`'first-ready'` or `'always'`). */
      record: 'first-ready' | 'always'
      replay?: never
    }
  | {
      /** Replay committed Fixtures on boot (`'prefer'` or `'missing-only'`). */
      replay: 'prefer' | 'missing-only'
      record?: never
    }

/** Dev-only Capture defaults for all Sites. */
export interface XrayCaptureOptions extends CapturePolicy {
  /** Engage Capture automatically on page boot in dev. Default: `false`. */
  auto?: boolean
  /** Settle delay in milliseconds before capturing a ready Skeleton. Default: `200`. */
  delay?: number
  /** Upper bound in milliseconds on waiting for a busy subtree to settle. Default: `5000`. */
  settleCap?: number
  /**
   * Collect-stage size limits (ADR 0022). Oversized captures are refused rather than truncated.
   * Defaults: `maxNodes: 4096`, `maxBreadth: 512`, `maxDepth: 32`.
   */
  collect?: {
    maxNodes?: number
    maxBreadth?: number
    maxDepth?: number
  }
  /**
   * Plate-level Crop bounds down and across from the Plate's top-left corner (ADR 0022). Numbers
   * are px, strings are CSS lengths resolved at capture, and `Infinity` disables cropping on that
   * axis. Default: `{ height: 2400, width: '150vw' }`.
   */
  crop?: CropLimits
}

/** Dev client, HUD, capture, and Fixture configuration for `vite dev`. */
export interface XrayDevOptions {
  /** Mount the dev HUD deck and plate list. Default: `false`. */
  hud?: boolean
  /** Engage Capture on boot (`true`) or configure Capture defaults. Default: `false`. */
  capture?: boolean | XrayCaptureOptions
  /** Dev-only Fixture Record or Replay boot mode (mutually exclusive). Omit for manual mode. */
  fixtures?: XrayFixturesOptions
}

/** Options for `xrayVitePlugin()`. */
export interface XrayOptions {
  /**
   * Directory for plate modules (`<name>.ts`, ADR 0034) relative to the Vite root. Default:
   * `src/plates` (ADR 0032), matching standard `include: ["src"]` tsconfigs.
   */
  platesDir?: string
  /**
   * Skip writing `src/plates/xray-env.gen.d.ts` (ADR 0032). Existing committed env files remain
   * active until deleted. Default: `false`.
   */
  noTypes?: boolean
  /**
   * Dev client configuration. Boots headless (`window.__XRAY__`, Hot-swap, `?xray-*`) by default in
   * `vite dev`. Pass `'off'` to disable dev client injection and dev adapter aliasing.
   */
  dev?: 'off' | XrayDevOptions
}

const RESOLVED_PREFIX = `\0${VIRTUAL_PREFIX}`
const BOOT_ID = 'virtual:xray/client'
const ADAPTER_ID = 'virtual:xray/react'
// Dev-only virtual module importing every recorded `fixture` export as live values (ADR 0033).
const FIXTURES_ID = 'virtual:xray/fixtures'
const RESOLVED_FIXTURES_ID = `\0${FIXTURES_ID}`
const ENDPOINT = '/__xray'

// Leave virtual CSS ids un-`\0`-prefixed so Vite's internal CSS plugins match on `.css`.
const BASE_CSS_ID = 'virtual:xray/base.css'
const plateCssId = (name: string): string => `${VIRTUAL_PREFIX}${name}.css`

/**
 * Create the Vite plugins (`xray:data` and dev-only `xray:dev`) that resolve committed Plates and
 * drive dev-time Capture, Fixtures, and Hot-swap.
 */
export function xrayVitePlugin(options: XrayOptions = {}): Plugin[] {
  const platesDir = options.platesDir ?? 'src/plates'
  const devOff = options.dev === 'off'
  const devOpts: XrayDevOptions = typeof options.dev === 'object' ? options.dev : {}
  const captureOpts = typeof devOpts.capture === 'object' ? devOpts.capture : undefined
  const capture =
    !devOff &&
    (typeof devOpts.capture === 'boolean' ? devOpts.capture : (captureOpts?.auto ?? false))
  const hud = !devOff && (devOpts.hud ?? false)
  const recordMode = devOpts.fixtures?.record ?? 'manual'
  const replayMode = devOpts.fixtures?.replay ?? false
  const fixtureTypes = !options.noTypes
  let root = process.cwd()
  const entries = new Set<string>()

  const dir = () => resolve(root, platesDir)

  let building = false
  const warned = new Map<string, string>()
  const platePath = (name: string) => resolve(root, platesDir, `${name}.ts`)
  const envPath = () => resolve(root, platesDir, 'xray-env.gen.d.ts')

  const data: Plugin = {
    name: 'xray:data',
    configResolved(config) {
      root = config.root
      building = config.command === 'build'
    },
    resolveId(id) {
      // Keep virtual CSS ids unprefixed so Vite routes them through its CSS pipeline.
      if (id === BASE_CSS_ID) return id
      if (id.startsWith(VIRTUAL_PREFIX) && id.endsWith('.css')) return id
      if (id.startsWith(VIRTUAL_PREFIX)) return `\0${id}`
      return undefined
    },
    async load(id) {
      if (id === BASE_CSS_ID) return BASE_CSS
      if (id.startsWith(VIRTUAL_PREFIX) && id.endsWith('.css')) {
        const name = id.slice(VIRTUAL_PREFIX.length, -'.css'.length)
        if (!isValidPlateName(name)) return ''
        // Skip addWatchFile to prevent capture writes from reloading the module in a loop.
        const { plate } = await importPlateSource(platePath(name))
        return plate ? bakeStitches(plate, name).css : ''
      }
      if (!id.startsWith(RESOLVED_PREFIX)) return undefined
      const name = id.slice(RESOLVED_PREFIX.length)
      // Skip addWatchFile so capture writes do not remount boundaries; updates flow over `xray:plate`.
      const source = isValidPlateName(name) ? await importPlateSource(platePath(name)) : undefined
      if (!source?.plate && !source?.uncaptured) {
        // Fail builds on uncaptured Plates so production never ships a blank loading state; dev warns per transition.
        const issue = uncapturedIssue(name, `${platesDir}/${name}.ts`, source)
        if (building) this.error(issue)
        if (warned.get(name) !== issue.pluginCode) {
          this.warn(issue)
          warned.set(name, issue.pluginCode)
        }
      } else {
        warned.delete(name)
      }
      return renderPlateModule(source?.plate ?? emptyPlate(name), name)
    },
  }

  const dev: Plugin = {
    name: 'xray:dev',
    apply: 'serve',
    // Swap the production adapter for the dev adapter in serve unless dev client is off (ADR 0008).
    config() {
      if (devOff) return undefined
      return {
        resolve: {
          alias: [
            { find: /^@hueest\/xray\/react$/, replacement: ADAPTER_ID },
            { find: /^@hueest\/xray\/client$/, replacement: BOOT_ID },
          ],
        },
        // The virtual adapter hides React from the initial dependency scan. Discovering it
        // mid-hydration can load a second copy of React before Vite reloads the page.
        optimizeDeps: { include: ['@hueest/xray/react/dev'], exclude: ['@hueest/xray/client'] },
      }
    },
    configResolved(config) {
      entries.clear()
      if (devOff) return
      const client = config.environments.client
      if (!client) return
      const input =
        client.build.rolldownOptions?.input ?? client.build.rollupOptions.input ?? client.input
      if (!input) return
      for (const file of typeof input === 'string' ? [input] : Object.values(input)) {
        if (/\.[cm]?[jt]sx?$/.test(file))
          entries.add(resolve(config.root, file).replaceAll('\\', '/'))
      }
    },
    transform(code, id) {
      if (this.environment.name !== 'client' || !entries.has(id)) return undefined
      return `import '${BOOT_ID}';\n${code}`
    },
    transformIndexHtml: {
      order: 'pre',
      handler() {
        if (devOff) return undefined
        // Prepend to <head> so the hook and matchMedia interception run before first render.
        return [
          {
            tag: 'script',
            attrs: { type: 'module', src: `/@id/${BOOT_ID}` },
            injectTo: 'head-prepend',
          },
        ]
      },
    },
    resolveId(id) {
      if (id === BOOT_ID || id === ADAPTER_ID) return id
      if (id === FIXTURES_ID) return RESOLVED_FIXTURES_ID
      return undefined
    },
    load(id, context) {
      if (id === ADAPTER_ID) {
        return `${context?.ssr ? '' : `import '${BOOT_ID}';\n`}export * from '@hueest/xray/react/dev'`
      }
      if (id === RESOLVED_FIXTURES_ID) return fixturesModule(resolve(root, platesDir), platesDir)
      if (id !== BOOT_ID) return undefined
      if (devOff || context?.ssr) return 'export {}'
      return bootstrapCode(captureOpts, hud, capture, recordMode, replayMode)
    },
    configureServer(server) {
      const regenEnv = fixtureTypes
        ? () => regenerateEnvFile(dir(), envPath())
        : () => Promise.resolve()
      void regenEnv()
      server.watcher.add(dir())
      const onPlateModule = (file: string, removed: boolean) => {
        if (!file.startsWith(dir()) || !file.endsWith('.ts') || file.endsWith('.d.ts')) return
        const name = relative(dir(), file).slice(0, -'.ts'.length)
        if (!isValidPlateName(name)) return
        // Bump revision to defeat same-millisecond mtime collisions in Node's ESM cache.
        bumpFileRev(file)
        const fixturesMod = server.moduleGraph?.getModuleById(RESOLVED_FIXTURES_ID)
        if (fixturesMod) {
          server.moduleGraph?.invalidateModule(fixturesMod)
          // Reload the self-accepting fixtures module so newly added or removed Fixtures update open tabs.
          void server.reloadModule?.(fixturesMod)
        }
        void invalidatePlateModules(server, name)
        void regenEnv()
        if (removed) {
          // Clear live store and Coverage when a plate module is deleted.
          announcePlate(server.ws, name, null)
          return
        }
        void importPlateSource(file).then(({ plate, uncaptured }) => {
          // Clear cached dev warnings when a Plate recovers via Hot-swap without a reload.
          if (plate || uncaptured) warned.delete(name)
          if (plate) announcePlate(server.ws, name, plate)
        })
      }
      server.watcher.on('add', (file: string) => onPlateModule(file, false))
      server.watcher.on('change', (file: string) => onPlateModule(file, false))
      server.watcher.on('unlink', (file: string) => onPlateModule(file, true))
      if (devOff) return
      server.middlewares.use(ENDPOINT, (req, res) => {
        if (req.method === 'GET' && req.url === '/coverage') {
          void readCoverage(dir()).then((coverage) => {
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify(coverage))
          })
          return
        }
        // Block cross-origin browser writes to the working tree; non-browser tools have no Origin.
        if (req.method === 'POST' && !isSameOriginWrite(req)) {
          res.statusCode = 403
          res.end('forbidden')
          server.config.logger.warn(
            '[xray] rejected a cross-origin POST to /__xray (origin/host mismatch).',
          )
          return
        }
        if (req.url === '/fixture') {
          void handleFixturePost(req, res, server, platePath)
          return
        }
        void handleCapturePost(req, res, server, platePath, (name) => warned.delete(name))
      })
    },
  }

  return [data, dev]
}

function cropLiteral(value: number | string | undefined): string {
  return typeof value === 'string' ? JSON.stringify(value) : String(value)
}

// Install client before HUD so the HUD finds the initialized stores.
function bootstrapCode(
  {
    delay = 200,
    settleCap = 5_000,
    controls,
    ornaments,
    frames,
    paragraphs,
    collect,
    crop,
  }: XrayCaptureOptions = {},
  hud: boolean,
  capture: boolean,
  recordMode: 'manual' | 'first-ready' | 'always',
  replayMode: false | 'prefer' | 'missing-only',
): string {
  return [
    `import { installXrayClient } from '@hueest/xray/internal/client'`,
    ...(hud ? [`import { installXrayHud } from '@hueest/xray/internal/hud'`] : []),
    'if (typeof window !== "undefined" && !globalThis.__XRAY__) {',
    'installXrayClient({',
    `  delay: ${delay},`,
    `  settleCap: ${settleCap},`,
    `  controls: ${JSON.stringify(controls)},`,
    `  ornaments: ${JSON.stringify(ornaments)},`,
    `  frames: ${JSON.stringify(frames)},`,
    `  paragraphs: ${JSON.stringify(paragraphs)},`,
    `  collect: ${JSON.stringify(collect ?? {})},`,
    // Avoid JSON.stringify because `Infinity` serializes as null.
    `  crop: { height: ${cropLiteral(crop?.height)}, width: ${cropLiteral(crop?.width)} },`,
    `  capture: ${capture},`,
    `  record: ${JSON.stringify(recordMode)},`,
    `  replay: ${JSON.stringify(replayMode)},`,
    // Surface server refusal reasons in the rejection so the HUD can display them (ADR 0033).
    '  recordFixtureSink(payload) {',
    `    return fetch('${ENDPOINT}/fixture', {`,
    "      method: 'POST',",
    "      headers: { 'content-type': 'application/json' },",
    '      body: JSON.stringify(payload),',
    '    }).then((response) => {',
    '      if (response.ok) return',
    '      return response.text().then((body) => {',
    "        throw new Error('xray fixture POST failed: ' + response.status + (body ? ' — ' + body : ''))",
    '      })',
    '    })',
    '  },',
    // Return the promise and parse the SaveReport; reject on non-2xx so stops await confirmation (ADR 0022).
    '  sink(payload) {',
    `    return fetch('${ENDPOINT}', {`,
    "      method: 'POST',",
    "      headers: { 'content-type': 'application/json' },",
    '      body: JSON.stringify(payload),',
    '    }).then((response) => {',
    "      if (!response.ok) throw new Error('xray sink POST failed: ' + response.status)",
    '      return response.json()',
    '    })',
    '  },',
    '})',
    ...(hud ? ['installXrayHud()'] : []),
    `void fetch('${ENDPOINT}/coverage')`,
    '  .then((response) => response.json())',
    '  .then((coverage) => {',
    '    for (const [name, c] of Object.entries(coverage)) globalThis.__XRAY__?.internal.coverage?.set(name, c)',
    '  })',
    '  .catch(() => {})',
    // Dynamic import runs after `installXrayClient` so the fixture store exists before seeding (ADR 0033).
    "void import('virtual:xray/fixtures').catch(() => {})",
    'if (import.meta.hot) {',
    "  import.meta.hot.on('xray:plate', (data) => {",
    '    globalThis.__XRAY__?.internal.updatePlate?.(data.name, data.plate)',
    // Empty spans mean the plate module is gone.
    '    const coverage = globalThis.__XRAY__?.internal.coverage',
    '    if (data.spans.length === 0) coverage?.delete(data.name)',
    '    else coverage?.set(data.name, { breakpoints: data.breakpoints, spans: data.spans })',
    '  })',
    '}',
    '}',
    '',
  ].join('\n')
}

interface CaptureRequest {
  method?: string
  headers?: Record<string, string | string[] | undefined>
  on(event: 'data' | 'end', listener: (chunk?: Buffer | string) => void): unknown
  destroy?: () => void
}

interface CaptureResponse {
  statusCode: number
  setHeader?(name: string, value: string): unknown
  end(chunk?: string): unknown
}

interface PlateBroadcaster {
  send(payload: unknown): void
}

interface ServerLogger {
  info(message: string): void
  warn(message: string): void
}

interface CaptureServer {
  ws: PlateBroadcaster
  config?: { logger?: ServerLogger }
  moduleGraph?: { getModuleById(id: string): unknown; invalidateModule(mod: unknown): void }
  reloadModule?(mod: unknown): Promise<void>
}

// Invalidate the JS tree module (cache-only, no live reload to avoid capture loops) and live-reload
// the CSS module over CSS HMR so fresh class names and styles stay in lockstep across reloads.
async function invalidatePlateModules(server: CaptureServer, name: string): Promise<void> {
  const jsMod = server.moduleGraph?.getModuleById(RESOLVED_PREFIX + name)
  if (jsMod) server.moduleGraph?.invalidateModule(jsMod)
  const cssMod = server.moduleGraph?.getModuleById(plateCssId(name))
  if (cssMod) await server.reloadModule?.(cssMod)
}

function reportServerDiagnostics(
  server: CaptureServer,
  name: string,
  diagnostics: readonly CaptureDiagnostic[] | undefined,
): void {
  if (!diagnostics || diagnostics.length === 0) return
  const text = [diagnosticsHeader(name), ...diagnostics.map((d) => formatDiagnostic(d))].join('\n')
  const logger = server.config?.logger
  if (logger) logger.warn(text)
  else console.warn(text)
}

// Respond with the save report and log it, warning when a save drops Coverage bands.
function answerSave(
  server: CaptureServer,
  res: CaptureResponse,
  previous: StoredPlate | null,
  stored: StoredPlate,
  status: SaveReport['status'],
): void {
  const before = previous?.spans ?? []
  const after = stored.spans
  const report: SaveReport = {
    name: stored.name,
    status,
    lost: status === 'changed' ? spansMinus(before, after) : [],
    gained: status === 'changed' ? spansMinus(after, before) : [],
  }
  const text = `[xray] ${describeSave(report)}`
  const logger = server.config?.logger ?? console
  if (report.lost.length > 0) logger.warn(text)
  else logger.info(text)
  res.statusCode = 200
  res.setHeader?.('content-type', 'application/json')
  res.end(JSON.stringify(report))
}

// Plates past this size almost always mean `<Skeleton>` sits too high in the tree.
const MAX_PLATE_BYTES = 2_000_000
// Envelope headroom above `MAX_PLATE_BYTES`, enforced while streaming against lying headers.
const MAX_BODY_BYTES = 4_000_000

function isJsonContentType(value: string | string[] | undefined): boolean {
  const header = Array.isArray(value) ? value[0] : value
  if (typeof header !== 'string') return false
  return /^application\/json\b/i.test(header.trim())
}

// Block cross-origin browser POSTs; allow non-browser requests that omit `Origin`.
function isSameOriginWrite(req: CaptureRequest): boolean {
  const origin = Array.isArray(req.headers?.origin) ? req.headers.origin[0] : req.headers?.origin
  if (origin === undefined || origin === 'null') return origin === undefined
  const host = Array.isArray(req.headers?.host) ? req.headers.host[0] : req.headers?.host
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// Read a stored Plate's captured spans (ADR 0029).
function coverageOf(plate: StoredPlate): { breakpoints: number[]; spans: Span[] } {
  return { breakpoints: plate.breakpoints, spans: plate.spans }
}

// Broadcast tree-only Plate chunks and Coverage over WS; CSS updates travel via CSS HMR (ADR 0026).
function announcePlate(ws: PlateBroadcaster, name: string, stored: StoredPlate | null): void {
  const merged = stored
    ? { v: stored.v, name, tree: stored.tree, css: stored.css }
    : emptyPlate(name)
  ws.send({
    type: 'custom',
    event: 'xray:plate',
    data: {
      name,
      plate: serializePlate(merged),
      // Clear Coverage when a plate module is deleted.
      ...(stored ? coverageOf(stored) : { breakpoints: [], spans: [] }),
    },
  })
}

/**
 * Read per-plate breakpoints and captured spans from committed plate modules on disk (ADR 0029).
 *
 * @internal
 */
export async function readCoverage(
  dir: string,
): Promise<Record<string, { breakpoints: number[]; spans: Span[] }>> {
  const out: Record<string, { breakpoints: number[]; spans: Span[] }> = {}
  for (const [name, { plate }] of await importPlateSources(dir)) {
    if (plate) out[name] = coverageOf(plate)
  }
  return out
}

async function importPlateSources(
  dir: string,
): Promise<[string, Awaited<ReturnType<typeof importPlateSource>>][]> {
  const names = plateModuleNames(dir)
  const sources = await Promise.all(
    names.map((name) => importPlateSource(resolve(dir, `${name}.ts`))),
  )
  return names.map((name, i) => [name, sources[i]!])
}

async function fixtureBearingNames(dir: string): Promise<string[]> {
  const entries = await importPlateSources(dir)
  return entries.filter(([, source]) => source.hasFixture).map(([name]) => name)
}

// `isValidPlateName` rejects dotted stems, filtering out sidecars like `xray-env.gen.d.ts`.
function plateModuleNames(dir: string): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir, { recursive: true, encoding: 'utf8' })
  } catch {
    return []
  }
  const names: string[] = []
  for (const entry of entries) {
    const rel = entry.replaceAll('\\', '/')
    if (!rel.endsWith('.ts') || rel.endsWith('.d.ts')) continue
    const name = rel.slice(0, -'.ts'.length)
    if (isValidPlateName(name)) names.push(name)
  }
  return names.toSorted()
}

// Generate `virtual:xray/fixtures` to seed live Fixture values through Vite's module graph (ADR 0033).
async function fixturesModule(dir: string, platesDir: string): Promise<string> {
  const names = await fixtureBearingNames(dir)
  const imports = names.map(
    (name, i) => `import { fixture as f${i} } from ${JSON.stringify(`/${platesDir}/${name}.ts`)}`,
  )
  const entries = names.map((name, i) => `  ${JSON.stringify(name)}: f${i},`)
  return [
    ...imports,
    'const values = {',
    ...entries,
    '}',
    'globalThis.__XRAY__?.internal.fixtures?.seed?.(values, true)',
    'if (import.meta.hot) import.meta.hot.accept()',
    '',
  ].join('\n')
}

// Skip writing when unchanged so watcher callbacks do not churn disk mtime.
async function regenerateEnvFile(dir: string, file: string): Promise<void> {
  const text = renderEnvFile(await fixtureBearingNames(dir))
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}

// Validate method, content-type, and byte budget before and during streaming; messages stay generic (ADR 0023).
function readJsonPost(req: CaptureRequest, res: CaptureResponse): Promise<string | null> {
  if (req.method !== 'POST') {
    res.statusCode = 405
    res.end()
    return Promise.resolve(null)
  }
  if (!isJsonContentType(req.headers?.['content-type'])) {
    res.statusCode = 415
    res.end('unsupported media type')
    return Promise.resolve(null)
  }
  const declared = Number(
    Array.isArray(req.headers?.['content-length'])
      ? req.headers['content-length'][0]
      : req.headers?.['content-length'],
  )
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    res.statusCode = 413
    res.end('payload too large')
    return Promise.resolve(null)
  }
  return new Promise((resolvePromise) => {
    let body = ''
    let bytes = 0
    let aborted = false
    req.on('data', (chunk) => {
      if (aborted) return
      const text = typeof chunk === 'string' ? chunk : (chunk?.toString() ?? '')
      // Count UTF-8 bytes rather than characters and abort immediately once over budget.
      bytes += Buffer.byteLength(text)
      if (bytes > MAX_BODY_BYTES) {
        aborted = true
        res.statusCode = 413
        res.end('payload too large')
        req.destroy?.()
        resolvePromise(null)
        return
      }
      body += text
    })
    req.on('end', () => {
      if (!aborted) resolvePromise(body)
    })
  })
}

// Serialize concurrent Capture and Record read-modify-write upserts per file (ADR 0034).
const writeLocks = new Map<string, Promise<void>>()
const fileRevs = new Map<string, number>()

function bumpFileRev(file: string): void {
  fileRevs.set(file, (fileRevs.get(file) ?? 0) + 1)
}

function withFileLock<T>(file: string, fn: () => Promise<T>): Promise<T> {
  const prev = writeLocks.get(file) ?? Promise.resolve()
  const run = prev.then(fn)
  writeLocks.set(
    file,
    run.then(
      () => undefined,
      () => undefined,
    ),
  )
  return run
}

/**
 * Upsert a recorded Fixture into its committed plate module without reviving page values (ADR
 * 0034).
 *
 * @internal
 */
export async function handleFixturePost(
  req: CaptureRequest,
  res: CaptureResponse,
  server: Pick<CaptureServer, 'config'>,
  platePath: (name: string) => string,
): Promise<void> {
  const logger = server.config?.logger ?? console
  const body = await readJsonPost(req, res)
  if (body === null) return
  try {
    const raw: unknown = JSON.parse(body)
    if (
      !isRecord(raw) ||
      typeof raw.name !== 'string' ||
      !isValidPlateName(raw.name) ||
      typeof raw.data !== 'string'
    ) {
      res.statusCode = 400
      res.end('invalid fixture payload')
      return
    }
    // Bind narrowed fields before entering the async lock closure.
    const name = raw.name
    const file = platePath(name)
    const fixturePayload = JSON.parse(raw.data) as unknown
    await withFileLock(file, async () => {
      const { plate, invalid, uncaptured } = await importPlateSource(file)
      if (invalid) {
        // The plate half cannot be read back, so writing would drop it.
        logger.warn(
          `[xray] not writing the "${name}" Fixture: ${name}.ts does not load as a Plate. Fix the file or capture the Plate again first.`,
        )
        res.statusCode = 409
        res.end('the plate module does not load')
        return
      }
      const moduleText = renderPlateSourceModule({
        plate: uncaptured ? UNCAPTURED : plate,
        fixturePayload,
      })
      // Skip unchanged writes so mtime and file watchers stay quiet.
      if (existsSync(file) && readFileSync(file, 'utf8') === moduleText) {
        res.statusCode = 204
        res.end()
        return
      }
      const moduleBytes = Buffer.byteLength(moduleText)
      if (moduleBytes > MAX_PLATE_BYTES) {
        // Shared references inline as duplicates (ADR 0033), so enforce the rendered size cap too.
        logger.warn(
          `[xray] not writing the "${name}" Fixture: ${Math.round(moduleBytes / 1000)}KB exceeds the cap.`,
        )
        res.statusCode = 413
        res.end('fixture too large')
        return
      }
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, moduleText)
      bumpFileRev(file)
      res.statusCode = 204
      res.end()
    })
  } catch (error) {
    // Surface renderer refusal reasons (e.g. unsupported value types) to the HUD.
    res.statusCode = 400
    const reason = error instanceof Error ? error.message : 'invalid fixture payload'
    res.end(`invalid fixture payload: ${reason}`)
  }
}

/**
 * Validate a posted `StoredPlate` envelope, upsert it into the plate module while preserving any
 * recorded Fixture, and Hot-swap the open page (ADR 0022, ADR 0034).
 *
 * @internal
 */
export async function handleCapturePost(
  req: CaptureRequest,
  res: CaptureResponse,
  server: CaptureServer,
  platePath: (name: string) => string,
  onSaved?: (name: string) => void,
): Promise<void> {
  const body = await readJsonPost(req, res)
  if (body === null) return
  const logger = server.config?.logger ?? console
  try {
    const raw: unknown = JSON.parse(body)
    const envelope = isRecord(raw) ? raw : undefined
    const stored = parseStoredPlate(envelope?.plate)
    if (!stored) {
      // Keep the response generic; log the failure reason server-side only.
      logger.warn(`[xray] rejected a capture: ${storedPlateIssue(envelope?.plate) ?? 'no plate'}`)
      res.statusCode = 400
      res.end('invalid capture payload')
      return
    }
    reportServerDiagnostics(server, stored.name, validEnvelopeDiagnostics(envelope?.diagnostics))
    const file = platePath(stored.name)
    await withFileLock(file, async () => {
      const existing = await importPlateSource(file)
      if (existing.invalid) {
        reportServerDiagnostics(server, stored.name, [
          makeDiagnostic('invalid-plate-file', { detail: `${stored.name}.ts` }),
        ])
      }
      // Re-serialize any existing Fixture so Capture never silently drops it (ADR 0034).
      const fixturePayload = existing.hasFixture
        ? (JSON.parse(devalueStringify(existing.fixture)) as unknown)
        : undefined
      const serialized = renderPlateSourceModule({ plate: stored, fixturePayload })
      // Compare values so formatted files count as unchanged and keep their mtime.
      if (existing.plate && isDeepStrictEqual(existing.plate, stored)) {
        onSaved?.(stored.name)
        answerSave(server, res, existing.plate, stored, 'unchanged')
        return
      }
      const serializedBytes = Buffer.byteLength(serialized)
      if (serializedBytes > MAX_PLATE_BYTES) {
        logger.warn(
          `[xray] not writing "${stored.name}": ${Math.round(serializedBytes / 1000)}KB exceeds the cap. The <Skeleton> likely sits too high in the tree.`,
        )
        res.statusCode = 413
        res.end('plate too large')
        return
      }
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, serialized)
      bumpFileRev(file)
      onSaved?.(stored.name)
      announcePlate(server.ws, stored.name, stored)
      // Fire-and-forget invalidation; do not block the POST response on dev HMR.
      void invalidatePlateModules(server, stored.name)
      const replaced = existing.plate !== null || existing.invalid
      answerSave(server, res, existing.plate, stored, replaced ? 'changed' : 'new')
    })
  } catch (error) {
    // Keep error responses generic; strip control chars and cap length before logging since errors may quote the payload.
    const reason = (error instanceof Error ? error.message : String(error))
      .replaceAll(/\p{Cc}/gu, ' ')
      .slice(0, 200)
    logger.warn(`[xray] rejected a capture: ${reason}`)
    res.statusCode = 400
    res.end('invalid capture payload')
  }
}

// Filter transient envelope diagnostics without failing the post on malformed entries.
function validEnvelopeDiagnostics(value: unknown): CaptureDiagnostic[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out: CaptureDiagnostic[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.code !== 'string' || typeof item.message !== 'string') {
      continue
    }
    out.push({
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- formatted by code; an unknown code prints verbatim
      code: item.code as CaptureDiagnostic['code'],
      message: item.message,
      ...(typeof item.count === 'number' ? { count: item.count } : {}),
      ...(typeof item.detail === 'string' ? { detail: item.detail } : {}),
    })
  }
  return out.length > 0 ? out : undefined
}

// Load a committed plate module via Node's native loader with mtime+rev cache busting (ADR 0034).
// Distinguishes missing files from present-but-invalid ones.
async function importPlateSource(file: string): Promise<{
  plate: StoredPlate | null
  fixture: unknown
  hasFixture: boolean
  invalid: boolean
  // Opt-out via `export const plate = 'uncaptured'`.
  uncaptured: boolean
}> {
  let mtime: number
  try {
    mtime = statSync(file).mtimeMs
  } catch {
    return { plate: null, fixture: undefined, hasFixture: false, invalid: false, uncaptured: false }
  }
  // Include a monotonic revision to defeat same-millisecond mtime collisions in Node's ESM cache.
  const key = `${mtime}-${fileRevs.get(file) ?? 0}`
  let ns: Record<string, unknown>
  try {
    // @vite-ignore keeps bundlers and vitest from rewriting this runtime file URL.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- a dynamic import's namespace; every member is validated below
    ns = (await import(/* @vite-ignore */ `${pathToFileURL(file).href}?t=${key}`)) as Record<
      string,
      unknown
    >
  } catch {
    return { plate: null, fixture: undefined, hasFixture: false, invalid: true, uncaptured: false }
  }
  const uncaptured = ns.plate === UNCAPTURED
  const plate = ns.plate == null || uncaptured ? null : parseStoredPlate(ns.plate)
  return {
    plate,
    fixture: ns.fixture,
    hasFixture: 'fixture' in ns,
    invalid: ns.plate != null && !uncaptured && !plate,
    uncaptured,
  }
}

function uncapturedIssue(
  name: string,
  file: string,
  source: Awaited<ReturnType<typeof importPlateSource>> | undefined,
): { message: string; pluginCode: string } {
  const optOut = `or commit ${file} with \`export const plate = '${UNCAPTURED}'\` to build without it`
  if (!source) {
    return { pluginCode: 'plate-name', message: `[xray] "${name}" is not a valid Plate name.` }
  }
  if (source.invalid) {
    return {
      pluginCode: 'plate-invalid',
      message: `[xray] the Plate "${name}" does not load: ${file} is broken or was captured by another version of xray. Capture it again in dev.`,
    }
  }
  if (source.hasFixture) {
    return {
      pluginCode: 'plate-fixture-only',
      message: `[xray] the Plate "${name}" has a Fixture and no capture. Capture it in dev, ${optOut}.`,
    }
  }
  return {
    pluginCode: 'plate-missing',
    message: `[xray] the Plate "${name}" has no capture. Capture it in dev, ${optOut}.`,
  }
}

function bakeStitches(plate: GatedPlate, name: string) {
  const refs = collectRefs(plate.tree).filter((ref) => ref !== name && isValidPlateName(ref))
  return { refs, css: [plate.css, ...refs.map(stitchCss)].join('\n') }
}

/**
 * Render the virtual module source for a Plate: side-effect CSS imports for `virtual:xray/base.css`
 * and `virtual:xray/plates/<name>.css`, static Stitch imports wired into `refs`, the tree-only
 * default export, and a tree-shakeable named `css` export (ADR 0006, ADR 0026).
 *
 * @internal
 */
export function renderPlateModule(merged: GatedPlate, name: string = merged.name): string {
  const { refs, css } = bakeStitches(merged, name)
  const json = JSON.stringify(serializePlate(merged, name))
  // Emit base.css before the plate's css via JS imports so Vite dedupes base.css once per app
  // while preserving source order.
  const cssImports = `import ${JSON.stringify(BASE_CSS_ID)}\nimport ${JSON.stringify(plateCssId(name))}`
  const cssExport = `export const css = ${JSON.stringify(css)}`
  if (refs.length === 0) return `${cssImports}\nexport default ${json}\n${cssExport}`
  const imports = refs
    .map((ref, i) => `import __xr${i} from ${JSON.stringify(VIRTUAL_PREFIX + ref)}`)
    .join('\n')
  const map = refs.map((ref, i) => `${JSON.stringify(ref)}: __xr${i}`).join(', ')
  return `${[cssImports, imports].join('\n')}\nexport default Object.assign(${json}, { refs: { ${map} } })\n${cssExport}`
}
