/* eslint-disable no-prototype-builtins */
/* global browser Notify html storePathComponents getVaultToken ensureUnlocked isPinUnlocked pinStatus checkFolder folderIssueMessage getPasswordStrength strengthGradient generatePassword normalizeGeneratorOptions extractCredentialsSets vaultCapabilities capabilitiesAllow */

const notify = new Notify(document.querySelector('#notify'))
const resultList = document.getElementById('resultList')
const searchInput = document.getElementById('vault-search')
const autoLoginCheckbox = document.getElementById('auto-login')
let inactivityTimer
let popupTimeoutMs
var currentUrl, currentTabId
var vaultServerAddress, vaultToken, storePath, secretList
let saveInProgress = false

// Defaults — використовуються якщо налаштування не задані
const SETTING_DEFAULTS = {
  popupTimeout: 10,
}

browser.storage.sync.get('autoLogin').then((result) => {
  autoLoginCheckbox.checked = result.autoLogin === true
})

autoLoginCheckbox.addEventListener('change', () => {
  browser.storage.sync.set({ autoLogin: autoLoginCheckbox.checked })
})

async function getSettings() {
  const result = await browser.storage.sync.get([
    'popupTimeout',
    'defaultSubpath',
  ])
  return {
    popupTimeout: (result.popupTimeout ?? SETTING_DEFAULTS.popupTimeout) * 1000,
    defaultSubpath: result.defaultSubpath ?? SETTING_DEFAULTS.defaultSubpath,
  }
}

// After an update to a new minor or major version: a banner with a link to the
// release notes, until it is dismissed or the notes are opened
async function showWhatsNew() {
  const banner = document.getElementById('whats-new')
  if (!banner) return
  const { whatsNewPending } = await browser.storage.local.get('whatsNewPending')
  if (!whatsNewPending) return

  document.getElementById('whats-new-version').textContent =
    browser.runtime.getManifest().version
  banner.hidden = false
  document.getElementById('whats-new-dismiss').addEventListener('click', () => {
    banner.hidden = true
    browser.storage.local.remove('whatsNewPending')
  })
}

async function mainLoaded() {
  // Nothing is loaded or shown until the PIN (if one is set) is entered
  if (!(await ensureUnlocked({ cancellable: false }))) return
  searchInput.focus()
  await initLockButton()
  await scheduleAutoLock()
  await showWhatsNew()

  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      currentTabId = tab.id
      currentUrl = tab.url
      break
    }
  }

  vaultToken = await getVaultToken()
  await showTokenWarning(Boolean(vaultToken))
  if (!vaultToken || vaultToken.length === 0) {
    return notify.clear().info(
      html`No Vault-Token information available.<br />
        Please use the <a href="/options.html" class="link">options page</a> to
        login.`,
      { removeOption: false }
    )
  }

  vaultServerAddress = (
    (await browser.storage.sync.get('vaultAddress')).vaultAddress || ''
  ).replace(/\/+$/, '')
  storePath = (await browser.storage.sync.get('storePath')).storePath
  secretList = normalizeSecretPaths(
    (await browser.storage.sync.get('secrets')).secrets
  )

  await populatePathSelect()
  await reloadSecrets()
}

// The renewal failure is kept by the background worker; no token value is read
async function showTokenWarning(loggedIn) {
  const warning = document.getElementById('token-warning')
  if (!warning) return
  const { tokenRenewFailed } =
    await browser.storage.session.get('tokenRenewFailed')
  warning.style.display = loggedIn && tokenRenewFailed ? 'block' : 'none'
}

// Vault returns LIST keys with a trailing slash ("main/") while the path
// select and saved secrets use the clean form ("main"). Treat both as one path.
function normalizeSecretPaths(paths) {
  return [...new Set((paths || []).map((p) => p.replace(/\/+$/, '')))]
}

async function populatePathSelect() {
  const select = document.getElementById('save-path-select')
  if (!select) return

  const settings = await getSettings()
  select.innerHTML = ''

  const uniquePaths = [...secretList]

  // With no active folders the default one is offered, and saving activates it
  const notChecked = uniquePaths.length === 0
  if (notChecked) {
    uniquePaths.push(settings.defaultSubpath)
  }
  const hint = document.getElementById('save-path-hint')
  if (hint) hint.style.display = notChecked ? 'block' : 'none'

  uniquePaths.forEach((path) => {
    const option = document.createElement('option')
    option.value = path
    option.textContent = notChecked ? `${path} (not checked in Options)` : path
    if (path === settings.defaultSubpath) {
      option.selected = true
    }
    select.appendChild(option)
  })
}

// The key names of all configured paths, loaded once per popup open:
// [{ key, fullPath, urlPath }]. Typing only filters this list.
let secretIndex = []
// urlPath -> credential sets, so that filtering does not repeat GET requests
const credentialsCache = new Map()
// Only the latest render may touch the list (older ones may finish later)
let renderToken = 0

// Folders that could not be read (or hold nothing), shown above the results
let folderIssues = []

async function loadSecretIndex() {
  const storeComponents = storePathComponents(storePath)
  const entries = []

  // One folder failing must not hide the others
  const results = await Promise.all(
    secretList.map((secret) =>
      checkFolder({
        address: vaultServerAddress,
        token: vaultToken,
        storeComponents,
        folder: secret,
      })
    )
  )
  folderIssues = results.filter((result) => result.state !== 'ok')
  for (const { folder, keys } of results) {
    for (const key of keys) {
      entries.push({
        key,
        fullPath: `${folder}/${key}`,
        urlPath: `${vaultServerAddress}/v1/${storeComponents.root}/data/${storeComponents.subPath}/${folder}/${key}`,
      })
    }
  }

  secretIndex = entries.sort((a, b) => a.fullPath.localeCompare(b.fullPath))
}

// A Vault key is a pattern for page URLs (see README). A key that is not a
// valid pattern is compared as plain text instead of breaking the list.
function keyMatchesPage(key, pageUrl) {
  try {
    if (new RegExp(key).test(pageUrl)) return true
  } catch {
    /* not a valid pattern, plain text comparison below */
  }
  return pageUrl.includes(key)
}

function keyMatchesQuery(entry, query) {
  return entry.fullPath.toLowerCase().includes(query.toLowerCase())
}

async function getCredentialSets(entry) {
  if (!credentialsCache.has(entry.urlPath)) {
    const credentials = await getCredentials(entry.urlPath)
    credentialsCache.set(
      entry.urlPath,
      extractCredentialsSets(credentials.data.data)
    )
  }
  return credentialsCache.get(entry.urlPath)
}

// An empty, missing or refused folder is a warning (the user can act on it);
// a failed request is an error
const FOLDER_WARNINGS = ['empty', 'missing', 'forbidden']

function showFolderIssues() {
  for (const issue of folderIssues) {
    const level = FOLDER_WARNINGS.includes(issue.state) ? 'warning' : 'error'
    notify.message({
      level,
      message: folderIssueMessage(issue),
      removeOption: true,
    })
  }
}

// Shows the secrets for the current page, or those matching the search text
async function showResults(query) {
  const token = ++renderToken

  if (!query && !currentUrl) {
    // The URL of tabs outside the host permissions (chrome://, about:blank)
    // is hidden from the extension
    resultList.textContent = ''
    notify.clear()
    showFolderIssues()
    notify.info('No matching key found for this page.', {
      removeOption: false,
    })
    return
  }

  const lastUsedId = query ? null : await getLastUsedId()
  const entries = secretIndex.filter((entry) =>
    query
      ? keyMatchesQuery(entry, query)
      : keyMatchesPage(entry.key, currentUrl)
  )

  // One unreadable secret must not hide the others
  const outcomes = await Promise.allSettled(entries.map(getCredentialSets))
  if (token !== renderToken) return

  resultList.textContent = ''
  notify.clear()
  showFolderIssues()
  const rows = []
  const failures = []
  outcomes.forEach((outcome, index) => {
    if (outcome.status === 'rejected') {
      failures.push(outcome.reason.message)
      return
    }
    for (const item of outcome.value) {
      const id = `${entries[index].fullPath}#${item.username}`
      rows.push({
        item,
        key: entries[index].key,
        id,
        lastUsed: id === lastUsedId,
      })
    }
  })
  // The sort is stable: the other secrets keep their order
  rows.sort((a, b) => Number(b.lastUsed) - Number(a.lastUsed))
  for (const row of rows) {
    addCredentialsToList(row.item, row.key, resultList, query, row)
  }
  const matches = rows.length

  if (!query) {
    if (matches > 0) {
      // A white background marks the number of accounts found for the page
      browser.browserAction.setBadgeBackgroundColor({
        color: '#ffffff',
        tabId: currentTabId,
      })
    }
    browser.browserAction.setBadgeText({
      text: matches > 0 ? `${matches}` : '',
      tabId: currentTabId,
    })
  }
  if (failures.length > 0) {
    notify.error(failures[0])
  } else if (matches === 0) {
    notify.info(
      query
        ? `No results for "${query}"`
        : 'No matching key found for this page.',
      { removeOption: false }
    )
  }
}

// Reads the key names again (after the popup opens or a secret was saved)
async function reloadSecrets() {
  credentialsCache.clear()
  notify.clear()
  await loadSecretIndex()
  await showResults(searchInput.value.trim())
}

let searchTimer
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => showResults(searchInput.value.trim()), 150)
})
searchInput.addEventListener('keyup', (e) => {
  if (e.key === 'Enter') {
    clearTimeout(searchTimer)
    showResults(searchInput.value.trim())
  }
})

// Keyboard: Down and Up walk through the secrets (Enter fills, the copy
// buttons are one Tab away), Up from the first one returns to the search field
// and Esc clears the search, then closes the popup
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (document.activeElement === searchInput && searchInput.value) {
      event.preventDefault()
      searchInput.value = ''
      showResults('')
    } else {
      window.close()
    }
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const inList = resultList.contains(document.activeElement)
  if (document.activeElement !== searchInput && !inList) return

  const rows = [...resultList.querySelectorAll('.list__item-button')]
  const current = rows.findIndex((row) =>
    row.parentElement.contains(document.activeElement)
  )
  const next = current + (event.key === 'ArrowDown' ? 1 : -1)
  event.preventDefault()
  if (next < 0) searchInput.focus()
  else rows[Math.min(next, rows.length - 1)]?.focus()
})

// Appends text to the node and wraps the first occurrence of query in <mark>
function appendHighlighted(node, text, query) {
  const start = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1
  if (start < 0) {
    node.append(text)
    return
  }
  const end = start + query.length
  const mark = document.createElement('mark')
  mark.textContent = text.slice(start, end)
  node.append(text.slice(0, start), mark, text.slice(end))
}

// The secret used last on the current site, or null
async function getLastUsedId() {
  try {
    const hostname = new URL(currentUrl).hostname
    return await browser.runtime.sendMessage({
      type: 'last_used_get',
      hostname,
    })
  } catch {
    return null
  }
}

function rememberLastUsed(id) {
  try {
    const hostname = new URL(currentUrl).hostname
    return browser.runtime.sendMessage({ type: 'last_used_set', hostname, id })
  } catch {
    return Promise.resolve()
  }
}

function addCredentialsToList(
  credentials,
  credentialName,
  list,
  query = '',
  row = {}
) {
  const item = document.createElement('li')
  item.classList.add('list__item', 'list__item--three-line')

  const primaryContent = document.createElement('button')
  primaryContent.title = 'insert credentials'
  primaryContent.classList.add(
    'list__item-primary-content',
    'list__item-button',
    'nobutton',
    'js-button',
    'js-ripple-effect'
  )
  primaryContent.addEventListener('click', async function () {
    if (row.id) await rememberLastUsed(row.id)
    fillCredentialsInBrowser(credentials.username, credentials.password)
  })
  item.appendChild(primaryContent)

  const titleContent = document.createElement('span')
  titleContent.classList.add('list__item-text-title', 'link')
  appendHighlighted(titleContent, credentials.title || credentialName, query)
  if (row.lastUsed) {
    const badge = document.createElement('span')
    badge.classList.add('last-used')
    badge.textContent = 'last used'
    titleContent.append(' ', badge)
  }
  if (credentials.comment && credentials.comment.length > 0) {
    titleContent.title = credentials.comment
  }
  primaryContent.appendChild(titleContent)

  const detailContent = document.createElement('span')
  detailContent.classList.add('list__item-text-body')
  detailContent.append('User: ')
  appendHighlighted(detailContent, credentials.username, query)
  primaryContent.appendChild(detailContent)

  const actions = document.createElement('div')
  actions.classList.add('list__item-actions')
  item.appendChild(actions)

  const copyUsernameButton = document.createElement('button')
  copyUsernameButton.classList.add('button')
  copyUsernameButton.title = 'copy username to clipboard'
  copyUsernameButton.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" class="icon icon--inline">
      <use href="icons/copy-user.svg#copy-user"/>
    </svg>
  `
  copyUsernameButton.addEventListener('click', function () {
    copyStringToClipboard(credentials.username)
  })
  actions.appendChild(copyUsernameButton)

  const copyPasswordButton = document.createElement('button')
  copyPasswordButton.classList.add('button')
  copyPasswordButton.title = 'copy password to clipboard'
  copyPasswordButton.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" class="icon icon--inline">
      <use href="icons/copy-key.svg#copy-key"/>
    </svg>
  `
  copyPasswordButton.addEventListener('click', function () {
    copyStringToClipboard(credentials.password)
  })
  actions.appendChild(copyPasswordButton)

  list.appendChild(item)
}

async function getCredentials(urlPath) {
  const vaultToken = await getVaultToken()
  const result = await fetch(urlPath, {
    headers: {
      'X-Vault-Token': vaultToken,
      'Content-Type': 'application/json',
    },
  })
  if (!result.ok) {
    const errorText = await result.text()
    throw new Error(
      `getCredentials: HTTP ${result.status} ${result.statusText} | URL: ${urlPath} | ${errorText}`
    )
  }
  return await result.json()
}

// "1:42" for the time that is left (never below 0:00)
function formatTimeLeft(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// Shows a "Lock now" button with the time left when a PIN is set
async function initLockButton() {
  const button = document.getElementById('lock-now')
  if (!button) return
  const { enabled, unlockedUntil } = await pinStatus()
  if (!enabled) return
  button.style.display = 'inline-block'
  button.addEventListener('click', async () => {
    await browser.runtime.sendMessage({ type: 'pin_lock' })
    location.reload()
  })

  if (!unlockedUntil) return
  const showTimeLeft = () => {
    button.textContent = `🔒 Lock now · ${formatTimeLeft(unlockedUntil - Date.now())}`
  }
  showTimeLeft()
  // The popup reloads by itself when the time runs out (scheduleAutoLock)
  setInterval(showTimeLeft, 1000)
}

// Locks an open popup the moment the unlock time runs out
async function scheduleAutoLock() {
  const { enabled, unlockedUntil } = await pinStatus()
  if (!enabled || !unlockedUntil) return
  setTimeout(() => location.reload(), Math.max(0, unlockedUntil - Date.now()))
}

// The unlock time may run out while the popup is open
async function stillUnlocked() {
  if (await isPinUnlocked()) return true
  location.reload()
  return false
}

async function fillCredentialsInBrowser(username, password) {
  if (!(await stillUnlocked())) return
  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  const result = await browser.storage.sync.get('autoLogin')
  const autoLogin = result.autoLogin === true

  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      // The popup closes only when the page has the message: a message that
      // is still on its way when the popup closes is reported by Firefox as
      // an error. A page without the content script is not an error here.
      await browser.tabs
        .sendMessage(tab.id, {
          message: 'fill_creds',
          username: username,
          password: password,
          isUserTriggered: true,
          autoLogin: autoLogin,
        })
        .catch(() => {})
      window.close()
      break
    }
  }
}

async function initTimerSettings() {
  const settings = await getSettings()
  popupTimeoutMs = settings.popupTimeout
}

function resetTimer() {
  // Activity can arrive before the setting is loaded: without a timeout value
  // setTimeout would fire at once and close the popup right after opening
  if (popupTimeoutMs === undefined) return

  clearTimeout(inactivityTimer)

  inactivityTimer = setTimeout(() => {
    window.close()
  }, popupTimeoutMs)
}

async function copyStringToClipboard(string) {
  if (!(await stillUnlocked())) return
  await navigator.clipboard.writeText(string)
  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      browser.tabs
        .sendMessage(tab.id, {
          message: 'schedule_clipboard_clear',
        })
        .catch(() => {})
      break
    }
  }
}

async function saveSecretToVault(title, username, password, subPath = 'main') {
  const vaultToken = await getVaultToken()
  const vaultAddress = (
    (await browser.storage.sync.get('vaultAddress')).vaultAddress || ''
  ).replace(/\/+$/, '')
  const storePath = (await browser.storage.sync.get('storePath')).storePath

  if (!vaultToken || !vaultAddress || !storePath) {
    throw new Error('Not logged in to Vault')
  }

  const storeComponents = storePathComponents(storePath)
  const cleanSubPath = subPath.replace(/\/+$/, '')
  const secretPath = `${vaultAddress}/v1/${storeComponents.root}/data/${storeComponents.subPath}/${cleanSubPath}/${title}`

  let existingData = {}
  let exists = false
  try {
    const response = await fetch(secretPath, {
      headers: { 'X-Vault-Token': vaultToken },
    })
    if (response.ok) {
      const result = await response.json()
      existingData = result.data?.data || {}
      exists = true
    }
  } catch {
    /* новий секрет */
  }

  let newIndex = ''
  const hasBase =
    existingData.hasOwnProperty('username') &&
    existingData.hasOwnProperty('password')

  if (hasBase) {
    let counter = 1
    while (
      existingData.hasOwnProperty(`username.${counter}`) ||
      existingData.hasOwnProperty(`password.${counter}`)
    ) {
      counter++
    }
    newIndex = `.${counter}`
  }

  const allUsernames = extractAllUsernames(existingData)
  if (allUsernames.includes(username)) {
    const confirm = window.confirm(
      `Username "${username}" already exists for "${title}".\n\nSave anyway?`
    )
    if (!confirm) {
      throw new Error('Cancelled by user')
    }
  }

  // A clear message instead of Vault's "permission denied". When Vault cannot
  // tell, the write is tried: Vault has the last word.
  const needed = exists ? 'update' : 'create'
  const capabilities = await vaultCapabilities({
    address: vaultAddress,
    token: vaultToken,
    path: `${storeComponents.root}/data/${storeComponents.subPath}/${cleanSubPath}/${title}`,
  })
  if (capabilities !== null && !capabilitiesAllow(capabilities, needed)) {
    throw new Error(
      `The token has no right to ${needed} the secret ${cleanSubPath}/${title}`
    )
  }

  const usernameKey = newIndex ? `username${newIndex}` : 'username'
  const passwordKey = newIndex ? `password${newIndex}` : 'password'

  const newData = {
    ...existingData,
    [usernameKey]: username,
    [passwordKey]: password,
  }

  const saveResponse = await fetch(secretPath, {
    method: 'POST',
    headers: {
      'X-Vault-Token': vaultToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ data: newData }),
  })

  if (!saveResponse.ok) {
    const errorText = await saveResponse.text()
    throw new Error(`Vault error: ${errorText}`)
  }

  if (!secretList.includes(subPath)) {
    secretList.push(subPath)
    // Stored the way Vault lists folders and Options shows them: "main/"
    await browser.storage.sync.set({
      secrets: secretList.map((path) => `${path}/`),
    })
  }

  return {
    saved: true,
    index: newIndex || '0',
    usernameKey: usernameKey,
    passwordKey: passwordKey,
  }
}

function extractAllUsernames(data) {
  const usernames = []
  for (const [key, value] of Object.entries(data)) {
    if (key === 'username' || key.startsWith('username.')) {
      usernames.push(value)
    }
  }
  return usernames
}

function updateStrengthIndicator(password) {
  const container = document.getElementById('password-strength')
  const bar = document.getElementById('strength-bar')
  const label = document.getElementById('strength-label')
  if (!container) return

  if (!password) {
    container.style.display = 'none'
    return
  }

  const { score, label: text, color, common } = getPasswordStrength(password)
  container.style.display = 'block'
  // A sliver stays visible for the lowest score, so the bar never looks empty
  const filled = Math.max(score / 5, 0.08)
  bar.style.width = `${filled * 100}%`
  // The gradient covers the whole scale, the bar shows its part up to the score
  bar.style.backgroundImage = strengthGradient()
  bar.style.backgroundSize = `${100 / filled}% 100%`
  label.style.color = color
  label.textContent = common ? `${text}: a common password` : text
}

// The options of the password generator (length and character groups). They
// are shown in the save form and kept in storage.sync for the next time.
const GENERATOR_GROUP_IDS = {
  lower: 'generator-lower',
  upper: 'generator-upper',
  digits: 'generator-digits',
  symbols: 'generator-symbols',
}

async function storedGeneratorOptions() {
  const { generatorOptions } =
    await browser.storage.sync.get('generatorOptions')
  return normalizeGeneratorOptions(generatorOptions)
}

function showGeneratorOptions(options) {
  document.getElementById('generator-length').value = options.length
  for (const [group, id] of Object.entries(GENERATOR_GROUP_IDS)) {
    document.getElementById(id).checked = options[group]
  }
}

function readGeneratorOptions() {
  const options = { length: document.getElementById('generator-length').value }
  for (const [group, id] of Object.entries(GENERATOR_GROUP_IDS)) {
    options[group] = document.getElementById(id).checked
  }
  return options
}

async function initGeneratorOptions() {
  const panel = document.getElementById('generator-options')
  const toggle = document.getElementById('generator-toggle')
  if (!panel || !toggle) return

  showGeneratorOptions(await storedGeneratorOptions())
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden
    toggle.setAttribute('aria-expanded', String(!panel.hidden))
  })
  panel.addEventListener('change', async (event) => {
    const typed = readGeneratorOptions()
    // The last group cannot be switched off: a password needs characters
    const noGroup = !Object.keys(GENERATOR_GROUP_IDS).some((g) => typed[g])
    if (noGroup && event.target.type === 'checkbox') {
      event.target.checked = true
      return
    }
    const options = normalizeGeneratorOptions(typed)
    showGeneratorOptions(options)
    await browser.storage.sync.set({ generatorOptions: options })
  })
}

document.addEventListener('DOMContentLoaded', () => {
  initGeneratorOptions()
  document.getElementById('generate-pass')?.addEventListener('click', () => {
    // What the form shows now, also when it was not stored yet
    const pass = generatePassword(readGeneratorOptions())
    document.getElementById('new-password').value = pass
    document.getElementById('new-password').type = 'text'
    updateStrengthIndicator(pass)
    setTimeout(() => {
      document.getElementById('new-password').type = 'password'
    }, 3000)
  })

  document.getElementById('new-password')?.addEventListener('input', (e) => {
    updateStrengthIndicator(e.target.value)
  })

  document
    .getElementById('save-secret')
    ?.addEventListener('click', async () => {
      if (saveInProgress) return

      const title = document.getElementById('new-title').value.trim()
      const username = document.getElementById('new-username').value.trim()
      const password = document.getElementById('new-password').value
      const subPath =
        document.getElementById('save-path-select')?.value || 'main'

      if (!title) {
        notify.error('Please enter domain/title')
        return
      }
      if (!username || !password) {
        notify.error('Please enter both username and password')
        return
      }

      saveInProgress = true
      const btn = document.getElementById('save-secret')
      const originalText = btn.textContent
      btn.textContent = 'Saving...'
      btn.disabled = true

      try {
        const result = await saveSecretToVault(
          title,
          username,
          password,
          subPath
        )
        notify.success(`Saved to ${subPath}! Index: ${result.index}`, {
          time: 3000,
        })
        document.getElementById('new-title').value = ''
        document.getElementById('new-username').value = ''
        document.getElementById('new-password').value = ''
        await reloadSecrets()
      } catch (err) {
        if (err.message !== 'Cancelled by user') {
          notify.error('Save failed: ' + err.message)
        }
      } finally {
        saveInProgress = false
        btn.textContent = originalText
        btn.disabled = false
      }
    })

  const toggleBtn = document.getElementById('toggle-save')
  const container = document.getElementById('save-form-container')

  if (toggleBtn && container) {
    toggleBtn.addEventListener('click', function () {
      const isOpen = container.style.display === 'block'
      container.style.display = isOpen ? 'none' : 'block'
      this.classList.toggle('active', !isOpen)
    })
  }
})

document.addEventListener('DOMContentLoaded', mainLoaded, false)
document.addEventListener('mousemove', resetTimer)
document.addEventListener('keydown', resetTimer)
document.addEventListener('click', resetTimer)
document.addEventListener('DOMContentLoaded', async () => {
  await initTimerSettings()
  resetTimer()
})
