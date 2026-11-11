// The quick fill list is in a closed shadow root: the page cannot read the
// account names in it (#65). This suite runs the real extension, not the copy
// with open roots that the other suites use.
import { createEnv, LOGIN_PAGES } from '../lib/env.mjs'

const env = await createEnv({
  listing: { '': ['main/'], main: ['127.0.0.1', 'localhost'] },
  pages: LOGIN_PAGES,
  realShadowRoots: true,
})
const { step, sleep, SITE, open, finish } = env

const pg = await open(SITE + '/', 'site')
await sleep(1500)
// A hostile page: it records every text that is added to it
await pg.evaluate(() => {
  window.__seen = []
  new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) window.__seen.push(n.textContent)
    }
  }).observe(document, { childList: true, subtree: true, characterData: true })
})
await pg.evaluate(() =>
  document.querySelector('div[style*="2147483646"]')?.click()
)
await sleep(1500)

// What the page can find out about the list
const view = () =>
  pg.evaluate(() => {
    const host = document.getElementById('vc-quickfill')
    const everything = [...document.querySelectorAll('*')]
    return {
      byOldId: !!document.getElementById('vc-quickfill-dropdown'),
      query: !!document.querySelector('#vc-quickfill-dropdown, [role=option]'),
      root: host ? host.shadowRoot : 'no host',
      hostText: host ? host.textContent + host.innerText : '',
      bodyText: document.body.innerText,
      allText: everything.map((e) => e.textContent).join(' '),
      seen: window.__seen.join(' '),
      height: host ? host.getBoundingClientRect().height : 0,
    }
  })
let seen = await view()
await step('the list is open (it takes room on the page)', async () =>
  seen.height > 40 ? true : 'height=' + seen.height
)
await step(
  'the page cannot find the list by id or by selector',
  async () => (!seen.byOldId && !seen.query) || JSON.stringify(seen)
)
await step(
  'the shadow root of the list is closed',
  async () => seen.root === null || 'the page got the root'
)
const NAMES = ['alice', 'bob', 'last used', '127.0.0.1 ·']
await step('the names are not in any text the page can read', async () => {
  const text = seen.hostText + seen.bodyText + seen.allText + seen.seen
  const leaked = NAMES.filter((n) => text.includes(n))
  return leaked.length === 0 || 'leaked: ' + leaked.join(', ')
})
await step('the page script cannot click an account', async () => {
  const hit = await pg.evaluate(() => {
    const host = document.getElementById('vc-quickfill')
    // elementFromPoint stops at the host: the page sees no item
    const r = host.getBoundingClientRect()
    const el = document.elementFromPoint(r.left + 20, r.top + 20)
    return el === host
  })
  return hit || 'the page reached an element of the list'
})
await finish()
