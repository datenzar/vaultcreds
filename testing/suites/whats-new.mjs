// What's new after an update (#56).
import { createEnv } from '../lib/env.mjs'
import fs from 'node:fs'
import path from 'node:path'

const env = await createEnv({})
const {
  step,
  sleep,
  ctx,
  sw,
  extId,
  swErrors,
  pageErrors,
  open,
  local,
  shot,
  finish,
} = env
const flag = async () => (await local('whatsNewPending')).whatsNewPending
const update = (details, current) =>
  sw.evaluate(
    async ([d, c]) => {
      await handleInstalled(d, c)
    },
    [details, current]
  )
const reset = () =>
  sw.evaluate(() => chrome.storage.local.remove('whatsNewPending'))
const cases = [
  [
    '1.7.0 -> 1.8.0 (minor) is announced',
    { reason: 'update', previousVersion: '1.7.0' },
    '1.8.0',
    true,
  ],
  [
    '1.8.0 -> 1.8.1 (patch) is not',
    { reason: 'update', previousVersion: '1.8.0' },
    '1.8.1',
    false,
  ],
  [
    '1.8.5 -> 1.9.0 is announced',
    { reason: 'update', previousVersion: '1.8.5' },
    '1.9.0',
    true,
  ],
  [
    '1.9.0 -> 2.0.0 (major) is announced',
    { reason: 'update', previousVersion: '1.9.0' },
    '2.0.0',
    true,
  ],
  [
    '1.8.0 -> 1.7.0 (downgrade) is not',
    { reason: 'update', previousVersion: '1.8.0' },
    '1.7.0',
    false,
  ],
  ['a fresh install is not', { reason: 'install' }, '1.8.0', false],
  ['a browser update is not', { reason: 'chrome_update' }, '1.8.0', false],
  [
    'an unknown previous version is not',
    { reason: 'update', previousVersion: 'x.y' },
    '1.8.0',
    false,
  ],
]
for (const [name, details, current, expected] of cases) {
  await reset()
  await update(details, current)
  await step(
    'update: ' + name,
    async () => !!(await flag()) === expected || String(await flag())
  )
}
// With no version passed, the version of the manifest is the current one
const manifestVersion = await sw.evaluate(
  () => chrome.runtime.getManifest().version
)
await reset()
await update({ reason: 'update', previousVersion: '0.1.0' })
await step(
  `update: the real manifest version is used when none is passed (0.1.0 -> ${manifestVersion})`,
  async () => (await flag()) === true
)

const banner = async (p) =>
  p.evaluate(() => {
    const b = document.getElementById('whats-new')
    return {
      hidden: b.hidden,
      shown: getComputedStyle(b).display !== 'none',
      text: b.innerText.replace(/\s+/g, ' ').trim(),
      href: b.querySelector('a').getAttribute('href'),
    }
  })
await reset()
const p1 = await open(`chrome-extension://${extId}/popup.html`, 'popup')
await sleep(1200)
await step('popup: no banner without an update', async () => {
  const b = await banner(p1)
  return (b.hidden && !b.shown) || JSON.stringify(b)
})
await p1.close()

await sw.evaluate(() => chrome.storage.local.set({ whatsNewPending: true }))
const p2 = await open(`chrome-extension://${extId}/popup.html`, 'popup')
await sleep(1200)
await step(
  'popup: the banner shows the version and links to the notes',
  async () => {
    const b = await banner(p2)
    return (
      (b.shown &&
        b.text.includes(`updated to ${manifestVersion}`) &&
        /what.s new/i.test(b.text) &&
        b.href === '/whatsnew.html') ||
      JSON.stringify(b)
    )
  }
)
await shot(p2, 'whatsnew-popup.png')
await p2.click('#whats-new-dismiss')
await sleep(300)
await step(
  'popup: dismissing hides the banner and clears the flag',
  async () => {
    const b = await banner(p2)
    return (
      (b.hidden && !b.shown && (await flag()) === undefined) ||
      JSON.stringify([b, await flag()])
    )
  }
)
await p2.close()
const p3 = await open(`chrome-extension://${extId}/popup.html`, 'popup')
await sleep(1200)
await step(
  'popup: it stays away after being dismissed',
  async () => (await banner(p3)).hidden
)
await p3.close()

await sw.evaluate(() => chrome.storage.local.set({ whatsNewPending: true }))
const p4 = await open(`chrome-extension://${extId}/popup.html`, 'popup')
await sleep(1200)
await p4.click('#whats-new a')
await p4.waitForURL(/whatsnew\.html/)
await sleep(800)
await step(
  'page: the link opens the notes and clears the flag',
  async () => (await flag()) === undefined
)
const notes = JSON.parse(
  fs.readFileSync(path.join(process.argv[2], 'whatsnew.json'), 'utf8')
)
await step(
  'page: the title carries the version, the date is shown',
  async () => {
    const t = await p4.evaluate(() => [
      document.getElementById('whatsnew-title').textContent,
      document.getElementById('whatsnew-date').textContent,
    ])
    return (
      (t[0] === `What’s new in ${notes.version}` && t[1] === notes.date) ||
      JSON.stringify(t)
    )
  }
)
await step('page: groups and items come from whatsnew.json', async () => {
  const r = await p4.evaluate(() => ({
    groups: [...document.querySelectorAll('.whatsnew__group')].map(
      (g) => g.textContent
    ),
    items: document.querySelectorAll('.whatsnew__list li').length,
    first: document.querySelector('.whatsnew__list li').innerText,
  }))
  const items = notes.groups.flatMap((g) => g.items)
  const first = items[0]
  return (
    (JSON.stringify(r.groups) ===
      JSON.stringify(notes.groups.map((g) => g.title)) &&
      r.items === items.length &&
      r.first.startsWith(first.scope ? `${first.scope}: ` : first.text)) ||
    JSON.stringify(r)
  )
})
await step('page: no commit links or markdown leak into the text', async () =>
  p4.evaluate(
    () =>
      !/\]\(|https?:\/\/|`/.test(
        document.getElementById('whatsnew-groups').innerText
      )
  )
)
await step('page: the empty message is hidden', async () =>
  p4.evaluate(() => document.getElementById('whatsnew-empty').hidden)
)
await shot(p4, 'whatsnew-page.png', { fullPage: true })
await sw.evaluate(() => chrome.storage.sync.set({ darkTheme: true }))
await p4.reload()
await sleep(600)
await step('page: follows the dark theme', async () =>
  p4.evaluate(() => document.body.classList.contains('dark-theme'))
)
await shot(p4, 'whatsnew-dark.png', { fullPage: true })
await sw.evaluate(() => chrome.storage.sync.set({ darkTheme: false }))
await p4.close()

// the file is missing: a plain message instead of a broken page
const p5 = await ctx.newPage()
await p5.addInitScript(() => {
  const f = window.fetch
  window.fetch = (u, ...a) =>
    String(u).includes('whatsnew.json')
      ? Promise.resolve(new Response('', { status: 404 }))
      : f(u, ...a)
})
await p5.goto(`chrome-extension://${extId}/whatsnew.html`)
await sleep(800)
await step('page: a missing file shows the fallback message', async () =>
  p5.evaluate(
    () =>
      !document.getElementById('whatsnew-empty').hidden &&
      document.querySelectorAll('.whatsnew__list').length === 0
  )
)
await p5.close()

const ab = await open(`chrome-extension://${extId}/about.html`, 'about')
await ab.click('a[href="/whatsnew.html"]')
await ab.waitForURL(/whatsnew\.html/)
await step(
  'about: has a "What’s new" entry that opens the page',
  async () => true
)
await step(
  'no page errors',
  async () => pageErrors.length === 0 || JSON.stringify(pageErrors)
)
await step(
  'no service worker errors',
  async () => swErrors.length === 0 || JSON.stringify(swErrors)
)
await finish()
