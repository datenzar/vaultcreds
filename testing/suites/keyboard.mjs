// Keyboard navigation of the popup and the quick fill list (#42).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const {
  step,
  sleep,
  sw,
  SITE,
  pageErrors,
  open,
  openPopupOver,
  clickQuickFill,
  finish,
} = env
const active = (p) =>
  p.evaluate(() => {
    const a = document.activeElement
    return a
      ? {
          tag: a.tagName,
          id: a.id,
          cls: a.className,
          text: (a.innerText || '').slice(0, 30),
          role: a.getAttribute('role'),
        }
      : null
  })
const fresh = async () => {
  const f = await open(SITE + '/full', 'full')
  await sleep(2500)
  return f
}

// ---- popup ----
const siteTab = await fresh()
const popup = await openPopupOver(siteTab)
await sleep(1500)
await step(
  'popup: the search field is focused when it opens',
  async () =>
    (await active(popup)).id === 'vault-search' ||
    JSON.stringify(await active(popup))
)
await step(
  'popup: two accounts are listed for the page',
  async () => (await popup.locator('.list__item-button').count()) === 2
)
await popup.keyboard.press('ArrowDown')
await step(
  'popup: Down from the search field focuses the first account',
  async () => {
    const r = await popup.evaluate(
      () =>
        document.activeElement.closest('li') ===
          document.querySelector('#resultList li:nth-child(1)') &&
        document.activeElement.classList.contains('list__item-button')
    )
    return r || JSON.stringify(await active(popup))
  }
)
await step(
  'popup: the focused account has a visible outline',
  async () =>
    (await popup.evaluate(
      () => getComputedStyle(document.activeElement).outlineStyle
    )) !== 'none'
)
await popup.keyboard.press('ArrowDown')
await step('popup: Down moves to the second account', async () =>
  popup.evaluate(
    () =>
      document.activeElement.closest('li') ===
      document.querySelector('#resultList li:nth-child(2)')
  )
)
await popup.keyboard.press('ArrowDown')
await step('popup: Down on the last account stays there', async () =>
  popup.evaluate(
    () =>
      document.activeElement.closest('li') ===
      document.querySelector('#resultList li:nth-child(2)')
  )
)
await popup.keyboard.press('ArrowUp')
await popup.keyboard.press('ArrowUp')
await step(
  'popup: Up from the first account returns to the search field',
  async () => (await active(popup)).id === 'vault-search'
)
await popup.keyboard.type('zzz')
await sleep(600)
await step(
  'popup: typing in the search field still filters',
  async () => (await popup.locator('.list__item-button').count()) === 0
)
await popup.keyboard.press('Escape')
await sleep(600)
await step(
  'popup: Esc clears the search and keeps the popup open',
  async () =>
    (await popup.inputValue('#vault-search')) === '' &&
    (await popup.locator('.list__item-button').count()) === 2
)
await popup.evaluate(() => {
  window.__closed = false
  window.close = () => {
    window.__closed = true
  }
})
await popup.keyboard.press('Escape')
await step('popup: Esc with an empty search closes the popup', async () =>
  popup.evaluate(() => window.__closed)
)
await popup.keyboard.press('ArrowDown')
await popup.keyboard.press('ArrowDown')
await popup.keyboard.press('Enter')
await sleep(1500)
await step(
  'popup: Enter on the second account fills it into the page',
  async () => {
    const v = await siteTab.evaluate(() => [
      document.getElementById('username').value,
      document.getElementById('pw').value,
    ])
    return (v[0] === 'bob' && v[1] === 'b0b-pw') || JSON.stringify(v)
  }
)
await popup.close()

// ---- quick fill dropdown ----
const page = await fresh()
await page.evaluate(() => {
  window.__keys = 0
  document.addEventListener('keydown', () => window.__keys++)
})
await page.focus('#username')
await page.keyboard.press('Alt+ArrowDown')
await sleep(1500)
const dd = () =>
  page.evaluate(() => {
    const d = document.getElementById('vc-quickfill-dropdown')
    return d
      ? {
          open: true,
          focus:
            document.activeElement.getAttribute('role') === 'option'
              ? document.activeElement.innerText.split('\n')[0]
              : document.activeElement.id || document.activeElement.tagName,
        }
      : {
          open: false,
          focus: document.activeElement.id || document.activeElement.tagName,
        }
  })
await step(
  'dropdown: Alt+Down in the field opens it with the first (last used) account focused',
  async () => {
    const r = await dd()
    return (r.open && r.focus === 'bob') || JSON.stringify(r)
  }
)
await step('dropdown: items are options of a listbox', async () =>
  page.evaluate(
    () =>
      document.getElementById('vc-quickfill-dropdown').getAttribute('role') ===
        'listbox' &&
      document.querySelectorAll('#vc-quickfill-dropdown [role=option]')
        .length === 2
  )
)
await step(
  'dropdown: the focused account has an outline',
  async () =>
    (await page.evaluate(
      () => getComputedStyle(document.activeElement).outlineStyle
    )) !== 'none'
)
const before = await page.evaluate(() => window.__keys)
await page.keyboard.press('ArrowDown')
await step(
  'dropdown: Down moves to the second account',
  async () => (await dd()).focus === 'alice'
)
await step(
  'dropdown: the keys do not reach the page',
  async () =>
    (await page.evaluate(() => window.__keys)) === before ||
    `page saw ${(await page.evaluate(() => window.__keys)) - before} keys`
)
await page.keyboard.press('ArrowDown')
await step(
  'dropdown: Down on the last account wraps to the first',
  async () => (await dd()).focus === 'bob'
)
await page.keyboard.press('ArrowUp')
await step(
  'dropdown: Up on the first account wraps to the last',
  async () => (await dd()).focus === 'alice'
)
await page.keyboard.press('Home')
await step('dropdown: Home', async () => (await dd()).focus === 'bob')
await page.keyboard.press('End')
await step('dropdown: End', async () => (await dd()).focus === 'alice')
await page.keyboard.press('Escape')
await sleep(200)
await step(
  'dropdown: Esc closes it and the field gets the focus back',
  async () => {
    const r = await dd()
    return (!r.open && r.focus === 'username') || JSON.stringify(r)
  }
)
await page.keyboard.press('Alt+ArrowDown')
await sleep(1500)
await page.keyboard.press('Tab')
await sleep(200)
await step('dropdown: Tab closes it and returns to the field', async () => {
  const r = await dd()
  return (!r.open && r.focus === 'username') || JSON.stringify(r)
})
await page.keyboard.press('Alt+ArrowDown')
await sleep(1500)
await page.keyboard.press('Enter')
await sleep(1200)
await step(
  'dropdown: Enter fills the focused account and closes the list',
  async () => {
    const v = await page.evaluate(() => [
      document.getElementById('username').value,
      document.getElementById('pw').value,
      !!document.getElementById('vc-quickfill-dropdown'),
    ])
    return (
      (v[0] === 'bob' && v[1] === 'b0b-pw' && v[2] === false) ||
      JSON.stringify(v)
    )
  }
)

// a click on the icon focuses the first account too; the second account is filled with Down + Space
await page.evaluate(() => {
  document.getElementById('username').value = ''
  document.getElementById('pw').value = ''
})
await clickQuickFill(page)
await step(
  'dropdown: opened by a click, the first account is focused',
  async () => (await dd()).focus === 'bob' || JSON.stringify(await dd())
)
await page.keyboard.press('ArrowDown')
await page.keyboard.press(' ')
await sleep(1200)
await step(
  'dropdown: Down + Space fills the second account',
  async () =>
    (await page.evaluate(() => document.getElementById('username').value)) ===
    'alice'
)
await page.keyboard.press('Alt+ArrowDown')
await sleep(1500)
await page.mouse.click(5, 5)
await sleep(300)
await step(
  'dropdown: a click outside still closes it',
  async () => !(await dd()).open
)
await page.keyboard.press('Alt+ArrowDown')
await sleep(300)
await step(
  'no page errors',
  async () => pageErrors.length === 0 || JSON.stringify(pageErrors)
)

// Google: the hidden password field has a hidden icon; the list must open next to the visible field
const g = await open(SITE + '/split', 'google')
await sleep(2500)
await g.focus('#identifierId')
await g.keyboard.press('Alt+ArrowDown')
await sleep(1500)
await step(
  'split login (hidden icon): the list opens next to the username field',
  async () =>
    g.evaluate(() => {
      const d = document.getElementById('vc-quickfill-dropdown')
      if (!d) return 'no list'
      const r = d.getBoundingClientRect(),
        f = document.getElementById('identifierId').getBoundingClientRect()
      return (
        (r.left >= 0 &&
          r.right <= innerWidth + 1 &&
          Math.abs(r.top - f.bottom) < 60 &&
          Math.abs(r.right - f.right) < 260) ||
        JSON.stringify({
          r: [r.left, r.top, r.right],
          f: [f.left, f.bottom, f.right],
        })
      )
    })
)
await step('split login: the first account is focused there too', async () =>
  g.evaluate(() => document.activeElement.getAttribute('role') === 'option')
)

// locked: the hint takes the focus and Esc closes the list
await sw.evaluate(async () => {
  const rec = await createPinRecord('4821')
  await chrome.storage.local.set({ pinHash: rec })
  await chrome.storage.session.remove('pinUnlockedUntil')
})
const lk = await fresh()
await lk.focus('#username')
await lk.keyboard.press('Alt+ArrowDown')
await sleep(1500)
await step('locked: the hint is focused', async () =>
  lk.evaluate(
    () =>
      document.activeElement.getAttribute('role') === 'button' &&
      /locked/i.test(document.activeElement.innerText)
  )
)
await lk.keyboard.press('Escape')
await sleep(200)
await step('locked: Esc closes the hint and returns to the field', async () =>
  lk.evaluate(
    () =>
      !document.getElementById('vc-quickfill-dropdown') &&
      document.activeElement.id === 'username'
  )
)
await sw.evaluate(async () => {
  await chrome.storage.local.remove('pinHash')
})
// empty: a page without secrets
await finish()
