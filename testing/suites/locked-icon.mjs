// A locked extension still offers the icon on a split login (#41).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { step, sleep, sw, SITE, open, listCount, names, icons, finish } = env
await sw.evaluate(async () => {
  const rec = await createPinRecord('4821')
  await chrome.storage.local.set({ pinHash: rec })
  await chrome.storage.session.remove('pinUnlockedUntil')
})
const listsBefore = listCount()
await step(
  'locked: has_credentials_for_page answers "locked", not a secret name',
  async () =>
    (await sw.evaluate(() => hasCredentialsForPage('127.0.0.1'))) === 'locked'
)
const split = await open(SITE + '/split', 'split')
await sleep(2500)
await step(
  'locked, split login step 1: the icon is offered',
  async () => (await icons(split)) === 1 || 'icons=' + (await icons(split))
)
await step(
  'locked: the list shows the unlock hint and no account',
  async () => {
    const n = await names(split)
    return (n.length === 1 && /locked/i.test(n[0])) || JSON.stringify(n)
  }
)
await step(
  'locked: no request to Vault was made',
  async () =>
    listCount() === listsBefore || `LIST ${listsBefore} -> ${listCount()}`
)
await step(
  'locked, single page: icon still on the password field',
  async () => {
    const f = await open(SITE + '/full', 'full')
    await sleep(2000)
    const n = await icons(f)
    await f.close()
    return n === 1 || 'icons=' + n
  }
)
const news = await open(
  'http://localhost:' + new URL(SITE).port + '/news',
  'news'
)
await sleep(2500)
console.log('INFO  locked, non-login email form icons =', await icons(news))
await sw.evaluate(async () => {
  await chrome.storage.local.remove('pinHash')
})
const un = await open(SITE + '/split', 'unlocked')
await sleep(2500)
await step(
  'no PIN set: split login unchanged (icon, accounts listed)',
  async () => {
    const n = await names(un)
    return ((await icons(un)) === 1 && n[0] === 'alice') || JSON.stringify(n)
  }
)
await finish()
