// The import of a Bitwarden or a KeePass CSV (#49): the file is read, the
// preview says what will be written and where, and nothing is written until
// Import is pressed. Vault is a fake that keeps what is written to it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createEnv } from '../lib/env.mjs'

// What Vault holds: "main/github.com" already has the login alice/pw-1
const vault = {
  'main/github.com': { username: 'alice', password: 'pw-1' },
}
const written = []
const env = await createEnv({
  data: {},
  listing: { '': ['main/', 'team/'], main: ['github.com'], team: [] },
  routes: ({ method, path: pathname, body, json }) => {
    const prefix = '/v1/secret/data/vaultCreds/'
    if (!pathname.startsWith(prefix)) return false
    const key = decodeURIComponent(pathname.slice(prefix.length))
    if (method === 'POST') {
      vault[key] = JSON.parse(body).data
      written.push(key)
      json(200, { data: { version: 1 } })
    } else if (vault[key]) {
      json(200, { data: { data: vault[key], metadata: { version: 1 } } })
    } else {
      json(404, { errors: [] })
    }
    return true
  },
  sync: { secrets: ['main/', 'team/'], defaultSubpath: 'team' },
})
const { step, sleep, extId, open, finish, pageErrors } = env
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-import-'))

const BITWARDEN = [
  'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp',
  ',0,login,GitHub,,,0,https://github.com/login,alice,pw-1,',
  'Work,1,login,GitHub 2,,,0,https://www.github.com/,alice,pw-2,',
  'Work,1,login,Wiki,,,0,https://wiki.example.com:8443/home,bob,"p""w,3",',
  ',0,note,A note,secret text,,0,,,,',
  ',0,login,No site,,,0,,carol,pw-4,',
].join('\n')
const KEEPASS = [
  '"Group","Title","Username","Password","URL","Notes"',
  '"Internet","GitLab","root","s3cret","https://gitlab.example.com/users/sign_in",""',
  '"Internet","No URL","x","y","",""',
].join('\r\n')
const file = (name, text) => {
  const target = path.join(dir, name)
  fs.writeFileSync(target, text)
  return target
}

const page = await open(`chrome-extension://${extId}/settings.html`, 'settings')
await sleep(800)
await page.click('#header-data')
await sleep(200)

const preview = page.locator('#import-preview')
const chooseFile = async (target) => {
  await page.setInputFiles('#import-csv-input', target)
  await sleep(800)
}
const writes = () => written.length
const list = () => page.locator('#import-preview-list').innerText()
const status = () => page.locator('#import-status').innerText()

// ===== Bitwarden: the preview
await step('the preview is closed until a file is chosen', async () =>
  preview.isHidden()
)
await chooseFile(file('bitwarden.csv', BITWARDEN))
await step(
  'a Bitwarden file opens the preview and writes nothing',
  async () => {
    const text = await page.locator('#import-preview-summary').innerText()
    return (
      ((await preview.isVisible()) &&
        writes() === 0 &&
        /Bitwarden file: 3 logins to import, 2 left out/.test(text)) ||
      `${await preview.isVisible()} ${writes()} ${text}`
    )
  }
)
await step(
  'the preview lists host and username, never a password',
  async () => {
    const text = await list()
    return (
      (text.includes('github.com — alice') &&
        text.includes('wiki.example.com — bob') &&
        !/pw-|p"w/.test(text)) ||
      text
    )
  }
)
await step(
  'the rows that are left out are listed with the reason',
  async () => {
    // The list is in a closed "details": open it, as the user does
    await page.click('#import-preview-skipped summary')
    const text = await page.locator('#import-preview-skipped-list').innerText()
    return (
      (text.includes('record 5: not a login (note)') &&
        text.includes('record 6: no web address')) ||
      text
    )
  }
)
await step(
  'the folders are the selected ones, the default save path first',
  async () => {
    const options = await page.locator('#import-folder option').allInnerTexts()
    const chosen = await page.inputValue('#import-folder')
    return (
      (JSON.stringify(options) === JSON.stringify(['main', 'team']) &&
        chosen === 'team/') ||
      `${options} ${chosen}`
    )
  }
)

// ===== Cancel
await page.click('#import-preview-cancel')
await step(
  'Cancel closes the preview and writes nothing',
  async () => (await preview.isHidden()) && writes() === 0
)

// ===== Bitwarden: Import into another folder
await chooseFile(file('bitwarden.csv', BITWARDEN))
await page.selectOption('#import-folder', 'main/')
await page.click('#import-preview-submit')
await page.waitForFunction(
  () => /Import completed/.test(document.getElementById('notify').innerText),
  null,
  { timeout: 20000 }
)
await step(
  'Import writes each login into the secret of its host',
  async () =>
    JSON.stringify(vault['main/wiki.example.com']) ===
      JSON.stringify({ username: 'bob', password: 'p"w,3' }) ||
    JSON.stringify(vault)
)
await step(
  'a second login of a host is added, the first one stays',
  async () =>
    JSON.stringify(vault['main/github.com']) ===
      JSON.stringify({
        username: 'alice',
        password: 'pw-1',
        'username.1': 'alice',
        'password.1': 'pw-2',
      }) || JSON.stringify(vault['main/github.com'])
)
await step('the status and the panel show the result', async () => {
  const text = await status()
  return (
    (/Imported: 2, Already in Vault: 1, Failed: 0/.test(text) &&
      (await preview.isHidden())) ||
    text
  )
})
await step(
  'only the secrets that changed were written',
  async () =>
    JSON.stringify(written.sort()) ===
      JSON.stringify(['main/github.com', 'main/wiki.example.com']) ||
    written.join(',')
)

// ===== the same file again: everything is already there
written.length = 0
await chooseFile(file('bitwarden.csv', BITWARDEN))
await page.selectOption('#import-folder', 'main/')
await page.click('#import-preview-submit')
await sleep(1200)
await step('the same file twice adds nothing and writes nothing', async () => {
  const text = await status()
  return (
    (/Imported: 0, Already in Vault: 3, Failed: 0/.test(text) &&
      writes() === 0) ||
    `${text} ${writes()}`
  )
})

// ===== KeePass
await chooseFile(file('keepass.csv', KEEPASS))
await step('a KeePass file opens the preview', async () => {
  const text = await page.locator('#import-preview-summary').innerText()
  return /KeePass file: 1 login to import, 1 left out/.test(text) || text
})
await page.click('#import-preview-submit')
await page.waitForFunction(
  () => /Imported: 1/.test(document.getElementById('import-status').innerText),
  null,
  { timeout: 20000 }
)
await step(
  'KeePass: the login goes into the default folder under its host',
  async () =>
    JSON.stringify(vault['team/gitlab.example.com']) ===
      JSON.stringify({ username: 'root', password: 's3cret' }) ||
    JSON.stringify(vault['team/gitlab.example.com'])
)

// ===== files that cannot be imported
await chooseFile(file('other.csv', 'name,email\nx,y\n'))
await step(
  'a CSV of another kind is refused with the columns it needs',
  async () => {
    const text = await page.locator('#notify').innerText()
    return (
      (/Bitwarden or KeePass/.test(text) && (await preview.isHidden())) || text
    )
  }
)
await chooseFile(
  file(
    'notes-only.csv',
    'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,0,note,N,text,,0,,,,\n'
  )
)
await step('a file without a login to import says why', async () => {
  const text = await page.locator('#notify').innerText()
  return (
    (/No login can be imported/.test(text) &&
      /not a login \(note\)/.test(text) &&
      (await preview.isHidden())) ||
    text
  )
})

// ===== no folder to import into
await env.sw.evaluate(() => chrome.storage.sync.set({ secrets: [] }))
await chooseFile(file('bitwarden.csv', BITWARDEN))
await step(
  'without selected folders the import asks for them first',
  async () => {
    const text = await page.locator('#notify').innerText()
    return (
      (/Choose the folders/.test(text) && (await preview.isHidden())) || text
    )
  }
)
await env.sw.evaluate(() =>
  chrome.storage.sync.set({ secrets: ['main/', 'team/'] })
)

// ===== the PIN: asked again when the preview has waited too long
await chooseFile(file('bitwarden.csv', BITWARDEN))
await env.pinSend({ type: 'pin_set', pin: '1234' })
await env.pinSend({ type: 'pin_lock' })
written.length = 0
await page.click('#import-preview-submit')
await sleep(800)
await step('locked: Import asks for the PIN and writes nothing', async () => {
  const pin = await page.locator('.pin-overlay').isVisible()
  return (pin && writes() === 0) || `pin=${pin} writes=${writes()}`
})

await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join('|')
)
fs.rmSync(dir, { recursive: true, force: true })
await finish()
