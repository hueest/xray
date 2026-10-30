/**
 * CDP method prefixes the relay permits (ADR 0030). Acts as the security boundary against untrusted
 * page scripts calling privileged `chrome.debugger` domains.
 */
export const ALLOWED_CDP_PREFIXES = ['Emulation.', 'Input.'] as const

/** Capabilities advertised in the bridge's `hello` handshake. */
export const BRIDGE_CAPS = ['emulate', 'cdp'] as const

/** True when `method` is a string starting with an allowlisted CDP domain prefix. */
export function isAllowedCdpMethod(method: unknown): method is string {
  return (
    typeof method === 'string' && ALLOWED_CDP_PREFIXES.some((prefix) => method.startsWith(prefix))
  )
}

/** Relayed page command: an `emulate`/`reset` shorthand or an allowlisted raw CDP call. */
export type BridgeCommand =
  | { kind: 'emulate'; id: number; width: number; height?: number; mobile?: boolean }
  | { kind: 'reset'; id: number }
  | { kind: 'cdp'; id: number; method: string; params?: Record<string, unknown> }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Parse a page message into a valid `BridgeCommand`, or `null` for unknown messages and disallowed
 * CDP methods (handled separately by `isDeniedCdp` so the page receives an error ack).
 */
export function parseBridgeCommand(value: unknown): BridgeCommand | null {
  if (!isRecord(value) || value.source !== 'xray' || typeof value.id !== 'number') return null
  if (value.kind === 'emulate' && typeof value.width === 'number') {
    return {
      kind: 'emulate',
      id: value.id,
      width: value.width,
      height: typeof value.height === 'number' ? value.height : undefined,
      mobile: typeof value.mobile === 'boolean' ? value.mobile : undefined,
    }
  }
  if (value.kind === 'reset') return { kind: 'reset', id: value.id }
  if (value.kind === 'cdp' && isAllowedCdpMethod(value.method)) {
    return {
      kind: 'cdp',
      id: value.id,
      method: value.method,
      params: isRecord(value.params) ? value.params : undefined,
    }
  }
  return null
}

/** True when a message is a `cdp` request whose method is rejected by `ALLOWED_CDP_PREFIXES`. */
export function isDeniedCdp(value: unknown): value is { id: number; method?: unknown } {
  return (
    isRecord(value) &&
    value.source === 'xray' &&
    value.kind === 'cdp' &&
    typeof value.id === 'number' &&
    !isAllowedCdpMethod(value.method)
  )
}

/** Format the error message returned when a `cdp` command requests a disallowed method. */
export function cdpDenialError(method: unknown): string {
  return `xray bridge: CDP method not allowed: ${typeof method === 'string' ? method : '(invalid)'} — allowed prefixes: ${ALLOWED_CDP_PREFIXES.join(', ')}`
}
