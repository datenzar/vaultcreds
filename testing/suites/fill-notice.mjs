// The fill notice after a fill (#41). The notice lives in a closed shadow root, so the test runs on a copy of the extension where the root is open.
import { createEnv, copyWithOpenShadowRoots, LOGIN_PAGES } from '../lib/env.mjs'

// The notice lives in a closed shadow root: the test looks into an open copy
const env = await createEnv({
  dist: copyWithOpenShadowRoots(process.argv[2]),
  listing: { '': ['main/'], main: ['127.0.0.1', 'localhost'] },
  pages: LOGIN_PAGES,
})
const { step, sleep, sw, SITE, pageErrors, open, shot, finish } = env
await open(SITE + '/', 'site')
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

const toastText = (p) =>
  p.evaluate(
    () =>
      document
        .getElementById('vaultcreds-toast')
        ?.shadowRoot?.querySelector('[role=status]')?.textContent ?? null
  )
const setSync = (o) => sw.evaluate((o) => chrome.storage.sync.set(o), o)
const pick = async (p, u) => {
  await names(p)
  await env.pick(p, u)
  await sleep(700)
}
const nonav = await open(SITE + '/nonav', 'nonav')
await sleep(1500)

await step('after a fill: "Filled: alice" appears', async () => {
  await pick(nonav, 'alice')
  const t = await toastText(nonav)
  return t === 'Filled: alice' || String(t)
})
await step(
  'the toast ignores the mouse and does not push the page',
  async () => {
    const r = await nonav.evaluate(() => {
      const h = document.getElementById('vaultcreds-toast')
      const cs = getComputedStyle(h)
      return [cs.pointerEvents, cs.position]
    })
    return (r[0] === 'none' && r[1] === 'fixed') || JSON.stringify(r)
  }
)
await shot(nonav, 'toast-light.png', {
  clip: { x: 0, y: 0, width: 1280, height: 720 },
})
await step('it disappears by itself', async () => {
  await sleep(3200)
  return (await toastText(nonav)) === null || 'still there'
})
await step('the password is never shown', async () => {
  await pick(nonav, 'alice')
  const t = await toastText(nonav)
  const html = await nonav.evaluate(
    () => document.getElementById('vaultcreds-toast').outerHTML
  )
  return (t && !t.includes('s3cret') && !html.includes('s3cret')) || String(t)
})
await setSync({ darkTheme: true })
await nonav.evaluate(() =>
  document.getElementById('vaultcreds-toast')?.remove()
)
await pick(nonav, 'bob')
await step('dark theme: the toast follows it', async () => {
  const bg = await nonav.evaluate(
    () =>
      getComputedStyle(
        document
          .getElementById('vaultcreds-toast')
          .shadowRoot.querySelector('[role=status]')
      ).backgroundColor
  )
  return bg === 'rgb(30, 35, 48)' || bg
})
await shot(nonav, 'toast-dark.png', {
  clip: { x: 0, y: 0, width: 1280, height: 720 },
})
await setSync({ darkTheme: false, autoLogin: true })
await nonav.evaluate(() => {
  document.getElementById('vaultcreds-toast')?.remove()
  window.__submitted = 0
})
await names(nonav)
await env.pick(nonav, 'alice')
await sleep(900)
await step(
  'Auto login: "Filled: alice · Sign in pressed" and the button was pressed',
  async () => {
    const t = await toastText(nonav)
    const sub = await nonav.evaluate(() => window.__submitted)
    return (
      (t === 'Filled: alice · Sign in pressed' && sub === 1) || String(t) + sub
    )
  }
)
await setSync({ autoLogin: false, fillToast: false })
await nonav.evaluate(() =>
  document.getElementById('vaultcreds-toast')?.remove()
)
await pick(nonav, 'alice')
await step(
  'switched off in Settings: no toast',
  async () => (await toastText(nonav)) === null || 'toast shown'
)
await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join('|')
)
await finish()
