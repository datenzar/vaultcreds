// Messages are shown as text; markup only through html`...` (#70).
// `notify` and `html` are globals of the extension pages (used inside evaluate)
/* global notify html */
import { createEnv } from '../lib/env.mjs'

const EVIL = '<img src=x onerror="window.pwned=1">'

const env = await createEnv({
  dist: process.argv[2],
  listing: { '': ['main/', EVIL + '/'], main: ['127.0.0.1'] },
  routes: ({ method, path: pathname, json }) => {
    // The folder with the evil name is refused, with an evil error body
    if (method === 'LIST' && decodeURIComponent(pathname).includes('<img')) {
      json(403, { errors: [EVIL] })
      return true
    }
    return false
  },
})
const { step, sleep, sw, extId, SITE, open, openPopupOver } = env

await sw.evaluate(
  (folder) => chrome.storage.sync.set({ secrets: ['main/', folder + '/'] }),
  EVIL
)

// What a page shows in its #notify: [{ text, images, bold, links }]
const notes = (page) =>
  page.locator('#notify .notify').evaluateAll((els) =>
    els.map((el) => ({
      text: el.innerText,
      images: el.querySelectorAll('img').length,
      bold: el.querySelectorAll('b').length,
      links: [...el.querySelectorAll('a')].map((a) => a.getAttribute('href')),
    }))
  )

// ===== popup: a folder name from Vault is text
const site = await open(SITE + '/', 'site')
await sleep(1500)
const pop = await openPopupOver(site)
await sleep(2500)
const folderNotes = await notes(pop)
await step(
  'popup: a folder name with markup is shown as text',
  async () =>
    (folderNotes.length > 0 &&
      folderNotes.every((n) => n.images === 0) &&
      folderNotes.some((n) => n.text.includes(EVIL))) ||
    JSON.stringify(folderNotes)
)
await step(
  'popup: the folder name is still in bold',
  async () =>
    folderNotes.some((n) => n.bold === 1) || JSON.stringify(folderNotes)
)
await step('popup: the markup did not run', async () => {
  return (await pop.evaluate(() => window.pwned)) === undefined || 'it ran'
})

// ===== popup: the search text is text
await pop.fill('#vault-search', EVIL)
await sleep(800)
const searchNotes = await notes(pop)
await step(
  'popup: a search text with markup is shown as text',
  async () =>
    (searchNotes.some((n) => n.text.includes(`No results for "${EVIL}"`)) &&
      searchNotes.every((n) => n.images === 0)) ||
    JSON.stringify(searchNotes)
)
await pop.close()

// ===== every page that has a Notify: text by default, markup through html``
for (const page of ['options', 'settings', 'report']) {
  const tab = await open(`chrome-extension://${extId}/${page}.html`, page)
  await sleep(1500)
  await tab.evaluate((evil) => {
    notify.clear()
    notify.error(evil)
    notify.info(html`A <a href="/options.html">link</a><br />${evil}`)
  }, EVIL)
  const shown = await notes(tab)
  await step(
    `${page}: a plain string is text`,
    async () =>
      (shown[0]?.images === 0 && shown[0].text.includes(EVIL)) ||
      JSON.stringify(shown)
  )
  await step(
    `${page}: html\`\` keeps the link and the value is escaped`,
    async () =>
      (shown[1]?.links.includes('/options.html') &&
        shown[1].images === 0 &&
        shown[1].text.includes(EVIL)) ||
      JSON.stringify(shown)
  )
  await step(`${page}: the markup did not run`, async () => {
    return (await tab.evaluate(() => window.pwned)) === undefined || 'it ran'
  })
  await tab.close()
}

await env.finish()
