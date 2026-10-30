// Dev-bridge content script: relays page commands to the background worker and announces presence (ADR 0010, ADR 0030).

import { BRIDGE_CAPS } from '../utils/protocol'

declare global {
  interface Window {
    xrayBridgeInstalled?: boolean
  }
}

type PageMessage = { source?: string; kind?: string; id?: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function announce(): void {
  window.postMessage(
    {
      source: 'xray-ext',
      kind: 'hello',
      version: browser.runtime.getManifest().version,
      caps: [...BRIDGE_CAPS],
    },
    '*',
  )
}

function isPageMessage(value: unknown): value is PageMessage {
  return (
    isRecord(value) &&
    (!('source' in value) || typeof value.source === 'string') &&
    (!('kind' in value) || typeof value.kind === 'string') &&
    (!('id' in value) || typeof value.id === 'number')
  )
}

export default defineContentScript({
  matches: [
    'http://localhost/*',
    'https://localhost/*',
    'http://127.0.0.1/*',
    'https://127.0.0.1/*',
    'http://*.localhost/*',
    'https://*.localhost/*',
  ],
  main() {
    // Guard against duplicate ACKs if the toolbar action injects into an already-bridged tab.
    if (window.xrayBridgeInstalled) return
    window.xrayBridgeInstalled = true

    window.addEventListener('message', (event) => {
      if (event.source !== window) return
      if (!isPageMessage(event.data) || event.data.source !== 'xray') return
      const message = event.data
      if (message.kind === 'whois') {
        announce()
        return
      }
      if (message.kind === 'emulate' || message.kind === 'reset' || message.kind === 'cdp') {
        void browser.runtime.sendMessage(message).then(
          (result: unknown) => {
            const details = isRecord(result)
              ? result
              : { ok: false, error: 'invalid extension response' }
            window.postMessage({ source: 'xray-ext', kind: 'ack', id: message.id, ...details }, '*')
          },
          (error: unknown) =>
            window.postMessage(
              {
                source: 'xray-ext',
                kind: 'ack',
                id: message.id,
                ok: false,
                error: error instanceof Error ? error.message : String(error),
              },
              '*',
            ),
        )
      }
    })

    // Announce immediately in case the dev client booted before this script ran.
    announce()
  },
})
