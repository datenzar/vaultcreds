// The locked hint opens the popup, or stays a hint (#39).
import { createEnv, LOGIN_PAGES } from '../lib/env.mjs'

const env = await createEnv({
  listing: { '': ['main/'], main: ['127.0.0.1', 'localhost'] },
  pages: LOGIN_PAGES,
})
const { step, sleep, sw, SITE, pageErrors, open, lockNow, pinSend, finish } =
  env
const pg = await open(SITE + '/', 'site')
await sleep(1500)
const names = async (p) => {
  await p.evaluate(() =>
    document.getElementById('vc-quickfill-dropdown')?.remove()
  )
  const t = await clickQuickFill(p)
  return t.split('\n').filter(Boolean)
}
const clickQuickFill = async (p) => {
  await p.evaluate(() =>
    document.querySelector('div[style*="2147483646"]')?.click()
  )
  await sleep(1500)
  return p.evaluate(
    () => document.getElementById('vc-quickfill-dropdown')?.innerText || ''
  )
}

const stub = (mode) =>
  sw.evaluate((mode) => {
    globalThis.__calls = 0
    chrome.action.openPopup = async () => {
      globalThis.__calls++
      if (mode === 'fail') throw new Error('no window')
    }
  }, mode)
const calls = () => sw.evaluate(() => globalThis.__calls)
const dropText = (p) =>
  p.evaluate(
    () => document.getElementById('vc-quickfill-dropdown')?.innerText || ''
  )
const dropEl = (p) =>
  p.evaluate(() => !!document.getElementById('vc-quickfill-dropdown'))
await pinSend({ type: 'pin_set', pin: '1234' })
await lockNow()
await sleep(500)

await stub('ok')
await names(pg)
await step(
  'locked: the message invites to click and is a clickable hint',
  async () => {
    const t = await dropText(pg)
    const css = await pg.evaluate(
      () =>
        getComputedStyle(document.querySelector('#vc-quickfill-dropdown > div'))
          .cursor
    )
    return (
      (/locked/.test(t) && /Click here/.test(t) && css === 'pointer') || t + css
    )
  }
)
await step(
  'clicking it asks the extension to open the popup, and the list closes',
  async () => {
    await pg.evaluate(() =>
      document.querySelector('#vc-quickfill-dropdown > div').click()
    )
    await sleep(800)
    return (
      ((await calls()) === 1 && !(await dropEl(pg))) ||
      (await calls()) + ' ' + (await dropEl(pg))
    )
  }
)
await stub('fail')
await names(pg)
await step(
  'popup cannot be opened: the old text stays as a fallback',
  async () => {
    await pg.evaluate(() =>
      document.querySelector('#vc-quickfill-dropdown > div').click()
    )
    await sleep(800)
    const t = await dropText(pg)
    const css = await pg.evaluate(
      () =>
        getComputedStyle(document.querySelector('#vc-quickfill-dropdown > div'))
          .cursor
    )
    return (
      (/Click the extension icon and enter the PIN/.test(t) &&
        css !== 'pointer' &&
        (await dropEl(pg)) &&
        (await calls()) === 1) ||
      t + css + (await calls())
    )
  }
)
await step(
  'no PIN or secret is sent to the page: the page only sees the hint text',
  async () => {
    const html = await pg.evaluate(() => document.documentElement.outerHTML)
    return (
      (!html.includes('1234') &&
        !/tok|s3cret|alice/.test(await dropText(pg))) ||
      'leak'
    )
  }
)
await step('unlocked again: the list works as before', async () => {
  await pinSend({ type: 'pin_unlock', pin: '1234' })
  await sleep(500)
  const n = await names(pg)
  return (
    (n.includes('alice') && !n.some((x) => /locked/.test(x))) ||
    JSON.stringify(n)
  )
})
await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join('|')
)
await finish()
