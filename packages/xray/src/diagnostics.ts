/**
 * Single aggregated dev-only capture omission (ADR 0024). Serializable and free of DOM nodes, CSS
 * bodies, or captured text; at most one record per code per capture.
 */
export interface CaptureDiagnostic {
  code: DiagnosticCode
  message: string
  count?: number
  detail?: string
}

/** Closed set of capture and plate-file omission codes (ADR 0024). */
export type DiagnosticCode =
  | 'unreadable-stylesheet'
  | 'unreadable-import'
  | 'skipped-dynamic-pseudo'
  | 'skipped-pseudo-element'
  | 'unsupported-rule'
  | 'dropped-tag'
  | 'dropped-subset'
  | 'dropped-cropped'
  | 'too-large'
  | 'invalid-plate-file'

/** Aggregating collector threaded through capture and CSS traversal so counts collapse per code. */
export interface DiagnosticsCollector {
  add: (code: DiagnosticCode, options?: { count?: number; detail?: string }) => void
  list: () => CaptureDiagnostic[]
}

const MAX_DETAIL_ITEMS = 5
const MAX_DETAIL_LENGTH = 80

function trimDetail(raw: string): string {
  const clean = raw.trim()
  return clean.length > MAX_DETAIL_LENGTH ? `${clean.slice(0, MAX_DETAIL_LENGTH - 1)}…` : clean
}

/** Create an aggregating `DiagnosticsCollector` ordered by first-seen code. */
export function createDiagnostics(): DiagnosticsCollector {
  const byCode = new Map<DiagnosticCode, CaptureDiagnostic>()
  const detailsByCode = new Map<DiagnosticCode, Set<string>>()
  return {
    add(code, options) {
      const bump = options?.count ?? 1
      let entry = byCode.get(code)
      if (!entry) {
        entry = { code, message: DIAGNOSTIC_MESSAGES[code], count: 0 }
        byCode.set(code, entry)
      }
      entry.count = (entry.count ?? 0) + bump
      if (options?.detail !== undefined) {
        const token = trimDetail(options.detail)
        if (token) {
          let details = detailsByCode.get(code)
          if (!details) {
            details = new Set()
            detailsByCode.set(code, details)
          }
          if (details.size < MAX_DETAIL_ITEMS) {
            details.add(token)
            entry.detail = [...details].join(', ')
          }
        }
      }
    },
    list() {
      return [...byCode.values()]
    },
  }
}

/** Build a single `CaptureDiagnostic` with its canonical message for callers outside the walk. */
export function makeDiagnostic(
  code: DiagnosticCode,
  options?: { count?: number; detail?: string },
): CaptureDiagnostic {
  return {
    code,
    message: DIAGNOSTIC_MESSAGES[code],
    ...(options?.count !== undefined ? { count: options.count } : {}),
    ...(options?.detail !== undefined ? { detail: options.detail } : {}),
  }
}

// Shared verbatim by browser and server so warning text cannot drift; never echo user content.
const DIAGNOSTIC_MESSAGES: Record<DiagnosticCode, string> = {
  'unreadable-stylesheet':
    'could not read a stylesheet (likely cross-origin); rules from it were not captured',
  'unreadable-import':
    'could not read an @import (likely cross-origin); its rules were not captured',
  'skipped-dynamic-pseudo':
    'skipped interaction pseudo-class selectors (:hover, :focus, etc.) — a static skeleton never enters those states',
  'skipped-pseudo-element':
    'skipped pseudo-element selectors (::before, ::after, etc.) — v1 has no box to map them onto',
  'unsupported-rule': 'skipped CSS rules of a kind the serializer does not lift',
  'dropped-tag':
    'dropped hidden or non-visual elements (display:none, visibility:hidden, opacity:0, script/style/etc.)',
  'dropped-subset':
    'dropped bones wholly inside a larger solid bone — the superset renders the same area (overlapping bones collapse to their union)',
  'dropped-cropped':
    'dropped bones below the fold (off-screen at capture, in the viewport or a scroll container); real content fills in below without shifting the visible skeleton',
  'too-large':
    'capture exceeded a Collect limit and was skipped; the <Skeleton> likely sits too high in the tree',
  'invalid-plate-file':
    'a committed plate module could not be read (a broken import, wrong shape, or a version mismatch) and was ignored',
}

/** Format one diagnostic into the single-line warning shared by browser and server output. */
export function formatDiagnostic(diagnostic: CaptureDiagnostic): string {
  const count =
    diagnostic.count !== undefined && diagnostic.count > 1 ? ` (${diagnostic.count})` : ''
  const detail = diagnostic.detail !== undefined ? `: ${diagnostic.detail}` : ''
  return `${diagnostic.message}${count}${detail}`
}

/** The grouped-warning header for a plate's diagnostics, shared by browser and server. */
export function diagnosticsHeader(name: string): string {
  return `[xray] "${name}" captured with reduced fidelity:`
}
