// The options of the password generator in the save form, and the strength
// indicator that agrees with the password report (#66).
import { createEnv } from '../lib/env.mjs'

const env = await createEnv({})
const { step, sleep, sw, extId, open, finish } = env
const stored = async () =>
  (await sw.evaluate(() => chrome.storage.sync.get('generatorOptions')))
    .generatorOptions

const openPopup = async () => {
  const page = await open(`chrome-extension://${extId}/popup.html`, 'popup')
  await page.waitForFunction(() => typeof secretList !== 'undefined', null, {
    timeout: 20000,
  })
  await page.click('#toggle-save')
  await page.waitForSelector('#new-password', { state: 'visible' })
  return page
}
const generate = async (page) => {
  await page.click('#generate-pass')
  return page.inputValue('#new-password')
}
const classes = (password) => ({
  lower: /[a-z]/.test(password),
  upper: /[A-Z]/.test(password),
  digits: /[0-9]/.test(password),
  symbols: /[^a-zA-Z0-9]/.test(password),
})
const strength = (page) => page.locator('#strength-label').innerText()

let popup = await openPopup()

// ---- the panel
await step('the options are closed until they are asked for', async () =>
  popup.locator('#generator-options').isHidden()
)
let password = await generate(popup)
await step(
  'with nothing chosen: 20 characters from all groups',
  async () =>
    (password.length === 20 &&
      Object.values(classes(password)).every(Boolean)) ||
    password
)
await popup.click('#generator-toggle')
await step('the gear button opens the options and says so', async () => {
  const expanded = await popup.getAttribute(
    '#generator-toggle',
    'aria-expanded'
  )
  return (
    ((await popup.locator('#generator-options').isVisible()) &&
      expanded === 'true') ||
    'expanded=' + expanded
  )
})
await step('the options show the defaults', async () => {
  const shown = await popup.evaluate(() => ({
    length: document.getElementById('generator-length').value,
    groups: ['lower', 'upper', 'digits', 'symbols'].map(
      (g) => document.getElementById('generator-' + g).checked
    ),
  }))
  return (
    (shown.length === '20' && shown.groups.every(Boolean)) ||
    JSON.stringify(shown)
  )
})

// ---- the length and the groups are respected
await popup.fill('#generator-length', '32')
await popup.locator('#generator-length').blur()
await popup.uncheck('#generator-symbols')
await popup.uncheck('#generator-upper')
await sleep(300)
const samples = []
for (let i = 0; i < 10; i++) samples.push(await generate(popup))
await step('the chosen length and groups are used', async () => {
  const bad = samples.filter((p) => {
    const c = classes(p)
    return !(p.length === 32 && c.lower && c.digits && !c.upper && !c.symbols)
  })
  return bad.length === 0 || bad.join(' ')
})
await step('the choice is stored', async () => {
  const options = await stored()
  // The storage returns the keys in its own order: compare field by field
  const wanted = {
    length: 32,
    lower: true,
    upper: false,
    digits: true,
    symbols: false,
  }
  return (
    (Object.keys(options).length === 5 &&
      Object.entries(wanted).every(([key, value]) => options[key] === value)) ||
    JSON.stringify(options)
  )
})

// ---- limits
await popup.fill('#generator-length', '5')
await popup.locator('#generator-length').blur()
await sleep(300)
await step('a length below the minimum becomes 12', async () => {
  const shown = await popup.inputValue('#generator-length')
  const made = (await generate(popup)).length
  return (
    (shown === '12' && made === 12 && (await stored()).length === 12) ||
    `shown=${shown} made=${made}`
  )
})
await popup.fill('#generator-length', '500')
await popup.locator('#generator-length').blur()
await sleep(300)
await step('a length above the maximum becomes 64', async () => {
  const shown = await popup.inputValue('#generator-length')
  const made = (await generate(popup)).length
  return (shown === '64' && made === 64) || `shown=${shown} made=${made}`
})
await popup.uncheck('#generator-digits')
await sleep(200)
await popup.click('#generator-lower')
await sleep(300)
await step('the last group cannot be switched off', async () => {
  const lower = await popup.isChecked('#generator-lower')
  const options = await stored()
  password = await generate(popup)
  return (
    (lower && options.lower && /^[a-z]{64}$/.test(password)) ||
    JSON.stringify({ lower, options, password })
  )
})
await popup.close()

// ---- remembered
popup = await openPopup()
await step('a new popup remembers the choice', async () => {
  password = await generate(popup)
  const length = await popup.inputValue('#generator-length')
  return (
    (length === '64' && /^[a-z]{64}$/.test(password)) ||
    `length=${length} ${password}`
  )
})

// ---- the indicator agrees with the report
await popup.fill('#new-password', 'Password1')
await step('Password1 is shown as very weak, a common password', async () => {
  const text = await strength(popup)
  return /Very weak/.test(text) && /common/i.test(text) ? true : text
})
await popup.fill('#new-password', 'QWERTY123')
await step('a common password in another case too', async () => {
  const text = await strength(popup)
  return /Very weak/.test(text) ? true : text
})
await popup.fill('#new-password', 'Tr0ub4dor&3xK9!')
await step('a long mixed password is still very strong', async () => {
  const text = await strength(popup)
  return text === 'Very strong' || text
})
await popup.fill('#new-password', 'Password1x')
await step('a password that is not on the list keeps its score', async () => {
  const text = await strength(popup)
  return text === 'Good' || text
})
await step('the bar is never empty for a typed password', async () => {
  await popup.fill('#new-password', 'abc')
  const width = await popup.evaluate(
    () => document.getElementById('strength-bar').getBoundingClientRect().width
  )
  return width > 0 || 'width=' + width
})

// ---- the bar shows a part of one gradient over the whole scale
const barStyle = (page) =>
  page.evaluate(() => {
    const bar = document.getElementById('strength-bar')
    const style = getComputedStyle(bar)
    return {
      image: style.backgroundImage,
      // The width of the gradient, in widths of the track
      scale:
        (Number.parseFloat(style.backgroundSize) / 100) *
        (bar.getBoundingClientRect().width /
          bar.parentElement.getBoundingClientRect().width),
    }
  })
await popup.fill('#new-password', 'Password1x')
// The width of the bar is animated
await sleep(500)
let bar = await barStyle(popup)
await step('the bar is filled with a gradient from red to green', async () => {
  return (
    (bar.image.startsWith('linear-gradient') &&
      bar.image.includes('rgb(220, 53, 69)') &&
      bar.image.includes('rgb(30, 126, 52)')) ||
    bar.image
  )
})
await step(
  'the gradient is as wide as the track for a partly filled bar',
  async () => {
    return Math.abs(bar.scale - 1) < 0.02 || 'scale=' + bar.scale
  }
)
await popup.fill('#new-password', 'Tr0ub4dor&3xK9!')
await sleep(500)
bar = await barStyle(popup)
await step('the gradient is as wide as the track for a full bar', async () => {
  return Math.abs(bar.scale - 1) < 0.02 || 'scale=' + bar.scale
})

// ---- stored options that are broken do not break the generator
await sw.evaluate(() =>
  chrome.storage.sync.set({ generatorOptions: { length: 'x', lower: 7 } })
)
await popup.close()
popup = await openPopup()
password = await generate(popup)
await step(
  'broken stored options fall back to the defaults',
  async () => password.length === 20 || password
)

await finish()
