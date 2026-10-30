/// <reference types="chrome" />
// Thin MV3 CDP executor for the dev-bridge relay (ADR 0010, ADR 0030).

import { cdpDenialError, isDeniedCdp, parseBridgeCommand } from '../utils/protocol'

const attached = new Set<number>()

type Ack = { ok: true; result?: unknown } | { ok: false; error: string }

const fail = (error: unknown): Ack => ({
  ok: false,
  error: error instanceof Error ? error.message : String(error),
})

async function ensureAttached(tabId: number): Promise<chrome.debugger.Debuggee> {
  const target: chrome.debugger.Debuggee = { tabId }
  if (!attached.has(tabId)) {
    await chrome.debugger.attach(target, '1.3')
    attached.add(tabId)
  }
  return target
}

async function emulate(
  tabId: number,
  params: { width: number; height: number; mobile: boolean },
): Promise<Ack> {
  try {
    const target = await ensureAttached(tabId)
    await chrome.debugger.sendCommand(target, 'Emulation.setDeviceMetricsOverride', {
      width: params.width,
      height: params.height,
      deviceScaleFactor: 1,
      mobile: params.mobile,
    })
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

async function reset(tabId: number): Promise<Ack> {
  if (!attached.has(tabId)) return { ok: true }
  const target: chrome.debugger.Debuggee = { tabId }
  try {
    await chrome.debugger.sendCommand(target, 'Emulation.clearDeviceMetricsOverride')
    return { ok: true }
  } catch (error) {
    return fail(error)
  } finally {
    try {
      await chrome.debugger.detach(target)
    } catch {
      // Ignore already-detached tabs; `attached` is cleared below.
    }
    attached.delete(tabId)
  }
}

async function cdp(tabId: number, method: string, params?: Record<string, unknown>): Promise<Ack> {
  try {
    const target = await ensureAttached(tabId)
    const result = await chrome.debugger.sendCommand(target, method, params)
    return { ok: true, result }
  } catch (error) {
    return fail(error)
  }
}

export default defineBackground(() => {
  // Drop tracked tabs on any external detach so the next command re-attaches cleanly.
  chrome.debugger.onDetach.addListener((source) => {
    if (typeof source.tabId === 'number') attached.delete(source.tabId)
  })

  // Derive tab id from `sender.tab` so page scripts never supply tab ids; returning the promise
  // responds via webextension-polyfill and keeps the worker alive.
  browser.runtime.onMessage.addListener((message: unknown, sender): Promise<Ack> | undefined => {
    const tabId = sender.tab?.id
    if (typeof tabId !== 'number') return undefined
    const command = parseBridgeCommand(message)
    if (command?.kind === 'emulate') {
      return emulate(tabId, {
        width: command.width,
        height: command.height ?? 2400,
        mobile: command.mobile ?? false,
      })
    }
    if (command?.kind === 'reset') return reset(tabId)
    if (command?.kind === 'cdp') return cdp(tabId, command.method, command.params)
    // Reply with an error ack on disallowed CDP methods so the page fails fast instead of timing out.
    if (isDeniedCdp(message)) {
      return Promise.resolve({ ok: false, error: cdpDenialError(message.method) })
    }
    return undefined
  })

  // Per-tab injection for non-loopback dev origins via `activeTab`, avoiding broad host permissions.
  chrome.action.onClicked.addListener((tab) => {
    const tabId = tab.id
    if (typeof tabId !== 'number') return
    const file = chrome.runtime.getManifest().content_scripts?.[0]?.js?.[0]
    if (!file) return
    chrome.scripting
      .executeScript({ target: { tabId }, files: [file] })
      .then(() => {
        void chrome.action.setBadgeBackgroundColor({ tabId, color: '#5c88c5' })
        void chrome.action.setBadgeText({ tabId, text: 'ON' })
      })
      .catch((error: unknown) => {
        console.warn('[xray] bridge injection failed:', error)
      })
  })
})
