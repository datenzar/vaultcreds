/* eslint-disable no-prototype-builtins */
/* global browser Notify storePathComponents */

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

async function mainLoaded() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      currentTabId = tab.id
      currentUrl = tab.url
      break
    }
  }

  if (searchInput.value.length !== 0) {
    currentUrl = searchInput.value
  }

  vaultToken = (await browser.storage.local.get('vaultToken')).vaultToken
  if (!vaultToken || vaultToken.length === 0) {
    return notify.clear().info(
      `No Vault-Token information available.<br>
      Please use the <a href="/options.html" class="link">options page</a> to login.`,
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
  await querySecrets(currentUrl, searchInput.value.length !== 0)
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

  if (uniquePaths.length === 0) {
    uniquePaths.push(settings.defaultSubpath)
  }

  uniquePaths.forEach((path) => {
    const option = document.createElement('option')
    option.value = path
    option.textContent = path
    if (path === settings.defaultSubpath) {
      option.selected = true
    }
    select.appendChild(option)
  })
}

async function querySecrets(searchString, manualSearch) {
  if (!searchString || searchString.length === 0) {
    searchString = currentUrl || ''
  }
  if (!searchString) {
    // The URL of tabs outside the host permissions (chrome://, about:blank)
    // is hidden from the extension
    notify.clear().info('No matching key found for this page.', {
      removeOption: false,
    })
    return
  }

  resultList.textContent = ''
  const promises = []
  notify.clear()

  const storeComponents = storePathComponents(storePath)
  let matches = 0

  for (const secret of secretList) {
    promises.push(
      (async function () {
        const secretsInPath = await fetch(
          `${vaultServerAddress}/v1/${storeComponents.root}/metadata/${storeComponents.subPath}/${secret}`,
          {
            method: 'LIST',
            headers: {
              'X-Vault-Token': vaultToken,
              'Content-Type': 'application/json',
            },
          }
        )
        if (!secretsInPath.ok) {
          if (secretsInPath.status === 403) return
          if (secretsInPath.status !== 404) {
            notify.error(`Unable to read ${secret}... Try re-login`, {
              removeOption: true,
            })
          }
          return
        }
        for (const element of (await secretsInPath.json()).data.keys) {
          if (element.endsWith('/')) continue
          const pattern = new RegExp(element)
          const patternMatches =
            pattern.test(searchString) || element.includes(searchString)
          if (patternMatches) {
            const elementPath = element ? `/${element}` : ''
            const urlPath = `${vaultServerAddress}/v1/${storeComponents.root}/data/${storeComponents.subPath}/${secret.replace(/\/+$/, '')}${elementPath}`
            const credentials = await getCredentials(urlPath)
            const credentialsSets = extractCredentialsSets(
              credentials.data.data
            )

            for (const item of credentialsSets) {
              addCredentialsToList(item, element, resultList)
              matches++
            }

            notify.clear()
          }
        }
      })()
    )
  }

  try {
    await Promise.all(promises)

    if (matches > 0) {
      browser.browserAction.setBadgeText({
        text: `${matches}`,
        tabId: currentTabId,
      })
    } else {
      browser.browserAction.setBadgeText({ text: '', tabId: currentTabId })
      if (!manualSearch) {
        notify.info('No matching key found for this page.', {
          removeOption: false,
        })
      } else {
        notify.info('No matching key found for the search', {
          removeOption: false,
        })
      }
    }
  } catch (err) {
    browser.browserAction.setBadgeText({ text: '', tabId: currentTabId })
    notify.clear().error(err.message)
  }
}

const searchHandler = function (e) {
  if (e.key === 'Enter') {
    mainLoaded()
  }
}

searchInput.addEventListener('keyup', searchHandler)

function extractCredentialsSets(data) {
  const keys = Object.keys(data)
  const credentials = []

  for (const key of keys) {
    if (key.startsWith('username')) {
      const passwordField = 'password' + key.substring(8)
      if (data[passwordField]) {
        credentials.push({
          username: data[key],
          password: data['password' + key.substring(8)],
          title: data.hasOwnProperty('title' + key.substring(8))
            ? data['title' + key.substring(8)]
            : data.hasOwnProperty('title')
              ? data['title']
              : '',
          comment: data.hasOwnProperty('comment' + key.substring(8))
            ? data['comment' + key.substring(8)]
            : data.hasOwnProperty('comment')
              ? data['comment']
              : '',
        })
      }
    }
  }

  return credentials
}

function addCredentialsToList(credentials, credentialName, list) {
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
  primaryContent.addEventListener('click', function () {
    fillCredentialsInBrowser(credentials.username, credentials.password)
  })
  item.appendChild(primaryContent)

  const titleContent = document.createElement('span')
  titleContent.classList.add('list__item-text-title', 'link')
  titleContent.textContent = credentials.title || credentialName
  if (credentials.comment && credentials.comment.length > 0) {
    titleContent.title = credentials.comment
  }
  primaryContent.appendChild(titleContent)

  const detailContent = document.createElement('span')
  detailContent.classList.add('list__item-text-body')
  detailContent.textContent = `User: ${credentials.username}`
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
  const vaultToken = (await browser.storage.local.get('vaultToken')).vaultToken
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

async function fillCredentialsInBrowser(username, password) {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  const result = await browser.storage.sync.get('autoLogin')
  const autoLogin = result.autoLogin === true

  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      browser.tabs.sendMessage(tab.id, {
        message: 'fill_creds',
        username: username,
        password: password,
        isUserTriggered: true,
        autoLogin: autoLogin,
      })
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
  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      browser.tabs.sendMessage(tab.id, {
        message: 'copy_to_clipboard',
        string: string,
      })
      break
    }
  }
}

async function saveSecretToVault(title, username, password, subPath = 'main') {
  const vaultToken = (await browser.storage.local.get('vaultToken')).vaultToken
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
  try {
    const response = await fetch(secretPath, {
      headers: { 'X-Vault-Token': vaultToken },
    })
    if (response.ok) {
      const result = await response.json()
      existingData = result.data?.data || {}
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
    await browser.storage.sync.set({ secrets: secretList })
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

function generatePassword(length = 20) {
  const charset =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*-_+='
  let password = ''
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * charset.length)
    password += charset[randomIndex]
  }
  return password
}

function getPasswordStrength(password) {
  if (!password) return { score: 0, label: '', color: '' }

  let score = 0
  if (password.length >= 8) score++
  if (password.length >= 14) score++
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^a-zA-Z0-9]/.test(password)) score++

  const levels = [
    { label: 'Very weak', color: '#dc3545' },
    { label: 'Weak', color: '#dc3545' },
    { label: 'Fair', color: '#ffc107' },
    { label: 'Good', color: '#28a745' },
    { label: 'Strong', color: '#1c96fc' },
    { label: 'Very strong', color: '#166efd' },
  ]

  return { score, ...levels[score] }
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

  const { score, label: text, color } = getPasswordStrength(password)
  container.style.display = 'block'
  bar.style.width = `${(score / 5) * 100}%`
  bar.style.background = color
  label.style.color = color
  label.textContent = text
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('generate-pass')?.addEventListener('click', () => {
    const pass = generatePassword(20)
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
        await querySecrets(currentUrl, false)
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
