// The extension in a real Firefox (#46): the Firefox variant is installed the
// way about:debugging does it, then the main flows are walked through: login
// on the Options page, the quick fill icon and list, the popup, the save
// banner. The detailed behaviour is covered by the Chromium suites; this one
// shows that the same code works under Firefox.
//
//   node testing/firefox/smoke.mjs [extension dir]     (default: ./dist)
//
// Needs a Firefox: the "firefox" of the PATH, or FIREFOX_PATH.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildFirefox, FIREFOX_ID } from '../../build/firefox.mjs'
import {
  copyWithOpenShadowRoots,
  createChecker,
  FORM_PAGES,
  sleep,
  startFakeVault,
  startSite,
} from '../lib/env.mjs'
import { launchFirefox } from '../lib/firefox.mjs'

const dist = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, '../../dist')
)
// The suite looks into the quick fill list and the save banner, which are in
// closed shadow roots: it runs the Firefox variant of a copy with open roots
const openCopy = copyWithOpenShadowRoots(dist)
const extension = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-firefox-ext-'))
const manifest = buildFirefox(openCopy, extension)

const { step, results } = createChecker()
const vault = await startFakeVault({
  routes: ({ path: pathname, json }) => {
    if (!pathname.startsWith('/v1/auth/ldap/login/')) return false
    json(200, {
      auth: { client_token: 'tok-login', lease_duration: 86400, policies: [] },
    })
    return true
  },
})
const site = await startSite(FORM_PAGES)
const firefox = await launchFirefox({ extension, extensionId: FIREFOX_ID })
console.log(`Firefox ${await firefox.version()}`)

const requests = (method, part) =>
  vault.requests.filter((r) => r.method === method && r.path.includes(part))
const fields = (page) =>
  page.evaluate(() => [
    document.getElementById('username').value,
    document.getElementById('pw').value,
  ])
// The quick fill icon is a fixed element with the highest z-index but one
const ICON = 'div[style*="2147483646"]'

try {
  // ===== the manifest
  await step('the Firefox variant has an event page and the id', async () => {
    const { background, browser_specific_settings: specific } = manifest
    return (
      (background.scripts?.[0] === 'background.js' &&
        !background.service_worker &&
        specific.gecko.id === FIREFOX_ID) ||
      JSON.stringify({ background, specific })
    )
  })

  // ===== Options: a login with a username and a password
  const options = await firefox.open(`${firefox.extensionUrl}/options.html`)
  await step('Options: the page of the extension opens', async () => {
    const title = await options.evaluate(() => document.title)
    return title.includes('VaultCreds') || title
  })
  await step('the three storage areas exist', async () => {
    const areas = await options.evaluate(() =>
      ['sync', 'local', 'session'].map((area) => typeof browser.storage[area])
    )
    return areas.every((type) => type === 'object') || JSON.stringify(areas)
  })
  await options.fill('#serverBox', vault.url)
  await options.fill('#loginBox', 'alice')
  await options.fill('#passBox', 'alice-password')
  await options.click('#authButton')
  await sleep(2500)
  await step('Options: the login asks Vault and keeps the token', async () => {
    const asked = requests('POST', '/v1/auth/ldap/login/alice').length
    const stored = await options.evaluate(async () => ({
      ...(await browser.storage.local.get('vaultToken')),
      ...(await browser.storage.session.get('vaultToken')),
    }))
    return (
      (asked === 1 && stored.vaultToken === 'tok-login') ||
      JSON.stringify({ asked, stored })
    )
  })
  await step('Options: the folders of the store are listed', async () => {
    const text = await options.evaluate(
      () => document.getElementById('secretList').innerText
    )
    return text.includes('main') || JSON.stringify(text)
  })
  // The folder to read is chosen like the other suites do: in the settings
  await options.evaluate(() => browser.storage.sync.set({ secrets: ['main/'] }))

  // ===== a web page: the icon, the list, a pick
  const page = await firefox.open(`${site.url}/full`)
  await sleep(3000)
  await step('page: the quick fill icon is shown', async () => {
    const icons = await page.evaluate(
      (selector) =>
        [...document.querySelectorAll(selector)].filter(
          (icon) => icon.style.display !== 'none'
        ).length,
      ICON
    )
    return icons > 0 || `${icons} icons`
  })
  await step('page: the badge of the toolbar button is set', async () => {
    const badge = await options.evaluate(async (url) => {
      const tabs = await browser.tabs.query({})
      const tab = tabs.find((candidate) => candidate.url?.startsWith(url))
      return browser.action.getBadgeText({ tabId: tab.id })
    }, site.url)
    return badge === '*' || JSON.stringify(badge)
  })
  await page.click(ICON)
  await sleep(1500)
  const item = await page.evaluate(() => {
    const list = document
      .getElementById('vc-quickfill')
      ?.shadowRoot?.getElementById('vc-quickfill-dropdown')
    if (!list) return null
    const first = [...list.querySelectorAll(':scope > div')].find((entry) =>
      entry.innerText.startsWith('alice')
    )
    const rect = first?.getBoundingClientRect()
    return {
      text: list.innerText,
      x: rect ? rect.left + rect.width / 2 : null,
      y: rect ? rect.top + rect.height / 2 : null,
    }
  })
  await step('page: the icon opens the list of the accounts', async () => {
    return (
      (item?.text.includes('alice') && item.text.includes('bob')) ||
      JSON.stringify(item)
    )
  })
  await step('page: the list does not hold a password', async () => {
    return !item?.text.includes('s3cret') || item.text
  })
  if (item?.x != null) await page.clickAt(item.x, item.y)
  await sleep(1200)
  await step('page: a click on an account fills the form', async () => {
    const values = await fields(page)
    return (
      (values[0] === 'alice' && values[1] === 's3cret') ||
      JSON.stringify(values)
    )
  })

  // ===== the popup (as a tab behind the page, so the page is the active tab)
  await page.evaluate(() => {
    document.getElementById('username').value = ''
    document.getElementById('pw').value = ''
  })
  const popup = await firefox.open(`${firefox.extensionUrl}/popup.html`, {
    background: true,
  })
  await sleep(2500)
  await step('popup: the accounts of the current page are listed', async () => {
    const entries = await popup.evaluate(() =>
      [...document.querySelectorAll('#resultList li')].map(
        (entry) => entry.innerText
      )
    )
    return (
      entries.some((text) => text.includes('alice')) || JSON.stringify(entries)
    )
  })
  await popup.evaluate(() =>
    document
      .querySelector('#resultList li button.list__item-primary-content')
      ?.click()
  )
  await sleep(1200)
  await step('popup: a click on an account fills the form', async () => {
    const values = await fields(page)
    return (
      (values[0] === 'alice' && values[1] === 's3cret') ||
      JSON.stringify(values)
    )
  })
  await popup.close()

  // ===== the save banner for a login that Vault does not have
  // (a new page: a submit right after a fill is not offered, on purpose)
  await page.close()
  const login = await firefox.open(`${site.url}/full`)
  await sleep(2500)
  await login.fill('#username', 'erin')
  await login.fill('#pw', 'pw-erin')
  await login.click('button')
  await sleep(3000)
  await step('page: a new login is offered for saving', async () => {
    const banner = await login.evaluate(() => {
      const root = document.getElementById('vaultcreds-banner')?.shadowRoot
      return root
        ? {
            title: root.querySelector('span').textContent,
            button: root.querySelector('#vc-save-btn').textContent,
          }
        : null
    })
    return (
      (banner?.title.includes('Save password') && banner.button === 'Save') ||
      JSON.stringify(banner)
    )
  })

  // ===== the other pages of the extension open
  for (const name of ['settings', 'about', 'report']) {
    const other = await firefox.open(`${firefox.extensionUrl}/${name}.html`)
    await step(`${name}.html opens`, async () => {
      const state = await other.evaluate(() => ({
        title: document.title,
        text: document.body.innerText.length,
      }))
      return (
        (state.title.includes('VaultCreds') && state.text > 0) ||
        JSON.stringify(state)
      )
    })
    await other.close()
  }

  await step('the extension wrote no error to the console', async () => {
    const errors = await firefox.errors()
    return errors.length === 0 || JSON.stringify(errors)
  })
} finally {
  await firefox.close()
  await vault.close()
  await site.close()
  fs.rmSync(extension, { recursive: true, force: true })
  fs.rmSync(openCopy, { recursive: true, force: true })
}

const failed = results.filter((ok) => !ok).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
