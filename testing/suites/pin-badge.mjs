// The lock badge follows the PIN state without a reload (#52, #53).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({
  sync: {
    vaultAddress: 'http://127.0.0.1:1',
    pinUnlockSeconds: 10,
    secrets: [],
  },
  local: { vaultToken: 't' },
})
const { sleep, ctx, sw, SITE, finish, log: ok, extId: id } = env
const base = SITE
const ext_pg = await ctx.newPage()
await ext_pg.goto(`chrome-extension://${id}/options.html`)
const msg = (m) => ext_pg.evaluate((m) => chrome.runtime.sendMessage(m), m)
const tabPg = await ctx.newPage()
await tabPg.goto(base + '/a')
await sleep(800)
const tabId = async () =>
  (await sw.evaluate((u) => chrome.tabs.query({ url: u }), base + '/*'))[0].id
const color = async () => {
  const t = await tabId()
  return JSON.stringify(
    await sw.evaluate(
      (t) => chrome.action.getBadgeBackgroundColor({ tabId: t }),
      t
    )
  )
}
await sw.evaluate(() =>
  chrome.action.setBadgeBackgroundColor({ color: '#FF0000' })
)
const badge = async () => {
  const t = await tabId()
  return sw.evaluate((t) => chrome.action.getBadgeText({ tabId: t }), t)
}
ok((await msg({ type: 'pin_set', pin: '1234' })).ok, 'PIN set (unlocked)')
await sleep(800)
ok((await badge()) !== '🔒', 'unlocked: no lock badge', await badge())
await msg({ type: 'pin_lock' })
await sleep(800)
ok(
  (await badge()) === '🔒',
  'lock now: badge appears without reload',
  await badge()
)
ok(
  (await color()) === '[0,0,0,0]',
  'lock badge is transparent whatever the global colour is',
  await color()
)
await tabPg.goto(base + '/b')
await sleep(1000)
ok((await badge()) === '🔒', 'badge survives navigation', await badge())
await tabPg.evaluate(() => history.pushState({}, '', '/spa'))
await sleep(800)
ok((await badge()) === '🔒', 'badge survives SPA navigation', await badge())
ok((await msg({ type: 'pin_unlock', pin: '1234' })).ok, 'unlock')
await sleep(1200)
ok(
  (await badge()) !== '🔒',
  'unlock: badge removed without reload',
  await badge()
)
ok(
  (await color()) === '[28,152,237,255]',
  'after unlock the tab has the normal blue again',
  await color()
)
await sleep(11500)
ok(
  (await badge()) === '🔒',
  'auto lock expiry: badge appears without reload',
  await badge()
)
await msg({ type: 'pin_disable', currentPin: '1234' })
await sleep(1000)
ok((await badge()) !== '🔒', 'PIN disabled: badge removed', await badge())
await finish()
