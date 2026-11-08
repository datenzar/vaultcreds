// A failed token renewal shows a badge and a warning (#44).
import { createEnv } from '../lib/env.mjs'

let vaultOk = false
const env = await createEnv({
  sync: { secrets: [] },
  local: { vaultToken: 'tok-secret-123' },
  routes: ({ path: pathname, json }) => {
    if (!pathname.includes('lookup-self')) return false
    if (vaultOk) json(200, { data: { ttl: 7200 } })
    else json(403, { errors: ['permission denied'] })
    return true
  },
})
const { sleep, ctx, sw, SITE, finish, log: ok, extId: id } = env
const tab = await ctx.newPage()
await tab.goto(SITE + '/')
await sleep(800)
const tabId = async () =>
  (await sw.evaluate((u) => chrome.tabs.query({ url: u }), SITE + '/*'))[0].id
const badge = async () => {
  const t = await tabId()
  return sw.evaluate((t) => chrome.action.getBadgeText({ tabId: t }), t)
}
const color = async () => {
  const t = await tabId()
  return JSON.stringify(
    await sw.evaluate(
      (t) => chrome.action.getBadgeBackgroundColor({ tabId: t }),
      t
    )
  )
}
const flag = () =>
  sw
    .evaluate(() => chrome.storage.session.get('tokenRenewFailed'))
    .then((r) => r.tokenRenewFailed)
const popupWarn = async () => {
  const p = await ctx.newPage()
  await p.goto(`chrome-extension://${id}/popup.html`)
  await sleep(1500)
  const v = await p.locator('#token-warning').evaluate((e) => ({
    shown: getComputedStyle(e).display !== 'none',
    text: e.innerText,
    href: e.querySelector('a')?.getAttribute('href'),
  }))
  await p.close()
  await tab.bringToFront()
  return v
}

vaultOk = true
await sw.evaluate(() => renewToken())
ok(
  !(await flag()) && (await badge()) !== '!',
  'healthy renewal: no flag, no warning badge',
  await badge()
)
ok(!(await popupWarn()).shown, 'healthy: popup shows no warning')

vaultOk = false
await sw.evaluate(() => renewToken())
await sleep(1000)
ok(Boolean(await flag()), 'failed renewal sets the flag')
ok(
  (await badge()) === '!' && (await color()) === '[255,0,0,255]',
  'failed renewal: red "!" on the tab',
  (await badge()) + (await color())
)
const w = await popupWarn()
ok(
  w.shown && /could not be renewed/.test(w.text) && w.href === '/options.html',
  'popup explains it and links to log in again',
  JSON.stringify(w)
)
ok(
  !JSON.stringify(w).includes('tok-secret-123') &&
    !(await sw
      .evaluate(() => chrome.storage.session.get('tokenRenewFailed'))
      .then((r) => JSON.stringify(r).includes('tok-secret'))),
  'no token value is shown or stored in the flag'
)

await tab.goto(SITE + '/two')
await sleep(1200)
ok((await badge()) === '!', 'the "!" survives navigation', await badge())

await sw.evaluate(() =>
  chrome.storage.local.set({
    pinHash: { salt: 'AAAA', iterations: 1, hash: 'AAAA' },
  })
)
await sleep(800)
ok((await badge()) === '!', 'the error wins over the lock badge', await badge())

vaultOk = true
await sw.evaluate(() => renewToken())
await sleep(1200)
ok(!(await flag()), 'successful renewal clears the flag')
ok(
  (await badge()) === '🔒',
  'then the lock badge shows again (PIN set, locked)',
  await badge()
)
await sw.evaluate(() => chrome.storage.local.remove('pinHash'))
await sleep(800)
ok(
  (await badge()) !== '!' && (await badge()) !== '🔒',
  'badge is clean when healthy and unlocked',
  await badge()
)
ok(!(await popupWarn()).shown, 'popup warning is gone')

vaultOk = false
await sw.evaluate(() => renewToken())
await sleep(800)
ok(Boolean(await flag()), 'failure again')
await sw.evaluate(() => chrome.storage.local.set({ vaultToken: 'new-token' }))
await sleep(1000)
ok(
  !(await flag()) && (await badge()) !== '!',
  'a new login clears the failure and the badge',
  await badge()
)
await finish()
