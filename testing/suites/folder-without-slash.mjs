// A folder stored without a trailing slash still works (#38).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({
  routes: ({ method, path: pathname, json }) => {
    if (!pathname.startsWith('/v1/secret/data/vaultCreds/other/')) return false
    if (method === 'POST') json(200, { data: { version: 1 } })
    else json(404, {})
    return true
  },
})
const { step, sleep, ctx, sw, extId, VAULT, finish } = env
const setSecrets = (secrets) =>
  sw.evaluate(
    async ([VAULT, secrets]) => {
      await chrome.storage.sync.set({
        vaultAddress: VAULT,
        storePath: 'secret/vaultCreds',
        secrets,
        authMethod: 'ldap',
        username: 'alice',
        autoLogin: false,
        popupTimeout: 300,
      })
      await chrome.storage.local.set({ vaultToken: 'tok' })
    },
    [VAULT, secrets]
  )
const creds = () =>
  sw.evaluate(async () =>
    (await getCredentialsForPage('127.0.0.1'))
      .map((c) => c.username + '|' + c.id)
      .sort()
  )
const secretsNow = () =>
  sw.evaluate(async () => (await chrome.storage.sync.get('secrets')).secrets)

for (const [label, value] of [
  ['"main/" (as Vault lists it)', ['main/']],
  ['"main" (no slash)', ['main']],
  ['"main//" (two slashes)', ['main//']],
]) {
  await setSecrets(value)
  await step(
    `credentials are found when the folder is stored as ${label}`,
    async () => {
      const c = await creds()
      return (
        (c.length === 2 &&
          c[0] === 'alice|main/127.0.0.1#alice' &&
          c[1] === 'bob|main/127.0.0.1#bob') ||
        JSON.stringify(c)
      )
    }
  )
}
await setSecrets(['main'])
await step(
  'the page check (badge and quick fill icon) finds a folder stored without a slash',
  async () =>
    (await sw.evaluate(() => hasCredentialsForPage('127.0.0.1'))) === true ||
    'false'
)

// Options opened with a folder stored without a slash must not drop it
await setSecrets(['main'])
const opt = await ctx.newPage()
await opt.goto(`chrome-extension://${extId}/options.html`)
await sleep(2500)
await step(
  'Options keeps a folder stored without a slash and shows it as active',
  async () => {
    const s = await secretsNow()
    const checked = await opt.evaluate(() =>
      [...document.querySelectorAll('#secretList input[type=checkbox]')]
        .filter((c) => c.checked)
        .map((c) => c.name)
    )
    return (
      (s.length === 1 && checked.length === 1) ||
      'stored=' + JSON.stringify(s) + ' checked=' + JSON.stringify(checked)
    )
  }
)

// The popup saving to a new folder must leave every stored folder in the Vault form
await setSecrets(['main/'])
const pop = await ctx.newPage()
await pop.goto(`chrome-extension://${extId}/popup.html`)
// The popup loads its settings asynchronously: saving before that fails
await pop.waitForFunction(
  () => typeof secretList !== 'undefined' && typeof vaultToken === 'string',
  null,
  { timeout: 20000 }
)
await pop.evaluate(async () => {
  await saveSecretToVault('new.example', 'zed', 'pw', 'other')
})
await step(
  'saving to a new folder from the popup stores folders with a trailing slash',
  async () => {
    const s = await secretsNow()
    return (
      JSON.stringify(s) === JSON.stringify(['main/', 'other/']) ||
      JSON.stringify(s)
    )
  }
)
await step(
  'credentials of the old folder are still found after that save',
  async () => {
    const c = await creds()
    return c.length === 2 || JSON.stringify(c)
  }
)
await finish()
