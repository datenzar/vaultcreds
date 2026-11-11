// The test environment shared by the browser tests: a fake Vault, a small web
// site with login forms and the unpacked extension in a real Chromium.
//
// Nothing here talks to a real Vault; all tokens, users and passwords are test
// values. A suite looks like this:
//
//   const env = await createEnv({ dist: process.argv[2] })
//   const { step, open } = env
//   await step('something works', async () => ...)
//   await env.finish()

import { chromium } from 'playwright-core'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---------------------------------------------------------------------------
// Checks: every suite prints PASS / FAIL lines and "N/M passed" at the end
// ---------------------------------------------------------------------------
export function createChecker() {
  const results = []
  const log = (ok, name, extra = '') => {
    results.push(ok)
    console.log(
      `${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`
    )
  }
  // The callback returns true (or nothing) when the check holds, anything else
  // is shown as the reason of the failure
  const step = async (name, fn) => {
    try {
      const result = await fn()
      const ok = result === true || result === undefined
      log(ok, name, ok ? '' : String(result))
    } catch (error) {
      log(false, name, 'threw: ' + error.message.split('\n')[0])
    }
  }
  return { results, log, step }
}

// ---------------------------------------------------------------------------
// The fake Vault. Node's HTTP parser rejects the LIST method that Vault uses,
// so this is a small server on a raw TCP socket.
// ---------------------------------------------------------------------------

// A folder "main" with two secrets, one with two accounts
export const DEFAULT_DATA = {
  'main/127.0.0.1': {
    username: 'alice',
    password: 's3cret',
    title: 'Test site',
    'username.1': 'bob',
    'password.1': 'b0b-pw',
  },
  'main/localhost': {
    username: 'carol',
    password: 'pc',
    'username.1': 'dave',
    'password.1': 'pd',
  },
}
// What LIST returns: '' is the root of the store, the other keys are folders
export const DEFAULT_LISTING = { '': ['main/'], main: ['127.0.0.1'] }

const CORS = {
  'content-type': 'application/json',
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const STORE = '/v1/secret'

// options.data: { 'folder/key': secret }  options.listing: see DEFAULT_LISTING
// options.routes: ({ method, path, url, headers, body, json, respond }) => true
//   handles a request before the default routes (return true when it did)
export async function startFakeVault({
  data = DEFAULT_DATA,
  listing = DEFAULT_LISTING,
  routes,
} = {}) {
  const requests = []

  function handle(method, rawUrl, headers, body, respond) {
    const url = new URL(rawUrl, 'http://x')
    const pathname =
      url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname
    const request = {
      method,
      path: pathname,
      body,
      token: headers['x-vault-token'],
    }
    requests.push(request)

    const json = (code, object) => {
      request.status = code
      respond(code, CORS, JSON.stringify(object))
    }
    const html = (text) => respond(200, { 'content-type': 'text/html' }, text)

    if (method === 'OPTIONS') return json(204, {})

    // Pages of the Vault web UI, for Web Login and the token grabber
    if (pathname === '/ui/vault/auth') {
      return html('<html><title>vault login</title><body>login</body></html>')
    }
    if (pathname === '/ui/vault/home') {
      return html(
        `<html><title>vault ui</title><body>ui<script>localStorage.setItem('vault-authenticated', JSON.stringify({token:'tok-web',ttl:3600,policies:['p1']}))</script></body></html>`
      )
    }
    if (pathname === '/ui/token') {
      return html(
        `<html><body>token page<script>localStorage.setItem('x', JSON.stringify({token:'tok-grab',ttl:3600,policies:['p2']}))</script></body></html>`
      )
    }
    if (!pathname.startsWith('/v1/')) return json(404, {})
    if (
      headers['x-vault-token'] === undefined &&
      !pathname.includes('/auth/')
    ) {
      return json(403, { errors: ['no token'] })
    }

    if (
      routes?.({ method, path: pathname, url, headers, body, json, respond })
    ) {
      return
    }

    // LIST of the store root or of a folder
    if (
      method === 'LIST' &&
      pathname.startsWith(`${STORE}/metadata/vaultCreds`)
    ) {
      const folder = pathname.slice(`${STORE}/metadata/vaultCreds`.length + 1)
      if (listing[folder]) return json(200, { data: { keys: listing[folder] } })
    }

    // A secret: GET reads it, POST writes a new version
    const prefix = `${STORE}/data/vaultCreds/`
    if (pathname.startsWith(prefix)) {
      const key = decodeURIComponent(pathname.slice(prefix.length))
      if (data[key]) {
        if (method === 'POST') return json(200, { data: { version: 2 } })
        return json(200, { data: { data: data[key] } })
      }
    }

    // What the token may do with a path (every right unless a test says else)
    if (pathname === '/v1/sys/capabilities-self') {
      const paths = JSON.parse(body || '{}').paths ?? []
      const all = ['create', 'delete', 'list', 'read', 'update']
      return json(200, {
        capabilities: all,
        ...Object.fromEntries(paths.map((path) => [path, all])),
      })
    }

    if (pathname === '/v1/auth/token/lookup-self') {
      return json(200, { data: { ttl: 7200 } })
    }
    if (pathname === '/v1/auth/token/renew-self') {
      return json(200, { auth: { lease_duration: 86400 } })
    }
    return json(404, { errors: ['not found'] })
  }

  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0)
    socket.on('error', () => {})
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      const end = buffer.indexOf('\r\n\r\n')
      if (end < 0) return
      const lines = buffer.subarray(0, end).toString().split('\r\n')
      const [method, url] = lines[0].split(' ')
      const headers = Object.fromEntries(
        lines.slice(1).map((line) => {
          const colon = line.indexOf(':')
          return [
            line.slice(0, colon).toLowerCase(),
            line.slice(colon + 1).trim(),
          ]
        })
      )
      const length = Number(headers['content-length'] || 0)
      if (buffer.length < end + 4 + length) return
      const body = buffer.subarray(end + 4, end + 4 + length).toString()
      buffer = Buffer.alloc(0)

      handle(method, url, headers, body, (code, responseHeaders, text) => {
        // -1: drop the connection without an answer (a network error)
        if (code === -1) return socket.destroy()
        const payload = Buffer.from(text ?? '')
        const head = Object.entries({
          ...responseHeaders,
          'content-length': payload.length,
          connection: 'close',
        })
          .map(([name, value]) => `${name}: ${value}`)
          .join('\r\n')
        socket.end(
          Buffer.concat([
            Buffer.from(`HTTP/1.1 ${code} X\r\n${head}\r\n\r\n`),
            payload,
          ])
        )
      })
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

// ---------------------------------------------------------------------------
// The web site the extension fills in
// ---------------------------------------------------------------------------

// A split login that swaps the form without a page load, a normal login form
// and a form that is not a login
export const FORM_PAGES = {
  '/split': `<html><title>split</title><body><div id="app">
<div id="s1"><input id="identifierId" type="text" name="identifier" autocomplete="username webauthn"><input type="password" name="hiddenPassword" tabindex="-1" aria-hidden="true" style="display:none"><button type="submit" style="width:40px;height:20px"></button><button id="next" type="button">Next</button></div></div>
<script>document.addEventListener('click',e=>{if(e.target.id==='go')document.title='signed'});document.getElementById('next').onclick=()=>{document.getElementById('app').innerHTML='<div id="s2"><input type="password" id="pw" name="password"><button type="submit" style="width:40px;height:20px"></button><button id="go" type="button">Next</button></div>'}</script></body></html>`,
  '/full': `<html><title>full</title><body><form onsubmit="return false"><input id="username" type="text" name="username"><input id="pw" type="password" name="pw"><button>Go</button></form></body></html>`,
  '/news': `<html><title>news</title><body><form onsubmit="return false"><input type="email" name="email" placeholder="Your email"><button>Subscribe</button></form></body></html>`,
}

// A login form that submits to a second page, and a login form that does not
// leave the page
export const LOGIN_PAGES = {
  '/done':
    '<html><title>done</title><body><form id="f2"><input id="username" name="username"><input type="password" name="pw"><button type="submit">Go</button></form></body></html>',
  '/nonav':
    '<html><title>nonav</title><body><form id="f" onsubmit="window.__submitted=1;return false"><input id="username" name="username" type="text"><input id="pw" type="password" name="pw"><button type="submit">Sign in</button></form></body></html>',
  default:
    '<html><title>login</title><body><form id="f" action="/done" method="get"><input id="username" name="username" type="text"><input id="pw" type="password" name="pw"><button type="submit">Sign in</button></form></body></html>',
}

// pages: a map of path -> html with an optional "default" (or "/full")
export async function startSite(pages = FORM_PAGES) {
  const server = http.createServer((request, response) => {
    const pathname = request.url.split('?')[0]
    response.setHeader('content-type', 'text/html')
    response.end(
      pages[pathname] ?? pages.default ?? pages['/full'] ?? '<html></html>'
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

// ---------------------------------------------------------------------------
// The extension in a real Chromium
// ---------------------------------------------------------------------------

// The Chromium that Playwright installed; CHROMIUM_PATH overrides it. A full
// Chromium (not the headless shell) is needed to load an extension.
export const chromiumPath = () =>
  process.env.CHROMIUM_PATH || chromium.executablePath()

export async function launchExtension(dist, { profile = 'pw-test' } = {}) {
  const extension = path.resolve(dist)
  const context = await chromium.launchPersistentContext(
    fs.mkdtempSync(path.join(os.tmpdir(), `${profile}-`)),
    {
      executablePath: chromiumPath(),
      headless: false,
      args: [
        '--headless=new',
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        '--no-sandbox',
        // The /dev/shm of a container is small
        '--disable-dev-shm-usage',
      ],
    }
  )
  let [sw] = context.serviceWorkers()
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 30000 })
  const swErrors = []
  sw.on('console', (m) => m.type() === 'error' && swErrors.push(m.text()))
  return { ctx: context, sw, extId: new URL(sw.url()).host, swErrors }
}

// A copy of the extension whose shadow roots are open, so that a test can look
// into the save banner and the fill notice (the real ones are closed on purpose)
function hasClosedShadowRoots(dist) {
  const code = fs.readFileSync(
    path.join(path.resolve(dist), 'content.js'),
    'utf8'
  )
  return code.includes("mode: 'closed'")
}

export function copyWithOpenShadowRoots(dist) {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-open-shadow-'))
  fs.cpSync(path.resolve(dist), copy, { recursive: true })
  const file = path.join(copy, 'content.js')
  const code = fs.readFileSync(file, 'utf8')
  if (!code.includes("mode: 'closed'"))
    throw new Error('no closed shadow root found')
  fs.writeFileSync(file, code.replaceAll("mode: 'closed'", "mode: 'open'"))
  return copy
}

// ---------------------------------------------------------------------------
// One call that sets everything up
// ---------------------------------------------------------------------------

// options.dist     the extension directory (default: the first argument)
// options.data, options.listing, options.routes   see startFakeVault
// options.pages    the pages of the web site (default: FORM_PAGES)
// options.realShadowRoots  keep the shadow roots closed (default: a copy with
//                  open roots, which the suites can look into)
// options.sync     extra or changed settings in storage.sync
// options.local    extra or changed values in storage.local (a vaultToken
//                  of "tok" is set; pass { vaultToken: null } for no token)
export async function createEnv({
  dist = process.argv[2],
  data,
  listing,
  routes,
  pages,
  sync = {},
  local: localValues = {},
  profile,
  realShadowRoots = false,
} = {}) {
  if (!dist) throw new Error('Usage: node <suite> <extension dir>')
  // The save banner, the fill notice and the quick fill list are in closed
  // shadow roots. The suites look into them, so they run a copy with open
  // roots, unless the suite is about the real (closed) ones
  if (!realShadowRoots && hasClosedShadowRoots(dist)) {
    dist = copyWithOpenShadowRoots(dist)
  }

  const checker = createChecker()
  const vault = await startFakeVault({ data, listing, routes })
  const site = await startSite(pages)
  const { ctx, sw, extId, swErrors } = await launchExtension(dist, { profile })

  const VAULT = vault.url
  const SITE = site.url

  const syncSettings = {
    vaultAddress: VAULT,
    storePath: 'secret/vaultCreds',
    secrets: ['main/'],
    authMethod: 'ldap',
    username: 'alice',
    autoLogin: false,
    popupTimeout: 300,
    ...sync,
  }
  const localSettings = { vaultToken: 'tok', ...localValues }
  for (const key of Object.keys(localSettings)) {
    if (localSettings[key] === null) delete localSettings[key]
  }
  await sw.evaluate(
    async ([syncValues, localOnly]) => {
      await chrome.storage.sync.set(syncValues)
      if (Object.keys(localOnly).length)
        await chrome.storage.local.set(localOnly)
    },
    [syncSettings, localSettings]
  )

  // A crash of the suite shows what the extension asked Vault for
  process.on('uncaughtException', (error) => {
    console.log('CRASH:', error.message.split('\n')[0])
    console.log(
      '-- vault requests:',
      JSON.stringify(
        vault.requests.map(
          (r) => `${r.method} ${r.path} tok=${r.token} -> ${r.status}`
        )
      )
    )
    process.exit(1)
  })

  const pageErrors = []
  // A page of the browser: errors of the page are collected, dialogs accepted
  const open = async (url, label = 'page') => {
    const page = await ctx.newPage()
    page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`))
    page.on('dialog', (dialog) => dialog.accept())
    // The quick fill list is in a closed shadow root. The tests run a copy of
    // the extension with open roots (copyWithOpenShadowRoots) and look in with
    // these helpers: host() is the element on the page, list() the list itself,
    // all(selector) the elements in it
    await page.addInitScript(() => {
      const host = () => document.getElementById('vc-quickfill')
      const list = () =>
        host()?.shadowRoot?.getElementById('vc-quickfill-dropdown') ?? null
      window.__qf = {
        host,
        list,
        // The element with the focus: inside the list, or else on the page
        active: () =>
          host()?.shadowRoot?.activeElement ?? document.activeElement,
        all: (selector) => [...(list()?.querySelectorAll(selector) ?? [])],
      }
    })
    await page.goto(url)
    return page
  }

  const local = (key) => sw.evaluate((k) => chrome.storage.local.get(k), key)
  const session = (key) =>
    sw.evaluate((k) => chrome.storage.session.get(k), key)

  // The popup is opened as a tab; the site tab is put in front again, so that
  // the popup finds it as the active tab (as it does when it is a popup)
  const openPopupOver = async (siteTab) => {
    const popup = await open(`chrome-extension://${extId}/popup.html`, 'popup')
    await siteTab.bringToFront()
    await sleep(400)
    return popup
  }

  // The quick fill icon is a fixed element with the highest z-index but one
  const iconSelector = 'div[style*="2147483646"]'
  const clickQuickFill = async (page) => {
    await page.evaluate((selector) => {
      const icon = [...document.querySelectorAll(selector)].find(
        (d) => d.style.display !== 'none'
      )
      icon?.click()
    }, iconSelector)
    await sleep(1500)
    return page.evaluate(() => __qf.list()?.innerText || '')
  }

  const env = {
    ...checker,
    sleep,
    ctx,
    sw,
    extId,
    VAULT,
    SITE,
    vault,
    vaultReq: vault.requests,
    swErrors,
    pageErrors,
    open,
    local,
    session,
    openPopupOver,
    clickQuickFill,
    listCount: () => vault.requests.filter((r) => r.method === 'LIST').length,
    lockNow: () =>
      sw.evaluate(() => chrome.storage.session.remove('pinUnlockedUntil')),
    unlockedUntil: async () =>
      (await session('pinUnlockedUntil')).pinUnlockedUntil,
    pinSend: (message) =>
      sw.evaluate(
        (m) =>
          handlePinMessage(m, { url: chrome.runtime.getURL('popup.html') }),
        message
      ),
    // The accounts the quick fill list shows, one per line
    names: async (page) => {
      await page.evaluate(() => __qf.host()?.remove())
      const text = await clickQuickFill(page)
      return text.split('\n').filter(Boolean)
    },
    // A real mouse click on an account: a click made by a script is ignored
    // by the extension on purpose
    pick: async (page, user) => {
      const box = await page.evaluate((u) => {
        const item = [...__qf.all(':scope > div')].find((d) =>
          d.innerText.startsWith(u)
        )
        if (!item) return null
        const rect = item.getBoundingClientRect()
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      }, user)
      if (box) await page.mouse.click(box.x, box.y)
      await sleep(800)
    },
    // How many quick fill icons are shown on the page
    icons: (page) =>
      page.evaluate(
        (selector) =>
          [...document.querySelectorAll(selector)].filter(
            (d) => d.style.display !== 'none'
          ).length,
        iconSelector
      ),
    // A screenshot for looking at a run by hand: saved only when the SHOTS
    // environment variable names a directory
    shot: async (page, name, options = {}) => {
      if (!process.env.SHOTS) return
      fs.mkdirSync(process.env.SHOTS, { recursive: true })
      await page.screenshot({
        path: path.join(process.env.SHOTS, name),
        ...options,
      })
    },
    // Closes everything, prints "N/M passed" and ends the process
    finish: async () => {
      await ctx.close()
      await vault.close()
      await site.close()
      const failed = checker.results.filter((ok) => !ok).length
      console.log(
        `${checker.results.length - failed}/${checker.results.length} passed`
      )
      process.exit(failed ? 1 : 0)
    },
  }
  return env
}
