// A changed password of a known account is offered as an update (#63).
// The banner lives in a closed shadow root: the test looks into an open copy.
import { createEnv, copyWithOpenShadowRoots } from '../lib/env.mjs'

const NO_NAV = `<html><title>login</title><body><form onsubmit="return false"><input id="username" name="username" type="text"><input id="pw" type="password" name="pw"><button type="submit">Sign in</button></form></body></html>`
// current password, new password, its copy
const CHANGE = `<html><title>change</title><body><form onsubmit="return false"><input id="username" name="username" type="text"><input id="old" type="password" name="old"><input id="new" type="password" name="new"><input id="again" type="password" name="again"><button type="submit">Change</button></form></body></html>`

const SECRET = 'main/127.0.0.1'
const data = structuredClone({
  [SECRET]: {
    username: 'alice',
    password: 's3cret',
    title: 'Test site',
    'username.1': 'bob',
    'password.1': 'b0b-pw',
  },
})

let rights = null
const env = await createEnv({
  dist: copyWithOpenShadowRoots(process.argv[2]),
  data,
  pages: { '/change': CHANGE, default: NO_NAV },
  // A POST stores the new version, the next GET returns it
  routes: ({ method, path: pathname, json }) => {
    // What the token may do: everything (the default of the fake Vault), only
    // what a list says, or Vault answers with an error
    if (pathname === '/v1/sys/capabilities-self' && rights !== null) {
      if (rights === 'error') json(403, { errors: ['permission denied'] })
      else json(200, { capabilities: rights })
      return true
    }
    if (method !== 'POST' || !pathname.endsWith('/main/127.0.0.1')) return false
    Object.assign(data[SECRET], JSON.parse(env.vault.requests.at(-1).body).data)
    json(200, { data: { version: 2 } })
    return true
  },
})
const { step, sleep, sw, SITE, open, finish } = env
// The writes of a secret (not the questions about rights)
const posts = () =>
  env.vault.requests.filter(
    (r) => r.method === 'POST' && r.path.includes('/data/')
  )
const lastPost = () => JSON.parse(posts().at(-1).body).data

// What the banner of a page says: null when there is none
const banner = (page) =>
  page.evaluate(() => {
    const root = document.getElementById('vaultcreds-banner')?.shadowRoot
    if (!root) return null
    return {
      title: root.querySelector('span').textContent,
      path: !root.querySelector('#vc-path-row').hidden,
      button: root.querySelector('#vc-save-btn').textContent,
    }
  })

// Types a login (and the other password fields, in order) and submits it
async function submit(page, username, ...passwords) {
  await page.fill('#username', username)
  const fields = await page.locator('input[type=password]').all()
  for (const [index, field] of fields.entries()) {
    await field.fill(passwords[index])
  }
  await page.click('button[type=submit]')
  await sleep(2500)
}
const fresh = async (path = '/') => {
  const page = await open(SITE + path, 'site')
  await sleep(1500)
  return page
}
const accept = async (page) => {
  await page.evaluate(() =>
    document
      .getElementById('vaultcreds-banner')
      .shadowRoot.querySelector('#vc-save-btn')
      .click()
  )
  await sleep(1500)
}

// ===== a changed password of a known account is offered as an update
let page = await fresh()
await submit(page, 'alice', 'new-alice')
let shown = await banner(page)
await step(
  'changed password: the banner offers the update, with no folder to choose',
  async () =>
    (shown?.title.includes('Update password') &&
      shown.button === 'Update' &&
      !shown.path) ||
    JSON.stringify(shown)
)
await step(
  'changed password: nothing is written before the answer',
  async () => {
    return posts().length === 0 || 'a POST was sent'
  }
)
await accept(page)
await step(
  'accepted: a new version of the secret has the new password, the rest is kept',
  async () => {
    const written = posts().length === 1 && lastPost()
    return (
      (written &&
        written.password === 'new-alice' &&
        written.username === 'alice' &&
        written.title === 'Test site' &&
        written['username.1'] === 'bob' &&
        written['password.1'] === 'b0b-pw') ||
      JSON.stringify(written)
    )
  }
)
await step('accepted: the extension now lists the new password', async () => {
  const accounts = await sw.evaluate(() => getCredentialsForPage('127.0.0.1'))
  const alice = accounts.find((a) => a.username === 'alice')
  return alice?.password === 'new-alice' || JSON.stringify(accounts)
})
await page.close()

// ===== the second account of a secret changes its own fields only
page = await fresh()
await submit(page, 'bob', 'new-bob')
await accept(page)
await step(
  'two accounts: the update changes the password of the account that was typed',
  async () => {
    const written = lastPost()
    return (
      (posts().length === 2 &&
        written['password.1'] === 'new-bob' &&
        written.password === 'new-alice') ||
      JSON.stringify(written)
    )
  }
)
await page.close()

// ===== nothing to offer: the same password, a closed banner
const before = posts().length
page = await fresh()
await submit(page, 'alice', 'new-alice')
await step('same password: no banner', async () => {
  return (await banner(page)) === null || 'a banner'
})
await page.close()

page = await fresh()
await submit(page, 'bob', 'new-bob')
await step('same password of the second account: no banner', async () => {
  return (await banner(page)) === null || 'a banner'
})
await page.close()

// ===== an unknown username keeps the save offer
page = await fresh()
await submit(page, 'erin', 'pw-erin')
shown = await banner(page)
await step(
  'unknown username: the banner offers to save, with a folder to choose',
  async () =>
    (shown?.title.includes('Save password') &&
      shown.button === 'Save' &&
      shown.path) ||
    JSON.stringify(shown)
)
await page.close()

// ===== a password change form: the new password is the one typed twice
page = await fresh('/change')
await submit(page, 'alice', 'new-alice', 'n3w-alice', 'n3w-alice')
shown = await banner(page)
await step('change form: the update is offered', async () => {
  return shown?.button === 'Update' || JSON.stringify(shown)
})
await accept(page)
await step(
  'change form: the new password is written, not the current one',
  async () => lastPost().password === 'n3w-alice' || JSON.stringify(lastPost())
)
await page.close()

// ===== a token that cannot write the secret is not offered an update
const writes = posts().length
rights = ['read', 'list']
page = await fresh()
await submit(page, 'alice', 'ro-alice')
await step('read-only token: no update offer', async () => {
  return (await banner(page)) === null || 'a banner'
})
await step('read-only token: nothing was written', async () => {
  return posts().length === writes || 'a POST was sent'
})
await page.close()

rights = ['read', 'update']
page = await fresh()
await submit(page, 'alice', 'rw-alice')
await step('a token that can update: the update is offered', async () => {
  return (await banner(page))?.button === 'Update' || 'no banner'
})
await step('the right was asked for the path of the secret', async () => {
  const asked = env.vault.requests
    .filter((r) => r.path === '/v1/sys/capabilities-self')
    .map((r) => JSON.parse(r.body).paths)
    .at(-1)
  return (
    JSON.stringify(asked) ===
      JSON.stringify(['secret/data/vaultCreds/main/127.0.0.1']) ||
    JSON.stringify(asked)
  )
})
await page.close()

rights = 'error'
page = await fresh()
await submit(page, 'alice', 'err-alice')
await step('rights cannot be checked: no update offer', async () => {
  return (await banner(page)) === null || 'a banner'
})
await page.close()

// A new account needs the right to write the secret too (#72). The secret of
// this host exists, so a new account in it is a new version: "update"
rights = ['read', 'list']
page = await fresh()
await submit(page, 'erin', 'pw-erin')
await step('read-only token: a new account is not offered either', async () => {
  return (await banner(page)) === null || 'a banner'
})
await page.close()

rights = ['read', 'update']
page = await fresh()
await submit(page, 'erin', 'pw-erin')
await step('a token that can update: a new account is offered', async () => {
  return (await banner(page))?.button === 'Save' || 'no banner'
})
await page.close()
rights = null

// ===== the setting "Show save banner" is respected
await sw.evaluate(() => chrome.storage.sync.set({ saveBanner: false }))
page = await fresh()
await submit(page, 'alice', 'off-alice')
await step('banner switched off: no update offer', async () => {
  return (await banner(page)) === null || 'a banner'
})
await page.close()
await sw.evaluate(() => chrome.storage.sync.set({ saveBanner: true }))

// ===== locked: nothing is offered, nothing is read
await env.pinSend({ type: 'pin_set', pin: '1234' })
await env.pinSend({ type: 'pin_lock' })
const readsBefore = env.vault.requests.length
page = await fresh()
await submit(page, 'alice', 'locked-alice')
await step('locked: no banner', async () => {
  return (await banner(page)) === null || 'a banner'
})
await step('locked: nothing was written', async () => {
  return posts().length === before + 1 || `${posts().length} POSTs`
})
await step('locked: no secret was read for the submit', async () => {
  const reads = env.vault.requests
    .slice(readsBefore)
    .filter((r) => r.path.includes('/data/'))
  return reads.length === 0 || JSON.stringify(reads.map((r) => r.path))
})
await page.close()

await finish()
