// An open Options page must not answer the messages of other pages: the popup
// then got no answer from the background and showed "VaultCreds is locked".
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { step, sleep, ctx, extId, finish } = env

const options = await ctx.newPage()
await options.goto(`chrome-extension://${extId}/options.html`)
await sleep(1500)
const popup = await ctx.newPage()
await popup.goto(`chrome-extension://${extId}/popup.html`)
await sleep(500)

await step(
  'popup: pin_status is answered by the background while Options is open',
  async () => {
    const answers = await popup.evaluate(async () => {
      const results = []
      for (let i = 0; i < 40; i++) {
        results.push(await browser.runtime.sendMessage({ type: 'pin_status' }))
      }
      return results
    })
    const empty = answers.filter(
      (answer) => !answer || answer.enabled !== false
    )
    return empty.length === 0 || `${empty.length} of 40 answers were wrong`
  }
)
await step(
  'popup: it does not show the PIN prompt while Options is open',
  async () =>
    (await popup.locator('.pin-overlay').count()) === 0 || 'locked screen'
)

await finish()
