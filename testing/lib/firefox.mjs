// A real Firefox with the extension, for the Firefox checks (testing/firefox/).
// Playwright cannot load an extension into Firefox, so this is a small client
// of Marionette, the remote control that is built into Firefox. It needs no
// package: only a Firefox (the "firefox" of the PATH, or FIREFOX_PATH).

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { sleep } from './env.mjs'

// The key of an element reference in the answers of WebDriver
const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf'
// The host part of the pages of the extension: random in a real profile, fixed
// here so that the suite knows the addresses
const EXTENSION_UUID = '0f6a3c1e-7b1d-4c58-9a57-1f2e3d4c5b6a'

export const firefoxPath = () => process.env.FIREFOX_PATH || 'firefox'

// A free TCP port of this machine
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

// Connects to Marionette; null when nothing listens yet
function connect(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1')
    socket.once('connect', () => resolve(socket))
    socket.once('error', () => resolve(null))
  })
}

// The Marionette protocol: every message is "<length>:<json>". A command is
// [0, id, name, parameters], its answer [1, id, error, result]. Returns
// send(name, parameters), which resolves with the result.
async function openMarionette(port) {
  let socket = null
  for (let attempt = 0; attempt < 150 && !socket; attempt++) {
    await sleep(200)
    socket = await connect(port)
  }
  if (!socket) throw new Error('Firefox did not start its remote control')

  const waiting = new Map()
  let lastId = 0
  let buffer = Buffer.alloc(0)
  let greeted
  const greeting = new Promise((resolve) => (greeted = resolve))
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk])
    for (;;) {
      const colon = buffer.indexOf(':')
      if (colon < 0) return
      const end = colon + 1 + Number(buffer.subarray(0, colon))
      if (buffer.length < end) return
      const message = JSON.parse(buffer.subarray(colon + 1, end))
      buffer = buffer.subarray(end)
      // The first message is not an answer: it describes the server
      if (!Array.isArray(message)) {
        greeted()
        continue
      }
      const [, id, error, result] = message
      waiting.get(id)?.({ error, result })
      waiting.delete(id)
    }
  })
  await greeting

  return (name, parameters = {}) =>
    new Promise((resolve, reject) => {
      const id = ++lastId
      waiting.set(id, ({ error, result }) =>
        error
          ? reject(new Error(`${name}: ${error.error}: ${error.message}`))
          : resolve(result)
      )
      const text = JSON.stringify([0, id, name, parameters])
      socket.write(`${Buffer.byteLength(text)}:${text}`)
    })
}

// Starts a headless Firefox with a new profile and installs the extension of
// the directory "extension" (a Firefox variant, see build/firefox.mjs) the way
// about:debugging does. extensionId is the id of its manifest.
export async function launchFirefox({ extension, extensionId }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-firefox-'))
  const port = await freePort()
  const preferences = {
    'marionette.port': port,
    'extensions.webextensions.uuids': JSON.stringify({
      [extensionId]: EXTENSION_UUID,
    }),
    'browser.shell.checkDefaultBrowser': false,
    'app.update.enabled': false,
    'datareporting.policy.dataSubmissionEnabled': false,
  }
  fs.writeFileSync(
    path.join(profile, 'user.js'),
    Object.entries(preferences)
      .map(
        ([name, value]) =>
          `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});`
      )
      .join('\n')
  )

  // --remote-allow-system-access: the pages of an extension can be opened
  // only from the side of the browser itself (see "open" below)
  const firefox = spawn(
    firefoxPath(),
    [
      '--headless',
      '--no-remote',
      '--profile',
      profile,
      '--marionette',
      '--remote-allow-system-access',
    ],
    { stdio: 'ignore' }
  )
  const startError = new Promise((_, reject) =>
    firefox.once('error', (error) =>
      reject(new Error(`Cannot start ${firefoxPath()}: ${error.message}`))
    )
  )
  const send = await Promise.race([openMarionette(port), startError])
  await send('WebDriver:NewSession', { capabilities: {} })
  await send('Addon:Install', { path: extension, temporary: true })

  // Runs a script in the browser itself (not in a page)
  const inBrowser = async (script, args = []) => {
    await send('Marionette:SetContext', { value: 'chrome' })
    try {
      return (await send('WebDriver:ExecuteScript', { script, args })).value
    } finally {
      await send('Marionette:SetContext', { value: 'content' })
    }
  }

  // The page of the tab with the handle "handle". Its functions switch to the
  // tab first, so pages can be used in turn.
  const pageOf = (handle) => {
    const use = () => send('WebDriver:SwitchToWindow', { handle, focus: false })
    const find = async (selector) => {
      const { value } = await send('WebDriver:FindElement', {
        using: 'css selector',
        value: selector,
      })
      return value[ELEMENT_KEY]
    }
    // A real click of the mouse at a point of the page
    const clickAt = async (x, y) => {
      await use()
      await send('WebDriver:PerformActions', {
        actions: [
          {
            type: 'pointer',
            id: 'mouse',
            parameters: { pointerType: 'mouse' },
            actions: [
              { type: 'pointerMove', x: Math.round(x), y: Math.round(y) },
              { type: 'pointerDown', button: 0 },
              { type: 'pointerUp', button: 0 },
            ],
          },
        ],
      })
      await send('WebDriver:ReleaseActions')
    }
    const page = {
      handle,
      // Runs fn(...args) in the page and returns its (awaited) result. The
      // function sees the DOM and the window, not the "let" and "const"
      // variables of the scripts of the page.
      evaluate: async (fn, ...args) => {
        await use()
        const { value } = await send('WebDriver:ExecuteAsyncScript', {
          script: `const done = arguments[arguments.length - 1]
            Promise.resolve()
              .then(() => (${fn})(...Array.prototype.slice.call(arguments, 0, -1)))
              .then((result) => done({ result }), (error) => done({ error: String(error) }))`,
          args,
        })
        if (value.error) throw new Error(value.error)
        return value.result
      },
      // A real click of the mouse on the element
      click: async (selector) => {
        await use()
        await send('WebDriver:ElementClick', { id: await find(selector) })
      },
      clickAt,
      // Types the text into the field, as a user does (the field is emptied
      // first)
      fill: async (selector, text) => {
        await use()
        const id = await find(selector)
        await send('WebDriver:ElementClear', { id })
        await send('WebDriver:ElementSendKeys', { id, text })
      },
      // Makes the tab the one that the user looks at
      bringToFront: () =>
        send('WebDriver:SwitchToWindow', { handle, focus: true }),
      screenshot: async (file) => {
        await use()
        const { value } = await send('WebDriver:TakeScreenshot', { full: true })
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, Buffer.from(value, 'base64'))
      },
      // Closes the tab; nothing happens when the page closed itself (the
      // popup does after a pick)
      close: async () => {
        const open = await send('WebDriver:GetWindowHandles')
        if (!open.includes(handle)) return
        await use()
        await send('WebDriver:CloseWindow')
      },
    }
    return page
  }

  // Opens a new tab with the address. A page of the extension
  // ("moz-extension:") cannot be the target of a remote navigation, so the
  // browser itself opens it; "background: true" keeps the tab of the user in
  // front (the popup, opened as a tab, then finds the web page as active).
  const open = async (url, { background = false } = {}) => {
    const before = await send('WebDriver:GetWindowHandles')
    await inBrowser(
      `const [url, background] = arguments
       const { gBrowser } = Services.wm.getMostRecentWindow('navigator:browser')
       const tab = gBrowser.addTab(url, {
         triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
       })
       if (!background) gBrowser.selectedTab = tab`,
      [url, background]
    )
    let handle
    for (let attempt = 0; attempt < 50 && !handle; attempt++) {
      await sleep(100)
      const now = await send('WebDriver:GetWindowHandles')
      handle = now.find((candidate) => !before.includes(candidate))
    }
    if (!handle) throw new Error(`No tab was opened for ${url}`)
    const page = pageOf(handle)
    // The tab exists before its page: wait for the page of this address
    for (let attempt = 0; attempt < 100; attempt++) {
      const state = await page
        .evaluate(() => [location.href, document.readyState])
        .catch(() => null)
      if (state && state[0] !== 'about:blank' && state[1] === 'complete') break
      await sleep(100)
    }
    return page
  }

  return {
    extensionUrl: `moz-extension://${EXTENSION_UUID}`,
    open,
    // The errors that the scripts of the extension wrote to the console of
    // the browser (the background page has no other place to show them)
    errors: () =>
      inBrowser(
        `const [origin] = arguments
         return Services.console
           .getMessageArray()
           .filter((message) => message instanceof Ci.nsIScriptError)
           .filter(
             (message) =>
               message.sourceName.startsWith(origin) &&
               !(message.flags & Ci.nsIScriptError.warningFlag)
           )
           .map(
             (message) =>
               message.errorMessage +
               ' (' + message.sourceName.slice(origin.length) +
               ':' + message.lineNumber + ')'
           )`,
        [`moz-extension://${EXTENSION_UUID}`]
      ),
    // The version of the Firefox, for example "128.3.0"
    version: async () =>
      inBrowser('return Services.appinfo.version').catch(() => 'unknown'),
    close: async () => {
      await send('Marionette:Quit', {}).catch(() => {})
      firefox.kill()
      fs.rmSync(profile, { recursive: true, force: true })
    },
  }
}
