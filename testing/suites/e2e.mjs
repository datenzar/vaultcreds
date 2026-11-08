// The basic flows: popup, options, token grabber, saving, banner.
import { createEnv, LOGIN_PAGES } from '../lib/env.mjs'

const env = await createEnv({
  data: {
    'main/127.0.0.1': {
      username: 'alice',
      password: 's3cret',
      title: 'Test site',
    },
  },
  pages: LOGIN_PAGES,
  sync: { secrets: ['main'] },
})
const { step, sleep, ctx, sw, extId, VAULT, SITE, vaultReq, swErrors, finish } =
  env
const pageErrors = []
const track = (p, label) => {
  p.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`))
  p.on('close', () => console.log('   (page closed:', label, ')'))
}
const open = async (url, label) => {
  const p = await ctx.newPage()
  track(p, label)
  await p.goto(url)
  return p
}

// ============ 1. popup on a normal page =====================================
console.log('>> section 1')
const site1 = await open(SITE + '/', 'site')
await sleep(1200)
const popup = await open(`chrome-extension://${extId}/popup.html`, 'popup')
await site1.bringToFront() // like a real popup: the active tab of the window is the page
await sleep(300)
await popup.evaluate(() => mainLoaded())
await sleep(1500)
console.log(
  '   DEBUG popup state:',
  JSON.stringify(
    await popup.evaluate(() => ({
      vaultServerAddress,
      vaultToken,
      storePath,
      secretList,
      currentUrl,
      notify: document.getElementById('notify').innerText,
    }))
  )
)
await step('popup lists the credentials for the current page', async () => {
  const t = await popup.locator('#resultList li').allInnerTexts()
  return (
    t.some((x) => x.includes('alice') && x.includes('Test site')) ||
    'items=' + JSON.stringify(t)
  )
})
await step(
  'popup: clicking an entry fills the login form of the page',
  async () => {
    await popup
      .locator('#resultList li button.list__item-primary-content')
      .first()
      .click()
      .catch(() => {})
    await sleep(800)
    const v = await site1.evaluate(() => [
      document.getElementById('username').value,
      document.getElementById('pw').value,
    ])
    return (
      (v[0] === 'alice' && v[1] === 's3cret') || 'values=' + JSON.stringify(v)
    )
  }
)
await step('popup: search by hostname finds the entry', async () => {
  const p3 = await open(`chrome-extension://${extId}/popup.html`, 'popup3')
  await site1.bringToFront()
  await sleep(300)
  await p3.fill('#vault-search', '127.0.0.1')
  await p3.evaluate(() => mainLoaded())
  await sleep(1200)
  const n = await p3.locator('#resultList li').count()
  await p3.close()
  return n >= 1 || 'items=' + n
})

// ============ 2. popup while the active tab is not a normal web page =========
console.log('>> section 2')
const blank = await ctx.newPage()
track(blank, 'blank')
await blank.goto('about:blank')
const popup2 = await open(`chrome-extension://${extId}/popup.html`, 'popup2')
await blank.bringToFront()
await sleep(300)
const before2 = pageErrors.length
await popup2.evaluate(() => mainLoaded())
await sleep(1200)
await step(
  'popup on about:blank: no script errors',
  async () =>
    pageErrors
      .slice(before2)
      .filter((e) => e.startsWith('popup2'))
      .join(' | ') || true
)
console.log(
  '   popup on about:blank shows:',
  JSON.stringify(
    (
      await popup2
        .locator('#notify')
        .innerText()
        .catch(() => '')
    )
      .replace(/\s+/g, ' ')
      .trim()
  ),
  '| items:',
  await popup2.locator('#resultList li').count()
)
await popup2.close()
await blank.close()

// ============ 3. options page: token grabber + logged-in view =================
console.log('>> section 3')
const opt = await open(`chrome-extension://${extId}/options.html`, 'options')
await sleep(1200)
await step('options: logged-in view with secret list', async () => {
  const v = await opt.locator('#logout').isVisible()
  const n = await opt.locator('#secretList li').count()
  return (
    (v && n >= 1) ||
    `logoutVisible=${v} items=${n} notify=${JSON.stringify((await opt.locator('#notify').innerText()).trim())}`
  )
})
const tokenPage = await open(VAULT + '/ui/token', 'vault-ui')
await opt.bringToFront()
await opt.evaluate(
  () => (document.getElementById('login').style.display = 'block')
)
await tokenPage.bringToFront()
await sleep(300)
await opt.evaluate(() => tokenGrabberClick())
await sleep(1500)
await step(
  'options: "Get Token" reads the token from the active Vault tab',
  async () => {
    const t = await sw.evaluate(
      async () => (await chrome.storage.local.get('vaultToken')).vaultToken
    )
    return t === 'tok-grab' || 'token=' + t
  }
)
await tokenPage.goto('about:blank')
await sleep(500)
console.log(
  '   pages now:',
  JSON.stringify(ctx.pages().map((p) => p.url().slice(0, 60)))
)

// ============ 4. web login flow (real startWebLogin in background.js) =========
console.log('>> section 4')
await sw.evaluate(async () => {
  await chrome.storage.local.set({ vaultToken: 'tok' })
})
console.log('>> sending start_web_login')
await opt
  .evaluate(
    (v) =>
      browser.runtime
        .sendMessage({ type: 'start_web_login', vaultServer: v })
        .then(
          () => 'ok',
          (e) => 'rejected: ' + e.message
        ),
    VAULT
  )
  .then((r) => console.log('   start_web_login reply:', r))
await sleep(1500)
console.log('>> web login: waiting for tab')
const loginTab = ctx.pages().find((p) => p.url().includes('/ui/vault/auth'))
await step('web login: Vault login tab is opened', async () => !!loginTab)
if (loginTab) {
  await loginTab.goto(VAULT + '/ui/vault/home') // "user logged in"
  await sleep(4500)
  await step(
    'web login: token is fetched from the Vault UI tab and stored',
    async () => {
      const t = await sw.evaluate(
        async () => (await chrome.storage.local.get('vaultToken')).vaultToken
      )
      return t === 'tok-web' || 'token=' + t
    }
  )
  await step(
    'web login: the login tab is closed afterwards',
    async () =>
      !ctx
        .pages()
        .some((p) => !p.isClosed() && p.url().includes('/ui/vault/home'))
  )
}
await sleep(2500) // let the background finish closing the login tab before opening more tabs
await opt.close().catch(() => {})
await sleep(500)
await sw.evaluate(async () => {
  await chrome.storage.local.set({ vaultToken: 'tok' })
})

// ============ 5. content script: quick-fill icons and save banner =============
console.log('>> section 5')
const site2 = await open(SITE + '/', 'site2')
await sleep(1500)
await step(
  'content script: quick-fill icon injected next to the password field',
  async () =>
    await site2.evaluate(() => !!document.querySelector('[data-vc-injected]'))
)
await site2.fill('#username', 'bob')
await site2.fill('#pw', 'pw-bob')
await site2.click('button[type=submit]')
await sleep(2500)
await step(
  'content script: save banner is offered after submitting new credentials',
  async () =>
    await site2.evaluate(() => !!document.getElementById('vaultcreds-banner'))
)
await step(
  'background: save_credentials writes the secret to Vault',
  async () => {
    const before = vaultReq.length
    await sw.evaluate(async () => {
      try {
        await saveCredentials({
          hostname: '127.0.0.1',
          username: 'bob',
          password: 'pw-bob',
          subPath: 'main',
        })
      } catch (e) {
        return e.message
      }
    })
    const post = vaultReq
      .slice(before)
      .find(
        (r) =>
          r.method === 'POST' &&
          r.path === '/v1/secret/data/vaultCreds/main/127.0.0.1'
      )
    return !!post || 'no POST seen'
  }
)

// ============ 6. token renew alarm in background ==============================
console.log('>> section 6')
await step(
  'background: renewToken talks to Vault (lookup-self) with the stored token',
  async () => {
    const before = vaultReq.length
    await sw.evaluate(async () => {
      await renewToken(false)
    })
    await sleep(300)
    return vaultReq
      .slice(before)
      .some((r) => r.path === '/v1/auth/token/lookup-self' && r.token === 'tok')
  }
)

console.log(
  '-- vault requests:',
  JSON.stringify(
    vaultReq.map(
      (r) =>
        r.method + ' ' + r.path + ' tok=' + r.token + ' -> ' + (r.status ?? '?')
    )
  ).slice(0, 1500)
)
console.log(
  '\n-- service worker console errors:',
  JSON.stringify([...new Set(swErrors)].map((s) => s.slice(0, 160)))
)
console.log(
  '-- page errors:',
  JSON.stringify([...new Set(pageErrors)].map((s) => s.slice(0, 160)))
)
await finish()
