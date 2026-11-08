// The popup shows the time left of the PIN unlock and locks itself (#43).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { step, sleep, ctx, sw, extId, finish } = env
const pinSend = (msg) =>
  sw.evaluate(
    (m) => handlePinMessage(m, { url: chrome.runtime.getURL('popup.html') }),
    msg
  )
const openPopup = async () => {
  const p = await ctx.newPage()
  await p.goto(`chrome-extension://${extId}/popup.html`)
  await sleep(1800)
  return p
}
const label = (p) => p.locator('#lock-now').innerText()
const secondsOf = (t) => {
  const m = /(\d+):(\d\d)/.exec(t)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

const noPin = await openPopup()
await step(
  'no PIN: no lock button and no countdown',
  async () => !(await noPin.locator('#lock-now').isVisible()) || 'visible'
)

await sw.evaluate(() => chrome.storage.sync.set({ pinUnlockSeconds: 120 }))
await pinSend({ type: 'pin_set', pin: '4821' })
const p1 = await openPopup()
const t1 = await label(p1)
await step(
  'PIN on: the button shows the time left',
  async () =>
    (/^🔒 Lock now · \d+:\d\d$/.test(t1.trim()) &&
      secondsOf(t1) > 100 &&
      secondsOf(t1) <= 120) ||
    t1
)
await sleep(3200)
const t2 = await label(p1)
await step(
  'the countdown goes down every second',
  async () =>
    (secondsOf(t1) - secondsOf(t2) >= 2 &&
      secondsOf(t1) - secondsOf(t2) <= 5) ||
    `${t1} -> ${t2}`
)
await step('the time left matches pinUnlockedUntil', async () => {
  const until = (
    await sw.evaluate(() => chrome.storage.session.get('pinUnlockedUntil'))
  ).pinUnlockedUntil
  const left = Math.round((until - Date.now()) / 1000)
  return (
    Math.abs(left - secondsOf(await label(p1))) <= 2 ||
    `${left} vs ${await label(p1)}`
  )
})
await p1.click('#lock-now')
await sleep(1300)
await step(
  'Lock now still locks at once',
  async () => (await p1.locator('.pin-overlay').isVisible()) || 'no overlay'
)

await sw.evaluate(() => chrome.storage.sync.set({ pinUnlockSeconds: 10 }))
await pinSend({ type: 'pin_unlock', pin: '4821' })
const p2 = await openPopup()
await step(
  'a short unlock time shows 0:0x and the popup locks itself at 0:00',
  async () => {
    const first = secondsOf(await label(p2))
    await sleep(11000)
    return (
      (first <= 10 && (await p2.locator('.pin-overlay').isVisible())) ||
      `first=${first} overlay=${await p2.locator('.pin-overlay').isVisible()}`
    )
  }
)
await finish()
