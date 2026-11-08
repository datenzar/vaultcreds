// Settings are grouped into an accordion with one group open at a time (#55).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { step, sleep, sw, extId, pageErrors, open, shot, finish } = env
const IDS = {
  general: ['setting-popup-timeout', 'setting-dark-theme'],
  autofill: [
    'setting-autofill-delay',
    'setting-quickfill-enabled',
    'setting-fill-toast',
  ],
  saving: [
    'setting-save-banner',
    'setting-banner-timeout',
    'setting-default-subpath',
  ],
  security: [
    'pin-new',
    'pin-repeat',
    'pin-enable-btn',
    'pin-status-text',
    'setting-pin-unlock-seconds',
    'setting-clipboard-clear',
    'setting-clipboard-timeout',
  ],
  data: ['export-csv-btn', 'import-csv-btn', 'import-csv-input'],
}
const SET = `chrome-extension://${extId}/settings.html`
const state = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('.settings-group')].map((g) => [
      g.dataset.group,
      g.querySelector('button').getAttribute('aria-expanded'),
      !g.querySelector('.settings-group__body').hidden,
    ])
  )
const openOnes = async (p) =>
  (await state(p)).filter((x) => x[1] === 'true').map((x) => x[0])
const bodyVisible = async (p) =>
  (await state(p)).filter((x) => x[2]).map((x) => x[0])

let pg = await open(SET, 'settings')
await sleep(1200)
await step(
  'first visit: only "General" is open',
  async () =>
    JSON.stringify(await openOnes(pg)) === '["general"]' ||
    JSON.stringify(await state(pg))
)
await step(
  'aria-expanded matches the visible body for every group',
  async () =>
    JSON.stringify(await bodyVisible(pg)) === '["general"]' ||
    JSON.stringify(await bodyVisible(pg))
)
await step(
  'every setting is in the expected group, none lost or duplicated',
  async () => {
    for (const [g, ids] of Object.entries(IDS))
      for (const id of ids) {
        const ok = await pg.evaluate(
          ([g, id]) =>
            document.querySelector(`[data-group="${g}"] #${id}`) !== null &&
            document.querySelectorAll('#' + id).length === 1,
          [g, id]
        )
        if (!ok) return `${id} not in ${g}`
      }
    return true
  }
)
await step(
  'click "Autofill": it opens and "General" closes (one open)',
  async () => {
    await pg.click('#header-autofill')
    return (
      JSON.stringify(await openOnes(pg)) === '["autofill"]' ||
      JSON.stringify(await openOnes(pg))
    )
  }
)
await step('click the open group again: all closed', async () => {
  await pg.click('#header-autofill')
  return (
    ((await openOnes(pg)).length === 0 &&
      (await bodyVisible(pg)).length === 0) ||
    JSON.stringify(await state(pg))
  )
})
await step(
  'keyboard: Enter on a focused header opens it, Space closes it',
  async () => {
    await pg.focus('#header-saving')
    await pg.keyboard.press('Enter')
    const a = JSON.stringify(await openOnes(pg))
    await pg.keyboard.press('Space')
    const b = (await openOnes(pg)).length
    return (a === '["saving"]' && b === 0) || `${a} ${b}`
  }
)
await pg.click('#header-security')
await sleep(300)
await pg.reload()
await sleep(1200)
await step(
  'the last open group is remembered after a reload',
  async () =>
    JSON.stringify(await openOnes(pg)) === '["security"]' ||
    JSON.stringify(await openOnes(pg))
)
await pg.click('#header-security')
await pg.reload()
await sleep(1200)
await step(
  '"all closed" is remembered too (not reset to General)',
  async () =>
    (await openOnes(pg)).length === 0 || JSON.stringify(await openOnes(pg))
)
await step('an unknown stored group falls back to General', async () => {
  await sw.evaluate(() =>
    chrome.storage.local.set({ settingsOpenGroup: 'nonsense' })
  )
  await pg.reload()
  await sleep(1200)
  return (
    JSON.stringify(await openOnes(pg)) === '["general"]' ||
    JSON.stringify(await openOnes(pg))
  )
})

// saving still works and the notice is at the very top
await pg.click('#header-autofill')
await sleep(200)
await pg.evaluate(() => chrome.storage.sync.remove('fillToast'))
await pg.click('#setting-fill-toast', { force: true }).catch(() => {})
await pg
  .locator('#setting-fill-toast')
  .evaluate((el) => {
    if (el.checked) el.click()
  })
  .catch(() => {})
await sleep(250)
const box = await pg.locator('#save-indicator').boundingBox()
const vis = await pg.locator('#save-indicator').evaluate((el) => ({
  cls: el.className,
  top: el.getBoundingClientRect().top,
  op: getComputedStyle(el).opacity,
  pos: getComputedStyle(el).position,
}))
console.log('INFO  indicator', JSON.stringify(vis), JSON.stringify(box))
await step(
  'changing a setting saves it',
  async () =>
    (await sw.evaluate(() => chrome.storage.sync.get('fillToast')))
      .fillToast === false ||
    JSON.stringify(
      await sw.evaluate(() => chrome.storage.sync.get('fillToast'))
    )
)
await step(
  '"Saved" is shown fixed at the very top of the window',
  async () =>
    (vis.cls.includes('visible') && vis.pos === 'fixed' && vis.top >= 60) ||
    JSON.stringify(vis)
)
const hdr = await pg
  .locator('.header')
  .evaluate((el) => el.getBoundingClientRect().bottom)
await step(
  '"Saved" does not cover the header menu',
  async () => box.y >= hdr || JSON.stringify({ box, hdr })
)
await sleep(2000)
await step(
  '"Saved" goes away again',
  async () =>
    (await pg
      .locator('#save-indicator')
      .evaluate((el) => !el.classList.contains('visible'))) || 'still visible'
)
// Scroll: with one group open the page fits, no horizontal scroll
await pg.setViewportSize({ width: 600, height: 700 })
await pg.click('#header-security')
await sleep(300)
await step(
  'no horizontal scroll with the biggest group open',
  async () =>
    (await pg.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    )) || 'horizontal overflow'
)
await shot(pg, 'acc-security.png', { fullPage: true })
await pg.click('#header-general')
await sleep(200)
await pg.hover('#header-autofill')
await sleep(400)
await step(
  'hover: golden tint like on the About page, icon fully opaque',
  async () => {
    const r = await pg.locator('#header-autofill').evaluate((el) => ({
      bg: getComputedStyle(el).backgroundColor,
      color: getComputedStyle(el).color,
      op: getComputedStyle(el.querySelector('svg')).opacity,
    }))
    return (/212, 175, 55/.test(r.bg) && r.op === '1') || JSON.stringify(r)
  }
)
await step(
  'every group has an icon before its name',
  async () =>
    (await pg.locator('.settings-group__name svg').count()) === 5 ||
    'icons=' + (await pg.locator('.settings-group__name svg').count())
)
await shot(pg, 'acc-general.png', { fullPage: true })
await pg.evaluate(() => document.body.classList.add('dark-theme'))
await sleep(200)
await shot(pg, 'acc-dark.png', { fullPage: true })
await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join(';')
)
await finish()
