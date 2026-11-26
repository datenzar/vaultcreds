/* global browser Notify applyTheme storePathComponents getVaultToken ensureUnlocked pinStatus encryptExport decryptExport looksLikeEncryptedExport parseEncryptedExport passphraseProblem parseCSV withoutByteOrderMark detectImportFormat importEntries hasCredential IMPORT_FORMATS IMPORT_PREVIEW_ROWS */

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

// The Vault address, the token and the store path for an import; null (with a
// message) when the user is not logged in
async function importAccess() {
  const vaultToken = await getVaultToken()
  const vaultAddress = (await browser.storage.sync.get('vaultAddress'))
    .vaultAddress
  const storePath = (await browser.storage.sync.get('storePath')).storePath
  if (!vaultToken || !vaultAddress) {
    notify.error('Not logged in to Vault')
    return null
  }
  return { vaultToken, vaultAddress, storePath }
}

// Writes logins into Vault. credentialsByPath maps the path of a secret
// ("main/github.com") to its logins ({ username, password }). A login is added
// to the ones the secret has: a second one becomes "username.1" and so on.
// With skipExisting a login that the secret already has (the same username and
// password) is not added again.
// Returns { imported, existing, failed }: written, already there, not written.
async function writeCredentials(
  credentialsByPath,
  { vaultToken, vaultAddress, storePath },
  { skipExisting = false } = {}
) {
  const storeComponents = storePathComponents(storePath)
  let imported = 0
  let existing = 0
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
        /* a new secret */
      }

      const newData = { ...existingData }
      let added = 0

      for (const cred of credentials) {
        if (
          skipExisting &&
          hasCredential(newData, cred.username, cred.password)
        ) {
          existing++
          continue
        }
        const hasBase = Object.prototype.hasOwnProperty.call(
          newData,
          'username'
        )
        let newIndex = ''
        if (hasBase) {
          let counter = 1
          while (
            Object.prototype.hasOwnProperty.call(newData, `username.${counter}`)
          ) {
            counter++
          }
          newIndex = `.${counter}`
        }

        newData[`username${newIndex}`] = cred.username
        newData[`password${newIndex}`] = cred.password
        added++
      }
      if (added === 0) continue

      const saveRes = await fetch(secretPath, {
        method: 'POST',
        headers: {
          'X-Vault-Token': vaultToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: newData }),
      })

      if (saveRes.ok) {
        imported += added
      } else {
        failed += added
      }
    } catch (e) {
      console.error(`Failed to import ${path}:`, e)
      failed += credentials.length
    }
  }
  return { imported, existing, failed }
}

// "Imported: 3, Already in Vault: 1, Failed: 0" (the middle part only when
// there is something to say)
function importSummary({ imported, existing, failed }) {
  const already = existing > 0 ? `, Already in Vault: ${existing}` : ''
  return `Imported: ${imported}${already}, Failed: ${failed}`
}

function showImportResult(result) {
  const statusEl = document.getElementById('import-status')
  statusEl.textContent = importSummary(result)
  statusEl.style.color = result.failed > 0 ? '#ff6b6b' : '#51cf66'
  const { imported, existing, failed } = result
  const notes = [
    existing > 0 ? `${existing} already in Vault` : '',
    failed > 0 ? `${failed} failed` : '',
  ].filter(Boolean)
  notify
    .clear()
    .success(
      `Import completed! ${imported} credentials imported${notes.length > 0 ? `, ${notes.join(', ')}` : ''}.`,
      { removeOption: true }
    )
}

// The logins of a VaultCreds CSV, by path: { "main/github.com": [{ username,
// password }] }. A row without one of the four values is left out.
function vaultCredsCredentials(rows, columns) {
  const credentialsByPath = {}
  for (const row of rows.slice(1)) {
    if (row.length < 4) continue

    const path = row[columns.path]?.trim()
    const username = row[columns.username]?.trim()
    const password = row[columns.password]?.trim()
    const url = row[columns.url]?.trim()
    if (!path || !username || !password || !url) continue

    credentialsByPath[path] ??= []
    credentialsByPath[path].push({ username, password })
  }
  return credentialsByPath
}

// ---------------------------------------------------------------------------
// The preview of an import from Bitwarden or KeePass (#49): what will be
// written and into which folder, and what is left out. Nothing is written
// until the user presses Import. The texts of the file are put into the page
// with textContent only.
// ---------------------------------------------------------------------------

let pendingImport = null

function closeImportPreview() {
  pendingImport = null
  document.getElementById('import-preview').hidden = true
  document.getElementById('import-preview-list').textContent = ''
  document.getElementById('import-preview-skipped-list').textContent = ''
  document.getElementById('import-preview-error').textContent = ''
}

// The first rows as list items, and a line that says how many are not shown
function fillPreviewList(list, texts) {
  for (const text of texts.slice(0, IMPORT_PREVIEW_ROWS)) {
    const item = document.createElement('li')
    item.textContent = text
    list.append(item)
  }
  if (texts.length > IMPORT_PREVIEW_ROWS) {
    const more = document.createElement('li')
    more.textContent = `and ${texts.length - IMPORT_PREVIEW_ROWS} more`
    list.append(more)
  }
}

async function showImportPreview(format, { entries, skipped }) {
  const label = IMPORT_FORMATS[format].label
  const sync = await browser.storage.sync.get(['secrets', 'defaultSubpath'])
  const folders = (sync.secrets || []).map(
    (folder) => `${folder.replace(/\/+$/, '')}/`
  )
  if (folders.length === 0) {
    throw new Error(
      'Choose the folders to read on the Options page first: the logins are imported into one of them'
    )
  }
  if (entries.length === 0) {
    const first = skipped[0]
    throw new Error(
      `No login can be imported from this ${label} file${first ? ` (for example record ${first.record}: ${first.reason})` : ''}`
    )
  }

  pendingImport = { entries }
  document.getElementById('import-preview-summary').textContent =
    `${label} file: ${entries.length} login${entries.length === 1 ? '' : 's'} to import` +
    (skipped.length > 0 ? `, ${skipped.length} left out.` : '.')

  const select = document.getElementById('import-folder')
  select.textContent = ''
  const preferred = `${(sync.defaultSubpath || 'main').replace(/\/+$/, '')}/`
  for (const folder of folders) {
    select.add(
      new Option(folder.slice(0, -1), folder, false, folder === preferred)
    )
  }

  const list = document.getElementById('import-preview-list')
  list.textContent = ''
  fillPreviewList(
    list,
    entries.map((entry) => `${entry.host} — ${entry.username}`)
  )
  const skippedBox = document.getElementById('import-preview-skipped')
  const skippedList = document.getElementById('import-preview-skipped-list')
  skippedList.textContent = ''
  skippedBox.hidden = skipped.length === 0
  skippedBox.querySelector('summary').textContent =
    `Left out (${skipped.length})`
  fillPreviewList(
    skippedList,
    skipped.map((row) => `record ${row.record}: ${row.reason}`)
  )
  document.getElementById('import-preview').hidden = false
  select.focus()
}

async function runPreviewedImport() {
  const error = document.getElementById('import-preview-error')
  error.textContent = ''
  if (!pendingImport) return
  // The time to unlock may have passed while the preview was open
  if (!(await ensureUnlocked({ cancellable: true }))) return
  const access = await importAccess()
  if (!access) return

  const folder = document.getElementById('import-folder').value
  const credentialsByPath = {}
  for (const { host, username, password } of pendingImport.entries) {
    credentialsByPath[`${folder}${host}`] ??= []
    credentialsByPath[`${folder}${host}`].push({ username, password })
  }

  const btn = document.getElementById('import-preview-submit')
  btn.textContent = 'Importing...'
  btn.disabled = true
  try {
    const result = await writeCredentials(credentialsByPath, access, {
      skipExisting: true,
    })
    closeImportPreview()
    showImportResult(result)
  } catch (e) {
    console.error(e)
    error.textContent = `Import failed: ${e.message}`
  } finally {
    btn.textContent = 'Import'
    btn.disabled = false
  }
}

async function importCSV(file) {
  if (!(await ensureUnlocked({ cancellable: true }))) return
  const access = await importAccess()
  if (!access) return

  const btn = document.getElementById('import-csv-btn')
  const statusEl = document.getElementById('import-status')
  statusEl.textContent = ''
  closeImportPreview()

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

  try {
    const rows = parseCSV(withoutByteOrderMark(text))

    if (rows.length < 2) {
      throw new Error('CSV file is empty or invalid')
    }

    const detected = detectImportFormat(rows[0])
    if (!detected) {
      throw new Error(
        'CSV must have columns: path, username, password, url (or be an export of Bitwarden or KeePass)'
      )
    }

    // Bitwarden and KeePass: the preview comes first, the user writes
    if (detected.format !== 'vaultcreds') {
      await showImportPreview(detected.format, importEntries(rows, detected))
      return
    }

    btn.textContent = 'Importing...'
    btn.disabled = true
    showImportResult(
      await writeCredentials(
        vaultCredsCredentials(rows, detected.columns),
        access
      )
    )
  } catch (e) {
    console.error(e)
    statusEl.textContent = 'Import failed'
    statusEl.style.color = '#ff6b6b'
    notify.error(`Import failed: ${e.message}`)
  } finally {
    btn.textContent = IMPORT_BUTTON_TEXT
    btn.disabled = false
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

document
  .getElementById('import-preview-submit')
  .addEventListener('click', () => {
    runPreviewedImport().catch(console.error)
  })
document
  .getElementById('import-preview-cancel')
  .addEventListener('click', closeImportPreview)

document.getElementById('import-csv-btn').addEventListener('click', () => {
  document.getElementById('import-csv-input').click()
})

document.getElementById('import-csv-input').addEventListener('change', (e) => {
  const file = e.target.files[0]
  if (!file) return

  const confirmed = window.confirm(
    `Import credentials from ${file.name}?\n\nThey will be added to your Vault. A Bitwarden or KeePass file is shown first, and nothing is written until you confirm there.\n\nContinue?`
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
