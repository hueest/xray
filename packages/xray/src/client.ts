import { parse as devalueParse, stringify as devalueStringify } from 'devalue'
import { deriveBreakpoints, viewSpanFor } from './breakpoints.ts'
import { blinkCapture } from './blink.ts'
import { createHighlighter } from './highlight.ts'
import type {
  CaptureHook,
  CoverageStore,
  CropLimits,
  ExtensionStore,
  FixtureStore,
  ModeStore,
  MountedPlate,
  Plate,
  PlateCoverage,
  PlateStore,
  SaveReport,
  SessionSnapshot,
  SessionStore,
  SitesStore,
  StoredPlate,
  ToggleStore,
  XrayAgent,
  XrayModeState,
} from './plate.ts'
import {
  captureView,
  CaptureTooLargeError,
  type CollectLimits,
  type XrayCaptureWalker,
} from './measure.ts'
import { distilPlate } from './measure.ts'
import type { CapturePolicy } from './presets.ts'
import { serializePlateIR } from './serialize.ts'
import { emit, irFromTree, type PlateIR, type ViewIR } from './ir.ts'
import {
  type CaptureDiagnostic,
  diagnosticsHeader,
  formatDiagnostic,
  makeDiagnostic,
} from './diagnostics.ts'

/**
 * `/__xray` POST envelope (ADR 0022): the serialized `StoredPlate` written to disk plus transient
 * dev-only `diagnostics` logged server-side and never persisted (ADR 0008).
 */
export interface CaptureEnvelope {
  plate: StoredPlate
  diagnostics?: CaptureDiagnostic[]
}

/** Configuration for `installXrayClient()`. */
export interface ClientOptions extends CapturePolicy {
  /** Settle delay in milliseconds after a subtree goes quiet. Default: `200`. */
  delay?: number
  /** Upper bound in milliseconds on waiting for Settle before capturing anyway. Default: `5000`. */
  settleCap?: number
  /** Collect-stage size limits overriding defaults (ADR 0022). */
  collect?: CollectLimits
  /** Plate-level Crop bounds from the Plate's top-left corner. Default: 2400px down, 150vw across. */
  crop?: CropLimits
  /**
   * Initial recording state at boot; per-tab storage or `?xray-capture` overrides it. Default:
   * `false`.
   */
  capture?: boolean
  /**
   * Sink for finished Capture envelopes; awaited for server confirmation and optional `SaveReport`
   * feedback.
   */
  sink: (envelope: CaptureEnvelope) => void | SaveReport | Promise<void | SaveReport>
  /** Automatic Fixture Record policy (`'manual'`, `'first-ready'`, or `'always'`, ADR 0015). */
  record?: 'manual' | 'first-ready' | 'always'
  /** Boot Fixture Replay policy (`false`, `'prefer'`, or `'missing-only'`, ADR 0015). */
  replay?: false | 'prefer' | 'missing-only'
  /** Sink for posting devalue-encoded Fixture payloads (ADR 0033, ADR 0034). */
  recordFixtureSink?: (payload: { name: string; data: string }) => void | Promise<void>
}

interface Site extends CapturePolicy {
  name: string
  el: Element
  delay: number
  mode: 'auto' | 'manual'
  walker?: XrayCaptureWalker
  collect?: CollectLimits
  crop?: CropLimits
  disposed: boolean
  // Sticky once a Collect limit trips so resize/re-settle stops re-walking an oversized tree.
  tooLarge: boolean
  // Per-Site coalescing state (ADR 0025): at most one capture in flight, plus one queued follow-up.
  inflight?: Promise<void>
  dirty: boolean
  dirtyForce: boolean
}

interface ExtensionAck {
  source: 'xray-ext'
  kind: 'ack'
  id: number
  ok?: boolean
  error?: string
}

interface ExtensionHello {
  source: 'xray-ext'
  kind: 'hello'
  version?: unknown
  caps?: unknown
}

function isExtensionHello(value: unknown): value is ExtensionHello {
  return (
    typeof value === 'object' &&
    value !== null &&
    'source' in value &&
    value.source === 'xray-ext' &&
    'kind' in value &&
    value.kind === 'hello'
  )
}

function isExtensionAck(value: unknown): value is ExtensionAck {
  return (
    typeof value === 'object' &&
    value !== null &&
    'source' in value &&
    value.source === 'xray-ext' &&
    'kind' in value &&
    value.kind === 'ack' &&
    'id' in value &&
    typeof value.id === 'number' &&
    (!('ok' in value) || typeof value.ok === 'boolean') &&
    (!('error' in value) || typeof value.error === 'string')
  )
}

const DEFAULT_SETTLE_CAP = 5_000
// Real DOM trees fill roughly a quarter of their breadth x depth box (ADR 0022).
const DEFAULT_MAX_DEPTH = 32
const DEFAULT_MAX_BREADTH = 512
const deriveMaxNodes = (maxBreadth: number, maxDepth: number): number =>
  Math.round((maxBreadth * maxDepth) / 4)
const RESIZE_DEBOUNCE = 300

// Track per-name stacked registrations by identity so unmounting one twin keeps remaining ones.
function registerStackEntry<E>(
  map: Map<string, E[]>,
  name: string,
  entry: E,
  changed: () => void,
): () => void {
  const stack = map.get(name)
  if (stack) stack.push(entry)
  else map.set(name, [entry])
  changed()
  return () => {
    const current = map.get(name)
    if (!current) return
    const i = current.indexOf(entry)
    if (i !== -1) current.splice(i, 1)
    if (current.length === 0) map.delete(name)
    changed()
  }
}

// Auto mode captures the `display:contents` wrapper's non-style children; manual mode captures the
// consumer's own styled host element directly (ADR 0014).
function rootsFor(site: Site): Element[] {
  if (site.mode === 'manual') return [site.el]
  return Array.from(site.el.children).filter((child) => child.tagName !== 'STYLE')
}

/**
 * Install the dev capture client and `globalThis.__XRAY__` hook before app boot. Returns a teardown
 * callback that restores `matchMedia`, removes listeners, and invalidates in-flight captures.
 */
export function installXrayClient(options: ClientOptions): () => void {
  const win = window
  const defaultDelay = options.delay ?? 200
  const settleCap = options.settleCap ?? DEFAULT_SETTLE_CAP
  const baseCollect = options.collect ?? {}
  // Resolve Site > plugin > default limits; derive `maxNodes` unless explicitly set.
  const resolveCollect = (site?: CollectLimits): Required<CollectLimits> => {
    const maxDepth = site?.maxDepth ?? baseCollect.maxDepth ?? DEFAULT_MAX_DEPTH
    const maxBreadth = site?.maxBreadth ?? baseCollect.maxBreadth ?? DEFAULT_MAX_BREADTH
    const maxNodes = site?.maxNodes ?? baseCollect.maxNodes ?? deriveMaxNodes(maxBreadth, maxDepth)
    return { maxNodes, maxBreadth, maxDepth }
  }
  const sites = new Set<Site>()
  const matchMediaQueries = new Set<string>()

  // Bumped on emulated width changes, Site disposal, and teardown so settling captures discard
  // stale geometry instead of splicing it into another View (ADR 0022, ADR 0025).
  let captureGeneration = 0

  // Drops stray browse captures while a Sweep owns the shared viewport.
  let sweeping = false
  // Stops remaining Sweep widths after disengagement while still resetting emulation in finally.
  let sweepAbort = false

  // Live Plate store for Hot-swap without reloading modules and re-triggering Capture.
  const livePlates = new Map<string, Plate>()
  const plateSerialized = new Map<string, string>()
  const plateListeners = new Map<string, Set<() => void>>()
  const plates: PlateStore = {
    get: (name) => livePlates.get(name),
    subscribe: (name, onChange) => {
      let set = plateListeners.get(name)
      if (!set) {
        set = new Set()
        plateListeners.set(name, set)
      }
      set.add(onChange)
      return () => set.delete(onChange)
    },
    // Seed from static `refs` without overwriting captures or notifying (fallback already matches).
    seed: (name, plate) => {
      if (livePlates.has(name)) return
      livePlates.set(name, plate)
      plateSerialized.set(name, JSON.stringify(plate))
    },
  }
  const updatePlate = (name: string, plate: Plate): void => {
    // Dedupe identical announces from POST and file watcher.
    const json = JSON.stringify(plate)
    if (plateSerialized.get(name) === json) return
    plateSerialized.set(name, json)
    livePlates.set(name, plate)
    for (const cb of plateListeners.get(name) ?? []) {
      try {
        cb()
      } catch (error) {
        console.error('[xray] a plate subscriber threw (ignored):', error)
      }
    }
  }

  // Record JS-evaluated media queries that CSSOM cannot reveal (ADR 0004).
  const nativeMatchMedia = win.matchMedia.bind(win)
  win.matchMedia = (query: string) => {
    matchMediaQueries.add(query)
    return nativeMatchMedia(query)
  }

  // Sticky per-tab toggles; capture defaults off so normal browsing never opens an unsaved Session.
  const lightbox = createToggleStore(win, LIGHTBOX_KEY, LIGHTBOX_PARAM, false)
  const captureEnabled = createToggleStore(
    win,
    CAPTURE_KEY,
    CAPTURE_PARAM,
    options.capture ?? false,
  )
  const replayBoot = options.replay === 'prefer' || options.replay === 'missing-only'
  const replayEnabled = createToggleStore(win, REPLAY_KEY, REPLAY_PARAM, replayBoot)
  const replayMode: 'prefer' | 'missing-only' =
    options.replay === 'missing-only' ? 'missing-only' : 'prefer'
  const recordMode = options.record ?? 'manual'

  // Ephemeral per-plate scopes paired with the sticky global toggles above.
  const recordNames = new Set<string>()
  const lightboxNames = new Set<string>()
  const recordingCovers = (name: string): boolean => captureEnabled.get() || recordNames.has(name)

  // When multiple Sites share a plate name, only the first in document order writes to prevent races.
  const isPrimaryForName = (site: Site): boolean => {
    for (const other of sites) {
      if (other === site || other.disposed || other.name !== site.name || !other.el.isConnected) {
        continue
      }
      // eslint-disable-next-line no-bitwise -- compareDocumentPosition is a bitmask
      if ((site.el.compareDocumentPosition(other.el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0) {
        return false
      }
    }
    return true
  }

  // Measure into a local 1-View IR first so stale captures can be discarded without mutating shared
  // Session buffers (ADR 0022, ADR 0025). Site disposal checks `site.disposed` instead of bumping
  // `captureGeneration` so sibling captures keep settling.
  const captureLocalView = async (site: Site, generation: number): Promise<ViewIR | undefined> => {
    await settle(site.el, site.delay, settleCap, site.mode)
    if (
      generation !== captureGeneration ||
      site.disposed ||
      site.tooLarge ||
      !site.el.isConnected ||
      !isPrimaryForName(site)
    ) {
      return undefined
    }
    const roots = rootsFor(site)
    // Mounted Site rendering null at this width records an empty View instead of a gap (ADR 0029).
    if (roots.length === 0) {
      return { width: win.innerWidth, bundle: irFromTree({ id: 0, kids: [] }), bpSeed: [] }
    }
    let local: PlateIR
    try {
      // Manual roots skip the self-stitch guard so the host box itself is captured (ADR 0014).
      local = captureView(roots, {
        controls: site.controls ?? options.controls,
        ornaments: site.ornaments ?? options.ornaments,
        frames: site.frames ?? options.frames,
        paragraphs: site.paragraphs ?? options.paragraphs,
        collect: resolveCollect(site.collect),
        crop: {
          height: site.crop?.height ?? options.crop?.height,
          width: site.crop?.width ?? options.crop?.width,
        },
        walker: site.walker,
        captureRootIsBoundary: site.mode === 'manual',
      })
    } catch (error) {
      if (error instanceof CaptureTooLargeError) {
        // Stop re-attempting oversized subtrees on future resizes.
        site.tooLarge = true
        notifySites()
        const refusal = [
          makeDiagnostic(error.code, {
            detail:
              `${error.axis} ${error.size[error.axis]} over the ${error.axis} limit ${error.max} ` +
              `(nodes ${error.size.nodes}, breadth ${error.size.breadth}, depth ${error.size.depth})`,
          }),
        ]
        reportDiagnostics(site.name, refusal)
        setDiagnostics(
          site.name,
          refusal.map((d) => formatDiagnostic(d)),
        )
        return undefined
      }
      console.warn('[xray] capture failed for', site.name, error)
      return undefined
    }
    const view = local.views[0]
    if (!view) return undefined
    reportDiagnostics(site.name, view.diagnostics)
    setDiagnostics(
      site.name,
      (view.diagnostics ?? []).map((d) => formatDiagnostic(d)),
    )
    if (generation !== captureGeneration || site.disposed) return undefined
    return view
  }

  // Name-keyed Session buffers survive unmounts across navigation and write once on stop (ADR 0027).
  const sessionBuffers = new Map<string, PlateIR>()

  const sessionNotifier = createNotifier()
  let sessionSnapshot: SessionSnapshot = { views: new Map(), save: 'idle', savedCount: 0 }
  const notifySession = (patch: Partial<SessionSnapshot>): void => {
    const views = new Map<string, readonly number[]>()
    for (const [name, buf] of sessionBuffers) {
      views.set(
        name,
        buf.views.map((v) => v.width).toSorted((a, b) => a - b),
      )
    }
    sessionSnapshot = { ...sessionSnapshot, ...patch, views }
    sessionNotifier.notify()
  }
  const session: SessionStore = {
    get: () => sessionSnapshot,
    subscribe: sessionNotifier.subscribe,
  }

  // Union raw pre-Distil seeds with JS matchMedia thresholds so dropped nodes cannot lose boundaries.
  const sessionBreakpoints = (buf: PlateIR): number[] =>
    [
      ...new Set([
        ...buf.views.flatMap((v) => v.bpSeed ?? []),
        ...deriveBreakpoints([], [...matchMediaQueries]),
      ]),
    ].toSorted((a, b) => a - b)

  // Dedupe buffered Views to latest per breakpoint band and run in-browser Serialize.
  const projectSessionBuffer = (buf: PlateIR): StoredPlate | undefined => {
    if (buf.views.length === 0) return undefined
    const breakpoints = sessionBreakpoints(buf)
    const perBand = new Map<number, ViewIR>()
    for (const view of buf.views) perBand.set(viewSpanFor(view.width, breakpoints).min ?? 0, view)
    const views = [...perBand.values()].toSorted((a, b) => a.width - b.width)
    return serializePlateIR({ name: buf.name, views, breakpoints })
  }

  // Write accumulated Session buffers once with replace semantics; keep failed buffers for retry.
  const finalizeSession = async (names?: ReadonlySet<string>): Promise<void> => {
    // Snapshot and detach first so straggler captures cannot mutate a buffer mid-write.
    const entries = [...sessionBuffers].filter(([name]) => !names || names.has(name))
    if (entries.length === 0) return
    for (const [name] of entries) sessionBuffers.delete(name)
    notifySession({ save: 'writing' })
    let failed = 0
    let saved = 0
    let saveError: string | undefined
    const reports: SaveReport[] = []
    await Promise.all(
      entries.map(async ([name, buf]) => {
        const stored = projectSessionBuffer(buf)
        if (!stored) return
        const diagnostics = buf.views.flatMap((v) => v.diagnostics ?? [])
        const envelope: CaptureEnvelope = {
          plate: stored,
          ...(diagnostics.length > 0 ? { diagnostics } : {}),
        }
        try {
          const report = await options.sink(envelope)
          if (report) reports.push(report)
          saved += 1
          // Blink only when the write changed the Plate on disk.
          if (report?.status !== 'unchanged') {
            for (const site of sites) {
              if (site.name === name && isPrimaryForName(site)) blinkCapture(site.el)
            }
          }
        } catch (error) {
          failed += 1
          saveError = error instanceof Error ? error.message : String(error)
          if (!sessionBuffers.has(name)) sessionBuffers.set(name, buf)
          console.warn(
            `[xray] capture-session write failed for "${name}" — kept in memory; retried when you next start a session`,
            error,
          )
        }
      }),
    )
    // Accumulate per-Plate reports across scoped Sweep stops until the next Session starts.
    const written = new Set(reports.map((report) => report.name))
    const report = [
      ...(sessionSnapshot.report ?? []).filter((earlier) => !written.has(earlier.name)),
      ...reports,
    ]
    notifySession({ save: failed > 0 ? 'failed' : 'saved', savedCount: saved, saveError, report })
  }

  // Single ingest path for browse and Sweep captures; writes wait for `finalizeSession`.
  const runCapture = async (site: Site, force: boolean) => {
    // Drop stray browse captures spawned by Sweep's emulated resizes.
    if (
      (!force && (!recordingCovers(site.name) || sweeping)) ||
      site.tooLarge ||
      !isPrimaryForName(site)
    ) {
      return
    }
    const generation = captureGeneration
    const view = await captureLocalView(site, generation)
    if (!view) return
    // Drop Views whose Session stopped during Settle so they do not orphan a new buffer.
    if (!recordingCovers(site.name)) return
    // Seed raw breakpoints before Distil so dropped nodes cannot lose media boundaries.
    view.bpSeed = deriveBreakpoints(emit(view.bundle).rules, [])
    distilPlate({ name: site.name, views: [view], breakpoints: [] })
    let buf = sessionBuffers.get(site.name)
    if (!buf) {
      buf = { name: site.name, views: [], breakpoints: [] }
      sessionBuffers.set(site.name, buf)
    }
    buf.views = buf.views.filter((v) => v.width !== view.width)
    buf.views.push(view)
    notifySession({})
  }

  // Coalesce overlapping triggers per Site so at most one capture runs at a time, preserving the
  // strongest `force` flag for one follow-up pass (ADR 0025).
  const scheduleCapture = (site: Site, force = false): Promise<void> => {
    if (site.inflight) {
      site.dirty = true
      site.dirtyForce = site.dirtyForce || force
      return site.inflight
    }
    const loop = async (initialForce: boolean): Promise<void> => {
      let wantForce = initialForce
      for (;;) {
        // eslint-disable-next-line no-await-in-loop -- captures are sequential per site by design
        await runCapture(site, wantForce)
        // Check `dirty` and clear `inflight` synchronously so overlapping triggers cannot drop.
        if (!site.dirty) {
          site.inflight = undefined
          return
        }
        site.dirty = false
        wantForce = site.dirtyForce
        site.dirtyForce = false
      }
    }
    const promise: Promise<void> = loop(force)
    site.inflight = promise
    return promise
  }

  let resizeTimer: ReturnType<typeof setTimeout> | undefined
  const onResize = () => {
    // Ignore resizes triggered by Sweep emulation; Sweep captures each width explicitly.
    if (sweeping) {
      clearTimeout(resizeTimer)
      return
    }
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      if (sweeping) return
      for (const site of sites) void scheduleCapture(site)
      // Observe manual resizes with the same absence engine Sweeps use (ADR 0029).
      if (recordActive()) observeWidth(win.innerWidth, recordingCovers)
    }, RESIZE_DEBOUNCE)
  }
  win.addEventListener('resize', onResize)

  let sessionOn = captureEnabled.get()
  let lastStop: Promise<void> = Promise.resolve()
  // In-flight Sweep promise, resolved once the Sweep stops its Session.
  let sweepDone: Promise<void> = Promise.resolve()
  // Guard Sweep auto-stop callbacks against stopping a later re-engaged Session.
  let engageToken = 0
  const unsubscribeCapture = captureEnabled.subscribe(() => {
    const on = captureEnabled.get()
    if (on === sessionOn) return
    sessionOn = on
    if (on) {
      recordNames.clear()
      lastStop = finalizeSession()
      notifySession({ sweepError: undefined, report: undefined })
      resetObservations()
      observeWidth(win.innerWidth, recordingCovers)
      for (const site of sites) void scheduleCapture(site)
      if (extension.get().caps.includes('emulate')) {
        // Auto-stop through the normal write path on Sweep success; leave failures engaged (ADR 0027).
        const token = ++engageToken
        sweepDone = runSweep().then(
          () => {
            if (engageToken === token && captureEnabled.get()) captureEnabled.set(false)
          },
          (error: unknown) => {
            notifySession({ sweepError: error instanceof Error ? error.message : String(error) })
          },
        )
      }
    } else {
      if (sweeping) sweepAbort = true
      lastStop = finalizeSession()
    }
    notifyMode()
  })

  // Companion extension bridge (ADR 0010, ADR 0030): `hello` flips `present` permanently and
  // advertises capabilities; orchestration stays in the page.
  const extNotifier = createNotifier()
  let extState: { present: boolean; version?: string; caps: readonly string[] } = {
    present: false,
    caps: [],
  }
  const extension: ExtensionStore = {
    get: () => extState,
    subscribe: extNotifier.subscribe,
  }
  const extAcks = new Map<number, (res: { ok: boolean; error?: string }) => void>()
  let nextExtReqId = 1
  const onExtMessage = (event: MessageEvent) => {
    if (event.source !== win) return
    const data = event.data
    if (isExtensionHello(data)) {
      extState = {
        present: true,
        version: typeof data.version === 'string' ? data.version : undefined,
        caps: Array.isArray(data.caps) ? data.caps.filter((c) => typeof c === 'string') : [],
      }
      extNotifier.notify()
      return
    }
    if (isExtensionAck(data)) {
      extAcks.get(data.id)?.({ ok: data.ok ?? false, error: data.error })
      extAcks.delete(data.id)
    }
  }
  win.addEventListener('message', onExtMessage)
  win.postMessage({ source: 'xray', kind: 'whois' }, '*')
  const extCommand = (
    kind: 'emulate' | 'reset',
    extra: Record<string, unknown> = {},
  ): Promise<void> => {
    const id = nextExtReqId++
    return new Promise((resolve, reject) => {
      extAcks.set(id, (res) =>
        res.ok ? resolve() : reject(new Error(res.error ?? 'xray extension error')),
      )
      win.postMessage({ source: 'xray', kind, id, ...extra }, '*')
      setTimeout(() => {
        if (extAcks.delete(id)) {
          reject(
            new Error('xray extension did not respond (installed? DevTools closed on this tab?)'),
          )
        }
      }, 10_000)
    })
  }
  const coverageMap = new Map<string, PlateCoverage>()
  const coverageNotifier = createNotifier()
  const coverage: CoverageStore = {
    get: () => coverageMap,
    set: (name, plateCoverage) => {
      coverageMap.set(name, plateCoverage)
      coverageNotifier.notify()
    },
    delete: (name) => {
      if (coverageMap.delete(name)) coverageNotifier.notify()
    },
    subscribe: coverageNotifier.subscribe,
  }

  // Fixture state (ADR 0015): `liveData` tracks ready render-prop inputs; `fixtureSites` tracks
  // Site participation across loading and Light Box; `recorded` holds live Replay values.
  const liveData = new Map<string, { data: unknown }[]>()
  const recorded = new Map<string, { data: unknown }>()
  const fixtureSites = new Map<string, number>()
  const fixtureNotifier = createNotifier()
  const notifyFixtures = fixtureNotifier.notify
  const fixtures: FixtureStore = {
    register: (name, data) => registerStackEntry(liveData, name, { data }, notifyFixtures),
    registerSite: (name) => {
      fixtureSites.set(name, (fixtureSites.get(name) ?? 0) + 1)
      notifyFixtures()
      return () => {
        const count = fixtureSites.get(name) ?? 0
        if (count <= 1) fixtureSites.delete(name)
        else fixtureSites.set(name, count - 1)
        notifyFixtures()
      }
    },
    has: (name) => recorded.has(name),
    recordedCount: () => recorded.size,
    status: (name) => {
      const live = liveData.get(name)?.at(-1)
      const isRecorded = recorded.has(name)
      const replaying =
        replayEnabled.get() &&
        isRecorded &&
        (replayMode === 'prefer' ? true : live !== undefined && live.data == null)
      return {
        participates: (fixtureSites.get(name) ?? 0) > 0,
        recordable: live !== undefined,
        recorded: isRecorded,
        replaying,
      }
    },
    read: (name) => recorded.get(name),
    record: async (name) => {
      const stack = liveData.get(name)
      const live = stack?.at(-1)
      if (!live) {
        throw new Error(
          `[xray] cannot record fixture for "${name}": no render-prop \`data\` is in scope. ` +
            'Only render-prop <Skeleton data={…}> sites participate in fixtures.',
        )
      }
      const encoded = devalueStringify(live.data)
      await options.recordFixtureSink?.({ name, data: encoded })
      // Decode the confirmed wire string so in-memory Replay matches a fresh page load.
      recorded.set(name, { data: devalueParse(encoded) })
      notifyFixtures()
    },
    recordAll: async () => {
      await Promise.all([...liveData.keys()].map((name) => fixtures.record(name)))
    },
    seed: (values, force = false) => {
      let changed = false
      for (const [name, data] of Object.entries(values)) {
        // Keep session-recorded Fixtures unless an HMR force-seed makes disk authoritative (ADR 0033).
        if (!force && recorded.has(name)) continue
        recorded.set(name, { data })
        changed = true
      }
      if (force) {
        // Use Object.hasOwn so plate names like `constructor` or `toString` still prune on deletion.
        for (const name of recorded.keys()) {
          if (Object.hasOwn(values, name)) continue
          recorded.delete(name)
          changed = true
        }
      }
      if (changed) notifyFixtures()
    },
    subscribe: fixtureNotifier.subscribe,
  }
  // Wake fixture subscribers on Replay flips so `status(name).replaying` updates.
  const unsubscribeReplay = replayEnabled.subscribe(notifyFixtures)

  // Derive Sweep widths from in-session `bpSeed`s and JS matchMedia thresholds (not stale disk
  // plates), visiting one narrow anchor plus every discovered threshold.
  const sweepWidths = (scope?: ReadonlySet<string>): number[] => {
    const set = new Set<number>(deriveBreakpoints([], [...matchMediaQueries]))
    for (const [name, buf] of sessionBuffers) {
      if (scope && !scope.has(name)) continue
      for (const view of buf.views) for (const bp of view.bpSeed ?? []) set.add(bp)
    }
    const breakpoints = [...set].toSorted((a, b) => a - b)
    const min = breakpoints[0]
    const first = min === undefined ? 390 : Math.max(1, Math.min(390, min - 1))
    return [...new Set([first, ...breakpoints])].toSorted((a, b) => a - b)
  }

  // Cap fixpoint passes so a page producing unbounded breakpoints fails loudly instead of looping.
  const MAX_SWEEP_PASSES = 8

  // Emulate target widths to a fixpoint and force-capture in-scope Sites into Session buffers (ADR 0022).
  const runSweep = async (scope?: ReadonlySet<string>): Promise<void> => {
    const inScope = (site: Site): boolean => !scope || scope.has(site.name)
    const visited = new Set<number>()
    sweeping = true
    sweepAbort = false
    try {
      for (let pass = 0; ; pass++) {
        if (sweepAbort) break
        const pending = sweepWidths(scope).filter((width) => !visited.has(width))
        if (pending.length === 0) break
        if (pass >= MAX_SWEEP_PASSES) {
          throw new Error(
            `xray capture-all did not converge after ${MAX_SWEEP_PASSES} passes ` +
              `(still discovering widths: ${pending.join(', ')})`,
          )
        }
        const total = visited.size + pending.length
        for (const width of pending) {
          if (sweepAbort) break
          visited.add(width)
          notifySession({ sweep: { width, index: visited.size, total } })
          // Invalidate any captures still settling at the previous emulated width (ADR 0022).
          captureGeneration++
          // Sequential by necessity: one shared viewport across widths.
          // eslint-disable-next-line no-await-in-loop
          await extCommand('emulate', { width, height: 2400, mobile: width < 600 })
          // eslint-disable-next-line no-await-in-loop
          await Promise.all([...sites].filter(inScope).map((site) => scheduleCapture(site, true)))

          // Record empty Views for unmounted in-scope plates at this width (ADR 0029).
          observeWidth(width, (name) => !scope || scope.has(name))
        }
      }
    } finally {
      sweeping = false
      notifySession({ sweep: undefined })
      await extCommand('reset').catch(() => undefined)
    }
  }

  // Exclusive mode machine coordinating global toggles and per-plate scopes.
  const modeNotifier = createNotifier()
  const computeMode = (): XrayModeState => {
    if (captureEnabled.get()) return { action: 'record', scope: 'global' }
    if (recordNames.size > 0) return { action: 'record', scope: new Set(recordNames) }
    if (lightbox.get()) return { action: 'lightbox', scope: 'global' }
    if (lightboxNames.size > 0) return { action: 'lightbox', scope: new Set(lightboxNames) }
    return { action: 'idle' }
  }
  // Cache snapshot identity between transitions for `useSyncExternalStore`.
  let modeSnapshot = computeMode()
  const notifyMode = (): void => {
    modeSnapshot = computeMode()
    modeNotifier.notify()
  }
  const unsubscribeLightbox = lightbox.subscribe(notifyMode)
  const recordActive = (): boolean => captureEnabled.get() || recordNames.size > 0
  const lightboxActive = (): boolean => lightbox.get() || lightboxNames.size > 0
  const joinRecord = (names: readonly string[]): void => {
    if (recordNames.size === 0) resetObservations()
    for (const name of names) recordNames.add(name)
    notifyMode()
    notifySession({ sweepError: undefined, report: undefined })
    for (const site of sites) if (names.includes(site.name)) void scheduleCapture(site)
    observeWidth(win.innerWidth, recordingCovers)
    if (extension.get().caps.includes('emulate')) {
      const swept = new Set(recordNames)
      sweepDone = runSweep(swept).then(
        async () => {
          for (const sweptName of swept) {
            // eslint-disable-next-line no-await-in-loop -- key-offs are deliberate and sequential: each writes its slice through the one off path, in scope order.
            if (recordNames.has(sweptName)) await mode.recordName(sweptName, false)
          }
        },
        (error: unknown) => {
          notifySession({ sweepError: error instanceof Error ? error.message : String(error) })
        },
      )
    }
  }
  const mode: ModeStore = {
    get: () => modeSnapshot,
    subscribe: modeNotifier.subscribe,
    setRecord: async (on) => {
      if (on && lightboxActive()) {
        warnBlocked('recording', 'Light Box')
        return
      }
      captureEnabled.set(on)
      await lastStop
    },
    setLightbox: (on) => {
      if (on && recordActive()) {
        warnBlocked('Light Box', 'recording')
        return
      }
      lightbox.set(on)
    },
    recordName: async (name, on) => {
      if (captureEnabled.get() || lightboxActive()) {
        warnBlocked('per-plate recording', captureEnabled.get() ? 'global recording' : 'Light Box')
        return
      }
      if (!on) {
        if (!recordNames.delete(name)) return
        if (recordNames.size === 0 && sweeping) sweepAbort = true
        notifyMode()
        await finalizeSession(new Set([name]))
        return
      }
      if (recordNames.has(name)) return
      if (sweeping) {
        warnBlocked('per-plate recording', 'a running sweep')
        return
      }
      joinRecord([name])
    },
    lightboxName: (name, on) => {
      if (recordActive()) {
        warnBlocked('per-plate Light Box', 'recording')
        return
      }
      const changed = on ? lightboxNames.add(name) : lightboxNames.delete(name)
      if (on || changed) notifyMode()
    },
    lightboxed: (name) => lightbox.get() || lightboxNames.has(name),
  }

  // Union of mounted presence and capture Sites so light-boxed plates stay listed in the HUD.
  const presence = new Map<string, { el?: () => Element | null }[]>()
  // Shared absence engine for manual resizes and Sweeps (ADR 0029): records empty Views for
  // buffered plates seen on the current pathname when unmounted at an observed width.
  const seenOnPage = new Set<string>()
  const widthObservations = new Map<number, ReadonlySet<string>>()
  let seenPath = win.location.pathname
  const resetObservations = (): void => {
    seenOnPage.clear()
    widthObservations.clear()
    seenPath = win.location.pathname
    for (const [name, entries] of presence) if (entries.length > 0) seenOnPage.add(name)
    for (const site of sites) {
      if (!site.disposed && site.el.isConnected) seenOnPage.add(site.name)
    }
  }
  const samePageOrReset = (): boolean => {
    if (win.location.pathname === seenPath) return true
    resetObservations()
    return false
  }
  const noteSeen = (name: string): void => {
    void samePageOrReset()
    seenOnPage.add(name)
  }
  const observeWidth = (width: number, covers: (name: string) => boolean): void => {
    if (!samePageOrReset()) return
    const mounted = new Set<string>()
    for (const [name, entries] of presence) if (entries.length > 0) mounted.add(name)
    for (const site of sites) {
      if (!site.disposed && site.el.isConnected) mounted.add(site.name)
    }
    widthObservations.set(width, mounted)
    let absent = false
    for (const [name, buf] of sessionBuffers) {
      if (!covers(name)) continue
      if (!seenOnPage.has(name)) continue
      for (const [w, mountedAtW] of widthObservations) {
        if (mountedAtW.has(name)) continue
        if (buf.views.some((view) => view.width === w)) continue
        buf.views.push({ width: w, bundle: irFromTree({ id: 0, kids: [] }), bpSeed: [] })
        absent = true
      }
    }
    if (absent) notifySession({})
  }
  const stitchEntries = new Set<{ parent: string; names: readonly string[] }>()
  const sitesNotifier = createNotifier()
  let sitesSnapshot: ReadonlyMap<string, MountedPlate> = new Map()
  const notifySites = (): void => {
    const next = new Map<string, MountedPlate>()
    for (const [name, entries] of presence) {
      if (entries.length === 0) continue
      next.set(name, { instances: entries.length, captureRoot: 'auto', tooLarge: false })
    }
    for (const site of sites) {
      if (!site.el.isConnected) continue
      const existing = next.get(site.name)
      if (existing && presence.get(site.name)?.length) {
        // Presence owns Site count; capture Sites supply `captureRoot` and sticky `tooLarge`.
        next.set(site.name, {
          instances: existing.instances,
          captureRoot: site.mode,
          tooLarge: existing.tooLarge || site.tooLarge,
        })
      } else if (existing) {
        next.set(site.name, {
          instances: existing.instances + 1,
          captureRoot: existing.captureRoot,
          tooLarge: existing.tooLarge || site.tooLarge,
        })
      } else {
        next.set(site.name, { instances: 1, captureRoot: site.mode, tooLarge: site.tooLarge })
      }
    }
    // Fold Stitch registrations last so mounted plates gain `stitchedUnder` and Stitch-only plates get an `instances: 0` row.
    const hosts = new Map<string, string[]>()
    for (const entry of stitchEntries) {
      for (const name of entry.names) {
        const list = hosts.get(name)
        if (list) {
          if (!list.includes(entry.parent)) list.push(entry.parent)
        } else {
          hosts.set(name, [entry.parent])
        }
      }
    }
    for (const [name, under] of hosts) {
      const existing = next.get(name)
      if (existing) next.set(name, { ...existing, stitchedUnder: under })
      else {
        next.set(name, { instances: 0, captureRoot: 'auto', tooLarge: false, stitchedUnder: under })
      }
    }
    sitesSnapshot = next
    sitesNotifier.notify()
  }
  const sitesStore: SitesStore = {
    get: () => sitesSnapshot,
    subscribe: sitesNotifier.subscribe,
  }

  const diagNotifier = createNotifier()
  const diagLines = new Map<string, readonly string[]>()
  const setDiagnostics = (name: string, lines: readonly string[]): void => {
    diagLines.set(name, lines)
    diagNotifier.notify()
  }
  const diagnosticsStore = {
    get: (name: string) => diagLines.get(name) ?? [],
    subscribe: diagNotifier.subscribe,
  }

  // Resolve the highlight target to the primary writing Site, falling back to skeleton roots or Stitches.
  const highlighter = createHighlighter((name) => {
    for (const site of sites) {
      if (site.name === name && !site.disposed && site.el.isConnected && isPrimaryForName(site)) {
        return site.el
      }
    }
    for (const entry of presence.get(name) ?? []) {
      const el = entry.el?.()
      if (el?.isConnected) return el
    }
    return document.querySelector(`[data-xr-boundary="${name}"]`) ?? undefined
  })

  const internal: CaptureHook = {
    lightbox,
    capture: captureEnabled,
    plates,
    updatePlate,
    coverage,
    replay: replayEnabled,
    replayMode,
    recordMode,
    fixtures,
    mode,
    sites: sitesStore,
    session,
    diagnostics: diagnosticsStore,
    extension,
    highlight: highlighter.set,
    mounted: (name, el) => {
      noteSeen(name)
      return registerStackEntry(presence, name, { el }, notifySites)
    },
    stitched: (parent, names) => {
      if (names.length === 0) return () => {}
      const entry = { parent, names }
      stitchEntries.add(entry)
      notifySites()
      return () => {
        stitchEntries.delete(entry)
        notifySites()
      }
    },
    captured: (name, el, opts) => {
      const site: Site = {
        name,
        el,
        delay: opts?.delay ?? defaultDelay,
        controls: opts?.controls,
        ornaments: opts?.ornaments,
        frames: opts?.frames,
        paragraphs: opts?.paragraphs,
        mode: opts?.mode ?? 'auto',
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the dev adapter only ever passes an XrayCaptureWalker closure here.
        walker: opts?.walker as XrayCaptureWalker | undefined,
        collect: opts?.collect,
        crop: opts?.crop,
        disposed: false,
        tooLarge: false,
        dirty: false,
        dirtyForce: false,
      }
      sites.add(site)
      noteSeen(name)
      notifySites()
      void scheduleCapture(site)
      return () => {
        site.disposed = true
        sites.delete(site)
        notifySites()
        // Re-schedule twins in case the disposed Site was the primary writer.
        for (const other of sites) if (other.name === site.name) void scheduleCapture(other)
      }
    },
  }

  // Agent eval surface over the mode machine; rejects on blocked transitions instead of warning
  // because agents do not read the console.
  const remaining = (): number[] => {
    if (!recordActive()) return []
    const targets = sweepWidths(captureEnabled.get() ? undefined : recordNames)
    const band = (width: number): number => targets.filter((t, i) => i > 0 && t <= width).length
    const visited = new Set([...widthObservations.keys()].map(band))
    return targets.filter((target) => !visited.has(band(target)))
  }
  const agent: XrayAgent = {
    status: () => {
      const current = modeSnapshot
      const names = new Set([...sitesSnapshot.keys(), ...sessionSnapshot.views.keys()])
      const { save, saveError, sweepError, report } = sessionSnapshot
      return {
        mode: current.action,
        ...(current.action !== 'idle' && current.scope !== 'global'
          ? { names: [...current.scope] }
          : {}),
        width: win.innerWidth,
        sweeps: extension.get().caps.includes('emulate'),
        save,
        saveError,
        sweepError,
        report,
        remaining: remaining(),
        plates: Object.fromEntries(
          [...names].map((name) => [
            name,
            {
              coverage: coverageMap.get(name),
              widths: sessionSnapshot.views.get(name) ?? [],
              diagnostics: diagnosticsStore.get(name),
            },
          ]),
        ),
      }
    },
    capture: async (names) => {
      if (lightboxActive()) throw blocked('capture()', 'Light Box')
      if (sweeping) throw blocked('capture()', 'a running sweep')
      if (!names) captureEnabled.set(true)
      else if (!captureEnabled.get()) {
        const joining = names.filter((name) => !recordNames.has(name))
        if (joining.length > 0) joinRecord(joining)
      }
      await sweepDone
      await lastStop
      if (sessionSnapshot.sweepError) throw new Error(sessionSnapshot.sweepError)
      const width = win.innerWidth
      // A Sweep stops its own Session, so there is nothing left to capture by hand.
      if (!recordActive()) {
        const written = (sessionSnapshot.report ?? []).map((saved) => saved.name)
        return { width, captured: written, remaining: [] }
      }
      const scoped = [...sites].filter(
        (site) => recordingCovers(site.name) && (!names || names.includes(site.name)),
      )
      await Promise.all(scoped.map((site) => site.inflight ?? scheduleCapture(site, true)))
      observeWidth(width, recordingCovers)
      const captured = new Set(
        scoped
          .map((site) => site.name)
          .filter((name) => sessionBuffers.get(name)?.views.some((view) => view.width === width)),
      )
      return { width, captured: [...captured], remaining: remaining() }
    },
    stop: async () => {
      if (captureEnabled.get()) await mode.setRecord(false)
      // eslint-disable-next-line no-await-in-loop -- each key-off writes its own slice, in scope order.
      for (const name of recordNames) await mode.recordName(name, false)
      await lastStop
      const { save, saveError, report } = sessionSnapshot
      if (save === 'failed') throw new Error(saveError)
      return report ?? []
    },
    sweep: async (names) => {
      if (!extension.get().caps.includes('emulate')) {
        throw new Error(
          '[xray] sweep() needs the xray browser extension. Without it, call capture() at each width, then stop().',
        )
      }
      await agent.capture(names)
      return agent.stop()
    },
    lightbox: (on, names) => {
      if (on && recordActive()) throw blocked('lightbox()', 'recording')
      if (!names) mode.setLightbox(on)
      else for (const name of names) mode.lightboxName(name, on)
    },
  }
  globalThis.__XRAY__ = { ...agent, internal }

  return () => {
    win.matchMedia = nativeMatchMedia
    win.removeEventListener('resize', onResize)
    win.removeEventListener('message', onExtMessage)
    clearTimeout(resizeTimer)
    unsubscribeCapture()
    unsubscribeLightbox()
    unsubscribeReplay()
    highlighter.dispose()
    sweepAbort = true
    recordNames.clear()
    lightboxNames.clear()
    presence.clear()
    stitchEntries.clear()
    globalThis.__XRAY__ = undefined
    captureGeneration++
    // Mark Sites disposed before clearing so in-flight captures holding a Site reference bail out.
    for (const site of sites) site.disposed = true
    sites.clear()
  }
}

function reportDiagnostics(
  name: string,
  diagnostics: readonly CaptureDiagnostic[] | undefined,
): void {
  if (!diagnostics || diagnostics.length === 0) return
  const header = diagnosticsHeader(name)
  const lines = diagnostics.map((d) => formatDiagnostic(d))
  if (typeof console.group === 'function' && typeof console.groupEnd === 'function') {
    console.group(header)
    for (const line of lines) console.warn(line)
    console.groupEnd()
    return
  }
  console.warn([header, ...lines].join('\n'))
}

// Isolate each store subscriber so a throwing HUD listener cannot break capture or Sweep loops.
function createNotifier(): { notify: () => void; subscribe: (cb: () => void) => () => void } {
  const listeners = new Set<() => void>()
  return {
    notify() {
      for (const cb of listeners) {
        try {
          cb()
        } catch (error) {
          console.error('[xray] a store subscriber threw (ignored):', error)
        }
      }
    },
    subscribe(cb) {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
  }
}

function blocked(verb: string, blocker: string): Error {
  return new Error(`[xray] ${verb} is unavailable while ${blocker} is active — stop it first.`)
}
function warnBlocked(verb: string, blocker: string): void {
  console.warn(blocked(verb, blocker).message)
}

const LIGHTBOX_KEY = 'xray:lightbox'
const LIGHTBOX_PARAM = 'xray-lightbox'
const CAPTURE_KEY = 'xray:capture'
const CAPTURE_PARAM = 'xray-capture'
const REPLAY_KEY = 'xray:replay'
const REPLAY_PARAM = 'xray-replay'

// Per-tab sticky boolean toggle backed by sessionStorage and seedable via `?<param>`.
function createToggleStore(win: Window, key: string, param: string, initial: boolean): ToggleStore {
  let value = initial
  try {
    const stored = win.sessionStorage.getItem(key)
    if (stored !== null) value = stored === '1'
  } catch {
    // Stay in-memory when storage is unavailable (e.g. sandboxed iframes).
  }
  if (new URL(win.location.href).searchParams.has(param)) value = true
  const notifier = createNotifier()
  return {
    get: () => value,
    set(next) {
      if (next === value) return
      value = next
      try {
        win.sessionStorage.setItem(key, next ? '1' : '0')
      } catch {
        // Stay in-memory when storage is unavailable.
      }
      notifier.notify()
    },
    subscribe: notifier.subscribe,
  }
}

// Force lazy images eager and await decode (bounded by `cap`) so Measure reads real image boxes.
function awaitImages(root: Element, cap: number): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'))
  if (imgs.length === 0) return Promise.resolve()
  const decoded = imgs.map((img) => {
    if (img.loading === 'lazy') img.loading = 'eager'
    if (typeof img.decode !== 'function') return Promise.resolve()
    // Ignore decode rejections (broken src/abort) so one bad image never blocks Settle.
    return img.decode().then(
      () => undefined,
      () => undefined,
    )
  })
  return Promise.race([
    Promise.all(decoded).then(() => undefined),
    new Promise<void>((resolve) => {
      setTimeout(resolve, cap)
    }),
  ])
}

// Wait for fonts, images, and `delay` ms without structural mutations or resizes, capped at `cap` (ADR 0025).
function settle(
  el: Element,
  delay: number,
  cap: number,
  mode: 'auto' | 'manual' = 'auto',
): Promise<void> {
  const doc = el.ownerDocument
  const fonts = doc.fonts ? doc.fonts.ready : Promise.resolve()
  return Promise.all([fonts, awaitImages(el, cap)]).then(
    () =>
      new Promise((resolve) => {
        let timer: ReturnType<typeof setTimeout>
        let capTimer: ReturnType<typeof setTimeout>
        const observer = new MutationObserver(bump)
        const resizeObserver =
          typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(bump)

        function done() {
          observer.disconnect()
          resizeObserver?.disconnect()
          clearTimeout(timer)
          clearTimeout(capTimer)
          resolve()
        }
        function bump() {
          clearTimeout(timer)
          timer = setTimeout(done, delay)
        }

        // Skip attribute mutations so frame-by-frame style/transform animations do not starve Settle.
        observer.observe(el, { subtree: true, childList: true, characterData: true })
        // Auto wrappers use display:contents (no box), so observe children; manual roots observe `el`.
        if (resizeObserver) {
          if (mode === 'manual') resizeObserver.observe(el)
          else for (const child of Array.from(el.children)) resizeObserver.observe(child)
        }
        timer = setTimeout(done, delay)
        capTimer = setTimeout(done, cap)
      }),
  )
}
