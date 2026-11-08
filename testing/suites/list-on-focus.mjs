// The quick fill list opens on a focus of the user, names only until a pick (#45).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { step, sleep, sw, extId, SITE, swErrors, pageErrors, open, finish } = env
await sw.evaluate(() => {
  globalThis.__msgs = []
  chrome.runtime.onMessage.addListener((m) => {
    globalThis.__msgs.push(m.type)
  })
})
const msgs = () => sw.evaluate(() => globalThis.__msgs.slice())
const clearMsgs = () =>
  sw.evaluate(() => {
    globalThis.__msgs.length = 0
  })
const setOnFocus = (v) =>
  sw.evaluate((v) => chrome.storage.sync.set({ listOnFocus: v }), v)
const fresh = async (url = '/full') => {
  const f = await open(SITE + url, 'page')
  await sleep(2500)
  return f
}
const state = (p) =>
  p.evaluate(() => {
    const d = document.getElementById('vc-quickfill-dropdown')
    const a = document.activeElement
    return {
      open: !!d,
      items: d ? d.querySelectorAll('[role=option]').length : 0,
      active: a.id || a.getAttribute('role') || a.tagName,
      text: d ? d.innerText : '',
    }
  })
const vals = (p) =>
  p.evaluate(() => [
    document.getElementById('username').value,
    document.getElementById('pw').value,
  ])

// ---- 1. off by default
await step(
  'default: the setting is off',
  async () =>
    (await sw.evaluate(
      async () => (await chrome.storage.sync.get('listOnFocus')).listOnFocus
    )) === undefined
)
let pg = await fresh()
await pg.click('#username')
await sleep(1500)
await step(
  'off: clicking the field opens nothing',
  async () => !(await state(pg)).open
)
await pg.close()

// ---- 2. on: click
await setOnFocus(true)
await clearMsgs()
pg = await fresh()
await pg.click('#username')
await sleep(1800)
let st = await state(pg)
await step(
  'on: clicking the field opens the list and keeps the focus in the field',
  async () =>
    (st.open && st.items === 2 && st.active === 'username') ||
    JSON.stringify(st)
)
await step(
  'on: the list shows names only, no password in the page',
  async () =>
    !/s3cret|b0b-pw/.test(
      await pg.evaluate(() => document.documentElement.outerHTML)
    )
)
await step(
  'on: only account names were requested, no password yet',
  async () => {
    const m = await msgs()
    return (
      (m.includes('get_accounts_for_page') &&
        !m.includes('get_password_for_account') &&
        !m.includes('get_credentials_for_page')) ||
      JSON.stringify(m)
    )
  }
)
await step(
  'on: the list stays open after the click finished',
  async () => (await state(pg)).open
)

// ---- 3. typing
await pg.keyboard.type('a')
await sleep(300)
await step(
  'typing in the field puts the list away',
  async () => !(await state(pg)).open
)

// ---- 4. blur
await pg.fill('#username', '')
await pg.evaluate(() => document.activeElement.blur())
await sleep(200)
await pg.click('#username')
await sleep(1500)
await step(
  're-focus by click opens it again',
  async () => (await state(pg)).open
)
await pg.click('body', { position: { x: 5, y: 300 } })
await sleep(400)
await step(
  'leaving the field (click elsewhere) closes the list',
  async () => !(await state(pg)).open
)

// ---- 5. Esc in the field
await pg.click('#username')
await sleep(1500)
await pg.keyboard.press('Escape')
await sleep(300)
st = await state(pg)
await step(
  'Esc in the field closes the list and the field keeps the focus',
  async () => (!st.open && st.active === 'username') || JSON.stringify(st)
)

// ---- 5b. a click on the field that already has the focus brings the list back
await pg.click('#username')
await sleep(1500)
st = await state(pg)
await step(
  'click on the already focused field reopens the list',
  async () =>
    (st.open && st.items === 2 && st.active === 'username') ||
    JSON.stringify(st)
)
await pg.click('#username')
await sleep(800)
await step(
  'another click while it is open keeps one list',
  async () => (await pg.locator('#vc-quickfill-dropdown').count()) === 1
)
await pg.keyboard.type('x')
await sleep(300)
await pg.click('#username')
await sleep(1500)
await step(
  'a click in the field after typing shows it again',
  async () => (await state(pg)).open
)
await pg.fill('#username', '')
await setOnFocus(false)
await pg.keyboard.press('Escape')
await pg.click('#username')
await sleep(1200)
await step(
  'setting off: a click on the focused field opens nothing',
  async () => !(await state(pg)).open
)
await setOnFocus(true)

// ---- 6. Down moves into the list, Enter fills
await pg.evaluate(() => document.activeElement.blur())
await pg.click('#username')
await sleep(1500)
await clearMsgs()
await pg.keyboard.press('ArrowDown')
await sleep(200)
st = await state(pg)
await step(
  'Down in the field moves the focus to the first account',
  async () => (st.open && st.active === 'option') || JSON.stringify(st)
)
await pg.keyboard.press('Enter')
await sleep(1500)
const v = await vals(pg)
await step(
  'Enter fills the account, closes the list',
  async () =>
    (((v[0] === 'alice' && v[1] === 's3cret') ||
      (v[0] === 'bob' && v[1] === 'b0b-pw')) &&
      !(await state(pg)).open) ||
    JSON.stringify(v)
)
await step('the password was requested only after the pick', async () =>
  (await msgs()).includes('get_password_for_account')
)
await pg.close()

// ---- 7. Esc in the list returns to the field and does not reopen it
pg = await fresh()
await pg.click('#username')
await sleep(1500)
await pg.keyboard.press('ArrowDown')
await pg.keyboard.press('Escape')
await sleep(1200)
st = await state(pg)
await step(
  'Esc inside the list: closed, focus back in the field, not reopened',
  async () => (!st.open && st.active === 'username') || JSON.stringify(st)
)

// ---- 8. Alt+Down while it is open
await pg.evaluate(() => document.activeElement.blur())
await pg.click('#username')
await sleep(1500)
await pg.keyboard.press('Alt+ArrowDown')
await sleep(200)
st = await state(pg)
await step(
  'Alt+Down in the field moves into an already open list',
  async () => (st.open && st.active === 'option') || JSON.stringify(st)
)
await pg.close()

// ---- 9. a script focus never opens it
pg = await fresh()
await pg.evaluate(() => document.getElementById('username').focus())
await sleep(1500)
await step(
  'a focus made by the page script opens nothing',
  async () => !(await state(pg)).open
)
await pg.evaluate(() => {
  document.activeElement.blur()
  setTimeout(() => document.getElementById('pw').focus(), 50)
})
await sleep(1500)
await step('...also on the password field', async () => !(await state(pg)).open)
await pg.close()

// ---- 10. Tab into the field
pg = await fresh()
await pg.evaluate(() => document.activeElement.blur())
await pg.keyboard.press('Tab')
await sleep(1800)
st = await state(pg)
await step(
  'Tab into the field opens the list',
  async () => (st.open && st.active === 'username') || JSON.stringify(st)
)
await pg.keyboard.press('Tab')
await sleep(1800)
st = await state(pg)
await step(
  'Tab on to the password field: the list follows (one list at a time)',
  async () =>
    (st.open && st.active === 'pw' && st.items === 2) || JSON.stringify(st)
)
await pg.keyboard.press('Tab')
await sleep(600)
await step(
  'Tab out of the last field closes the list',
  async () => !(await state(pg)).open
)
await pg.close()

// ---- 11. a script click on an account is ignored
pg = await fresh()
await pg.click('#username')
await sleep(1500)
await clearMsgs()
await pg.evaluate(() =>
  document.querySelector('#vc-quickfill-dropdown [role=option]').click()
)
await sleep(1200)
await step(
  'a click made by the page script fills nothing and fetches no password',
  async () => {
    const m = await msgs()
    const v2 = await vals(pg)
    return (
      (!m.includes('get_password_for_account') &&
        v2[0] === '' &&
        v2[1] === '') ||
      JSON.stringify([m, v2])
    )
  }
)
await pg.close()

// ---- 12. mouse pick
pg = await fresh()
await pg.click('#username')
await sleep(1500)
await pg.click('#vc-quickfill-dropdown [role=option] >> nth=1')
await sleep(1500)
const v3 = await vals(pg)
await step(
  'a real click on an account fills it',
  async () =>
    ((v3[0] === 'alice' || v3[0] === 'bob') && v3[1] !== '') ||
    JSON.stringify(v3)
)
await pg.close()

// ---- 13. the icon still works with the setting on
pg = await fresh()
await pg.evaluate(() =>
  document.querySelector('div[style*="2147483646"]')?.click()
)
await sleep(1500)
st = await state(pg)
await step(
  'the icon still opens the list (first account focused)',
  async () =>
    (st.open && st.items === 2 && st.active === 'option') || JSON.stringify(st)
)
await pg.close()

// ---- 14. locked
await sw.evaluate(async () => {
  const rec = await createPinRecord('4821')
  await chrome.storage.local.set({ pinHash: rec })
  await chrome.storage.session.remove('pinUnlockedUntil')
})
pg = await fresh()
await pg.click('#username')
await sleep(1800)
st = await state(pg)
await step(
  'locked: only the lock hint is shown',
  async () =>
    (st.open && st.items === 0 && /locked/i.test(st.text)) || JSON.stringify(st)
)
await pg.close()
await sw.evaluate(async () => {
  await chrome.storage.local.remove('pinHash')
})

// ---- 15. the settings page
const sp = await open(`chrome-extension://${extId}/settings.html`, 'settings')
await sleep(800)
await sp.click('#header-autofill')
await sleep(200)
await step(
  'settings: the toggle exists and reflects the stored value',
  async () => (await sp.isChecked('#setting-list-on-focus')) === true
)
await sp.locator('#setting-list-on-focus').evaluate((el) => el.click())
await sleep(500)
await step(
  'settings: switching it off is stored',
  async () =>
    (await sw.evaluate(
      async () => (await chrome.storage.sync.get('listOnFocus')).listOnFocus
    )) === false
)
await sp.close()

// ---- 16. the background answers
await step(
  'background: the names-only answer has no password, the pick answer has',
  async () =>
    sw.evaluate(async () => {
      const names = await getAccountsForPage('127.0.0.1')
      const one = await getPasswordForAccount('127.0.0.1', names[0].id)
      const none = await getPasswordForAccount('127.0.0.1', 'nope')
      return (
        names.length === 2 &&
        names.every((n) => !('password' in n)) &&
        !!one.password &&
        none === null
      )
    })
)
await step(
  'no page errors',
  async () => pageErrors.length === 0 || JSON.stringify(pageErrors)
)
await step(
  'no service worker errors',
  async () => swErrors.length === 0 || JSON.stringify(swErrors)
)
await finish()
