// Encrypted export and import with a passphrase (#67), and the plain CSV
// export and import next to them.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createEnv } from '../lib/env.mjs'

const data = structuredClone({
  'main/site.example': {
    username: 'alice',
    password: 's3cret-A1!',
    'username.1': 'bob',
    'password.1': 'b0b,pw "2"',
  },
  'main/other.example': { username: 'zed', password: 'zz-pw-3#' },
})
const listing = { '': ['main/'], main: ['site.example', 'other.example'] }
const CLEAR = ['alice', 'bob', 'zed', 's3cret-A1!', 'b0b,pw', 'zz-pw-3#']

// While "restoring", Vault is empty: a read finds nothing and a write is kept,
// so the test sees exactly what an import puts into an empty Vault
let restoring = false
const restored = {}
const env = await createEnv({
  data,
  listing,
  routes: ({ method, path: pathname, body, json }) => {
    const prefix = '/v1/secret/data/vaultCreds/'
    if (!restoring || !pathname.startsWith(prefix)) return false
    const key = decodeURIComponent(pathname.slice(prefix.length))
    if (method === 'POST') {
      restored[key] = JSON.parse(body).data
      json(200, { data: { version: 1 } })
    } else {
      json(404, { errors: [] })
    }
    return true
  },
})
const { step, sleep, sw, extId, open, finish, pageErrors } = env
const writes = () =>
  env.vault.requests.filter(
    (r) => r.method === 'POST' && r.path.includes('/data/')
  ).length
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-export-'))
const PASS = 'correct horse battery'

const page = await open(`chrome-extension://${extId}/settings.html`, 'settings')
const downloads = []
page.on('download', (download) => downloads.push(download))
await sleep(800)
await page.click('#header-data')
await sleep(200)

const exportForm = page.locator('#export-passphrase-form')
const importForm = page.locator('#import-passphrase-form')
const exportError = () => page.locator('#export-passphrase-error').innerText()
const importError = () => page.locator('#import-passphrase-error').innerText()
const notifyText = () => page.locator('#notify').innerText()
// The text of the newest download, saved under its own name
const saveLast = async () => {
  const download = downloads.at(-1)
  const file = path.join(dir, download.suggestedFilename())
  await download.saveAs(file)
  return {
    file,
    name: download.suggestedFilename(),
    text: fs.readFileSync(file, 'utf8'),
  }
}
const submitExport = async (first, second) => {
  await page.fill('#export-passphrase', first)
  await page.fill('#export-passphrase-repeat', second)
  await page.click('#export-passphrase-submit')
}
const chooseFile = async (file) => {
  await page.setInputFiles('#import-csv-input', file)
  await sleep(600)
}

// ===== export
await step('the passphrase form is closed until it is asked for', async () =>
  exportForm.isHidden()
)
await page.click('#export-encrypted-btn')
await step('Export encrypted opens the passphrase form', async () =>
  exportForm.isVisible()
)
await submitExport('short', 'short')
await sleep(400)
await step('a short passphrase is refused, nothing is downloaded', async () => {
  const text = await exportError()
  return (/at least 8/.test(text) && downloads.length === 0) || text
})
await submitExport(PASS, PASS + 'x')
await sleep(400)
await step('two different passphrases are refused', async () => {
  const text = await exportError()
  return (/not the same/.test(text) && downloads.length === 0) || text
})

await submitExport(PASS, PASS)
await page.waitForEvent('download', { timeout: 20000 }).catch(() => {})
await sleep(500)
const encrypted = downloads.length === 1 ? await saveLast() : null
await step(
  'the encrypted file is downloaded with its own extension',
  async () =>
    /^vaultcreds-export-\d{4}-\d{2}-\d{2}\.vaultcreds$/.test(encrypted?.name) ||
    String(encrypted?.name)
)
await step('the file names the format and holds no clear text', async () => {
  const file = JSON.parse(encrypted.text)
  const raw = Buffer.from(file.data, 'base64').toString('latin1')
  const leaked = [...CLEAR, PASS, 'site.example'].filter(
    (secret) => encrypted.text.includes(secret) || raw.includes(secret)
  )
  return (
    (file.format === 'vaultcreds-export' &&
      file.version === 1 &&
      file.kdf.iterations === 600000 &&
      leaked.length === 0) ||
    'leaked: ' + leaked.join(', ')
  )
})
await step(
  'the form is closed and the passphrase is gone from it',
  async () => {
    const values = await page.evaluate(() =>
      ['export-passphrase', 'export-passphrase-repeat'].map(
        (id) => document.getElementById(id).value
      )
    )
    return (
      ((await exportForm.isHidden()) && values.every((v) => v === '')) ||
      JSON.stringify(values)
    )
  }
)
await step(
  'the message warns that a lost passphrase cannot be recovered',
  async () => {
    const text = await notifyText()
    return (
      (/3 credentials/.test(text) && /cannot be recovered/.test(text)) || text
    )
  }
)
await step('the passphrase is not stored by the extension', async () => {
  const dump = await sw.evaluate(async () =>
    JSON.stringify([
      await chrome.storage.local.get(null),
      await chrome.storage.sync.get(null),
      await chrome.storage.session.get(null),
    ])
  )
  return !dump.includes(PASS) || 'the passphrase is in the storage'
})

// ===== import: a wrong passphrase imports nothing
restoring = true
let before = writes()
await chooseFile(encrypted.file)
await step('an encrypted file asks for the passphrase', async () =>
  importForm.isVisible()
)
await page.fill('#import-passphrase', 'correct horse batterx')
await page.click('#import-passphrase-submit')
await page.waitForFunction(
  () => document.getElementById('import-passphrase-error').textContent !== ''
)
await step(
  'a wrong passphrase: a clear error and nothing is imported',
  async () => {
    const text = await importError()
    return (
      (/Wrong passphrase or damaged file/.test(text) &&
        writes() === before &&
        (await importForm.isVisible())) ||
      `${text} writes=${writes() - before}`
    )
  }
)

// ===== import: the right passphrase restores the same credentials
await page.fill('#import-passphrase', PASS)
await page.click('#import-passphrase-submit')
await page.waitForFunction(
  () => /Import completed/.test(document.getElementById('notify').innerText),
  null,
  { timeout: 20000 }
)
await step('the same passphrase restores the same credentials', async () => {
  const same = Object.entries(data).every(
    ([key, secret]) => JSON.stringify(restored[key]) === JSON.stringify(secret)
  )
  return (
    (same && Object.keys(restored).length === Object.keys(data).length) ||
    JSON.stringify(restored)
  )
})
await step('the import says how many credentials it wrote', async () => {
  const status = await page.locator('#import-status').innerText()
  return (
    (/Imported: 3, Failed: 0/.test(status) &&
      (await importForm.isHidden()) &&
      (await page.inputValue('#import-passphrase')) === '') ||
    status
  )
})

// ===== import: a changed file
const file = JSON.parse(encrypted.text)
const tampered = structuredClone(file)
const bytes = Buffer.from(tampered.data, 'base64')
bytes[7] ^= 1
tampered.data = bytes.toString('base64')
const tamperedFile = path.join(dir, 'tampered.vaultcreds')
fs.writeFileSync(tamperedFile, JSON.stringify(tampered))
before = writes()
await chooseFile(tamperedFile)
await page.fill('#import-passphrase', PASS)
await page.click('#import-passphrase-submit')
await page.waitForFunction(
  () => document.getElementById('import-passphrase-error').textContent !== ''
)
await step('a tampered file is refused with the right passphrase', async () => {
  const text = await importError()
  return (
    (/Wrong passphrase or damaged file/.test(text) && writes() === before) ||
    text
  )
})
await page.click('#import-passphrase-cancel')
await step(
  'Cancel closes the form and imports nothing',
  async () =>
    ((await importForm.isHidden()) && writes() === before) || 'still open'
)

const otherVersion = path.join(dir, 'version.vaultcreds')
fs.writeFileSync(otherVersion, JSON.stringify({ ...file, version: 2 }))
await chooseFile(otherVersion)
await step('a file of another version is refused without asking', async () => {
  const text = await notifyText()
  return (
    (/version 2/.test(text) &&
      (await importForm.isHidden()) &&
      writes() === before) ||
    text
  )
})

// ===== the plain CSV still works
restoring = false
const seen = downloads.length
await page.click('#export-csv-btn')
await page.waitForEvent('download', { timeout: 20000 }).catch(() => {})
await sleep(500)
const csv = downloads.length === seen + 1 ? await saveLast() : null
await step('Export CSV still downloads the plain CSV', async () => {
  const lines = (csv?.text ?? '').split('\n')
  return (
    (/\.csv$/.test(csv?.name) &&
      lines[0] === '"path","username","password","url"' &&
      lines.length === 4 &&
      csv.text.includes('"b0b,pw ""2"""')) ||
    String(csv?.text)
  )
})
restoring = true
for (const key of Object.keys(restored)) delete restored[key]
await chooseFile(csv.file)
await page.waitForFunction(
  () => /Imported: 3/.test(document.getElementById('import-status').innerText),
  null,
  { timeout: 20000 }
)
await step('a CSV file is imported without a passphrase', async () => {
  const same = Object.entries(data).every(
    ([key, secret]) => JSON.stringify(restored[key]) === JSON.stringify(secret)
  )
  return (same && (await importForm.isHidden())) || JSON.stringify(restored)
})
await step('the import button is ready again', async () => {
  const button = page.locator('#import-csv-btn')
  return (
    ((await button.innerText()) === 'Import' && (await button.isEnabled())) ||
    (await button.innerText())
  )
})

// ===== nothing to export
restoring = false
await sw.evaluate(() => chrome.storage.sync.set({ secrets: [] }))
const count = downloads.length
await page.click('#export-encrypted-btn')
await submitExport(PASS, PASS)
await page.waitForFunction(
  () => document.getElementById('export-passphrase-error').textContent !== ''
)
await step('no folder selected: nothing to export, no file', async () => {
  const text = await exportError()
  return (/Nothing to export/.test(text) && downloads.length === count) || text
})
await page.click('#export-passphrase-cancel')
await sw.evaluate(() => chrome.storage.sync.set({ secrets: ['main/'] }))

// ===== the PIN comes first
await env.pinSend({ type: 'pin_set', pin: '1234' })
await env.pinSend({ type: 'pin_lock' })
await page.click('#export-encrypted-btn')
await sleep(800)
await step('locked: the PIN is asked before the passphrase', async () => {
  const pin = await page.locator('.pin-overlay').isVisible()
  return (pin && (await exportForm.isHidden())) || `pin=${pin}`
})
await page.click('.pin-overlay .button:not(.button--primary)')
await sleep(300)
await step(
  'PIN cancelled: no passphrase form, no file',
  async () =>
    ((await exportForm.isHidden()) && downloads.length === count) || 'opened'
)

await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join('|')
)
await finish()
