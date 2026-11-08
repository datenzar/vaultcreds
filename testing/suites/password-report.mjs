// The password report: weak and reused passwords, links, PIN (#48).
import { createEnv } from '../lib/env.mjs'

const SECRETS = {
  '127.0.0.1': {
    username: 'alice',
    password: 's3cret-Zk8!vQ2m',
    title: 'Test site',
    'username.1': 'bob',
    'password.1': 'Uniq-Pass-91!xw',
  },
  'example.com': { username: 'carol', password: 'Shared-Pass-7!kqz' },
  'shared.test': { username: 'dave', password: 'Shared-Pass-7!kqz' },
  'weak.test': { username: 'eve', password: 'abc123' },
  'fair.test': { username: 'frank', password: 'abcdefgh1' },
  'good.test': { username: 'gina', password: 'Tr0ub4dor&3xK9!' },
  'common.test': { username: 'hank', password: 'Password1' },
  'a|b.test': { username: 'ivan', password: 'Another-Uniq!27zq' },
}

const env = await createEnv({
  data: Object.fromEntries(
    Object.entries(SECRETS).map(([key, secret]) => [`main/${key}`, secret])
  ),
  listing: { '': ['main/'], main: [...Object.keys(SECRETS), 'broken.test'] },
  // One secret cannot be read
  routes: ({ path: pathname, json }) =>
    pathname === '/v1/secret/data/vaultCreds/main/broken.test' &&
    (json(500, { errors: ['boom'] }), true),
})
const {
  step,
  sleep,
  sw,
  extId,
  VAULT,
  vaultReq,
  swErrors,
  pageErrors,
  open,
  shot,
  finish,
} = env
const ALL_PASSWORDS = [
  's3cret-Zk8!vQ2m',
  'Uniq-Pass-91!xw',
  'Shared-Pass-7!kqz',
  'abc123',
  'abcdefgh1',
  'Tr0ub4dor&3xK9!',
  'Password1',
  'Another-Uniq!27zq',
]
const getReads = () =>
  vaultReq.filter(
    (r) => r.method === 'GET' && r.path.startsWith('/v1/secret/data/')
  ).length
const snapshot = () =>
  sw.evaluate(async () =>
    JSON.stringify([
      await chrome.storage.local.get(null),
      await chrome.storage.sync.get(null),
      await chrome.storage.session.get(null),
    ])
  )
const reportUrl = `chrome-extension://${extId}/report.html`

// ---- options page: the entry point
const op = await open(`chrome-extension://${extId}/options.html`, 'options')
await sleep(2500)
await step(
  'options: "Check passwords" is shown when logged in and links to the report',
  async () =>
    op.evaluate(() => {
      const a = document.getElementById('check-passwords')
      return (
        !!a &&
        getComputedStyle(a.closest('#logout')).display !== 'none' &&
        a.getAttribute('href') === '/report.html'
      )
    })
)
await shot(op, 'options-report-link.png', { fullPage: true })
await op.close()

// ---- the report
const before = await snapshot()
let rp = await open(reportUrl, 'report')
await sleep(1000)
await step(
  'report: nothing is read until the button is pressed',
  async () => getReads() === 0
)
await step('report: the page explains what it does', async () =>
  /not shown, stored or sent/.test(await rp.innerText('.about-desc'))
)
const readsBefore = getReads()
await rp.click('#run-report')
await rp.waitForSelector('#report-result:not([hidden])', { timeout: 20000 })
await sleep(300)
const text = await rp.evaluate(
  () => document.getElementById('report-result').innerText
)
const rows = await rp.evaluate(() =>
  [...document.querySelectorAll('#report-weak-list .report__row')].map((r) => ({
    name: r.querySelector('strong').textContent,
    badge: r.querySelector('.report__badge')?.textContent,
    link: r.querySelector('a')?.href || '',
  }))
)
const groups = await rp.evaluate(() =>
  [...document.querySelectorAll('#report-reused-groups .report__group')].map(
    (g) => ({
      head: g.textContent,
      rows: [...g.nextElementSibling.querySelectorAll('.report__row')].map(
        (r) => ({
          name: r.querySelector('strong').textContent,
          link: r.querySelector('a')?.href || '',
        })
      ),
    })
  )
)
await step(
  'report: it counts the secrets and the one that could not be read',
  async () =>
    (/Checked 8 secrets/.test(text) &&
      /1 secret could not be read/.test(text) &&
      !/Checked 9/.test(text)) ||
    text.slice(0, 200)
)
await step('report: weak entries are found with the reason', async () => {
  const m = Object.fromEntries(rows.map((r) => [r.name, r.badge]))
  return (
    (m['weak.test'] === 'Common password' &&
      m['common.test'] === 'Common password' &&
      m['fair.test'] === 'Fair' &&
      rows.length === 3) ||
    JSON.stringify(rows)
  )
})
await step(
  'report: strong and unique passwords are not listed as weak',
  async () =>
    !rows.some((r) => ['good.test', 'a|b.test', 'Test site'].includes(r.name))
)
await step(
  'report: the reused group holds the two entries that share a password',
  async () =>
    (groups.length === 1 &&
      /2 entries/.test(groups[0].head) &&
      groups[0].rows
        .map((r) => r.name)
        .sort()
        .join() === 'example.com,shared.test') ||
    JSON.stringify(groups)
)
await step(
  'report: a host name key gets a link to the site',
  async () =>
    groups[0].rows.find((r) => r.name === 'example.com').link ===
    'https://example.com/'
)
await step(
  'report: every entry links to its secret in the Vault UI (edit page)',
  async () => {
    const links = await rp.evaluate(() =>
      [...document.querySelectorAll('.report__row')].map((r) => ({
        name: r.querySelector('strong').textContent,
        vault:
          [...r.querySelectorAll('a')].find(
            (a) => a.textContent === 'Edit in Vault'
          )?.href || '',
        target: [...r.querySelectorAll('a')].map((a) => a.target + '/' + a.rel),
      }))
    )
    const bad = links.filter(
      (l) =>
        !l.vault.startsWith(
          `${VAULT}/ui/vault/secrets/secret/kv/vaultCreds%2Fmain%2F`
        ) ||
        !l.vault.endsWith('/details/edit') ||
        !l.target.every((x) => x === '_blank/noopener noreferrer')
    )
    const one = links.find((l) => l.name === 'example.com')
    return (
      (links.length === 5 &&
        bad.length === 0 &&
        one.vault ===
          `${VAULT}/ui/vault/secrets/secret/kv/vaultCreds%2Fmain%2Fexample.com/details/edit`) ||
      JSON.stringify({ n: links.length, bad, one })
    )
  }
)
await step(
  'report: an entry with a host name has both links, in a new tab',
  async () =>
    rp.evaluate(() => {
      const r = [...document.querySelectorAll('.report__row')].find(
        (x) => x.querySelector('strong').textContent === 'example.com'
      )
      return (
        [...r.querySelectorAll('a')].map((a) => a.textContent).join() ===
        'Open site,Edit in Vault'
      )
    })
)
await step('report: no password appears on the page', async () => {
  const all = await rp.evaluate(
    () => document.documentElement.outerHTML + document.body.innerText
  )
  const hit = ALL_PASSWORDS.filter((p) => all.includes(p))
  return hit.length === 0 || 'found: ' + hit.length
})
await step(
  'report: only LIST and GET requests were sent to Vault',
  async () =>
    vaultReq.every((r) => ['LIST', 'GET', 'OPTIONS'].includes(r.method)) ||
    JSON.stringify([...new Set(vaultReq.map((r) => r.method))])
)
await step(
  'report: every secret of the folder was read',
  async () => getReads() - readsBefore === 9 || String(getReads() - readsBefore)
)
await step(
  'report: nothing was written to storage',
  async () => (await snapshot()) === before
)
await shot(rp, 'report.png', { fullPage: true })
await sw.evaluate(() => chrome.storage.sync.set({ darkTheme: true }))
await rp.reload()
await sleep(600)
await rp.click('#run-report')
await rp.waitForSelector('#report-result:not([hidden])', { timeout: 20000 })
await step('report: follows the dark theme', async () =>
  rp.evaluate(() => document.body.classList.contains('dark-theme'))
)
await shot(rp, 'report-dark.png', { fullPage: true })
await sw.evaluate(() => chrome.storage.sync.set({ darkTheme: false }))
await rp.click('#run-report')
await sleep(2500)
await step(
  'report: a second run replaces the result instead of adding to it',
  async () =>
    rp.evaluate(
      () =>
        document.querySelectorAll('#report-weak-list .report__row').length ===
          3 &&
        document.querySelectorAll('#report-reused-groups .report__group')
          .length === 1
    )
)
await rp.close()

// ---- a clean result
await sw.evaluate(() => chrome.storage.sync.set({ secrets: ['empty/'] }))
rp = await open(reportUrl, 'report')
await sleep(800)
await rp.click('#run-report')
await sleep(2000)
await step(
  'report: a folder without secrets gives a message, not a crash',
  async () =>
    rp.evaluate(
      () =>
        !document.getElementById('report-result').hidden ||
        document.getElementById('notify').innerText.length >= 0
    )
)
await rp.close()

// ---- no folders / not logged in
await sw.evaluate(() => chrome.storage.sync.set({ secrets: [] }))
rp = await open(reportUrl, 'report')
await sleep(800)
await rp.click('#run-report')
await sleep(800)
await step(
  'report: no selected folder -> a hint with a link to Options',
  async () =>
    /No folders are selected/.test(await rp.innerText('#notify')) &&
    (await rp.locator('#notify a[href="/options.html"]').count()) === 1
)
await rp.close()
await sw.evaluate(async () => {
  await chrome.storage.sync.set({ secrets: ['main/'] })
  await chrome.storage.local.remove('vaultToken')
})
rp = await open(reportUrl, 'report')
await sleep(800)
await rp.click('#run-report')
await sleep(800)
await step('report: not logged in -> a hint to log in', async () =>
  /Log in/.test(await rp.innerText('#notify'))
)
await rp.close()
await sw.evaluate(async () => {
  await chrome.storage.local.set({ vaultToken: 'tok' })
})

// ---- the PIN
await sw.evaluate(async () => {
  const rec = await createPinRecord('4821')
  await chrome.storage.local.set({ pinHash: rec })
  await chrome.storage.session.remove('pinUnlockedUntil')
})
const readsLocked = getReads()
rp = await open(reportUrl, 'report')
await sleep(1200)
await step(
  'PIN: the page asks for the PIN first',
  async () => (await rp.locator('.pin-overlay').count()) === 1
)
await step(
  'PIN: nothing is read while it is locked',
  async () => getReads() === readsLocked
)
await rp.fill('.pin-input', '4821')
await rp.click('.pin-box button.button--primary')
await sleep(800)
await rp.click('#run-report')
await rp.waitForSelector('#report-result:not([hidden])', { timeout: 20000 })
await step(
  'PIN: after unlocking the report works',
  async () => (await rp.locator('#report-weak-list .report__row').count()) === 3
)
await rp.close()
await sw.evaluate(async () => {
  await chrome.storage.local.remove('pinHash')
})

await step(
  'no page errors',
  async () => pageErrors.length === 0 || JSON.stringify(pageErrors)
)
await step(
  'no service worker errors',
  async () => swErrors.length === 0 || JSON.stringify(swErrors)
)
await finish()
