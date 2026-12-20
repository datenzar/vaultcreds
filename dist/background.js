/* global chrome */

const idealTokenTTL = '24h'
const tokenCheckAlarm = 'tokenCheck'
// Set in storage.session while the last token renewal failed (no token value)
const LOCKED_RESPONSE = 'locked'
const TOKEN_FAILED_KEY = 'tokenRenewFailed'
const tokenRenewAlarm = 'tokenRenew'
const PENDING_SAVE_TTL_MS = 30000
const LAST_USED_MAX_HOSTS = 200

if (!chrome.browserAction) {
  chrome.browserAction = chrome.action
}

// An update to a new minor or major version is announced in the popup; fixes
// (patch releases) and fresh installs are not
function isFeatureUpdate(previousVersion, currentVersion) {
  const [previousMajor, previousMinor] = String(previousVersion)
    .split('.')
    .map(Number)
  const [currentMajor, currentMinor] = String(currentVersion)
    .split('.')
    .map(Number)
  if (
    [previousMajor, previousMinor, currentMajor, currentMinor].some(
      Number.isNaN
    )
  )
    return false
  return (
    currentMajor > previousMajor ||
    (currentMajor === previousMajor && currentMinor > previousMinor)
  )
}

async function handleInstalled(
  { reason, previousVersion },
  currentVersion = chrome.runtime.getManifest().version
) {
  if (reason !== 'update') return
  if (!isFeatureUpdate(previousVersion, currentVersion)) return
  // The popup shows the banner until it is dismissed or the notes are opened
  await chrome.storage.local.set({ whatsNewPending: true })
}
chrome.runtime.onInstalled.addListener(handleInstalled)

setupTokenAutoRenew(1800)
refreshTokenTimer()
setupIdleListener()

const storage = {
  storageGetterProvider: (storageType) => {
    return function (key, defaultValue) {
      return new Promise(function (resolve, reject) {
        try {
          chrome.storage[storageType].get([key], function (result) {
            const value = result[key] || defaultValue || null
            resolve(value)
          })
        } catch (error) {
          reject(error)
        }
      })
    }
  },

  session: {
    get: (key, defaultValue) =>
      storage.storageGetterProvider('session')(key, defaultValue),
  },
  local: {
    get: (key, defaultValue) =>
      storage.storageGetterProvider('local')(key, defaultValue),
  },
  sync: {
    get: (key, defaultValue) =>
      storage.storageGetterProvider('sync')(key, defaultValue),
  },
}

// A token from a password login lives in storage.session (cleared when the
// browser closes); a token from web login or the token grabber lives in
// storage.local. The session token wins if both exist.
async function getVaultToken() {
  return (
    (await storage.session.get('vaultToken')) ||
    (await storage.local.get('vaultToken'))
  )
}

class Vault {
  constructor(token, address) {
    this.token = token
    this.address = address
    this.base = `${this.address}/v1`
  }

  async request(method, endpoint, content = null) {
    const res = await fetch(this.base + endpoint, {
      method: method.toUpperCase(),
      headers: {
        'X-Vault-Token': this.token,
        'Content-Type': 'application/json',
      },
      body: content != null ? JSON.stringify(content) : null,
    })

    if (!res.ok)
      throw new Error(
        `Error calling: ${method.toUpperCase()} ${
          this.base
        }${endpoint} -> HTTP ${res.status} - ${res.statusText}`
      )

    return await res.json()
  }

  list(endpoint) {
    return this.request('LIST', endpoint)
  }

  get(endpoint) {
    return this.request('GET', endpoint)
  }

  post(endpoint, content) {
    return this.request('POST', endpoint, content)
  }
}

function storePathComponents(storePath) {
  let path = 'secret/vaultCreds'
  if (storePath && storePath.length > 0) {
    path = storePath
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

function clearHostname(hostname) {
  const match = hostname.match(/^(www\.)?(.*)$/)

  return match[2] ? match[2] : match[1]
}

async function autoFillSecrets(message, sender) {
  const vaultToken = await getVaultToken()
  const vaultAddress = await storage.sync.get('vaultAddress')
  const secretList = await storage.sync.get('secrets', [])
  const storePath = await storage.sync.get('storePath')
  const storeComponents = storePathComponents(storePath)

  if (!vaultToken || !vaultAddress) return

  if (await hasTokenFailed()) {
    await showErrorBadge(sender.tab.id)
    return
  }

  if (!(await isUnlocked())) {
    await showLockBadge(sender.tab.id)
    return
  }

  const url = new URL(sender.tab.url)
  const hostname = clearHostname(url.hostname)

  const vault = new Vault(vaultToken, vaultAddress)

  let loginCount = 0

  for (const secret of secretList) {
    const secretKeys = await vault.list(
      `/${storeComponents.root}/metadata/${storeComponents.subPath}/${secretFolder(secret)}`
    )
    for (const key of secretKeys.data.keys) {
      const pattern = new RegExp(key)
      const patternMatches = pattern.test(hostname)
      if (patternMatches) {
        loginCount++
      }
    }
  }
  if (loginCount > 0) {
    await chrome.action.setBadgeBackgroundColor({
      color: BADGE_COLOR,
      tabId: sender.tab.id,
    })
    chrome.browserAction.setBadgeText({ text: '*', tabId: sender.tab.id })
  }
}

async function renewToken(force = false) {
  const vaultToken = await getVaultToken()
  const vaultAddress = await storage.sync.get('vaultAddress')

  if (vaultToken) {
    try {
      const vault = new Vault(vaultToken, vaultAddress)
      const token = await vault.get('/auth/token/lookup-self')

      console.log(
        `${new Date().toLocaleString()} Token will expire in ${
          token.data.ttl / 60
        } minutes`
      )
      if (token.data.ttl > 3600) {
        refreshTokenTimer(1800)
      } else {
        refreshTokenTimer(token.data.ttl / 2)
      }

      // A periodic token is reset to its period on every renewal, so renew it
      // once half of the period is gone. That keeps a failure visible long
      // before the token expires.
      const period = token.data.period
      const renewBelow = period ? period / 2 : 600
      if (force || token.data.ttl <= renewBelow) {
        console.log(`${new Date().toLocaleString()} Renewing Token...`)
        const newToken = await vault.post(
          '/auth/token/renew-self',
          period ? {} : { increment: idealTokenTTL }
        )
        console.log(
          `${new Date().toLocaleString()} Token renewed. It will expire in ${
            newToken.auth.lease_duration / 60
          } minutes`
        )
      }

      await chrome.browserAction.setBadgeBackgroundColor({ color: '#1c98ed' })
      if ((await chrome.browserAction.getBadgeText({})) === '!') {
        await chrome.browserAction.setBadgeText({ text: '' })
      }
      await chrome.storage.session.remove(TOKEN_FAILED_KEY)
    } catch (e) {
      console.log(e)
      await chrome.browserAction.setBadgeBackgroundColor({ color: '#FF0000' })
      await chrome.browserAction.setBadgeText({ text: '!' })
      await chrome.storage.session.set({ [TOKEN_FAILED_KEY]: Date.now() })

      refreshTokenTimer()
    }
  }
}

function setupTokenAutoRenew(interval = 1800) {
  chrome.alarms.get(tokenRenewAlarm, function (exists) {
    if (exists) {
      chrome.alarms.clear(tokenRenewAlarm)
    }

    chrome.alarms.create(tokenRenewAlarm, {
      periodInMinutes: interval / 60,
    })
  })
}

function refreshTokenTimer(delay = 45) {
  chrome.alarms.get(tokenCheckAlarm, function (exists) {
    if (exists) {
      chrome.alarms.clear(tokenCheckAlarm)
    }

    chrome.alarms.create(tokenCheckAlarm, {
      delayInMinutes: delay / 60,
    })
  })
}

function setupIdleListener() {
  if (!chrome.idle.onStateChanged.hasListener(newStateHandler)) {
    chrome.idle.onStateChanged.addListener(newStateHandler)
  }
}

async function newStateHandler(newState) {
  console.log(`${new Date().toLocaleString()} ${newState}`)
  if (newState === 'active') {
    await renewToken(false)
  }
}

// The secret used last on a host, so that it can be listed first. Only the
// host and an id (secret path and login) are stored, never a password.
// A folder is stored as Vault lists it ("main/"), but older saves and the popup
// have written it without the slash. Always build paths from the same form.
function secretFolder(secret) {
  return `${secret.replace(/\/+$/, '')}/`
}

function credentialId(secret, key, username) {
  return `${secret.replace(/\/+$/, '')}/${key}#${username}`
}

async function getLastUsedId(hostname) {
  const { lastUsed = {} } = await chrome.storage.local.get('lastUsed')
  return lastUsed[clearHostname(hostname)]?.id ?? null
}

async function setLastUsedId(hostname, id) {
  const { lastUsed = {} } = await chrome.storage.local.get('lastUsed')
  lastUsed[clearHostname(hostname)] = { id, at: Date.now() }
  const newest = Object.entries(lastUsed)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, LAST_USED_MAX_HOSTS)
  await chrome.storage.local.set({ lastUsed: Object.fromEntries(newest) })
}

async function handleLastUsedMessage(message) {
  const validHost =
    typeof message.hostname === 'string' && message.hostname.length > 0
  if (!validHost || !(await isUnlocked())) return null
  if (message.type === 'last_used_get') {
    return getLastUsedId(message.hostname)
  }
  if (typeof message.id !== 'string' || message.id.length > 2000) return null
  await setLastUsedId(message.hostname, message.id)
  return true
}

// A Vault key is a pattern for the host (see README) or the host itself. A key
// that is not a valid pattern is compared as plain text instead of failing.
function keyMatchesHost(key, cleanHostname) {
  try {
    if (new RegExp(key).test(cleanHostname)) return true
  } catch {
    /* not a valid pattern, compared as text below */
  }
  return cleanHostname === clearHostname(key)
}

// Cheap check (key names only, no secrets are read) used to decide whether the
// quick-fill icon is offered on a page
async function hasCredentialsForPage(hostname) {
  const vaultToken = await getVaultToken()
  const vaultAddress = await storage.sync.get('vaultAddress')
  if (!vaultToken || !vaultAddress) return false
  // Locked: the secret names stay hidden, so the page is only told to offer the
  // icon, whose list asks for the PIN
  if (!(await isUnlocked())) return LOCKED_RESPONSE

  const secretList = await storage.sync.get('secrets', [])
  const storeComponents = storePathComponents(
    await storage.sync.get('storePath')
  )
  const cleanHostname = clearHostname(hostname)
  const vault = new Vault(vaultToken, vaultAddress)

  for (const secret of secretList) {
    try {
      const secretKeys = await vault.list(
        `/${storeComponents.root}/metadata/${storeComponents.subPath}/${secretFolder(secret)}`
      )
      if (secretKeys.data.keys.some((k) => keyMatchesHost(k, cleanHostname))) {
        return true
      }
    } catch {
      continue
    }
  }
  return false
}

// Every account of a host with the place where it is stored (folder, key and
// the suffix of its username/password fields). Only the background uses this:
// the data holds the passwords of the whole secret.
async function readAccountsForHost(hostname) {
  const vaultToken = await getVaultToken()
  const vaultAddress = await storage.sync.get('vaultAddress')
  const secretList = await storage.sync.get('secrets', [])
  const storePath = await storage.sync.get('storePath')

  if (!vaultToken || !vaultAddress) return []

  const storeComponents = storePathComponents(storePath)
  const cleanHostname = clearHostname(hostname)
  const vault = new Vault(vaultToken, vaultAddress)
  const results = []

  for (const secret of secretList) {
    try {
      const secretKeys = await vault.list(
        `/${storeComponents.root}/metadata/${storeComponents.subPath}/${secretFolder(secret)}`
      )
      for (const key of secretKeys.data.keys) {
        if (keyMatchesHost(key, cleanHostname)) {
          const credentials = await vault.get(
            `/${storeComponents.root}/data/${storeComponents.subPath}/${secretFolder(secret)}${key}`
          )
          const data = credentials.data.data
          const usernameKeys = Object.keys(data).filter(
            (k) => k === 'username' || k.startsWith('username.')
          )
          for (const uKey of usernameKeys) {
            const suffix = uKey === 'username' ? '' : uKey.substring(8)
            const pKey = suffix ? `password${suffix}` : 'password'
            results.push({
              username: data[uKey],
              password: data[pKey],
              secret,
              key,
              suffix,
              data,
              storeComponents,
              vault,
            })
          }
        }
      }
    } catch {
      continue
    }
  }
  return results
}

async function getCredentialsForPage(hostname) {
  const results = (await readAccountsForHost(hostname)).map((account) => ({
    username: account.username,
    password: account.password,
    hostname: account.key,
    id: credentialId(account.secret, account.key, account.username),
  }))

  const lastUsedId = await getLastUsedId(hostname)
  for (const item of results) {
    item.lastUsed = item.id === lastUsedId
  }
  // The sort is stable: the other secrets keep their order
  return results.sort((a, b) => Number(b.lastUsed) - Number(a.lastUsed))
}

// The quick fill list gets the account names only; the password is asked for
// after the user picks an account, so a page never receives one on its own
async function getAccountsForPage(hostname) {
  const accounts = await getCredentialsForPage(hostname)
  return accounts.map((account) => ({
    username: account.username,
    hostname: account.hostname,
    id: account.id,
    lastUsed: account.lastUsed,
  }))
}

async function getPasswordForAccount(hostname, id) {
  const accounts = await getCredentialsForPage(hostname)
  const account = accounts.find((item) => item.id === id)
  return account
    ? { username: account.username, password: account.password }
    : null
}

chrome.alarms.onAlarm.addListener(async function (alarm) {
  if (alarm.name === tokenCheckAlarm) {
    await renewToken()
  }

  if (alarm.name === tokenRenewAlarm) {
    await renewToken(true)
  }
})

// ---------------------------------------------------------------------------
// PIN protection. The hash and the lockout state live in storage.local, the
// "unlocked until" time in storage.session (cleared when the browser closes).
// Only extension pages (popup, options, settings) may use the pin_* messages.
// ---------------------------------------------------------------------------
const PIN_MAX_ATTEMPTS = 5
const PIN_LOCKOUT_MS = 15 * 60 * 1000
const PIN_PBKDF2_ITERATIONS = 600000
const PIN_DEFAULT_UNLOCK_SECONDS = 120
const PIN_MIN_UNLOCK_SECONDS = 10
const PIN_MAX_UNLOCK_SECONDS = 3600
const PIN_PATTERN = /^\d{4,8}$/

function bytesToBase64(bytes) {
  return btoa(String.fromCharCode(...bytes))
}

function base64ToBytes(text) {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
}

async function derivePinHash(pin, salt, iterations) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256
  )
  return new Uint8Array(bits)
}

async function createPinRecord(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derivePinHash(pin, salt, PIN_PBKDF2_ITERATIONS)
  return {
    salt: bytesToBase64(salt),
    hash: bytesToBase64(hash),
    iterations: PIN_PBKDF2_ITERATIONS,
  }
}

async function pinMatches(pin, record) {
  const expected = base64ToBytes(record.hash)
  const actual = await derivePinHash(
    pin,
    base64ToBytes(record.salt),
    record.iterations
  )
  let difference = expected.length ^ actual.length
  for (let i = 0; i < expected.length; i++) {
    difference |= expected[i] ^ (actual[i] ?? 0)
  }
  return difference === 0
}

async function getPinState() {
  const { pinHash, pinLockedUntil = 0 } = await chrome.storage.local.get([
    'pinHash',
    'pinLockedUntil',
  ])
  if (!pinHash) return { enabled: false, unlocked: true, lockedUntil: 0 }

  const { pinUnlockedUntil = 0 } =
    await chrome.storage.session.get('pinUnlockedUntil')
  return {
    enabled: true,
    unlocked: pinUnlockedUntil > Date.now(),
    unlockedUntil: pinUnlockedUntil,
    lockedUntil: pinLockedUntil > Date.now() ? pinLockedUntil : 0,
    record: pinHash,
  }
}

async function isUnlocked() {
  return (await getPinState()).unlocked
}

// Attempts are checked one at a time, so parallel guesses cannot skip the
// failure counter
let pinQueue = Promise.resolve()
function pinSerialized(task) {
  const result = pinQueue.then(task, task)
  pinQueue = result.catch(() => {})
  return result
}

async function verifyPin(pin) {
  const state = await getPinState()
  if (state.lockedUntil) return { ok: false, lockedUntil: state.lockedUntil }
  if (typeof pin === 'string' && (await pinMatches(pin, state.record))) {
    await chrome.storage.local.set({ pinFailures: 0 })
    return { ok: true }
  }

  const { pinFailures = 0 } = await chrome.storage.local.get('pinFailures')
  const failures = pinFailures + 1
  if (failures >= PIN_MAX_ATTEMPTS) {
    const lockedUntil = Date.now() + PIN_LOCKOUT_MS
    await chrome.storage.local.set({
      pinFailures: 0,
      pinLockedUntil: lockedUntil,
    })
    return { ok: false, lockedUntil }
  }
  await chrome.storage.local.set({ pinFailures: failures })
  return { ok: false, attemptsLeft: PIN_MAX_ATTEMPTS - failures }
}

async function unlockForConfiguredTime() {
  const { pinUnlockSeconds } = await chrome.storage.sync.get('pinUnlockSeconds')
  const seconds = Math.min(
    PIN_MAX_UNLOCK_SECONDS,
    Math.max(
      PIN_MIN_UNLOCK_SECONDS,
      Number(pinUnlockSeconds) || PIN_DEFAULT_UNLOCK_SECONDS
    )
  )
  await chrome.storage.session.set({
    pinUnlockedUntil: Date.now() + seconds * 1000,
  })
}

async function handlePinMessage(message, sender) {
  if (!sender.url || !sender.url.startsWith(chrome.runtime.getURL(''))) {
    return { ok: false, error: 'forbidden' }
  }

  switch (message.type) {
    case 'pin_status': {
      const { enabled, unlocked, unlockedUntil, lockedUntil } =
        await getPinState()
      return { enabled, unlocked, unlockedUntil, lockedUntil }
    }
    case 'pin_unlock': {
      const state = await getPinState()
      if (!state.enabled) return { ok: true }
      const result = await pinSerialized(() => verifyPin(message.pin))
      if (result.ok) await unlockForConfiguredTime()
      return result
    }
    case 'pin_lock':
      await chrome.storage.session.remove('pinUnlockedUntil')
      return { ok: true }
    case 'pin_set': {
      if (typeof message.pin !== 'string' || !PIN_PATTERN.test(message.pin)) {
        return { ok: false, error: 'The PIN must be 4 to 8 digits.' }
      }
      const state = await getPinState()
      if (state.enabled) {
        const result = await pinSerialized(() => verifyPin(message.currentPin))
        if (!result.ok) return result
      }
      await chrome.storage.local.set({
        pinHash: await createPinRecord(message.pin),
        pinFailures: 0,
      })
      await chrome.storage.local.remove('pinLockedUntil')
      await unlockForConfiguredTime()
      return { ok: true }
    }
    case 'pin_disable': {
      const state = await getPinState()
      if (!state.enabled) return { ok: true }
      const result = await pinSerialized(() => verifyPin(message.currentPin))
      if (!result.ok) return result
      return resetPin()
    }
    case 'pin_reset':
      // Logout: the way out when the PIN is forgotten
      return resetPin()
    default:
      return { ok: false, error: 'unknown message' }
  }
}

async function resetPin() {
  await chrome.storage.local.remove([
    'pinHash',
    'pinFailures',
    'pinLockedUntil',
  ])
  await chrome.storage.session.remove('pinUnlockedUntil')
  return { ok: true }
}

// The lock badge is per tab, so it is re-applied whenever the lock state or
// the tab changes, not only when a page loads.
const LOCK_BADGE = '🔒'
const ERROR_BADGE = '!'
const ERROR_BADGE_COLOR = '#FF0000'
// Fully transparent: only the emoji shows, whatever the global colour is
const LOCK_BADGE_COLOR = [0, 0, 0, 0]
const BADGE_COLOR = '#1c98ed'
// The global colour is lost on a browser restart and was set again only when a
// token was renewed, so set it whenever the worker starts
chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR })
const lockBadgeAlarm = 'vaultcreds-lock-badge'
let lockBadgeTimer = null

async function showLockBadge(tabId) {
  await chrome.action.setBadgeBackgroundColor({
    color: LOCK_BADGE_COLOR,
    tabId,
  })
  await chrome.action.setBadgeText({ text: LOCK_BADGE, tabId })
}

async function showErrorBadge(tabId) {
  await chrome.action.setBadgeBackgroundColor({
    color: ERROR_BADGE_COLOR,
    tabId,
  })
  await chrome.action.setBadgeText({ text: ERROR_BADGE, tabId })
}

async function hasTokenFailed() {
  const stored = await chrome.storage.session.get(TOKEN_FAILED_KEY)
  return Boolean(stored[TOKEN_FAILED_KEY])
}

async function hideStateBadge(tabId) {
  await chrome.action.setBadgeText({ text: '', tabId })
  // Give the tab the normal colour back for the credentials badge
  await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR, tabId })
}

// 'error' (the token could not be renewed) wins over 'locked', which wins over
// the normal credentials badge. Nothing shows without a login.
async function badgeState() {
  const vaultToken = await getVaultToken()
  const { vaultAddress } = await chrome.storage.sync.get('vaultAddress')
  if (!vaultToken || !vaultAddress) return 'normal'
  if (await hasTokenFailed()) return 'error'
  const state = await getPinState()
  return state.enabled && !state.unlocked ? 'locked' : 'normal'
}

async function applyBadgeState(tab, { restoreCredentials = false } = {}) {
  if (!tab || tab.id === undefined || tab.id < 0) return
  try {
    const shown = await chrome.action.getBadgeText({ tabId: tab.id })
    const state = await badgeState()
    if (state === 'error') {
      if (shown !== ERROR_BADGE) await showErrorBadge(tab.id)
    } else if (state === 'locked') {
      if (shown !== LOCK_BADGE) await showLockBadge(tab.id)
    } else if (shown === LOCK_BADGE || shown === ERROR_BADGE) {
      await hideStateBadge(tab.id)
      if (restoreCredentials && tab.url) {
        await autoFillSecrets(null, { tab })
      }
    }
  } catch (e) {
    // The tab may be gone or not allow a badge
    console.log('[VaultCreds] badge skipped', e)
  }
}

async function refreshBadges() {
  const tabs = await chrome.tabs.query({})
  const activeIds = new Set(
    (await chrome.tabs.query({ active: true })).map((tab) => tab.id)
  )
  // Only visible tabs look the credentials up again: that is one Vault request
  // per active folder
  await Promise.all(
    tabs.map((tab) =>
      applyBadgeState(tab, { restoreCredentials: activeIds.has(tab.id) })
    )
  )
}

// The unlock period ends without any event, so schedule a check: a timer for
// precision while the worker lives, an alarm (30 s at best) as a fallback
async function scheduleLockBadgeCheck() {
  clearTimeout(lockBadgeTimer)
  await chrome.alarms.clear(lockBadgeAlarm)
  const { pinUnlockedUntil = 0 } =
    await chrome.storage.session.get('pinUnlockedUntil')
  if (pinUnlockedUntil <= Date.now()) return
  lockBadgeTimer = setTimeout(
    () => refreshBadges().catch(console.error),
    pinUnlockedUntil - Date.now() + 200
  )
  await chrome.alarms.create(lockBadgeAlarm, { when: pinUnlockedUntil + 200 })
}

chrome.storage.onChanged.addListener((changes, area) => {
  const tokenChanged =
    (area === 'session' || area === 'local') && 'vaultToken' in changes
  // A new login or a logout ends the old failure
  if (tokenChanged) chrome.storage.session.remove(TOKEN_FAILED_KEY)

  const lockChanged = area === 'session' && 'pinUnlockedUntil' in changes
  const pinChanged = area === 'local' && 'pinHash' in changes
  const failureChanged = area === 'session' && TOKEN_FAILED_KEY in changes
  if (!lockChanged && !pinChanged && !failureChanged && !tokenChanged) return
  scheduleLockBadgeCheck().then(refreshBadges).catch(console.error)
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === lockBadgeAlarm) refreshBadges().catch(console.error)
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) applyBadgeState(tab)
})

chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs
    .get(tabId)
    .then(applyBadgeState)
    .catch(() => {})
})

async function openPopupForUnlock() {
  try {
    await chrome.action.openPopup()
    return { opened: true }
  } catch (e) {
    // Older Chrome, or no focused window: the page keeps its text hint
    console.log('[VaultCreds] the popup could not be opened', e)
    return { opened: false }
  }
}

function senderHostname(sender, fallback) {
  if (sender?.tab?.url) {
    try {
      const parsed = new URL(sender.tab.url)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.hostname
      }
    } catch {
      /* fall through */
    }
  }
  return fallback
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (typeof message.type === 'string' && message.type.startsWith('pin_')) {
    handlePinMessage(message, sender).then(sendResponse)
    return true
  }

  if (message.type === 'last_used_get' || message.type === 'last_used_set') {
    handleLastUsedMessage(message).then(sendResponse)
    return true
  }

  if (message.type === 'open_popup') {
    // Only the toolbar popup asks for the PIN; the page never sees it
    openPopupForUnlock().then(sendResponse)
    return true
  }

  if (message.type === 'auto_fill_secrets') {
    setupIdleListener()
    autoFillSecrets(message, sender).catch(console.error)
  }

  // Fire-and-forget: no sendResponse, so do not return true. Returning true
  // announces an async response and makes the sender's sendMessage() reject
  // when the channel closes without one.
  if (message.type === 'start_web_login') {
    startWebLogin(message).catch(console.error)
  }

  if (message.type === 'fetch_token') {
    handleFetchedToken(message, sender).catch(console.error)
  }

  if (message.type === 'auto_renew_token') {
    refreshTokenTimer()
  }

  if (message.type === 'check_credentials_exist') {
    const hostname = senderHostname(sender, message.hostname)
    checkCredentialsExist({ ...message, hostname }, sender).catch(console.error)
  }

  if (message.type === 'save_credentials') {
    const hostname = senderHostname(sender, message.hostname)
    saveCredentials({ ...message, hostname })
      .then(() => {
        chrome.tabs
          .sendMessage(sender.tab.id, {
            message: 'credentials_saved',
          })
          .catch(() => {})
      })
      .catch((error) => {
        console.error('Failed to save credentials:', error)
        chrome.tabs
          .sendMessage(sender.tab.id, {
            message: 'credentials_save_failed',
            error: error.message,
          })
          .catch(() => {})
      })
  }

  if (message.type === 'update_credentials') {
    const hostname = senderHostname(sender, message.hostname)
    updateCredentials({ ...message, hostname }).catch((error) =>
      console.error('Failed to update credentials:', error)
    )
  }

  if (message.type === 'set_account_password') {
    // Only the extension's own pages (the password report) may write
    if (!sender.url?.startsWith(chrome.runtime.getURL(''))) return
    setAccountPassword(message)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }))
    return true
  }

  if (message.type === 'get_secret_list') {
    isUnlocked().then(async (unlocked) => {
      // Locked: no path names, the caller falls back to the default sub path
      sendResponse(
        unlocked ? (await storage.sync.get('secrets', [])) || ['main'] : null
      )
    })
    return true
  }

  if (message.type === 'has_credentials_for_page') {
    const hostname = senderHostname(sender, message.hostname)
    hasCredentialsForPage(hostname).then(sendResponse)
    return true
  }

  if (message.type === 'get_credentials_for_page') {
    const hostname = senderHostname(sender, message.hostname)
    isUnlocked()
      .then((unlocked) =>
        unlocked ? getCredentialsForPage(hostname) : { locked: true }
      )
      .then(sendResponse)
    return true
  }

  if (message.type === 'get_accounts_for_page') {
    const hostname = senderHostname(sender, message.hostname)
    isUnlocked()
      .then((unlocked) =>
        unlocked ? getAccountsForPage(hostname) : { locked: true }
      )
      .then(sendResponse)
    return true
  }

  if (message.type === 'get_password_for_account') {
    const hostname = senderHostname(sender, message.hostname)
    isUnlocked()
      .then((unlocked) =>
        unlocked
          ? getPasswordForAccount(hostname, message.id)
          : { locked: true }
      )
      .then(sendResponse)
    return true
  }

  if (message.type === 'get_pending_save') {
    chrome.storage.session.get('pendingSave').then((result) => {
      const pending = result?.pendingSave
      if (pending && pending.tabId === sender.tab.id) {
        chrome.storage.session.remove('pendingSave')
        // A stale offer (e.g. banner shown earlier and never navigated) must
        // not pop up on some unrelated later page load
        const isFresh = Date.now() - pending.createdAt <= PENDING_SAVE_TTL_MS
        sendResponse(isFresh ? pending : null)
      } else {
        sendResponse(null)
      }
    })
    return true
  }

  if (message.type === 'clear_pending_save') {
    chrome.storage.session.get('pendingSave').then((result) => {
      if (result?.pendingSave?.tabId === sender.tab.id) {
        chrome.storage.session.remove('pendingSave')
      }
    })
  }
})

// The Vault path of the secret that holds an account (a KV v2 data path)
function accountDataPath(account) {
  const { root, subPath } = account.storeComponents
  return `${root}/data/${subPath}/${secretFolder(account.secret)}${account.key}`
}

// What the token may do with a Vault path (sys/capabilities-self): a list of
// capabilities, or null when Vault cannot tell
async function tokenCapabilities(vault, path) {
  try {
    const answer = await vault.post('/sys/capabilities-self', {
      paths: [path],
    })
    return (
      answer.capabilities ?? answer.data?.capabilities ?? answer[path] ?? []
    )
  } catch (error) {
    console.warn('Cannot check the rights on the secret:', error.message)
    return null
  }
}

// A token that can only read a secret (a policy with just "read") must not be
// offered a save or an update that Vault refuses. When Vault cannot tell
// (capabilities is null), the answer is no.
function allows(capabilities, needed) {
  return (
    capabilities !== null &&
    (capabilities.includes('root') || capabilities.includes(needed))
  )
}

async function canUpdateAccount(account) {
  const capabilities = await tokenCapabilities(
    account.vault,
    accountDataPath(account)
  )
  return allows(capabilities, 'update')
}

// Whether a new account of the host may be saved to the default folder: a
// secret that exists gets a new version (update), a new one is created
async function canSaveNewAccount(hostname, accounts) {
  const folder = (await storage.sync.get('defaultSubpath')) || 'main'
  const key = clearHostname(hostname)
  const exists = accounts.some(
    (account) =>
      secretFolder(account.secret) === secretFolder(folder) &&
      account.key === key
  )
  const { root, subPath } = storePathComponents(
    await storage.sync.get('storePath')
  )
  const vault = new Vault(
    await getVaultToken(),
    await storage.sync.get('vaultAddress')
  )
  const capabilities = await tokenCapabilities(
    vault,
    `${root}/data/${subPath}/${secretFolder(folder)}${key}`
  )
  return allows(capabilities, exists ? 'update' : 'create')
}

// After a login form was submitted: offer to save an unknown account, or to
// update the password of a known one that changed. The stored password stays
// here; the page is only told which of the two offers it is.
async function checkCredentialsExist(message, sender) {
  const vaultToken = await getVaultToken()
  const vaultAddress = await storage.sync.get('vaultAddress')

  if (!vaultToken || !vaultAddress) return
  // No offer while locked: it would have to read the stored secrets
  if (!(await isUnlocked())) return

  const accounts = await readAccountsForHost(message.hostname)
  const known = accounts.filter(
    (account) => account.username === message.username
  )
  // The same password in any copy of the account: nothing has changed
  if (known.some((account) => account.password === message.password)) return
  const update = known.length > 0
  // A known account that this token cannot write: nothing to offer
  if (update && !(await canUpdateAccount(known[0]))) return
  // A new account that this token cannot write to the default folder: the same
  if (!update && !(await canSaveNewAccount(message.hostname, accounts))) return

  await chrome.storage.session.set({
    pendingSave: {
      hostname: message.hostname,
      username: message.username,
      password: message.password,
      update,
      tabId: sender.tab.id,
      createdAt: Date.now(),
    },
  })

  chrome.tabs
    .sendMessage(sender.tab.id, {
      message: 'offer_save',
      hostname: message.hostname,
      username: message.username,
      password: message.password,
      update,
    })
    .catch(() => {})
}

// Writes the new password of a known account as a new version of its secret
async function updateCredentials(message) {
  if (!(await isUnlocked())) {
    throw new Error('VaultCreds is locked. Enter the PIN in the popup.')
  }
  const account = (await readAccountsForHost(message.hostname)).find(
    (item) => item.username === message.username
  )
  if (!account) throw new Error('The saved account was not found')

  await account.vault.post(`/${accountDataPath(account)}`, {
    data: {
      ...account.data,
      [`password${account.suffix}`]: message.password,
    },
  })
  return true
}

// Writes a new password for one account of a secret that the password report
// names by folder and key. The folder must be one of the selected ones.
async function setAccountPassword({ folder, key, username, password }) {
  if (!(await isUnlocked())) {
    throw new Error('VaultCreds is locked. Enter the PIN in the popup.')
  }
  const validInput = [folder, key, username, password].every(
    (value) => typeof value === 'string' && value.length > 0
  )
  if (!validInput || password.length > 1000 || key.includes('..')) {
    throw new Error('Invalid request')
  }
  const vaultToken = await getVaultToken()
  const vaultAddress = await storage.sync.get('vaultAddress')
  const secrets = (await storage.sync.get('secrets', [])) || []
  if (!vaultToken || !vaultAddress) throw new Error('Not logged in')
  const wanted = secretFolder(folder)
  const secret = secrets.find((item) => secretFolder(item) === wanted)
  if (!secret) throw new Error('The folder is not selected')

  const vault = new Vault(vaultToken, vaultAddress)
  const account = {
    secret,
    key,
    vault,
    storeComponents: storePathComponents(await storage.sync.get('storePath')),
  }
  const stored = await vault.get(`/${accountDataPath(account)}`)
  const data = stored.data.data
  const usernameKey = Object.keys(data).find(
    (name) =>
      (name === 'username' || name.startsWith('username.')) &&
      data[name] === username
  )
  if (!usernameKey) throw new Error('The saved account was not found')

  if (!(await canUpdateAccount(account))) {
    throw new Error('The token has no right to update this secret')
  }
  const suffix = usernameKey.substring('username'.length)
  await vault.post(`/${accountDataPath(account)}`, {
    data: { ...data, [`password${suffix}`]: password },
  })
  return true
}

async function saveCredentials(message) {
  const vaultToken = await getVaultToken()
  const vaultAddress = await storage.sync.get('vaultAddress')
  const storePath = await storage.sync.get('storePath')

  if (!vaultToken || !vaultAddress) {
    throw new Error('Vault not configured')
  }
  if (!(await isUnlocked())) {
    throw new Error('VaultCreds is locked. Enter the PIN in the popup.')
  }

  const storeComponents = storePathComponents(storePath)
  const hostname = clearHostname(message.hostname)
  const secretPath = `${vaultAddress}/v1/${storeComponents.root}/data/${storeComponents.subPath}/${message.subPath}/${hostname}`

  let existingData
  let exists = false
  try {
    const res = await fetch(secretPath, {
      headers: { 'X-Vault-Token': vaultToken },
    })

    if (res.ok) {
      const result = await res.json()
      existingData = result.data?.data || {}
      exists = true
    } else if (res.status === 404) {
      existingData = {}
    } else {
      const errorText = await res.text()
      throw new Error(
        `Failed to read existing secret: HTTP ${res.status} - ${errorText}`
      )
    }
  } catch (error) {
    if (error.message.includes('Failed to read')) {
      throw error
    }
    existingData = {}
  }

  const hasBase = Object.prototype.hasOwnProperty.call(existingData, 'username')
  let newIndex = ''
  if (hasBase) {
    let counter = 1
    while (
      Object.prototype.hasOwnProperty.call(existingData, `username.${counter}`)
    ) {
      counter++
    }
    newIndex = `.${counter}`
  }

  // A clear message instead of Vault's "permission denied". When Vault cannot
  // tell, the write is tried: Vault has the last word.
  const needed = exists ? 'update' : 'create'
  const capabilities = await tokenCapabilities(
    new Vault(vaultToken, vaultAddress),
    `${storeComponents.root}/data/${storeComponents.subPath}/${message.subPath}/${hostname}`
  )
  if (capabilities !== null && !allows(capabilities, needed)) {
    throw new Error(
      `The token has no right to ${needed} the secret ${message.subPath}/${hostname}`
    )
  }

  const saveRes = await fetch(secretPath, {
    method: 'POST',
    headers: {
      'X-Vault-Token': vaultToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      data: {
        ...existingData,
        [`username${newIndex}`]: message.username,
        [`password${newIndex}`]: message.password,
      },
    }),
  })

  if (!saveRes.ok) {
    const errorBody = await saveRes.json().catch(() => ({}))
    const errorMessage = errorBody.errors
      ? errorBody.errors.join(', ')
      : saveRes.statusText
    throw new Error(
      `Failed to save credentials: HTTP ${saveRes.status} - ${errorMessage}`
    )
  }

  return true
}

let pendingWebLogin = null

function originOf(url) {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin
    }
  } catch {
    /* invalid URL */
  }
  return null
}

async function handleFetchedToken(message, sender) {
  if (!message.token || !sender?.tab?.url) return

  const tabOrigin = originOf(sender.tab.url)
  const messageOrigin = originOf(message.address)
  if (!tabOrigin || (messageOrigin && messageOrigin !== tabOrigin)) return

  const activeWebLogin =
    pendingWebLogin &&
    pendingWebLogin.expiresAt > Date.now() &&
    sender.tab.id === pendingWebLogin.tabId &&
    tabOrigin === pendingWebLogin.origin

  if (activeWebLogin) {
    pendingWebLogin = null
  } else {
    const configuredAddress = await storage.sync.get('vaultAddress')
    const configuredOrigin = configuredAddress
      ? originOf(configuredAddress)
      : null
    if (!configuredOrigin || tabOrigin !== configuredOrigin) return
  }

  await chrome.storage.local.set({
    vaultToken: message.token,
  })
  await chrome.storage.session.remove('vaultToken')

  await chrome.storage.sync.set({
    vaultAddress: tabOrigin,
  })

  await chrome.action.setBadgeBackgroundColor({
    color: '#16a34a',
  })

  await chrome.action.setBadgeText({
    text: '✔',
  })

  setTimeout(async () => {
    await chrome.action.setBadgeText({ text: '' })
    await chrome.action.setBadgeBackgroundColor({ color: '#1c98ed' })
  }, 5000)

  refreshTokenTimer()
}

async function startWebLogin(message) {
  const vaultServer = message.vaultServer
  const expectedOrigin = originOf(vaultServer)

  if (!vaultServer || !expectedOrigin) {
    console.error('[WebLogin] Invalid or missing vaultServer!')
    return
  }

  await chrome.storage.sync.set({
    vaultAddress: vaultServer,
    authMethod: 'web',
  })

  const tab = await chrome.tabs.create({
    url: `${vaultServer.replace(/\/+$/, '')}/ui/vault/auth`,
    active: true,
  })

  pendingWebLogin = {
    tabId: tab.id,
    origin: expectedOrigin,
    expiresAt: Date.now() + 300000,
  }

  const listener = async (tabId, changeInfo, tabInfo) => {
    if (tabId !== tab.id) return
    if (changeInfo.status !== 'complete') return
    if (!tabInfo.url) return

    const isVault = originOf(tabInfo.url) === expectedOrigin
    const loggedIn = !new URL(tabInfo.url).pathname.includes('/auth')

    if (isVault && loggedIn) {
      chrome.tabs.onUpdated.removeListener(listener)

      setTimeout(async () => {
        try {
          await chrome.tabs.sendMessage(tab.id, {
            message: 'fetch_token',
          })

          setTimeout(() => {
            chrome.tabs.remove(tab.id).catch(() => {})
          }, 1200)
        } catch (e) {
          console.log('[Vault] token fetch failed', e)
        }
      }, 1500)
    }
  }

  chrome.tabs.onUpdated.addListener(listener)

  setTimeout(() => {
    chrome.tabs.onUpdated.removeListener(listener)
    if (pendingWebLogin?.tabId === tab.id) pendingWebLogin = null
  }, 300000)
}
