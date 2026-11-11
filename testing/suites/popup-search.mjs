// The popup search: client side filter, highlight, no repeated requests (#9). The browser API is mocked.
import { chromium } from 'playwright-core'
import { chromiumPath } from '../lib/env.mjs'
import path from 'node:path'
const dist = path.resolve(process.argv[2])
const results = []
const check = (n, ok, x = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`)
}
const init = () => {
  const area = (n) => {
    const r = () => JSON.parse(localStorage.getItem('m:' + n) || '{}')
    return {
      async get(k) {
        const d = r()
        if (k == null) return d
        if (typeof k === 'string') k = [k]
        const o = {}
        for (const x of Array.isArray(k) ? k : Object.keys(k))
          if (x in d) o[x] = d[x]
        return o
      },
      async set(o) {
        localStorage.setItem('m:' + n, JSON.stringify({ ...r(), ...o }))
      },
    }
  }
  const api = {
    runtime: {
      id: 'x',
      getURL: (p) => p,
      sendMessage: async (m) =>
        m && m.type === 'pin_status'
          ? { enabled: false, unlocked: true, lockedUntil: 0 }
          : undefined,
      onMessage: { addListener() {} },
    },
    storage: {
      sync: area('sync'),
      local: area('local'),
      session: area('session'),
    },
    tabs: {
      query: async () => [{ id: 1, url: 'https://aaa.test/login' }],
      sendMessage: async () => {},
    },
    action: {
      setBadgeText: async (a) => {
        window.__badge = a.text
      },
      setBadgeBackgroundColor: async () => {},
    },
  }
  window.chrome = api
  window.browser = api
  localStorage.setItem(
    'm:sync',
    JSON.stringify({
      vaultAddress: 'https://vault.test',
      storePath: 'secret/vaultCreds',
      secrets: ['main/', 'work/'],
      popupTimeout: 600,
    })
  )
  localStorage.setItem('m:local', JSON.stringify({ vaultToken: 't' }))
}
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}
const keys = {
  main: ['aaa', 'github.com', 'foo(', 'Bar.example.org'],
  work: ['zzz'],
}
const data = {
  aaa: {
    username: 'u1',
    password: 'p1',
    'username.1': 'u2',
    'password.1': 'p2',
  },
  'github.com': { username: 'octo', password: 'x' },
  'foo(': { username: 'fu', password: 'x' },
  'Bar.example.org': { username: 'bar', password: 'x' },
  zzz: { username: 'zed', password: 'x' },
}
let lists = 0,
  gets = 0
const b = await chromium.launch({
  executablePath: chromiumPath(),
  args: ['--no-sandbox', '--allow-file-access-from-files'],
})
const ctx = await b.newContext()
await ctx.addInitScript(init)
await ctx.route('https://vault.test/**', (route) => {
  const req = route.request(),
    u = new URL(req.url()),
    p = decodeURIComponent(u.pathname).replace(/\/+$/, '')
  const j = (s, body) =>
    route.fulfill({
      status: s,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  if (req.method() === 'OPTIONS')
    return route.fulfill({ status: 204, headers: cors })
  if (req.method() === 'LIST') {
    lists++
    const m = p.match(/metadata\/vaultCreds\/(\w+)$/)
    return m && keys[m[1]] ? j(200, { data: { keys: keys[m[1]] } }) : j(404, {})
  }
  gets++
  const m = p.match(/data\/vaultCreds\/\w+\/(.+)$/)
  return m && data[m[1]] ? j(200, { data: { data: data[m[1]] } }) : j(404, {})
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('file://' + path.join(dist, 'popup.html'))
await page.waitForTimeout(900)
const rows = () => page.locator('#resultList li').count()
const titles = () =>
  page.locator('#resultList .list__item-text-title').allInnerTexts()
const note = () =>
  page.evaluate(() => document.getElementById('notify').innerText)
const type = async (t) => {
  await page.fill('#vault-search', t)
  await page.waitForTimeout(450)
}

check(
  'initial: secrets for the current page (2 sets of "aaa")',
  (await rows()) === 2 && (await titles()).every((t) => t === 'aaa'),
  JSON.stringify(await titles())
)
const l0 = lists,
  g0 = gets
check(
  'initial: one LIST per path, GET only for the matching key',
  l0 === 2 && g0 === 1,
  `lists=${l0} gets=${g0}`
)

await type('git')
check(
  'search "git": github.com listed',
  (await titles()).join() === 'github.com',
  JSON.stringify(await titles())
)
check('search does not repeat LIST requests', lists === l0, `lists=${lists}`)
check(
  'search highlights the match',
  (await page.locator('#resultList mark').allInnerTexts()).join() === 'git'
)
const g1 = gets
await type('GIT')
check(
  'case-insensitive; cached credentials are not fetched again',
  (await titles()).join() === 'github.com' && gets === g1,
  `gets=${gets} vs ${g1}`
)

await type('foo(')
check(
  'regex special characters do not break the search',
  (await titles()).join() === 'foo(' && !/error|invalid/i.test(await note()),
  (await titles()).join() + ' | ' + (await note())
)
check('page errors absent', errors.length === 0, errors.join('|'))

await type('work/z')
check(
  'search matches the full path',
  (await titles()).join() === 'zzz',
  JSON.stringify(await titles())
)
await type('nope')
check(
  'empty state: No results for "nope"',
  (await rows()) === 0 && /No results for "nope"/.test(await note()),
  await note()
)
await type('<img src=x onerror=1>')
check(
  'query is escaped in the empty state',
  (await page.locator('#notify img').count()) === 0 &&
    /No results/.test(await note()),
  await note()
)

await page.fill('#vault-search', '')
await page.waitForTimeout(450)
check(
  'clearing the search restores the page list',
  (await rows()) === 2,
  String(await rows())
)
check(
  'badge shows the page matches',
  (await page.evaluate(() => window.__badge)) === '2',
  String(await page.evaluate(() => window.__badge))
)

// fast typing: only the last text is rendered, no extra LIST
await page.click('#vault-search')
await page.keyboard.type('bar', { delay: 20 })
await page.waitForTimeout(500)
check(
  'fast typing renders the final text only',
  (await titles()).join() === 'Bar.example.org',
  JSON.stringify(await titles())
)
check('fast typing sends no LIST', lists === l0, `lists=${lists}`)
await page.mouse.click(372, 104)
await page.waitForTimeout(500)
check(
  'built-in clear (×) button resets the filter',
  (await page.inputValue('#vault-search')) === '' && (await rows()) === 2,
  `value="${await page.inputValue('#vault-search')}" rows=${await rows()}`
)
await b.close()
console.log(`${results.filter(Boolean).length}/${results.length} passed`)
