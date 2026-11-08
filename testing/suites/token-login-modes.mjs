// Options: the Token mode, rejected tokens and where each kind of token is kept (#24). The browser API is mocked.
import { chromium } from 'playwright-core'
import { chromiumPath } from '../lib/env.mjs'
import path from 'node:path'

const dist = path.resolve(process.argv[2])
const results = []
const check = (name, ok, extra = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`)
}

// In-memory (localStorage-backed) browser.* mock, installed before the polyfill
const initScript = () => {
  const area = (name) => {
    const read = () => JSON.parse(localStorage.getItem('mock:' + name) || '{}')
    return {
      async get(keys) {
        const data = read()
        if (keys == null) return data
        if (typeof keys === 'string') keys = [keys]
        const out = {}
        for (const k of Array.isArray(keys) ? keys : Object.keys(keys))
          if (k in data) out[k] = data[k]
        return out
      },
      async remove(k) {
        const d = read()
        delete d[k]
        localStorage.setItem('mock:' + name, JSON.stringify(d))
      },
      async set(obj) {
        if (window.__failSyncSet && name === 'sync' && 'storePath' in obj) {
          window.__failSyncSet = false
          throw new Error('quota')
        }
        localStorage.setItem(
          'mock:' + name,
          JSON.stringify({ ...read(), ...obj })
        )
      },
    }
  }
  window.__messages = []
  window.__listeners = []
  const api = {
    runtime: {
      id: 'mock',
      getURL: (p) => p,
      sendMessage: async (m) => void window.__messages.push(m),
      onMessage: { addListener: (fn) => window.__listeners.push(fn) },
    },
    storage: {
      sync: area('sync'),
      local: area('local'),
      session: area('session'),
    },
    tabs: { query: async () => [], sendMessage: async () => {} },
    action: {
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {},
    },
  }
  window.chrome = api
  window.browser = api
}

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}
let failFirstList = false
let revokeSeen = null
let revokeMode = 'ok'
async function vaultRoute(route) {
  const req = route.request()
  const url = new URL(req.url())
  if (req.method() === 'OPTIONS')
    return route.fulfill({ status: 204, headers: cors })
  const json = (status, body) =>
    route.fulfill({
      status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  if (url.pathname === '/v1/auth/token/lookup-self') {
    const t = req.headers()['x-vault-token']
    if (t === 'periodic')
      return json(200, {
        data: {
          period: 259200,
          ttl: 259000,
          renewable: true,
          policies: ['vc'],
        },
      })
    if (t === 'plain')
      return json(200, {
        data: { period: 0, ttl: 86000, renewable: true, policies: ['vc'] },
      })
    if (t === 'norenew')
      return json(200, {
        data: { period: 0, ttl: 3000, renewable: false, policies: ['vc'] },
      })
    return json(403, { errors: ['permission denied'] })
  }
  if (url.pathname === '/v1/auth/token/revoke-self') {
    revokeSeen = req.headers()['x-vault-token'] || null
    if (!revokeSeen) return json(403, { errors: ['missing client token'] })
    return revokeMode === 'fail'
      ? json(500, { errors: ['boom'] })
      : route.fulfill({ status: 204, headers: cors })
  }
  if (url.pathname.startsWith('/v1/auth/ldap/login/'))
    return json(200, {
      auth: { client_token: 'tok1', lease_duration: 86400, policies: ['p1'] },
    })
  if (req.method() === 'LIST') {
    if (url.pathname === '/v1/secret/metadata/vaultCreds') {
      if (failFirstList) {
        failFirstList = false
        return json(403, { errors: ['denied'] })
      }
      return json(200, { data: { keys: ['main', 'work'] } })
    }
    return json(200, { data: { keys: [] } })
  }
  return json(200, {})
}

const browser = await chromium.launch({
  executablePath: chromiumPath(),
  args: ['--no-sandbox', '--allow-file-access-from-files'],
})
const context = await browser.newContext()
await context.addInitScript(initScript)
await context.route('https://vault.test/**', vaultRoute)
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on(
  'console',
  (m) => m.type() === 'error' && errors.push('console: ' + m.text())
)
const store = (area) =>
  page.evaluate(
    (a) => JSON.parse(localStorage.getItem('mock:' + a) || '{}'),
    area
  )
const open = async (file) => {
  await page.goto('file://' + path.join(dist, file))
  await page.waitForTimeout(300)
}

const notifyText = () =>
  page.evaluate(() => document.getElementById('notify').innerText)
const useToken = async (tok) => {
  await page.evaluate(() => {
    localStorage.removeItem('mock:local')
    localStorage.removeItem('mock:session')
  })
  await open('options.html')
  await page.click('.auth-btn[data-value=token]')
  await page.fill('#serverBox', 'https://vault.test/')
  await page.fill('#tokenBox', tok)
  await page.click('#authButton')
  await page.waitForTimeout(700)
}
await open('options.html')
await page.click('.auth-btn[data-value=token]')
const vis = await page.evaluate(() => ({
  tok: document.getElementById('tokenLabel').style.display,
  user: document.getElementById('usernameLabel').style.display,
  grab: document.getElementById('tokenGrabber').style.display,
  btn: document.getElementById('authButton').value,
}))
check(
  'Token mode shows only the token field',
  vis.tok === 'block' &&
    vis.user === 'none' &&
    vis.grab === 'none' &&
    vis.btn === 'Login with token',
  JSON.stringify(vis)
)
await page.click('.auth-btn[data-value=ldap]')
check(
  'LDAP mode restores the password form',
  await page.evaluate(
    () =>
      document.getElementById('tokenLabel').style.display === 'none' &&
      document.getElementById('usernameLabel').style.display === 'block' &&
      document.getElementById('authButton').value === 'Login to Vault'
  )
)

await useToken('bad')
check(
  'rejected token shows an error, nothing stored',
  /rejected/i.test(await notifyText()) &&
    !(await store('local')).vaultToken &&
    !(await store('session')).vaultToken,
  await notifyText()
)

await useToken('periodic')
check(
  'periodic token: stored in storage.local (survives restart)',
  (await store('local')).vaultToken === 'periodic' &&
    !(await store('session')).vaultToken,
  JSON.stringify(await store('local'))
)
check(
  'periodic token: authMethod/address saved, no token in sync',
  (await store('sync')).authMethod === 'token' &&
    (await store('sync')).vaultAddress === 'https://vault.test' &&
    !JSON.stringify(await store('sync')).includes('periodic'),
  JSON.stringify(await store('sync'))
)
check(
  'periodic token: accepted without warning',
  /periodic/i.test(await notifyText()) && !/warning/i.test(await notifyText()),
  await notifyText()
)
check(
  'periodic token: auto_renew_token sent',
  (await page.evaluate(() => window.__messages)).some(
    (m) => m.type === 'auto_renew_token'
  )
)
check(
  'token field cleared after login',
  (await page.inputValue('#tokenBox')) === ''
)

await useToken('plain')
check(
  'non-periodic token: warning shown',
  /not periodic/i.test(await notifyText()),
  await notifyText()
)
await useToken('norenew')
check(
  'non-renewable token: warning shown',
  /not renewable/i.test(await notifyText()),
  await notifyText()
)

await open('options.html')
check(
  'reload: Token method restored, logged-in view shown',
  (await page.evaluate(
    () => document.getElementById('tokenLabel').style.display === 'block'
  )) && (await page.locator('#logout').isVisible())
)
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`${results.length - failed}/${results.length} passed`)
