// Logout revokes the token and reports a failure (#31). The browser API is mocked.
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

const login = async () => {
  await open('options.html')
  await page.fill('#serverBox', 'https://vault.test')
  await page.fill('#loginBox', 'alice')
  await page.fill('#passBox', 'pw')
  await page.fill('#storeBox', '/secret/vaultCreds')
  await page.click('#authButton')
  await page.waitForSelector('#logout', { state: 'visible', timeout: 5000 })
  await page.waitForTimeout(400)
}
const notifyText = () =>
  page.evaluate(() => document.getElementById('notify').innerText)
await login()
revokeSeen = null
await page.click('#logoutButton')
await page.waitForTimeout(400)
check(
  'logout sends the token to revoke-self',
  revokeSeen === 'tok1',
  String(revokeSeen)
)
check(
  'logout success shown',
  /logged out/i.test(await notifyText()) &&
    !/not revoked/i.test(await notifyText()),
  await notifyText()
)
await login()
revokeMode = 'fail'
revokeSeen = null
await page.click('#logoutButton')
await page.waitForTimeout(400)
check(
  'failed revoke is reported',
  /not revoked/i.test(await notifyText()),
  await notifyText()
)
check(
  'failed revoke still clears the local token',
  !(await store('local')).vaultToken && !(await store('session')).vaultToken
)
await browser.close()
const failed = results.filter((r) => !r).length
console.log(`${results.length - failed}/${results.length} passed`)
