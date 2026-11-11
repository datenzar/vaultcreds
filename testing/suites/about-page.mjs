// The About page: report an issue by email (#35).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { step, ctx, finish, extId: id } = env
const p = await ctx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`chrome-extension://${id}/about.html`)
await new Promise((r) => setTimeout(r, 800))
const href = await p.getAttribute('#report-issue', 'href')
const u = new URL(href)
const ver = await p.evaluate(() => chrome.runtime.getManifest().version)
await step(
  'Report Issue is a mailto to the project mailbox',
  async () =>
    (u.protocol === 'mailto:' && u.pathname === 'vaultcreds@afteroot.info') ||
    href
)
await step(
  'it no longer points to the GitLab tracker',
  async () => !href.includes('git.afteroot.info') || href
)
await step(
  'subject carries the version',
  async () =>
    u.searchParams.get('subject') === `VaultCreds ${ver}: ` ||
    u.searchParams.get('subject')
)
const body = u.searchParams.get('body') || ''
await step(
  'body has the template, version and browser',
  async () =>
    (body.includes('Steps to reproduce') &&
      body.includes('VaultCreds: ' + ver) &&
      /Browser: .*Chrome/.test(body)) ||
    body
)
await step(
  'no "+" is left for spaces',
  async () => !/\+/.test(href.split('?')[1]) || href
)
await step(
  'body holds nothing secret',
  async () =>
    !/token|password|vault address/i.test(
      body.replace('Steps to reproduce', '')
    ) || body
)
await step(
  'the link does not open a new tab',
  async () =>
    (await p.getAttribute('#report-issue', 'target')) === null || 'target set'
)
await step('no page errors', async () => errs.length === 0 || errs.join('|'))
await finish()
