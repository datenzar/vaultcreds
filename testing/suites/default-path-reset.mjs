// The default save path falls back when its folder is unchecked (#51).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { ctx, sw, finish, log: ok, extId: id } = env
const set = (o) => sw.evaluate((o) => chrome.storage.sync.set(o), o)
const get = () =>
  sw
    .evaluate(() => chrome.storage.sync.get('defaultSubpath'))
    .then((r) => r.defaultSubpath)
const pg = await ctx.newPage()
const errs = []
pg.on('pageerror', (e) => errs.push(e.message))
await pg.goto(`chrome-extension://${id}/options.html`)
await pg.waitForTimeout(800)
const run = async (secrets, def, unchecked) => {
  await set({ defaultSubpath: def, secrets })
  await pg.evaluate(
    ([u, s]) => resetDefaultSubpathIfUnchecked(u, s),
    [unchecked, secrets]
  )
  return get()
}
ok(
  typeof (await pg.evaluate(() => typeof resetDefaultSubpathIfUnchecked)) ===
    'string' &&
    (await pg.evaluate(() => typeof resetDefaultSubpathIfUnchecked)) ===
      'function',
  'function exists'
)
let r = await run(['team/', 'ops/'], 'main', 'main/')
ok(r === 'team', 'default unchecked -> first active', r)
r = await run(['main/', 'ops/'], 'main', 'ops/')
ok(r === 'main', 'other folder unchecked -> unchanged', r)
r = await run([], 'main', 'main/')
ok(r === 'main', 'nothing active -> fallback main', r)
r = await run([], 'globalogic', 'globalogic/')
ok(r === 'main', 'last active default unchecked -> main', r)
r = await run(['globalogic', 'x/'], 'globalogic', 'globalogic/')
ok(r === 'globalogic', 'still active in other form -> unchanged', r)
await sw.evaluate(() => chrome.storage.sync.clear())
await pg.evaluate(() => resetDefaultSubpathIfUnchecked('main/', ['a/']))
r = await get()
ok(r === 'a', 'no stored default treated as main', r)
ok(
  errs.length === 0 ||
    errs.every((e) => /Vault|token|Failed to fetch/i.test(e)),
  'no unexpected page errors',
  errs.join('|')
)
await finish()
