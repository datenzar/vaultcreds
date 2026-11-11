/* eslint-disable no-unused-vars */
/* global browser chrome html */

// What the token may do with a Vault path (sys/capabilities-self): a list of
// capabilities, or null when Vault cannot tell. The path is the data path of a
// KV v2 secret.
async function vaultCapabilities({ address, token, path }) {
  try {
    const response = await fetch(`${address}/v1/sys/capabilities-self`, {
      method: 'POST',
      headers: { 'X-Vault-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: [path] }),
    })
    if (!response.ok) return null
    const answer = await response.json()
    return (
      answer.capabilities ?? answer.data?.capabilities ?? answer[path] ?? []
    )
  } catch {
    return null
  }
}

function capabilitiesAllow(capabilities, needed) {
  return (
    capabilities !== null &&
    (capabilities.includes('root') || capabilities.includes(needed))
  )
}

// Vault token storage. A token from a password login is kept in
// storage.session (gone when the browser closes); a token from web login or
// the token grabber is kept in storage.local. Only one of them is stored at a
// time, and the session token wins when reading.
async function getVaultToken() {
  const session = (await browser.storage.session.get('vaultToken')).vaultToken
  if (session) return session
  return (await browser.storage.local.get('vaultToken')).vaultToken
}

async function setVaultToken(token, { persistent }) {
  const [keep, drop] = persistent ? ['local', 'session'] : ['session', 'local']
  await browser.storage[keep].set({ vaultToken: token })
  await browser.storage[drop].remove('vaultToken')
}

async function clearVaultToken() {
  await browser.storage.session.remove('vaultToken')
  await browser.storage.local.remove('vaultToken')
}

function storePathComponents(storePath) {
  let path = 'secret/vaultCreds'
  if (storePath && storePath.length > 0) {
    path = storePath.replace(/\/+$/, '')
  }
  const pathComponents = path.split('/')
  const storeRoot = pathComponents[0]
  const storeSubPath =
    pathComponents.length > 0 ? pathComponents.slice(1).join('/') : ''

  return {
    root: storeRoot,
    subPath: storeSubPath,
  }
}

// How one folder answered a LIST request. Vault reports an empty or missing
// folder as 404, so the two cannot be told apart; a folder that only holds
// sub folders is "empty" for this extension, which reads secrets only.
// state: ok | empty | forbidden | missing | unauthorized | error | network
async function checkFolder({ address, token, storeComponents, folder }) {
  const url = `${address}/v1/${storeComponents.root}/metadata/${storeComponents.subPath}/${folder}`
  let response
  try {
    response = await fetch(url, {
      method: 'LIST',
      headers: { 'X-Vault-Token': token, 'Content-Type': 'application/json' },
    })
  } catch {
    return { folder, state: 'network', keys: [] }
  }
  if (response.ok) {
    const body = await response.json().catch(() => null)
    const keys = (body?.data?.keys ?? []).filter((k) => !k.endsWith('/'))
    return { folder, state: keys.length > 0 ? 'ok' : 'empty', keys }
  }
  const states = { 401: 'unauthorized', 403: 'forbidden', 404: 'missing' }
  return {
    folder,
    state: states[response.status] ?? 'error',
    status: response.status,
    keys: [],
  }
}

// Short label for a marker next to the folder (null: nothing to report)
function folderIssueLabel(result) {
  const labels = {
    empty: 'No secrets',
    forbidden: 'No permission',
    missing: 'Not found or empty',
    unauthorized: 'Token rejected',
    error: `Vault error ${result.status}`,
    network: 'Vault unreachable',
  }
  return labels[result.state] ?? null
}

// One sentence for the popup (an html`...` of Notify.js: the folder name is
// escaped there)
function folderIssueMessage(result) {
  const name = html`<b>${result.folder.replace(/\/+$/, '')}</b>`
  const messages = {
    empty: html`Folder ${name} has no secrets.`,
    forbidden: html`No permission to read folder ${name} (HTTP 403).`,
    missing: html`Folder ${name} was not found, or it is empty.`,
    unauthorized: html`Vault rejected the token for folder ${name}. Try
    re-login.`,
    error: html`Vault could not read folder ${name} (HTTP ${result.status}).`,
    network: html`Cannot reach Vault to read folder ${name}.`,
  }
  return messages[result.state] ?? null
}

if (!browser.browserAction) {
  browser.browserAction = chrome.browserAction ?? chrome.action
}

function applyTheme(isDark) {
  document.body.classList.toggle('dark-theme', isDark)
}

async function initTheme() {
  const result = await browser.storage.sync.get('darkTheme')
  applyTheme(result.darkTheme === true)
}

initTheme()

// ---------------------------------------------------------------------------
// PIN protection (client side). The PIN is checked in background.js; these
// helpers only talk to it. The prompt exists only on extension pages, never in
// a web page, so a page script cannot read what the user types.
// ---------------------------------------------------------------------------
async function pinStatus() {
  const status = await browser.runtime.sendMessage({ type: 'pin_status' })
  // No answer from the background: stay locked rather than open
  return status ?? { enabled: true, unlocked: false, lockedUntil: 0 }
}

async function isPinUnlocked() {
  const status = await pinStatus()
  return !status.enabled || status.unlocked
}

function pinWaitText(lockedUntil) {
  const minutes = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60000))
  return `Too many wrong PINs. Try again in ${minutes} min.`
}

// Resolves true once unlocked, false if the user cancelled
function showPinPrompt({ cancellable }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div')
    overlay.className = 'pin-overlay'

    const box = document.createElement('div')
    box.className = 'pin-box'

    const title = document.createElement('h2')
    title.textContent = 'VaultCreds is locked'

    const input = document.createElement('input')
    input.type = 'password'
    input.inputMode = 'numeric'
    input.autocomplete = 'off'
    input.maxLength = 8
    input.placeholder = 'PIN'
    input.className = 'input pin-input'
    input.setAttribute('aria-label', 'PIN')

    const message = document.createElement('div')
    message.className = 'pin-message'
    message.setAttribute('role', 'alert')

    const unlock = document.createElement('button')
    unlock.type = 'button'
    unlock.className = 'button button--primary'
    unlock.textContent = 'Unlock'

    const buttons = document.createElement('div')
    buttons.className = 'pin-buttons'
    buttons.append(unlock)

    const finish = (result) => {
      overlay.remove()
      resolve(result)
    }

    if (cancellable) {
      const cancel = document.createElement('button')
      cancel.type = 'button'
      cancel.className = 'button'
      cancel.textContent = 'Cancel'
      cancel.addEventListener('click', () => finish(false))
      buttons.append(cancel)
      overlay.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') finish(false)
      })
    }

    const showLockout = (lockedUntil) => {
      message.textContent = pinWaitText(lockedUntil)
      input.disabled = true
      unlock.disabled = true
      setTimeout(
        () => {
          message.textContent = ''
          input.disabled = false
          unlock.disabled = false
          input.focus()
        },
        Math.max(0, lockedUntil - Date.now())
      )
    }

    const submit = async () => {
      if (!input.value) return
      const result = (await browser.runtime.sendMessage({
        type: 'pin_unlock',
        pin: input.value,
      })) ?? { ok: false, error: 'No answer from the extension. Reload it.' }
      input.value = ''
      if (result.ok) return finish(true)
      if (result.lockedUntil) return showLockout(result.lockedUntil)
      if (result.error) {
        message.textContent = result.error
        return
      }
      message.textContent = `Wrong PIN. ${result.attemptsLeft} attempts left.`
      input.focus()
    }

    unlock.addEventListener('click', submit)
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') submit()
    })

    box.append(title, input, message, buttons)
    overlay.append(box)
    document.body.append(overlay)
    input.focus()

    pinStatus().then((status) => {
      if (status.lockedUntil) showLockout(status.lockedUntil)
    })
  })
}

// True when no PIN is set or the extension is unlocked; otherwise asks for it
async function ensureUnlocked({ cancellable }) {
  if (await isPinUnlocked()) return true
  return showPinPrompt({ cancellable })
}
