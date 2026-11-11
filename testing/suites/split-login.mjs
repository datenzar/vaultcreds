// Split logins: username first, password on the next step (#10).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const {
  step,
  sleep,
  sw,
  SITE,
  swErrors,
  pageErrors,
  open,
  names,
  pick,
  icons,
  finish,
} = env
const split = await open(SITE + '/split', 'split')
await sleep(2500)
await step(
  'step 1 (username only, hidden password present): the icon is offered',
  async () => (await icons(split)) === 1 || 'icons=' + (await icons(split))
)
await step('step 1: the dropdown lists the accounts', async () => {
  const n = await names(split)
  return (n[0] === 'alice' && n.includes('bob')) || JSON.stringify(n)
})
await step('step 1: choosing bob fills the username field', async () => {
  await pick(split, 'bob')
  const v = await split.inputValue('#identifierId')
  return v === 'bob' || 'value=' + v
})
await split.click('#next')
await sleep(1500)
await step(
  'step 2 (form swapped, no page load): the icon follows to the password field, the old one is gone',
  async () => (await icons(split)) === 1 || 'icons=' + (await icons(split))
)
await step('step 2: bob (chosen on step 1) is first and marked', async () => {
  const n = await names(split)
  return (n[0] === 'bob' && /last used/.test(n[1])) || JSON.stringify(n)
})
await step('step 2: clicking bob fills his password', async () => {
  await pick(split, 'bob')
  const v = await split.inputValue('#pw')
  return v === 'b0b-pw' || 'value=' + v
})
await step('step 2: no password was filled before the click', async () => {
  const p2 = await open(SITE + '/split', 'split2')
  await sleep(2000)
  await p2.click('#next')
  await sleep(1200)
  const v = await p2.inputValue('#pw')
  await p2.close()
  return v === '' || 'prefilled=' + v
})

const full = await open(SITE + '/full', 'full')
await sleep(2500)
await step(
  'single-page form: one icon, on the password field only (as before)',
  async () => (await icons(full)) === 1 || 'icons=' + (await icons(full))
)
await step(
  'single-page form: the dropdown still fills username and password',
  async () => {
    await names(full)
    await pick(full, 'alice')
    return (
      ((await full.inputValue('#username')) === 'alice' &&
        (await full.inputValue('#pw')) === 's3cret') ||
      'u=' + (await full.inputValue('#username'))
    )
  }
)

const news = await open(
  'http://localhost:' + new URL(SITE).port + '/news',
  'news'
)
await sleep(2500)
await step(
  'a site without secrets (email field): no icon',
  async () => (await icons(news)) === 0 || 'icons=' + (await icons(news))
)

await step(
  'has_credentials_for_page: true for the site, false for another host, locked answer when locked',
  async () => {
    const t = await sw.evaluate(() => hasCredentialsForPage('www.127.0.0.1'))
    const f = await sw.evaluate(() => hasCredentialsForPage('news.example'))
    await sw.evaluate(async () => {
      const rec = await createPinRecord('4821')
      await chrome.storage.local.set({ pinHash: rec })
      await chrome.storage.session.remove('pinUnlockedUntil')
    })
    const l = await sw.evaluate(() => hasCredentialsForPage('127.0.0.1'))
    await sw.evaluate(() => chrome.storage.local.remove('pinHash'))
    return (t === true && f === false && l === 'locked') || `${t} ${f} ${l}`
  }
)
await step(
  'a key that is not a valid pattern does not break the host check',
  async () => {
    const r = await sw.evaluate(() => [
      keyMatchesHost('foo(', 'foo('),
      keyMatchesHost('foo(', 'bar'),
      keyMatchesHost('127.0.0.1', '127.0.0.1'),
    ])
    return (
      (r[0] === true && r[1] === false && r[2] === true) || JSON.stringify(r)
    )
  }
)
await step(
  'auto-login on: choosing bob from the icon fills the username and presses Next',
  async () => {
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: true }))
    const a = await open(SITE + '/split', 'auto-icon')
    await sleep(2000)
    await names(a)
    await pick(a, 'bob')
    await sleep(1500)
    const moved = (await a.locator('#pw').count()) === 1
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: false }))
    return moved || 'icon did not press Next'
  }
)
await step(
  'auto-login off: the icon only fills, the page stays on step 1',
  async () => {
    const a = await open(SITE + '/split', 'noauto-icon')
    await sleep(2000)
    await names(a)
    await pick(a, 'bob')
    await sleep(1200)
    const pw = await a.locator('#pw').count()
    const v = await a.inputValue('#identifierId').catch(() => 'gone')
    return (pw === 0 && v === 'bob') || 'pw=' + pw + ' value=' + v
  }
)
await step(
  'auto-login on step 2: fills the password and presses Next (no form, empty submit button)',
  async () => {
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: true }))
    const a = await open(SITE + '/split', 'auto-pw')
    await sleep(2000)
    await a.click('#next')
    await sleep(1500)
    await names(a)
    await pick(a, 'bob')
    await sleep(1500)
    const v = await a.inputValue('#pw')
    const t = await a.title()
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: false }))
    return (v === 'b0b-pw' && t === 'signed') || 'value=' + v + ' title=' + t
  }
)
await step(
  'auto-login on: the password follows on step 2 without another click',
  async () => {
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: true }))
    const a = await open(SITE + '/split', 'follow')
    await sleep(2000)
    await names(a)
    await pick(a, 'bob')
    await sleep(3000)
    const v = await a.inputValue('#pw').catch(() => 'gone')
    const t = await a.title()
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: false }))
    return (v === 'b0b-pw' && t === 'signed') || 'value=' + v + ' title=' + t
  }
)
await step('auto-login on, nothing chosen: step 2 stays empty', async () => {
  await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: true }))
  const a = await open(SITE + '/split', 'nochoice')
  await sleep(2000)
  await a.click('#next')
  await sleep(3000)
  const v = await a.inputValue('#pw').catch(() => 'gone')
  await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: false }))
  return v === '' || 'value=' + v
})
await step('auto-login off: the password does not follow', async () => {
  const a = await open(SITE + '/split', 'follow-off')
  await sleep(2000)
  await names(a)
  await pick(a, 'bob')
  await sleep(1500)
  await a.click('#next').catch(() => {})
  await sleep(2500)
  const v = await a.inputValue('#pw').catch(() => 'gone')
  return v === '' || 'value=' + v
})
await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join(' | ')
)
await step(
  'no service worker errors',
  async () => swErrors.length === 0 || swErrors.join(' | ')
)
await step(
  'auto-login on step 1: choosing bob fills the username and presses Next',
  async () => {
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: true }))
    const a = await open(SITE + '/split', 'auto')
    await sleep(2000)
    await a.bringToFront()
    await sw.evaluate(async () => {
      const [t] = await chrome.tabs.query({
        active: true,
        url: '*://127.0.0.1/*',
      })
      await chrome.tabs.sendMessage(t.id, {
        message: 'fill_creds',
        username: 'bob',
        password: 'b0b-pw',
        isUserTriggered: true,
        autoLogin: true,
      })
    })
    await sleep(1500)
    const moved = (await a.locator('#pw').count()) === 1
    await sw.evaluate(() => chrome.storage.sync.set({ autoLogin: false }))
    return moved || 'did not reach step 2'
  }
)
await finish()
