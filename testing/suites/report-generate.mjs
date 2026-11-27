// "Generate and save" in the password report (#64).
import { createEnv } from '../lib/env.mjs'

const data = structuredClone({
  'main/weak.test': { username: 'eve', password: 'abc123', title: 'Weak one' },
  // Two accounts in one secret: only the second one is weak
  'main/multi.test': {
    username: 'ann',
    password: 'Ann-Strong!77xq',
    title: 'Two accounts',
    'username.1': 'ben',
    'password.1': 'Password1',
  },
  'main/third.test': { username: 'zed', password: 'abc123' },
  'main/good.test': { username: 'gina', password: 'Tr0ub4dor&3xK9!' },
})
const listing = {
  '': ['main/'],
  main: Object.keys(data).map((k) => k.slice(5)),
}

let rights = null
const env = await createEnv({
  data,
  listing,
  // A POST stores the new version, the next GET returns it
  routes: ({ method, path: pathname, json }) => {
    if (pathname === '/v1/sys/capabilities-self' && rights !== null) {
      json(200, { capabilities: rights })
      return true
    }
    const prefix = '/v1/secret/data/vaultCreds/'
    if (method !== 'POST' || !pathname.startsWith(prefix)) return false
    const key = decodeURIComponent(pathname.slice(prefix.length))
    Object.assign(data[key], JSON.parse(env.vault.requests.at(-1).body).data)
    json(200, { data: { version: 2 } })
    return true
  },
})
const { step, sleep, sw, extId, open, finish } = env
const posts = () =>
  env.vault.requests.filter(
    (r) => r.method === 'POST' && r.path.includes('/data/')
  )
const lastPost = () => JSON.parse(posts().at(-1).body).data

const rp = await open(`chrome-extension://${extId}/report.html`, 'report')
await sleep(1000)
const runCheck = async () => {
  await rp.click('#run-report')
  await rp.waitForSelector('#report-result:not([hidden])', { timeout: 20000 })
  await rp.waitForSelector('#run-report:not([disabled])')
}
await runCheck()

const rowOf = (username) =>
  rp.locator('.report__row', { hasText: ` ${username} ·` }).first()
const weakNames = () =>
  rp.evaluate(() =>
    [...document.querySelectorAll('#report-weak-list .report__detail')].map(
      (d) => d.textContent
    )
  )

await step(
  'report: weak entries have a "Generate and save" button',
  async () => {
    const n = await rp.locator('#report-weak-list .report__generate').count()
    return n === 3 || 'buttons=' + n
  }
)

// ---- asks first, names the entry
await rowOf('eve').locator('.report__generate').click()
await step('report: it asks for confirmation and names the entry', async () => {
  const text = await rowOf('eve').locator('.report__confirm').innerText()
  return (
    (/eve/.test(text) &&
      /main\/weak\.test/.test(text) &&
      posts().length === 0) ||
    text
  )
})
await rowOf('eve')
  .locator('.report__confirm button', { hasText: 'Cancel' })
  .click()
await step('report: Cancel changes nothing', async () => {
  const open = await rowOf('eve').locator('.report__confirm').count()
  return (
    (open === 0 && posts().length === 0) ||
    `open=${open} posts=${posts().length}`
  )
})

// ---- the new password is stored as a new version and shown once
await rowOf('eve').locator('.report__generate').click()
await rowOf('eve')
  .locator('.report__confirm button', { hasText: 'Replace' })
  .click()
await rp.waitForSelector('#report-generated:not([hidden])', { timeout: 10000 })
await rp.waitForSelector('#run-report:not([disabled])')
const shown = await rp.locator('.report__password').innerText()
await step('report: the new password is written as a new version', async () => {
  const stored = lastPost()
  return (
    (posts().length === 1 &&
      stored.password === shown &&
      shown.length === 20 &&
      stored.username === 'eve' &&
      stored.title === 'Weak one') ||
    JSON.stringify({ n: posts().length, stored: stored.password, shown })
  )
})
await step(
  'report: the new password is shown with Copy and the other links',
  async () => {
    const copy = await rp
      .locator('#report-generated button', { hasText: 'Copy' })
      .count()
    const site = await rp.locator('#report-generated a').evaluate((a) => a.href)
    return (
      (copy === 1 && site === 'https://weak.test/') ||
      `copy=${copy} site=${site}`
    )
  }
)
await step(
  'report: the entry is checked again and is no longer weak',
  async () => {
    const weak = await weakNames()
    return !weak.some((d) => d.includes('weak.test')) || JSON.stringify(weak)
  }
)

// ---- only the chosen account of a secret changes
const beforeMulti = structuredClone(data['main/multi.test'])
await rowOf('ben').locator('.report__generate').click()
await rowOf('ben')
  .locator('.report__confirm button', { hasText: 'Replace' })
  .click()
// The password of the first step is still shown: wait for another one
await rp.waitForFunction((previous) => {
  const text = document.querySelector('.report__password')?.textContent
  return text?.length === 20 && text !== previous
}, shown)
await rp.waitForSelector('#run-report:not([disabled])')
await step(
  'report: only the chosen account of the secret is changed',
  async () => {
    const stored = lastPost()
    const same = ['username', 'password', 'title', 'username.1'].every(
      (k) => stored[k] === beforeMulti[k]
    )
    return (
      (same &&
        stored['password.1'] !== beforeMulti['password.1'] &&
        stored['password.1'].length === 20 &&
        (await rp.locator('.report__password').innerText()) ===
          stored['password.1']) ||
      JSON.stringify(stored)
    )
  }
)

// ---- the password is not kept
await rp.click('#report-generated button:has-text("Hide")')
await step('report: Hide removes the password from the page', async () => {
  const text = await rp.evaluate(() => document.body.innerText)
  return !text.includes(data['main/multi.test']['password.1']) || 'still shown'
})
await step(
  'report: the new password is not stored by the extension',
  async () => {
    const dump = await sw.evaluate(async () =>
      JSON.stringify([
        await chrome.storage.local.get(null),
        await chrome.storage.sync.get(null),
        await chrome.storage.session.get(null),
      ])
    )
    const secrets = ['main/weak.test', 'main/multi.test'].flatMap((k) =>
      Object.entries(data[k])
        .filter(([name]) => name.startsWith('password'))
        .map(([, value]) => value)
    )
    return (
      !secrets.some((s) => dump.includes(s)) || 'a password is in the storage'
    )
  }
)

// ---- a token that cannot update
rights = ['read', 'list']
const writes = posts().length
await runCheck()
await rp.locator('#report-weak-list .report__generate').first().click()
await rp
  .locator('.report__confirm button', { hasText: 'Replace' })
  .first()
  .click()
await rp.waitForSelector('#notify .notify, #notify [class*="notify"]', {
  timeout: 10000,
})
await step(
  'report: a token without the update right gets a clear error',
  async () => {
    const text = await rp.locator('#notify').innerText()
    return (
      (/no right to update/.test(text) &&
        posts().length === writes &&
        (await rp.locator('#report-generated').isHidden())) ||
      text
    )
  }
)

await finish()
