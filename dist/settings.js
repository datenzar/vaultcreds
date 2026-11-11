/* global browser Notify applyTheme storePathComponents getVaultToken ensureUnlocked pinStatus encryptExport decryptExport looksLikeEncryptedExport parseEncryptedExport passphraseProblem */

const notify = new Notify(document.querySelector('#notify'))

const SETTINGS_KEYS = [
  'popupTimeout',
  'bannerTimeout',
  'autofillDelay',
  'defaultSubpath',
  'clipboardClear',
  'clipboardTimeout',
  'saveBanner',
  'quickfillEnabled',
  'listOnFocus',
  'fillToast',
  'darkTheme',
  'pinUnlockSeconds',
]

const DEFAULTS = {
  popupTimeout: 10,
  bannerTimeout: 10,
  autofillDelay: 800,
  defaultSubpath: 'main',
  clipboardClear: true,
  clipboardTimeout: 30,
  saveBanner: true,
  quickfillEnabled: true,
  listOnFocus: false,
  fillToast: true,
  darkTheme: false,
  pinUnlockSeconds: 120,
}

const fields = {
  popupTimeout: document.getElementById('setting-popup-timeout'),
  bannerTimeout: document.getElementById('setting-banner-timeout'),
  autofillDelay: document.getElementById('setting-autofill-delay'),
  defaultSubpath: document.getElementById('setting-default-subpath'),
  clipboardClear: document.getElementById('setting-clipboard-clear'),
  clipboardTimeout: document.getElementById('setting-clipboard-timeout'),
  saveBanner: document.getElementById('setting-save-banner'),
  quickfillEnabled: document.getElementById('setting-quickfill-enabled'),
  listOnFocus: document.getElementById('setting-list-on-focus'),
  fillToast: document.getElementById('setting-fill-toast'),
  darkTheme: document.getElementById('setting-dark-theme'),
  pinUnlockSeconds: document.getElementById('setting-pin-unlock-seconds'),
}

// The default save path is chosen from the paths checked on the Options page
async function populateDefaultSubpath(current) {
  const select = fields.defaultSubpath
  const { secrets = [] } = await browser.storage.sync.get('secrets')
  const paths = [...new Set(secrets.map((p) => p.replace(/\/+$/, '')))]

  select.innerHTML = ''
  for (const path of paths) {
    select.add(new Option(path, path))
  }
  // Keep a value that is no longer checked visible instead of silently changing it
  if (!paths.includes(current)) {
    select.add(new Option(`${current} (not checked in Options)`, current))
  }
  select.value = current
}

async function loadSettings() {
  const result = await browser.storage.sync.get(SETTINGS_KEYS)
  await populateDefaultSubpath(result.defaultSubpath ?? DEFAULTS.defaultSubpath)

  for (const key of SETTINGS_KEYS) {
    const value = result[key] !== undefined ? result[key] : DEFAULTS[key]
    const field = fields[key]

    if (!field) continue

    if (field.type === 'checkbox') {
      field.checked = value
    } else {
      field.value = value
    }

    if (result[key] === undefined) {
      await browser.storage.sync.set({ [key]: DEFAULTS[key] })
      //console.log(`⚙️ Initialized setting: ${key} = ${DEFAULTS[key]}`)
    }
  }
}

async function saveSetting(key, value) {
  await browser.storage.sync.set({ [key]: value })
  showSaveIndicator()
}

function showSaveIndicator() {
  const indicator = document.getElementById('save-indicator')
  indicator.classList.add('visible')
  setTimeout(() => indicator.classList.remove('visible'), 1500)
}

function bindFields() {
  for (const [key, field] of Object.entries(fields)) {
    if (!field) continue
    if (key === 'darkTheme') {
      field.addEventListener('change', () => {
        applyTheme(field.checked)
        saveSetting(key, field.checked)
      })
      continue
    }

    if (field.type === 'checkbox') {
      field.addEventListener('change', () => {
        saveSetting(key, field.checked)
      })
    } else {
      field.addEventListener('change', () => {
        const value =
          field.type === 'number' ? Number(field.value) : field.value
        saveSetting(key, value)
      })
    }
  }
}

const IMPORT_BUTTON_TEXT = 'Import'

// The credentials of the selected folders as the text of a CSV file, and how
// many there are. null when there is no login to Vault (a message is shown).
async function collectExportCsv() {
  const vaultToken = await getVaultToken()
  const vaultAddress = (await browser.storage.sync.get('vaultAddress'))
    .vaultAddress
  const storePath = (await browser.storage.sync.get('storePath')).storePath
  const secretList = (await browser.storage.sync.get('secrets')).secrets || []

  if (!vaultToken || !vaultAddress) {
    notify.error('Not logged in to Vault')
    return null
  }

  const storeComponents = storePathComponents(storePath)
  const rows = [['path', 'username', 'password', 'url']]

  for (const secret of secretList) {
    try {
      const listRes = await fetch(
        `${vaultAddress}/v1/${storeComponents.root}/metadata/${storeComponents.subPath}/${secret}`,
        { method: 'LIST', headers: { 'X-Vault-Token': vaultToken } }
      )
      if (!listRes.ok) continue

      const keys = (await listRes.json()).data.keys

      for (const key of keys) {
        const dataRes = await fetch(
          `${vaultAddress}/v1/${storeComponents.root}/data/${storeComponents.subPath}/${secret}${key}`,
          { headers: { 'X-Vault-Token': vaultToken } }
        )
        if (!dataRes.ok) continue

        const data = (await dataRes.json()).data.data
        const usernameKeys = Object.keys(data).filter(
          (k) => k === 'username' || k.startsWith('username.')
        )

        for (const uKey of usernameKeys) {
          const suffix = uKey === 'username' ? '' : uKey.substring(8)
          const pKey = suffix ? `password${suffix}` : 'password'
          rows.push([
            `${secret}${key}`,
            data[uKey] || '',
            data[pKey] || '',
            key,
          ])
        }
      }
    } catch (e) {
      console.error(e)
    }
  }

  const csv = rows
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n')
  return { csv, count: rows.length - 1 }
}

function downloadText(text, type, extension) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = `vaultcreds-export-${new Date().toISOString().slice(0, 10)}.${extension}`
  a.click()
  URL.revokeObjectURL(url)
}

async function exportCSV() {
  if (!(await ensureUnlocked({ cancellable: true }))) return

  const btn = document.getElementById('export-csv-btn')
  btn.textContent = 'Exporting...'
  btn.disabled = true
  try {
    const collected = await collectExportCsv()
    if (!collected) return
    downloadText(collected.csv, 'text/csv', 'csv')
    notify
      .clear()
      .success(
        'Exported successfully! Keep this file safe — it contains plain text passwords.',
        { removeOption: true }
      )
  } finally {
    btn.textContent = 'Export CSV'
    btn.disabled = false
  }
}

// ---------------------------------------------------------------------------
// The encrypted export: the same CSV, encrypted with a passphrase (#67). The
// passphrase lives only in the form and is cleared when the form closes.
// ---------------------------------------------------------------------------

function closePassphraseForm(form) {
  form.hidden = true
  for (const input of form.querySelectorAll('input')) input.value = ''
  form.querySelector('output').textContent = ''
}

async function openExportPassphraseForm() {
  // The PIN comes first: nothing about the export is asked while locked
  if (!(await ensureUnlocked({ cancellable: true }))) return
  const form = document.getElementById('export-passphrase-form')
  form.hidden = false
  document.getElementById('export-passphrase').focus()
}

async function exportEncrypted() {
  const form = document.getElementById('export-passphrase-form')
  const error = document.getElementById('export-passphrase-error')
  const passphrase = document.getElementById('export-passphrase').value
  const repeated = document.getElementById('export-passphrase-repeat').value
  error.textContent = passphraseProblem(passphrase, repeated)
  if (error.textContent) return
  // The time to unlock may have passed while the form was open
  if (!(await ensureUnlocked({ cancellable: true }))) return

  const btn = document.getElementById('export-passphrase-submit')
  btn.textContent = 'Encrypting...'
  btn.disabled = true
  try {
    const collected = await collectExportCsv()
    if (!collected) return
    if (collected.count === 0) {
      error.textContent =
        'Nothing to export: the selected folders hold no credentials'
      return
    }
    const text = await encryptExport(collected.csv, passphrase)
    downloadText(text, 'application/json', 'vaultcreds')
    closePassphraseForm(form)
    notify
      .clear()
      .success(
        `Exported ${collected.count} credentials to an encrypted file. Keep the passphrase: a lost passphrase cannot be recovered.`,
        { removeOption: true }
      )
  } catch (e) {
    console.error('Encrypted export failed:', e.message)
    error.textContent = `Export failed: ${e.message}`
  } finally {
    btn.textContent = 'Encrypt and download'
    btn.disabled = false
  }
}

// Asks for the passphrase of an encrypted export until it opens the file.
// Resolves with the text inside, or null when the user gives up.
function decryptWithPassphraseForm(fileText) {
  const form = document.getElementById('import-passphrase-form')
  const input = document.getElementById('import-passphrase')
  const error = document.getElementById('import-passphrase-error')
  const btn = document.getElementById('import-passphrase-submit')
  form.hidden = false
  input.focus()

  return new Promise((resolve) => {
    const finish = (result) => {
      form.onsubmit = null
      document.getElementById('import-passphrase-cancel').onclick = null
      closePassphraseForm(form)
      resolve(result)
    }
    document.getElementById('import-passphrase-cancel').onclick = () =>
      finish(null)
    form.onsubmit = async (event) => {
      event.preventDefault()
      if (!input.value) {
        error.textContent = 'Enter the passphrase'
        return
      }
      btn.textContent = 'Decrypting...'
      btn.disabled = true
      try {
        finish(await decryptExport(fileText, input.value))
      } catch (e) {
        // Nothing was imported: the user can try again or cancel
        error.textContent = e.message
        input.value = ''
        input.focus()
      } finally {
        btn.textContent = 'Decrypt and import'
        btn.disabled = false
      }
    }
  })
}

function parseCSV(text) {
  const lines = []
  let currentLine = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    const nextChar = text[i + 1]

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === ',' && !inQuotes) {
      currentLine.push(currentField)
      currentField = ''
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++
      }
      if (currentField || currentLine.length > 0) {
        currentLine.push(currentField)
        lines.push(currentLine)
        currentLine = []
        currentField = ''
      }
    } else {
      currentField += char
    }
  }

  if (currentField || currentLine.length > 0) {
    currentLine.push(currentField)
    lines.push(currentLine)
  }

  return lines
}

async function importCSV(file) {
  if (!(await ensureUnlocked({ cancellable: true }))) return
  const vaultToken = await getVaultToken()
  const vaultAddress = (await browser.storage.sync.get('vaultAddress'))
    .vaultAddress
  const storePath = (await browser.storage.sync.get('storePath')).storePath

  if (!vaultToken || !vaultAddress) {
    notify.error('Not logged in to Vault')
    return
  }

  const btn = document.getElementById('import-csv-btn')
  const statusEl = document.getElementById('import-status')
  statusEl.textContent = ''

  // An encrypted export is opened first; a wrong passphrase or a damaged file
  // stops here, before anything is written to Vault
  let text = await file.text()
  if (looksLikeEncryptedExport(text)) {
    try {
      parseEncryptedExport(text)
    } catch (e) {
      statusEl.textContent = 'Import failed'
      statusEl.style.color = '#ff6b6b'
      notify.error(`Import failed: ${e.message}`)
      return
    }
    text = await decryptWithPassphraseForm(text)
    if (text === null) return
  }

  btn.textContent = 'Importing...'
  btn.disabled = true

  try {
    const rows = parseCSV(text)

    if (rows.length < 2) {
      throw new Error('CSV file is empty or invalid')
    }

    const header = rows[0].map((h) => h.toLowerCase().trim())
    const pathIdx = header.indexOf('path')
    const usernameIdx = header.indexOf('username')
    const passwordIdx = header.indexOf('password')
    const urlIdx = header.indexOf('url')

    if (
      pathIdx === -1 ||
      usernameIdx === -1 ||
      passwordIdx === -1 ||
      urlIdx === -1
    ) {
      throw new Error('CSV must have columns: path, username, password, url')
    }

    const storeComponents = storePathComponents(storePath)
    const credentialsByPath = {}

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i]
      if (row.length < 4) continue

      const path = row[pathIdx]?.trim()
      const username = row[usernameIdx]?.trim()
      const password = row[passwordIdx]?.trim()
      const url = row[urlIdx]?.trim()

      if (!path || !username || !password || !url) continue

      if (!credentialsByPath[path]) {
        credentialsByPath[path] = []
      }
      credentialsByPath[path].push({ username, password, url })
    }

    let imported = 0
    let failed = 0

    for (const [path, credentials] of Object.entries(credentialsByPath)) {
      try {
        const secretPath = `${vaultAddress}/v1/${storeComponents.root}/data/${storeComponents.subPath}/${path}`

        let existingData = {}
        try {
          const res = await fetch(secretPath, {
            headers: { 'X-Vault-Token': vaultToken },
          })
          if (res.ok) {
            const result = await res.json()
            existingData = result.data?.data || {}
          }
        } catch {
          /* новий секрет */
        }

        const newData = { ...existingData }

        for (const cred of credentials) {
          const hasBase = Object.prototype.hasOwnProperty.call(
            newData,
            'username'
          )
          let newIndex = ''
          if (hasBase) {
            let counter = 1
            while (
              Object.prototype.hasOwnProperty.call(
                newData,
                `username.${counter}`
              )
            ) {
              counter++
            }
            newIndex = `.${counter}`
          }

          newData[`username${newIndex}`] = cred.username
          newData[`password${newIndex}`] = cred.password
        }

        const saveRes = await fetch(secretPath, {
          method: 'POST',
          headers: {
            'X-Vault-Token': vaultToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ data: newData }),
        })

        if (saveRes.ok) {
          imported += credentials.length
        } else {
          failed += credentials.length
        }
      } catch (e) {
        console.error(`Failed to import ${path}:`, e)
        failed += credentials.length
      }
    }

    btn.textContent = IMPORT_BUTTON_TEXT
    btn.disabled = false
    statusEl.textContent = `Imported: ${imported}, Failed: ${failed}`
    statusEl.style.color = failed > 0 ? '#ff6b6b' : '#51cf66'

    notify
      .clear()
      .success(
        `Import completed! ${imported} credentials imported${failed > 0 ? `, ${failed} failed` : ''}.`,
        { removeOption: true }
      )
  } catch (e) {
    console.error(e)
    btn.textContent = IMPORT_BUTTON_TEXT
    btn.disabled = false
    statusEl.textContent = 'Import failed'
    statusEl.style.color = '#ff6b6b'
    notify.error(`Import failed: ${e.message}`)
  }
}

document.getElementById('export-csv-btn').addEventListener('click', () => {
  const confirmed = window.confirm(
    'This will export all credentials as a CSV file.\n\nPasswords will be stored in plain text.\n\nContinue?'
  )
  if (confirmed) exportCSV().catch(console.error)
})

document
  .getElementById('export-encrypted-btn')
  .addEventListener('click', () => {
    openExportPassphraseForm().catch(console.error)
  })
document
  .getElementById('export-passphrase-form')
  .addEventListener('submit', (event) => {
    event.preventDefault()
    exportEncrypted().catch(console.error)
  })
document
  .getElementById('export-passphrase-cancel')
  .addEventListener('click', () => {
    closePassphraseForm(document.getElementById('export-passphrase-form'))
  })

document.getElementById('import-csv-btn').addEventListener('click', () => {
  document.getElementById('import-csv-input').click()
})

document.getElementById('import-csv-input').addEventListener('change', (e) => {
  const file = e.target.files[0]
  if (!file) return

  const confirmed = window.confirm(
    `Import credentials from ${file.name}?\n\nThis will add credentials to your Vault.\n\nContinue?`
  )
  if (confirmed) {
    importCSV(file).catch(console.error)
  }
  e.target.value = ''
})

// ---------------------------------------------------------------------------
// Accordion: one group is open at a time and the last choice is remembered.
// It is a view state, so it lives in storage.local and is not synced.
// ---------------------------------------------------------------------------
const OPEN_GROUP_KEY = 'settingsOpenGroup'
const DEFAULT_GROUP = 'general'

function settingsGroups() {
  return [...document.querySelectorAll('.settings-group')]
}

function setOpenGroup(groupId) {
  for (const group of settingsGroups()) {
    const open = group.dataset.group === groupId
    group
      .querySelector('.settings-group__header')
      .setAttribute('aria-expanded', String(open))
    group.querySelector('.settings-group__body').hidden = !open
    group.classList.toggle('settings-group--open', open)
  }
}

async function initAccordion() {
  const saved = (await browser.storage.local.get(OPEN_GROUP_KEY))[
    OPEN_GROUP_KEY
  ]
  const known = settingsGroups().map((group) => group.dataset.group)
  // '' means the user closed every group
  setOpenGroup(saved === '' || known.includes(saved) ? saved : DEFAULT_GROUP)

  for (const group of settingsGroups()) {
    group
      .querySelector('.settings-group__header')
      .addEventListener('click', () => {
        const isOpen = group.classList.contains('settings-group--open')
        const next = isOpen ? '' : group.dataset.group
        setOpenGroup(next)
        browser.storage.local.set({ [OPEN_GROUP_KEY]: next })
      })
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initAccordion()
  loadSettings()
  bindFields()
  // Paths may be checked or unchecked on the Options page while this one is open
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.secrets) {
      populateDefaultSubpath(fields.defaultSubpath.value)
    }
  })
})

// ---------------------------------------------------------------------------
// PIN protection
// ---------------------------------------------------------------------------
const PIN_PATTERN = /^\d{4,8}$/
const pinFeedback = document.getElementById('pin-feedback')

function showPinFeedback(text, ok = false) {
  pinFeedback.textContent = text
  pinFeedback.className = `pin-feedback ${ok ? 'pin-feedback--ok' : 'pin-feedback--error'}`
}

function describePinFailure(result) {
  if (result.error) return result.error
  if (result.lockedUntil) {
    const minutes = Math.max(
      1,
      Math.ceil((result.lockedUntil - Date.now()) / 60000)
    )
    return `Too many wrong PINs. Try again in ${minutes} min.`
  }
  return `Wrong PIN. ${result.attemptsLeft} attempts left.`
}

async function refreshPinSection() {
  const { enabled } = await pinStatus()
  document.getElementById('pin-form-enable').style.display = enabled
    ? 'none'
    : 'flex'
  document.getElementById('pin-form-manage').style.display = enabled
    ? 'flex'
    : 'none'
  document.getElementById('pin-status-text').textContent = enabled
    ? 'On. The PIN is asked before credentials are shown, copied or filled.'
    : 'Off. Anyone who opens the popup sees your credentials.'
  for (const id of [
    'pin-new',
    'pin-repeat',
    'pin-current',
    'pin-change-new',
    'pin-change-repeat',
  ]) {
    document.getElementById(id).value = ''
  }
}

// Checks the two new PIN fields; returns the PIN or null after showing why not
function readNewPin(newId, repeatId) {
  const pin = document.getElementById(newId).value
  if (!PIN_PATTERN.test(pin)) {
    showPinFeedback('The PIN must be 4 to 8 digits.')
    return null
  }
  if (pin !== document.getElementById(repeatId).value) {
    showPinFeedback('The two PINs do not match.')
    return null
  }
  return pin
}

async function sendPinChange(message, doneText) {
  const result = await browser.runtime.sendMessage(message)
  if (!result.ok) {
    showPinFeedback(describePinFailure(result))
    return
  }
  await refreshPinSection()
  showPinFeedback(doneText, true)
}

document
  .getElementById('pin-enable-btn')
  .addEventListener('click', async () => {
    const pin = readNewPin('pin-new', 'pin-repeat')
    if (pin) await sendPinChange({ type: 'pin_set', pin }, 'PIN enabled.')
  })

document
  .getElementById('pin-change-btn')
  .addEventListener('click', async () => {
    const pin = readNewPin('pin-change-new', 'pin-change-repeat')
    if (!pin) return
    await sendPinChange(
      {
        type: 'pin_set',
        pin,
        currentPin: document.getElementById('pin-current').value,
      },
      'PIN changed.'
    )
  })

document
  .getElementById('pin-disable-btn')
  .addEventListener('click', async () => {
    await sendPinChange(
      {
        type: 'pin_disable',
        currentPin: document.getElementById('pin-current').value,
      },
      'PIN disabled.'
    )
  })

refreshPinSection().catch(console.error)
