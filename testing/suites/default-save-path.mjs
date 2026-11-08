// The default save path is chosen from the checked paths (#51).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { ctx, sw, finish, log: ok, extId: id } = env
const sync = (o) => sw.evaluate((o) => chrome.storage.sync.set(o), o)
const get = (k) => sw.evaluate((k) => chrome.storage.sync.get(k), k)
await sync({ secrets: ['main/', 'team/', 'ops/'], defaultSubpath: 'team' })
const pg = await ctx.newPage()
const errs = []
pg.on('pageerror', (e) => errs.push(e.message))
await pg.goto(`chrome-extension://${id}/settings.html`)
await pg.waitForTimeout(800)
await pg.click('#header-saving')
await pg.waitForTimeout(200)
const sel = pg.locator('#setting-default-subpath')
const opts = () => sel.locator('option').allInnerTexts()
ok(
  (await sel.evaluate((e) => e.tagName)) === 'SELECT',
  'default save path is a select'
)
let o = await opts()
ok(
  JSON.stringify(o) === '["main","team","ops"]',
  'lists the checked paths without the trailing slash',
  JSON.stringify(o)
)
ok(
  (await sel.inputValue()) === 'team',
  'the saved value is preselected',
  await sel.inputValue()
)
await sel.selectOption('ops')
await pg.waitForTimeout(300)
ok(
  (await get('defaultSubpath')).defaultSubpath === 'ops',
  'choosing a path saves it',
  JSON.stringify(await get('defaultSubpath'))
)
await sync({ secrets: ['main/', 'team/'] })
await pg.waitForTimeout(500)
o = await opts()
ok(
  o.length === 3 &&
    /ops \(not checked in Options\)/.test(o[2]) &&
    (await sel.inputValue()) === 'ops',
  'an unchecked saved value stays visible and selected',
  JSON.stringify(o)
)
await sync({ secrets: ['main/', 'team/', 'new/'] })
await pg.waitForTimeout(500)
ok(
  (await opts()).includes('new'),
  'a path checked on Options appears without reloading'
)
await pg.reload()
await pg.waitForTimeout(800)
ok((await sel.inputValue()) === 'ops', 'value survives a reload')
await sw.evaluate(() => chrome.storage.sync.clear())
await pg.reload()
await pg.waitForTimeout(800)
o = await opts()
ok(
  o.length === 1 && /^main/.test(o[0]),
  'nothing checked: falls back to the default "main"',
  JSON.stringify(o)
)
ok(errs.length === 0, 'no page errors', errs.join('|'))
await finish()
