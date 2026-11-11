// The account used last on a site is listed first (#11).
import { createEnv, LOGIN_PAGES } from '../lib/env.mjs'

const env = await createEnv({
  listing: { '': ['main/'], main: ['127.0.0.1', 'localhost'] },
  pages: LOGIN_PAGES,
})
const {
  step,
  sleep,
  sw,
  extId,
  SITE,
  swErrors,
  pageErrors,
  open,
  local,
  openPopupOver,
  finish,
} = env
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
// A real mouse click: a click made by a script is ignored on purpose
const pickInDropdown = async (p, user) => {
  const box = await p.evaluate((u) => {
    const el = [
      ...document.querySelectorAll('#vc-quickfill-dropdown > div'),
    ].find((d) => d.innerText.startsWith(u))
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, user)
  if (box) await p.mouse.click(box.x, box.y)
  await sleep(800)
}
const lastUsed = async () => (await local('lastUsed')).lastUsed || {}

await step('no history: both accounts listed, none marked', async () => {
  const n = await names(pg)
  return (
    (n[0] === 'alice' &&
      n.includes('bob') &&
      !n.some((x) => /last used/.test(x))) ||
    JSON.stringify(n)
  )
})
await step(
  'picking bob in the dropdown stores host -> secret + login',
  async () => {
    await pickInDropdown(pg, 'bob')
    const l = await lastUsed()
    return l['127.0.0.1']?.id === 'main/127.0.0.1#bob' || JSON.stringify(l)
  }
)
await step(
  'next visit: bob is first and marked "last used", alice follows',
  async () => {
    const n = await names(pg)
    return (
      (n[0] === 'bob' && /last used/.test(n[1]) && n.includes('alice')) ||
      JSON.stringify(n)
    )
  }
)
await step('picking alice moves alice to the top', async () => {
  await pickInDropdown(pg, 'alice')
  const n = await names(pg)
  return (n[0] === 'alice' && /last used/.test(n[1])) || JSON.stringify(n)
})
await step('popup: the last used secret is first with a badge', async () => {
  const p = await openPopupOver(pg)
  await sleep(2000)
  const items = await p.locator('#resultList li').allInnerTexts()
  const badge = await p.locator('#resultList li .last-used').count()
  const ok =
    items.length === 2 &&
    /alice/.test(items[0]) &&
    /last used/.test(items[0]) &&
    badge === 1
  await p.close()
  return ok || JSON.stringify(items) + ' badges=' + badge
})
await step(
  'popup: filling with bob stores bob and he moves to the top',
  async () => {
    const p = await openPopupOver(pg)
    await sleep(2000)
    await p
      .locator('#resultList li', { hasText: 'bob' })
      .locator('button.list__item-primary-content')
      .click()
      .catch(() => {})
    await sleep(1000)
    const l = await lastUsed()
    await p.close().catch(() => {})
    const n = await names(pg)
    return (
      (l['127.0.0.1']?.id === 'main/127.0.0.1#bob' && n[0] === 'bob') ||
      JSON.stringify(l) + JSON.stringify(n)
    )
  }
)
await step(
  'popup search does not reorder (no badge while searching)',
  async () => {
    const p = await openPopupOver(pg)
    await sleep(2000)
    await p.fill('#vault-search', 'a')
    await sleep(900)
    const badge = await p.locator('#resultList li .last-used').count()
    await p.close()
    return badge === 0 || 'badge=' + badge
  }
)
const pg2 = await open(
  'http://localhost:' + new URL(SITE).port + '/',
  'localhost'
)
await sleep(1500)
await step('another host is not affected (own order, no mark)', async () => {
  const n = await names(pg2)
  return (
    (n[0] === 'carol' &&
      n.includes('dave') &&
      !n.some((x) => /last used/.test(x))) ||
    JSON.stringify(n)
  )
})
await step('each host has its own entry', async () => {
  await pickInDropdown(pg2, 'dave')
  const l = await lastUsed()
  return (
    (l['localhost']?.id === 'main/localhost#dave' &&
      l['127.0.0.1']?.id === 'main/127.0.0.1#bob') ||
    JSON.stringify(l)
  )
})
await step(
  'a vanished secret does not break the list or mark anything',
  async () => {
    await sw.evaluate(() =>
      chrome.storage.local.set({
        lastUsed: { '127.0.0.1': { id: 'main/gone#nobody', at: Date.now() } },
      })
    )
    const n = await names(pg)
    return (
      (n.includes('alice') &&
        n.includes('bob') &&
        !n.some((x) => /last used/.test(x))) ||
      JSON.stringify(n)
    )
  }
)
await step(
  'only host, secret path, login and time are stored (no password)',
  async () => {
    await pickInDropdown(pg, 'bob')
    const raw = JSON.stringify(await lastUsed())
    return (
      !/b0b-pw|s3cret|pc|pd/.test(raw.replace(/localhost|127\.0\.0\.1/g, '')) ||
      raw
    )
  }
)
await step('history is capped at 200 hosts (oldest dropped)', async () => {
  await sw.evaluate(async () => {
    for (let i = 0; i < 205; i++)
      await setLastUsedId('h' + i + '.example', 'x#y')
  })
  const l = await lastUsed()
  return (
    (Object.keys(l).length === 200 && l['h204.example'] && !l['h0.example']) ||
    String(Object.keys(l).length)
  )
})
await step('a non-string host or id is ignored', async () => {
  const r = await sw.evaluate(() =>
    handleLastUsedMessage({ type: 'last_used_set', hostname: 5, id: {} })
  )
  return r === null || JSON.stringify(r)
})
await step('locked (PIN on): nothing is remembered or returned', async () => {
  await sw.evaluate(async () => {
    const rec = await createPinRecord('4821')
    await chrome.storage.local.set({ pinHash: rec })
    await chrome.storage.session.remove('pinUnlockedUntil')
  })
  const g = await sw.evaluate(() =>
    handleLastUsedMessage({ type: 'last_used_get', hostname: '127.0.0.1' })
  )
  const s = await sw.evaluate(() =>
    handleLastUsedMessage({
      type: 'last_used_set',
      hostname: 'locked.example',
      id: 'a#b',
    })
  )
  await sw.evaluate(() => chrome.storage.local.remove('pinHash'))
  return (
    (g === null && s === null && !(await lastUsed())['locked.example']) ||
    `${g} ${s}`
  )
})
await step('Logout on the Options page clears the history', async () => {
  const o = await open(`chrome-extension://${extId}/options.html`, 'options')
  await sleep(800)
  await o.evaluate(() => logout())
  await sleep(1200)
  return (
    Object.keys(await lastUsed()).length === 0 ||
    JSON.stringify(Object.keys(await lastUsed()).length)
  )
})
await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join(' | ')
)
await step(
  'no service worker errors',
  async () => swErrors.length === 0 || swErrors.join(' | ')
)
await finish()
