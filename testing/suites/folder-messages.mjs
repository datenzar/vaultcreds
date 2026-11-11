// Messages about folders that return nothing (#47).
import { createEnv } from '../lib/env.mjs'

const FOLDER = /^\/v1\/secret\/metadata\/vaultCreds\/(.+)$/
const ANSWERS = {
  denied: [403, { errors: ['permission denied'] }],
  'x<i>y': [403, { errors: ['permission denied'] }],
  gone: [404, { errors: [] }],
  boom: [500, { errors: ['boom'] }],
}

const env = await createEnv({
  listing: {
    '': [
      'main/',
      'denied/',
      'gone/',
      'empty/',
      'subs/',
      'boom/',
      'drop/',
      'x<i>y/',
      'leaf',
    ],
    main: ['127.0.0.1'],
    empty: [],
    subs: ['inner/'],
  },
  routes: ({ method, path: pathname, json, respond }) => {
    const folder = decodeURIComponent(pathname).match(FOLDER)?.[1]
    if (method !== 'LIST' || !folder) return false
    // A dropped connection is a network error
    if (folder === 'drop') return (respond(-1, {}, ''), true)
    const answer = ANSWERS[folder]
    if (!answer) return false
    json(...answer)
    return true
  },
})
const {
  step,
  sleep,
  sw,
  extId,
  SITE,
  pageErrors,
  open,
  openPopupOver,
  finish,
} = env
const setActive = (list) =>
  sw.evaluate((l) => chrome.storage.sync.set({ secrets: l }), list)
const ALL = [
  'main/',
  'denied/',
  'gone/',
  'empty/',
  'subs/',
  'boom/',
  'drop/',
  'x<i>y/',
]

// ===== popup: every active folder explains itself, the working one still lists
await setActive(ALL)
const site1 = await open(SITE + '/', 'site')
await sleep(1500)
const pop = await openPopupOver(site1)
await sleep(2500)
const notes = await pop.locator('#notify .notify').allInnerTexts()
const text = notes.join(' | ')
console.log('INFO  messages:', JSON.stringify(notes))
await step(
  'popup: the working folder still lists its account',
  async () =>
    (await pop.locator('#resultList li').allInnerTexts()).some((t) =>
      t.includes('alice')
    ) || 'no alice'
)
await step(
  'popup: 403 says no permission',
  async () => /No permission to read folder denied/.test(text) || text
)
await step(
  'popup: 404 says not found or empty',
  async () => /Folder gone was not found, or it is empty/.test(text) || text
)
await step(
  'popup: an empty folder says it has no secrets',
  async () => /Folder empty has no secrets/.test(text) || text
)
await step(
  'popup: a folder with only sub folders says it has no secrets',
  async () => /Folder subs has no secrets/.test(text) || text
)
await step(
  'popup: HTTP 500 is reported with its code',
  async () => /Vault could not read folder boom \(HTTP 500\)/.test(text) || text
)
await step(
  'popup: a dropped connection says Vault is unreachable',
  async () => /Cannot reach Vault to read folder drop/.test(text) || text
)
await step(
  'popup: a folder name is escaped, not parsed as HTML',
  async () =>
    ((await pop.locator('#notify i').count()) === 0 && /x<i>y/.test(text)) ||
    text
)
await step('popup: working folder alone shows no folder message', async () => {
  await setActive(['main/'])
  const p = await openPopupOver(site1)
  await sleep(2000)
  const n = await p.locator('#notify .notify').allInnerTexts()
  await p.close()
  return n.every((x) => !/folder/i.test(x)) || JSON.stringify(n)
})

// ===== options: marker next to the folder, leaf secrets are not folders
await setActive(['main/'])
const opt = await open(`chrome-extension://${extId}/options.html`, 'options')
await sleep(3000)
const rows = await opt.locator('#secretList li').evaluateAll((els) =>
  els.map((e) => ({
    t: e.innerText.replace(/\s+/g, ' '),
    disabled: e.querySelector('input').disabled,
  }))
)
console.log('INFO  options rows:', JSON.stringify(rows))
const row = (name) =>
  rows.find((r) => r.t.startsWith(name + ' ') || r.t.startsWith(name + '/'))
await step(
  'options: the working folder has no marker',
  async () =>
    (row('main') &&
      !/No permission|Not found|No secrets|Vault/.test(row('main').t)) ||
    JSON.stringify(row('main'))
)
await step(
  'options: 403 folder is listed with "No permission" and cannot be switched on',
  async () =>
    (row('denied')?.t.includes('No permission') && row('denied').disabled) ||
    JSON.stringify(row('denied'))
)
await step(
  'options: 404 folder is marked "Not found or empty"',
  async () =>
    row('gone')?.t.includes('Not found or empty') || JSON.stringify(row('gone'))
)
await step(
  'options: empty folder is marked "No secrets" but can be switched on',
  async () =>
    (row('empty')?.t.includes('No secrets') && !row('empty').disabled) ||
    JSON.stringify(row('empty'))
)
await step(
  'options: HTTP 500 folder shows the code',
  async () =>
    row('boom')?.t.includes('Vault error 500') || JSON.stringify(row('boom'))
)
await step(
  'options: dropped connection shows "Vault unreachable"',
  async () =>
    row('drop')?.t.includes('Vault unreachable') || JSON.stringify(row('drop'))
)
await step(
  'options: a leaf secret in the root is not listed as a folder',
  async () => !rows.some((r) => r.t.startsWith('leaf')) || 'leaf listed'
)
await step(
  'options: an active folder that fails stays active and can be switched off',
  async () => {
    await setActive(['main/', 'denied/'])
    await opt.reload()
    await sleep(3000)
    const r = await opt.locator('#secretList li').evaluateAll((els) =>
      els.map((e) => ({
        t: e.innerText,
        on: e.querySelector('input').checked,
        dis: e.querySelector('input').disabled,
      }))
    )
    const d = r.find((x) => x.t.startsWith('denied'))
    return (d && d.on && !d.dis) || JSON.stringify(d)
  }
)
await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join(';')
)
await finish()
