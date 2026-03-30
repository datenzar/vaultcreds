/* eslint-disable no-console */
/* global browser Notify */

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
  'darkTheme',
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
  darkTheme: false,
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
  darkTheme: document.getElementById('setting-dark-theme'),
}

async function loadSettings() {
  const result = await browser.storage.sync.get(SETTINGS_KEYS)

  for (const key of SETTINGS_KEYS) {
    const value = result[key] !== undefined ? result[key] : DEFAULTS[key]
    const field = fields[key]
    if (!field) continue

    if (field.type === 'checkbox') {
      field.checked = value
    } else {
      field.value = value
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

async function exportCSV() {
  const vaultToken = (await browser.storage.local.get('vaultToken')).vaultToken
  const vaultAddress = (await browser.storage.sync.get('vaultAddress'))
    .vaultAddress
  const storePath = (await browser.storage.sync.get('storePath')).storePath
  const secretList = (await browser.storage.sync.get('secrets')).secrets || []

  if (!vaultToken || !vaultAddress) {
    notify.error('Not logged in to Vault')
    return
  }

  const btn = document.getElementById('export-csv-btn')
  btn.textContent = 'Exporting...'
  btn.disabled = true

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
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `vaultcreds-export-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)

  btn.textContent = 'Export CSV'
  btn.disabled = false
  notify
    .clear()
    .success(
      'Exported successfully! Keep this file safe — it contains plain text passwords.',
      { removeOption: true }
    )
}

document.getElementById('export-csv-btn').addEventListener('click', () => {
  const confirmed = window.confirm(
    'This will export all credentials as a CSV file.\n\nPasswords will be stored in plain text.\n\nContinue?'
  )
  if (confirmed) exportCSV().catch(console.error)
})

document.addEventListener('DOMContentLoaded', () => {
  loadSettings()
  bindFields()
})
