// The optional PIN lock (#8).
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
  listCount,
  lockNow,
  unlockedUntil,
  pinSend,
  finish,
} = env
const site1 = await open(SITE + '/', 'site')
await sleep(1500)

// ===== 1. no PIN: everything as before
await step('no PIN: popup lists the credentials as before', async () => {
  const p = await openPopupOver(site1)
  await sleep(1500)
  const ok =
    (await p.locator('#resultList li').allInnerTexts()).some((t) =>
      t.includes('alice')
    ) && (await p.locator('.pin-overlay').count()) === 0
  await p.close()
  return ok || 'no list or overlay present'
})

// ===== 2. enable the PIN on the settings page
const settings = await open(
  `chrome-extension://${extId}/settings.html`,
  'settings'
)
await sleep(500)
await settings.click('#header-security')
await sleep(200)
await step(
  'settings: PIN is Off at first',
  async () =>
    (await settings.locator('#pin-form-enable').isVisible()) &&
    !(await settings.locator('#pin-form-manage').isVisible())
)
await step('settings: a short PIN is rejected', async () => {
  await settings.fill('#pin-new', '12')
  await settings.fill('#pin-repeat', '12')
  await settings.click('#pin-enable-btn')
  await sleep(300)
  return (
    /4 to 8 digits/.test(await settings.locator('#pin-feedback').innerText()) &&
    !(await local('pinHash')).pinHash
  )
})
await step('settings: different repeats are rejected', async () => {
  await settings.fill('#pin-new', '4821')
  await settings.fill('#pin-repeat', '4822')
  await settings.click('#pin-enable-btn')
  await sleep(300)
  return (
    /do not match/.test(await settings.locator('#pin-feedback').innerText()) &&
    !(await local('pinHash')).pinHash
  )
})
await step(
  'settings: enabling stores a salted hash, never the PIN',
  async () => {
    await settings.fill('#pin-new', '4821')
    await settings.fill('#pin-repeat', '4821')
    await settings.click('#pin-enable-btn')
    await sleep(1500)
    const { pinHash } = await local('pinHash')
    const everything = JSON.stringify([
      await sw.evaluate(() => chrome.storage.local.get(null)),
      await sw.evaluate(() => chrome.storage.sync.get(null)),
      await sw.evaluate(() => chrome.storage.session.get(null)),
    ])
    return (
      (pinHash &&
        pinHash.salt &&
        pinHash.hash &&
        pinHash.iterations >= 600000 &&
        !everything.includes('4821')) ||
      JSON.stringify(pinHash)
    )
  }
)
await step(
  'settings: after enabling the extension is unlocked for a while',
  async () =>
    (await unlockedUntil()) > Date.now() &&
    (await unlockedUntil()) <= Date.now() + 5 * 60000 + 5000
)
await step(
  'settings: the manage form is shown',
  async () => await settings.locator('#pin-form-manage').isVisible()
)

// ===== 3. locked popup shows nothing and asks Vault for nothing
await lockNow()
const listsBefore = listCount()
const popupLocked = await openPopupOver(site1)
await sleep(1500)
await step(
  'locked popup: only the PIN prompt is visible',
  async () =>
    (await popupLocked.locator('.pin-overlay').isVisible()) &&
    (await popupLocked.locator('#resultList li').count()) === 0
)
await step(
  'locked popup: no request to Vault was made',
  async () =>
    listCount() === listsBefore ||
    `LIST requests ${listsBefore} -> ${listCount()}`
)
await step('locked popup: wrong PIN is refused and counted', async () => {
  await popupLocked.fill('.pin-input', '0000')
  await popupLocked.click('.pin-box .button--primary')
  await sleep(1500)
  return (
    (/Wrong PIN. 4 attempts left/.test(
      await popupLocked.locator('.pin-message').innerText()
    ) &&
      (await popupLocked.locator('#resultList li').count()) === 0) ||
    (await popupLocked.locator('.pin-message').innerText())
  )
})
await step('locked popup: the right PIN opens the list', async () => {
  await popupLocked.fill('.pin-input', '4821')
  await popupLocked.press('.pin-input', 'Enter')
  await sleep(2000)
  return (
    ((await popupLocked.locator('.pin-overlay').count()) === 0 &&
      (await popupLocked.locator('#resultList li').allInnerTexts()).some((t) =>
        t.includes('alice')
      )) ||
    'overlay=' + (await popupLocked.locator('.pin-overlay').count())
  )
})
await step('popup: "Lock now" is shown and locks again', async () => {
  const visible = await popupLocked.locator('#lock-now').isVisible()
  await popupLocked.click('#lock-now')
  await sleep(1200)
  return (
    (visible &&
      (await popupLocked.locator('.pin-overlay').isVisible()) &&
      !((await unlockedUntil()) > Date.now())) ||
    `visible=${visible}`
  )
})
await step(
  'settings value is applied and clamped (3 -> 10 s, 99999 -> 3600 s)',
  async () => {
    const t = async (v) => {
      await sw.evaluate(
        (v) => chrome.storage.sync.set({ pinUnlockSeconds: v }),
        v
      )
      await lockNow()
      await sw.evaluate(() => unlockForConfiguredTime())
      return Math.round(((await unlockedUntil()) - Date.now()) / 1000)
    }
    const a = await t(3),
      b = await t(99999),
      c = await t(30)
    return (
      (a >= 8 && a <= 10 && b >= 3598 && b <= 3600 && c >= 28 && c <= 30) ||
      `got ${a}/${b}/${c}`
    )
  }
)
await step(
  'auto-lock: an OPEN popup locks itself when the time runs out',
  async () => {
    await sw.evaluate(() => chrome.storage.sync.set({ pinUnlockSeconds: 10 }))
    await lockNow()
    const p = await openPopupOver(site1)
    await sleep(1500)
    await p.fill('.pin-input', '4821')
    await p.press('.pin-input', 'Enter')
    await sleep(2000)
    const open =
      (await p.locator('.pin-overlay').count()) === 0 &&
      (await p.locator('#resultList li').count()) > 0
    await sleep(10000)
    const locked =
      (await p.locator('.pin-overlay').isVisible()) &&
      (await p.locator('#resultList li').count()) === 0
    await p.close()
    return (open && locked) || `open=${open} locked=${locked}`
  }
)
await sw.evaluate(() => chrome.storage.sync.remove('pinUnlockSeconds'))
await popupLocked.close()

// ===== 4. the page: quick-fill and the badge
await lockNow()
const site2 = await open(SITE + '/', 'site2')
await sleep(2000)
await step('locked: the badge shows the lock instead of a count', async () => {
  const id = await sw.evaluate(
    async (u) =>
      (await chrome.tabs.query({ url: u + '/*' }))
        .map((t) => t.id)
        .sort((a, b) => b - a)[0],
    SITE
  )
  const badge = await sw.evaluate(
    (id) => chrome.action.getBadgeText({ tabId: id }),
    id
  )
  return badge === '🔒' || 'badge=' + badge
})
const clickQuickFill = async (pg) => {
  await pg.evaluate(() =>
    document.querySelector('div[style*="2147483646"]')?.click()
  )
  await sleep(1500)
  return pg.evaluate(
    () => document.getElementById('vc-quickfill-dropdown')?.innerText || ''
  )
}
await step(
  'locked: the in-page dropdown shows no credentials and asks to unlock',
  async () => {
    const text = await clickQuickFill(site2)
    return (
      (/locked/i.test(text) && !/alice|Test site/.test(text)) ||
      'dropdown=' + JSON.stringify(text)
    )
  }
)
await step(
  'locked: the page has no PIN input',
  async () => (await site2.locator('input[placeholder="PIN"]').count()) === 0
)
await sw.evaluate(() => unlockForConfiguredTime())
await site2.evaluate(() =>
  document.getElementById('vc-quickfill-dropdown')?.remove()
)
await step('unlocked: the dropdown lists the credentials', async () => {
  const text = await clickQuickFill(site2)
  return /alice/.test(text) || 'dropdown=' + JSON.stringify(text)
})

// ===== 5. messages from a web page must not touch the PIN
await step(
  'pin_* messages from a non-extension sender are refused',
  async () => {
    const r = await sw.evaluate(() =>
      handlePinMessage(
        { type: 'pin_reset' },
        { url: 'https://evil.example/page' }
      )
    )
    return r.ok === false && (await local('pinHash')).pinHash
      ? true
      : JSON.stringify(r)
  }
)

// ===== 6. settings: export is gated
await lockNow()
await step(
  'export CSV asks for the PIN when locked, Cancel aborts it',
  async () => {
    await settings.click('#header-data')
    await sleep(200)
    await settings.click('#export-csv-btn')
    await sleep(800)
    const shown = await settings.locator('.pin-overlay').isVisible()
    const cancelable =
      (await settings
        .locator('.pin-overlay .button:not(.button--primary)')
        .count()) === 1
    await settings.click('.pin-overlay .button:not(.button--primary)')
    await sleep(300)
    return (
      (shown &&
        cancelable &&
        (await settings.locator('.pin-overlay').count()) === 0) ||
      `shown=${shown} cancelable=${cancelable}`
    )
  }
)

// ===== 7. change and disable
await settings.click('#header-security')
await sleep(200)
await step('change PIN with a wrong current PIN is refused', async () => {
  await settings.fill('#pin-current', '1111')
  await settings.fill('#pin-change-new', '5555')
  await settings.fill('#pin-change-repeat', '5555')
  await settings.click('#pin-change-btn')
  await sleep(1500)
  return /Wrong PIN/.test(await settings.locator('#pin-feedback').innerText())
})
await step(
  'change PIN with the right current PIN works; the old PIN stops working',
  async () => {
    await settings.fill('#pin-current', '4821')
    await settings.fill('#pin-change-new', '5555')
    await settings.fill('#pin-change-repeat', '5555')
    await settings.click('#pin-change-btn')
    await sleep(2000)
    await lockNow()
    const oldOk = (await pinSend({ type: 'pin_unlock', pin: '4821' })).ok
    const newOk = (await pinSend({ type: 'pin_unlock', pin: '5555' })).ok
    return (!oldOk && newOk) || `old=${oldOk} new=${newOk}`
  }
)

// ===== 8. lockout after 5 wrong PINs
await lockNow()
await step(
  '5 wrong PINs lock the PIN; the right one is then refused',
  async () => {
    let last
    for (let i = 0; i < 5; i++)
      last = await pinSend({ type: 'pin_unlock', pin: '0001' })
    const right = await pinSend({ type: 'pin_unlock', pin: '5555' })
    const t = last.lockedUntil - Date.now()
    return (
      Boolean(
        last.lockedUntil &&
        t > 14 * 60000 &&
        t <= 15 * 60000 &&
        right.ok === false &&
        right.lockedUntil
      ) || JSON.stringify({ last, right })
    )
  }
)
await step(
  'lockout keeps the token (no logout)',
  async () => (await local('vaultToken')).vaultToken === 'tok'
)
await step('locked-out popup shows the wait message and no list', async () => {
  const p = await openPopupOver(site1)
  await sleep(1500)
  const ok =
    /Too many wrong PINs/.test(await p.locator('.pin-message').innerText()) &&
    (await p.locator('#resultList li').count()) === 0
  await p.close()
  return ok
})
await sw.evaluate(() =>
  chrome.storage.local.remove(['pinLockedUntil', 'pinFailures'])
)

// ===== 9. disable
await step('disable PIN with the right PIN removes everything', async () => {
  await settings.reload()
  await sleep(500)
  await settings.fill('#pin-current', '5555')
  await settings.click('#pin-disable-btn')
  await sleep(2000)
  const l = await sw.evaluate(() =>
    chrome.storage.local.get(['pinHash', 'pinFailures', 'pinLockedUntil'])
  )
  return (
    (Object.keys(l).length === 0 &&
      (await settings.locator('#pin-form-enable').isVisible())) ||
    JSON.stringify(l)
  )
})
await step('without a PIN the popup opens at once again', async () => {
  const p = await openPopupOver(site1)
  await sleep(1500)
  const ok =
    (await p.locator('.pin-overlay').count()) === 0 &&
    (await p.locator('#resultList li').count()) >= 1
  await p.close()
  return ok
})

// ===== 10. logout is the way out when the PIN is forgotten
await step('Logout on the Options page removes the PIN', async () => {
  await pinSend({ type: 'pin_set', pin: '9999' })
  await lockNow()
  const o = await open(`chrome-extension://${extId}/options.html`, 'options')
  await sleep(1500)
  await o
    .locator('#logoutButton')
    .click({ force: true })
    .catch(async () => {
      await o.evaluate(() => logout())
    })
  await sleep(1500)
  const l = await local('pinHash')
  return !l.pinHash || JSON.stringify(l)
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
