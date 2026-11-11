/* global canSaveNewAccount saveSecretToVault */
// A new account is offered for saving only when the token may write it (#72).
// The banner lives in a closed shadow root: the test looks into an open copy.
import { createEnv, copyWithOpenShadowRoots } from '../lib/env.mjs'

const LOGIN = `<html><title>login</title><body><form onsubmit="return false"><input id="username" name="username" type="text"><input id="pw" type="password" name="pw"><button type="submit">Sign in</button></form></body></html>`

// The site is 127.0.0.1; there is no secret for it yet, so a login is a new account
const data = structuredClone({
  'main/other.example': { username: 'zed', password: 'zz-pw-1!' },
})

let rights = null
const env = await createEnv({
  dist: copyWithOpenShadowRoots(process.argv[2]),
  data,
  pages: { default: LOGIN },
  routes: ({ method, path: pathname, json }) => {
    // What the token may do: everything (the default of the fake Vault), only
    // what a list says, or Vault answers with an error
    if (pathname === '/v1/sys/capabilities-self' && rights !== null) {
      if (rights === 'error') json(403, { errors: ['permission denied'] })
      else json(200, { capabilities: rights })
      return true
    }
    // A new secret: GET says it does not exist, POST stores it
    if (pathname === '/v1/secret/data/vaultCreds/main/127.0.0.1') {
      if (method === 'POST') json(200, { data: { version: 1 } })
      else json(404, { errors: [] })
      return true
    }
    return false
  },
})
const { step, sleep, sw, extId, SITE, open, finish } = env
const writes = () =>
  env.vault.requests.filter(
    (r) => r.method === 'POST' && r.path.includes('/data/')
  ).length
const hasBanner = (page) =>
  page.evaluate(() => !!document.getElementById('vaultcreds-banner'))

async function newLogin(username) {
  const page = await open(SITE + '/', 'site')
  await sleep(1500)
  await page.fill('#username', username)
  await page.fill('#pw', 'pw-' + username)
  await page.click('button[type=submit]')
  await sleep(2500)
  return page
}

// ===== the token can create: the offer is made
rights = ['create', 'read', 'list']
let page = await newLogin('carl')
await step('can create: the new account is offered for saving', async () =>
  hasBanner(page)
)
await page.close()

// ===== read only: no offer
rights = ['read', 'list']
page = await newLogin('dina')
await step('read-only token: no offer to save a new account', async () =>
  (await hasBanner(page)) ? 'the banner was shown' : true
)
await page.close()

// ===== Vault cannot tell: no offer either
rights = 'error'
page = await newLogin('erin')
await step('rights unknown (Vault error): no offer', async () =>
  (await hasBanner(page)) ? 'the banner was shown' : true
)
await page.close()

// ===== an existing secret needs "update", a new one "create"
rights = ['create']
await step('new secret: create is enough', async () =>
  sw.evaluate(() => canSaveNewAccount('127.0.0.1', []))
)
await step('existing secret: create is not enough', async () =>
  sw.evaluate(
    async () =>
      !(await canSaveNewAccount('127.0.0.1', [
        { secret: 'main', key: '127.0.0.1' },
      ]))
  )
)
rights = ['update']
await step('existing secret: update is enough', async () =>
  sw.evaluate(() =>
    canSaveNewAccount('127.0.0.1', [{ secret: 'main/', key: '127.0.0.1' }])
  )
)
await step('new secret: update alone is not enough', async () =>
  sw.evaluate(async () => !(await canSaveNewAccount('127.0.0.1', [])))
)
rights = ['root']
await step('root may do both', async () =>
  sw.evaluate(() => canSaveNewAccount('127.0.0.1', []))
)

// ===== the save itself: a clear message, nothing is written
const save = () =>
  sw.evaluate(async () => {
    try {
      await saveCredentials({
        hostname: '127.0.0.1',
        username: 'fred',
        password: 'pw-fred',
        subPath: 'main',
      })
      return 'saved'
    } catch (error) {
      return error.message
    }
  })
rights = ['read', 'list']
let before = writes()
let answer = await save()
await step(
  'save without the right: a clear message and nothing is written',
  async () =>
    (/no right to create the secret main\/127\.0\.0\.1/.test(answer) &&
      writes() === before) ||
    JSON.stringify({ answer, written: writes() - before })
)
rights = ['create']
before = writes()
answer = await save()
await step(
  'save with the right: the secret is written',
  async () =>
    (answer === 'saved' && writes() === before + 1) ||
    JSON.stringify({ answer, written: writes() - before })
)
// Vault cannot tell: the write is tried, Vault has the last word
rights = 'error'
before = writes()
answer = await save()
await step(
  'save when the rights are unknown: the write is tried',
  async () =>
    (answer === 'saved' && writes() === before + 1) ||
    JSON.stringify({ answer, written: writes() - before })
)

// ===== "Save New Secret" of the popup follows the same rule
const popup = await open(`chrome-extension://${extId}/popup.html`, 'popup')
await popup.waitForFunction(
  () => typeof secretList !== 'undefined' && typeof vaultToken === 'string',
  null,
  { timeout: 20000 }
)
const popupSave = (title) =>
  popup.evaluate(async (name) => {
    try {
      await saveSecretToVault(name, 'gus', 'pw-gus', 'main')
      return 'saved'
    } catch (error) {
      return error.message
    }
  }, title)

rights = ['read', 'list']
before = writes()
answer = await popupSave('127.0.0.1')
await step(
  'popup: a new secret without the right is not written, the message is clear',
  async () =>
    (/no right to create the secret main\/127\.0\.0\.1/.test(answer) &&
      writes() === before) ||
    JSON.stringify({ answer, written: writes() - before })
)
rights = ['create']
before = writes()
answer = await popupSave('127.0.0.1')
await step(
  'popup: a new secret with the create right is written',
  async () =>
    (answer === 'saved' && writes() === before + 1) ||
    JSON.stringify({ answer, written: writes() - before })
)
// main/other.example exists: a new account in it is a new version
rights = ['create']
before = writes()
answer = await popupSave('other.example')
await step(
  'popup: an existing secret needs update, create is not enough',
  async () =>
    (/no right to update the secret main\/other\.example/.test(answer) &&
      writes() === before) ||
    JSON.stringify({ answer, written: writes() - before })
)
rights = ['update']
before = writes()
answer = await popupSave('other.example')
await step(
  'popup: an existing secret with the update right is written',
  async () =>
    (answer === 'saved' && writes() === before + 1) ||
    JSON.stringify({ answer, written: writes() - before })
)
rights = 'error'
before = writes()
answer = await popupSave('other.example')
await step(
  'popup: when the rights are unknown the write is tried',
  async () =>
    (answer === 'saved' && writes() === before + 1) ||
    JSON.stringify({ answer, written: writes() - before })
)

await finish()
