// The quick fill list follows the dark theme setting (#40).
import { createEnv, LOGIN_PAGES } from '../lib/env.mjs'

const env = await createEnv({
  listing: { '': ['main/'], main: ['127.0.0.1', 'localhost'] },
  pages: LOGIN_PAGES,
})
const { step, sleep, sw, SITE, pageErrors, open, finish } = env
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

const setDark = (v) =>
  sw.evaluate((v) => chrome.storage.sync.set({ darkTheme: v }), v)
const styles = (p) =>
  p.evaluate(() => {
    document.activeElement.blur()
    const d = document.getElementById('vc-quickfill-dropdown')
    const item = d.querySelector('div')
    const spans = item.querySelectorAll('span')
    const cs = (e, k) => getComputedStyle(e)[k]
    return {
      bg: cs(d, 'backgroundColor'),
      border: cs(d, 'borderTopColor'),
      user: cs(spans[0], 'color'),
      host: cs(spans[1], 'color'),
      itemBg: cs(item, 'backgroundColor'),
      divider: cs(item, 'borderBottomColor'),
    }
  })
const hover = (p) =>
  p.evaluate(() => {
    document.activeElement.blur()
    const i = document.querySelector('#vc-quickfill-dropdown > div')
    i.dispatchEvent(new MouseEvent('mouseenter'))
    const a = getComputedStyle(i).backgroundColor
    i.dispatchEvent(new MouseEvent('mouseleave'))
    return [a, getComputedStyle(i).backgroundColor]
  })

await setDark(false)
await names(pg)
await step('light theme is unchanged', async () => {
  const s = await styles(pg)
  const h = await hover(pg)
  return (
    (s.bg === 'rgb(255, 255, 255)' &&
      s.user === 'rgb(17, 17, 17)' &&
      s.host === 'rgb(111, 118, 130)' &&
      h[0] === 'rgb(247, 248, 250)' &&
      h[1] === 'rgb(255, 255, 255)') ||
    JSON.stringify([s, h])
  )
})
await setDark(true)
await names(pg)
await step('dark theme: dropdown, text, border and divider', async () => {
  const s = await styles(pg)
  return (
    (s.bg === 'rgb(30, 35, 48)' &&
      s.border === 'rgb(58, 63, 74)' &&
      s.user === 'rgb(226, 230, 237)' &&
      s.host === 'rgb(154, 163, 176)' &&
      s.divider === 'rgb(44, 50, 64)') ||
    JSON.stringify(s)
  )
})
await step('dark theme: hover state and back', async () => {
  const h = await hover(pg)
  return (
    (h[0] === 'rgb(37, 44, 58)' && h[1] === 'rgb(30, 35, 48)') ||
    JSON.stringify(h)
  )
})
await step('dark theme: the "last used" mark is readable', async () => {
  await pickInDropdown(pg, 'bob')
  const n = await names(pg)
  const s = await styles(pg)
  const mark = await pg.evaluate(
    () =>
      [...document.querySelectorAll('#vc-quickfill-dropdown span')].find((e) =>
        /last used/.test(e.textContent)
      )?.style.color || ''
  )
  return (
    (/last used/.test(n.join('|')) &&
      mark.length > 0 &&
      s.host === 'rgb(154, 163, 176)') ||
    JSON.stringify([n, mark, s])
  )
})
await step('two quick clicks do not open two dropdowns', async () => {
  await pg.evaluate(() =>
    document.getElementById('vc-quickfill-dropdown')?.remove()
  )
  await pg.evaluate(() => {
    const i = document.querySelector('div[style*="2147483646"]')
    i.click()
    i.click()
  })
  await sleep(1500)
  const n = await pg.evaluate(
    () => document.querySelectorAll('#vc-quickfill-dropdown').length
  )
  return n <= 1 || n
})
await step(
  'no page errors',
  async () => pageErrors.length === 0 || pageErrors.join('|')
)
await finish()
