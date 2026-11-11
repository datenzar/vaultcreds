/* global browser */
// We can only access the TABs DOM with this script.
// It will get the credentials via message passing from the popup
// It is also responsible to copy strings to the clipboard

let justAutoFilled = false
let clipboardClearTimer = null
let pageIsNavigating = false
const NAVIGATION_FLAG_RESET_MS = 5000

// beforeunload fires as soon as a form submit starts a navigation, long before
// the Vault lookup that triggers `offer_save` has finished.
window.addEventListener(
  'beforeunload',
  () => {
    pageIsNavigating = true
    // The navigation may be cancelled; do not suppress the banner forever
    setTimeout(() => {
      pageIsNavigating = false
    }, NAVIGATION_FLAG_RESET_MS)
  },
  true
)

const SETTING_DEFAULTS = {
  autofillDelay: 800,
  bannerTimeout: 10,
  defaultSubpath: 'main',
  clipboardClear: true,
  clipboardTimeout: 30,
  saveBanner: true,
  quickfillEnabled: true,
  listOnFocus: false,
  fillToast: true,
}

async function getSettings() {
  const result = await browser.storage.sync.get([
    'autofillDelay',
    'bannerTimeout',
    'defaultSubpath',
    'clipboardClear',
    'clipboardTimeout',
    'saveBanner',
    'quickfillEnabled',
    'listOnFocus',
    'fillToast',
  ])
  return {
    autofillDelay: result.autofillDelay ?? SETTING_DEFAULTS.autofillDelay,
    bannerTimeout: result.bannerTimeout ?? SETTING_DEFAULTS.bannerTimeout,
    defaultSubpath: result.defaultSubpath ?? SETTING_DEFAULTS.defaultSubpath,
    clipboardClear: result.clipboardClear ?? SETTING_DEFAULTS.clipboardClear,
    clipboardTimeout:
      result.clipboardTimeout ?? SETTING_DEFAULTS.clipboardTimeout,
    saveBanner: result.saveBanner ?? SETTING_DEFAULTS.saveBanner,
    quickfillEnabled:
      result.quickfillEnabled ?? SETTING_DEFAULTS.quickfillEnabled,
    listOnFocus: result.listOnFocus ?? SETTING_DEFAULTS.listOnFocus,
    fillToast: result.fillToast ?? SETTING_DEFAULTS.fillToast,
  }
}

browser.runtime.onMessage.addListener((request) => {
  switch (request.message) {
    case 'copy_to_clipboard':
      handleCopyToClipboard(request)
      break
    case 'fill_creds':
      justAutoFilled = true
      setTimeout(() => {
        justAutoFilled = false
      }, 2000)
      if (!request.isUserTriggered) {
        getSettings().then((s) => {
          setTimeout(handleFillCredits.bind(null, request), s.autofillDelay)
        })
      } else {
        handleFillCredits(request)
      }
      break
    case 'fetch_token':
      handleFetchToken()
      break
    case 'offer_save':
      getSettings().then((s) => {
        // A normal form submit navigates away: skip the banner here, the next
        // page shows it from the pending save. Showing it on both pages made
        // it pop up, vanish and pop up again.
        if (s.saveBanner && !pageIsNavigating) {
          showSaveBanner(
            request.hostname,
            request.username,
            request.password,
            request.update
          )
        }
      })
      break
  }
})

function handleCopyToClipboard(request) {
  const el = document.createElement('textarea')
  el.value = request.string
  el.setAttribute('readonly', '')
  el.style.position = 'absolute'
  el.style.left = '-9999px'
  document.body.appendChild(el)
  const selected =
    document.getSelection().rangeCount > 0
      ? document.getSelection().getRangeAt(0)
      : false
  el.select()
  document.execCommand('copy')
  document.body.removeChild(el)
  if (selected) {
    document.getSelection().removeAllRanges()
    document.getSelection().addRange(selected)
  }

  // Auto-clear clipboard
  getSettings().then((s) => {
    if (!s.clipboardClear) return
    if (clipboardClearTimer) clearTimeout(clipboardClearTimer)
    clipboardClearTimer = setTimeout(() => {
      console.log(
        '[VaultCreds] clearing clipboard after',
        s.clipboardTimeout,
        'seconds'
      )
      const el = document.createElement('textarea')
      el.value = ' '
      el.setAttribute('readonly', '')
      el.style.position = 'fixed' // ← змінили з absolute на fixed
      el.style.top = '0'
      el.style.left = '0'
      el.style.opacity = '0'
      el.style.pointerEvents = 'none'
      document.body.appendChild(el)
      el.focus()
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      clipboardClearTimer = null
    }, s.clipboardTimeout * 1000)
  })
}

function findUsernameNodeIn(
  parentNode,
  checkVisibility,
  isUserTriggered = false
) {
  const matches = [
    '[type="text"][name="LoginUserName"]',
    '[autocomplete~="email"]',
    '[autocomplete~="username"]',
    '[autocomplete="nickname"]',
    'input[id="username"]',
    'input[id="userid"]',
    'input[id="login"]',
    'input[id="email"]',
    'textarea[id="username"]',
    'textarea[id="userid"]',
    'textarea[id="login"]',
    'textarea[id="email"]',
    '[type="email"]',
    '[name="user_name"]',
    '[name="user"]',
    '[name="auth[username]"]',
    '[type="text"][name="username"]',
    '[type="text"][name="userid"]',
    '[type="text"][name="login"]',
    '[type="text"][name="email"]',
    '[type="text"][name="mail"]',
    '[type="text"][name="nickname"]',
    '[type="text"][name="nick"]',
  ]

  if (parentNode instanceof HTMLFormElement || isUserTriggered) {
    matches.push('[type="text"]')
  }

  for (const selector of matches) {
    const allUsernameNodes = parentNode.querySelectorAll(selector)
    let usernameNode = null
    for (const node of allUsernameNodes) {
      if (checkVisibility ? isVisible(node) : true) {
        usernameNode = node
        break
      }
    }
    if (usernameNode) return usernameNode
  }

  return null
}

function createEvent(name) {
  const event = document.createEvent('Events')
  event.initEvent(name, true, true)
  return event
}

function fillIn(node, value) {
  node.focus()
  node.value = value
  node.dispatchEvent(createEvent('input'))
  node.dispatchEvent(createEvent('change'))
  node.blur()

  const originalBorder = node.style.border
  const originalTransition = node.style.transition
  node.style.transition = 'border 0.7s ease'
  node.style.border = '2px solid #1c96fc'
  setTimeout(() => {
    node.style.border = originalBorder
    node.style.transition = originalTransition
  }, 4000)
}

function isVisible(node) {
  if (!node.offsetParent) return false
  if (node.style.display === 'none') return false
  if (node.style.visibility === 'hidden') return false
  const computedStyle = window.getComputedStyle(node)
  return computedStyle.getPropertyValue('visibility') !== 'hidden'
}

function findPasswordInput() {
  const passwordNodes = document.querySelectorAll("input[type='password']")
  for (const node of passwordNodes) {
    if (isVisible(node)) return node
  }
  return passwordNodes.length > 0 ? passwordNodes[0] : null
}

function handleFillCredits(request) {
  const passwordNode = findPasswordInput()
  if (passwordNode) {
    fillIn(passwordNode, request.password)
  }

  const formNode = passwordNode?.closest('form')
  const usernameNode = formNode
    ? findUsernameNodeIn(formNode, true)
    : findUsernameNodeIn(document, true, request.isUserTriggered)
  // The password step of a split login has no username field to fill
  if (!usernameNode && !passwordNode) return

  if (usernameNode && !request.passwordOnly) {
    fillIn(usernameNode, request.username)
  }

  // Username step of a split login: the password follows on the next step
  if (request.autoLogin && !(passwordNode && isVisible(passwordNode))) {
    pendingLogin = { username: request.username, at: Date.now() }
  }

  const login = shortLogin(request.username)
  if (request.autoLogin) {
    const formNode = passwordNode?.closest('form') || document
    setTimeout(() => {
      const pressed = clickSubmitButton(formNode)
      showFillToast(
        pressed
          ? `Filled: ${login} · ${pressedLabel(pressed)} pressed`
          : `Filled: ${login}`
      )
    }, 300)
    browser.runtime.sendMessage({ message: 'close_popup' })
  } else {
    showFillToast(`Filled: ${login}`)
  }
}

const FILL_TOAST_MS = 2500
const FILL_TOAST_MAX_LOGIN = 40

// Only the login name is ever shown, and a long one is cut
function shortLogin(username) {
  const login = String(username ?? '')
  return login.length > FILL_TOAST_MAX_LOGIN
    ? `${login.slice(0, FILL_TOAST_MAX_LOGIN - 1)}…`
    : login
}

function pressedLabel(button) {
  const text = (button.textContent || button.value || '').trim().toLowerCase()
  return NEXT_STEP_WORDS.includes(text) ? 'Next' : 'Sign in'
}

// A short notice in a corner of the page. It ignores the mouse, so it never
// blocks the page, and it removes itself. The text is set as plain text.
async function showFillToast(text) {
  try {
    const settings = await getSettings()
    if (!settings.fillToast) return
    const isDark =
      (await browser.storage.sync.get('darkTheme')).darkTheme === true
    const c = quickFillColors(isDark)

    document.getElementById('vaultcreds-toast')?.remove()
    const host = document.createElement('div')
    host.id = 'vaultcreds-toast'
    host.style.cssText =
      'all:initial;position:fixed;right:16px;bottom:16px;' +
      'z-index:2147483647;pointer-events:none;'
    const shadow = host.attachShadow({ mode: 'closed' })
    const toast = document.createElement('div')
    toast.setAttribute('role', 'status')
    toast.style.cssText = `
      font:13px/1.4 sans-serif;
      max-width:320px;
      padding:8px 12px;
      border-radius:8px;
      background:${c.bg};
      color:${c.text};
      border:0.5px solid ${c.border};
      box-shadow:${c.shadow};
    `
    toast.textContent = text
    shadow.append(toast)
    document.body.appendChild(host)
    setTimeout(() => host.remove(), FILL_TOAST_MS)
  } catch {
    // The notice is cosmetic: never let it break a fill
  }
}

function handleFetchToken() {
  let element = ''
  for (const [, value] of Object.entries(window.localStorage)) {
    try {
      element = JSON.parse(value)
    } catch {
      continue
    }
    if (
      Object.prototype.hasOwnProperty.call(element, 'token') &&
      Object.prototype.hasOwnProperty.call(element, 'ttl') &&
      Object.prototype.hasOwnProperty.call(element, 'policies')
    ) {
      browser.runtime.sendMessage({
        type: 'fetch_token',
        token: element.token,
        policies: element.policies,
        address: window.location.origin,
      })
      return
    }
  }
  browser.runtime.sendMessage({
    type: 'token_missing',
    token: element.token,
    policies: element.policies,
    address: window.location.origin,
  })
}

const NEXT_STEP_WORDS = ['next', 'continue', 'далі', 'продовжити']

function clickSubmitButton(scope) {
  {
    // Pages like Google's have no form and an unlabelled submit button that
    // does nothing, so a button named Next/Continue has to win over it
    const buttons = scope.querySelectorAll(
      'button, input[type="button"], input[type="submit"]'
    )
    for (const el of buttons) {
      const text = (el.textContent || el.value || '').trim().toLowerCase()
      if (NEXT_STEP_WORDS.includes(text) && isVisible(el)) {
        setTimeout(() => el.click(), 200)
        return el
      }
    }
  }

  const submitSelectors = [
    'button[type="submit"]',
    'input[type="submit"]',
    'button',
    'input',
  ]

  for (const selector of submitSelectors) {
    const elements = scope.querySelectorAll(selector)
    for (const el of elements) {
      const text = (el.textContent || el.value || '').toLowerCase()
      const isSubmitBtn =
        el.type === 'submit' ||
        text.includes('login') ||
        text.includes('sign in') ||
        text.includes('log in') ||
        text.includes('submit') ||
        text.includes('enter')

      if (isSubmitBtn && isVisible(el)) {
        setTimeout(() => el.click(), 200)
        return el
      }
    }
  }
  return false
}

function checkBadge() {
  browser.runtime.sendMessage({ type: 'auto_fill_secrets' })
}

async function checkPendingSave() {
  const settings = await getSettings()
  if (!settings.saveBanner) return

  const response = await browser.runtime.sendMessage({
    type: 'get_pending_save',
  })
  if (!response) return

  const currentHostname = window.location.hostname.replace(/^www\./, '')
  if (response.hostname.replace(/^www\./, '') !== currentHostname) return

  showSaveBanner(
    response.hostname,
    response.username,
    response.password,
    response.update
  )
}

// The password a submitted form is about. A password change form has the
// current password, the new one and its copy: the new one is the value that is
// typed twice. Any other form (a login, a sign up) is about its first password.
function newPasswordIn(form) {
  const values = [...form.querySelectorAll('input[type="password"]')]
    .map((node) => node.value)
    .filter(Boolean)
  if (values.length >= 3 && values[1] === values[2]) return values[1]
  return values[0] ?? ''
}

function detectFormSubmit() {
  document.addEventListener(
    'submit',
    async (e) => {
      if (justAutoFilled) return

      const settings = await getSettings()
      if (!settings.saveBanner) return

      const form = e.target
      const password = newPasswordIn(form)
      if (!password) return

      const usernameNode = findUsernameNodeIn(form, false)
      if (!usernameNode || !usernameNode.value) return

      browser.runtime.sendMessage({
        type: 'check_credentials_exist',
        hostname: window.location.hostname,
        username: usernameNode.value,
        password,
      })
    },
    true
  )
}

// update: the account is already in Vault with another password, so the banner
// offers to write the new one instead of asking where to save a new account
async function showSaveBanner(hostname, username, password, update = false) {
  const existing = document.getElementById('vaultcreds-banner')
  if (existing) existing.remove()

  const settings = await getSettings()
  const isDark =
    (await browser.storage.sync.get('darkTheme')).darkTheme === true

  const c = isDark
    ? {
        bg: '#1e2330',
        border: '#3a3f4a',
        text: '#e2e6ed',
        subtext: '#9aa3b0',
        infoBg: '#252c3a',
        selectBg: '#1e2330',
        selectColor: '#e2e6ed',
        selectBorder: '#3a3f4a',
        ignoreBorder: '#3a3f4a',
        ignoreColor: '#9aa3b0',
        shadow:
          '0 8px 4px -4px rgba(0,0,0,0.3), 0 6px 8px -2px rgba(0,0,0,0.2)',
      }
    : {
        bg: '#ffffff',
        border: '#bac1cc',
        text: '#111',
        subtext: '#6f7682',
        infoBg: '#f7f8fa',
        selectBg: '#fff',
        selectColor: '#111',
        selectBorder: '#bac1cc',
        ignoreBorder: '#bac1cc',
        ignoreColor: '#6f7682',
        shadow:
          '0 8px 4px -4px rgba(10,10,10,0.1), 0 6px 8px -2px rgba(10,10,10,0.05)',
      }

  const secretList = update
    ? []
    : (await browser.runtime.sendMessage({ type: 'get_secret_list' })) || [
        settings.defaultSubpath,
      ]

  const secretPaths = secretList
    .map((p) => p.replace(/\/+$/, ''))
    .filter((v, i, a) => a.indexOf(v) === i)

  // The banner lives in a closed shadow root: page CSS (e.g. a global
  // `button { height: ... }`) cannot restyle it and page scripts cannot read it.
  // `all: initial` on the host stops inherited page styles from leaking in.
  const banner = document.createElement('div')
  banner.id = 'vaultcreds-banner'
  banner.style.cssText = `
    all: initial;
    position: fixed;
    top: -200px;
    right: 20px;
    z-index: 2147483647;
    transition: top 650ms cubic-bezier(0.34, 1.56, 0.64, 1);
  `
  const shadowRoot = banner.attachShadow({ mode: 'closed' })

  const card = document.createElement('div')
  card.style.cssText = `
    background: ${c.bg};
    border: 0.5px solid ${c.border};
    border-left: 3px solid #1c96fc;
    border-radius: 10px;
    padding: 14px 16px;
    max-width: 300px;
    font-family: sans-serif;
    font-size: 13px;
    box-shadow: ${c.shadow};
  `

  card.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="2" y="7" width="12" height="8" rx="1.5" stroke="#1c96fc" stroke-width="1.5"/>
        <path d="M5 7V5a3 3 0 016 0v2" stroke="#1c96fc" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="8" cy="11" r="1" fill="#1c96fc"/>
      </svg>
      <span style="font-size:13px;font-weight:600;color:${c.text};">VaultCreds — ${update ? 'Update password?' : 'Save password?'}</span>
    </div>
    <div style="background:${c.infoBg};border-radius:6px;padding:8px 10px;margin-bottom:10px;">
      <div id="vc-hostname" style="color:${c.subtext};font-size:12px;margin-bottom:2px;"></div>
      <div id="vc-username" style="color:${c.text};font-weight:600;font-size:12px;"></div>
    </div>
    <div id="vc-path-row" style="margin-bottom:10px;">
      <label style="font-size:11px;font-weight:600;color:${c.subtext};display:block;margin-bottom:4px;">Save to:</label>
      <select id="vc-path-select" style="
        width:100%;
        height:32px;
        border:1px solid ${c.selectBorder};
        border-radius:6px;
        padding:0 8px;
        font-size:12px;
        color:${c.selectColor};
        background:${c.selectBg};
        cursor:pointer;
      "></select>
    </div>
    <div style="display:flex;gap:8px;">
      <button id="vc-save-btn" style="flex:1;box-sizing:border-box;height:32px;background:#1c96fc;color:#fff;border:none;border-radius:6px;padding:0;font-size:13px;font-weight:600;line-height:1;cursor:pointer;">${update ? 'Update' : 'Save'}</button>
      <button id="vc-ignore-btn" style="flex:1;box-sizing:border-box;height:32px;background:transparent;color:${c.ignoreColor};border:1px solid ${c.ignoreBorder};border-radius:6px;padding:0;font-size:13px;line-height:1;cursor:pointer;">Ignore</button>
    </div>
  `

  // Untrusted values (page hostname, typed login, Vault paths) are only set
  // through textContent/Option so they are never parsed as HTML.
  card.querySelector('#vc-hostname').textContent = hostname
  card.querySelector('#vc-username').textContent = `Login: ${username}`
  const pathSelect = card.querySelector('#vc-path-select')
  card.querySelector('#vc-path-row').hidden = update
  for (const path of secretPaths) {
    pathSelect.add(
      new Option(path, path, false, path === settings.defaultSubpath)
    )
  }

  shadowRoot.append(card)
  document.body.appendChild(banner)

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      banner.style.top = '20px'
    })
  })

  // The timeout counts inactivity: the countdown is paused while the pointer
  // is over the banner or focus is inside it (e.g. while choosing a path)
  let bannerClosed = false
  let pointerInside = false
  let focusInside = false
  let closeTimer = null

  function scheduleClose() {
    clearTimeout(closeTimer)
    closeTimer = setTimeout(
      () => closeBanner(banner),
      settings.bannerTimeout * 1000
    )
  }

  function syncCloseTimer() {
    if (pointerInside || focusInside) {
      clearTimeout(closeTimer)
    } else {
      scheduleClose()
    }
  }

  function closeBanner(b) {
    if (bannerClosed) return
    bannerClosed = true
    clearTimeout(closeTimer)
    b.style.top = '-200px'
    setTimeout(() => b?.remove(), 600)
    // The user has dealt with this offer: do not show it again on the next page
    browser.runtime.sendMessage({ type: 'clear_pending_save' })
  }

  card.querySelector('#vc-save-btn').addEventListener('click', () => {
    if (update) {
      browser.runtime.sendMessage({
        type: 'update_credentials',
        hostname,
        username,
        password,
      })
    } else {
      browser.runtime.sendMessage({
        type: 'save_credentials',
        hostname,
        username,
        password,
        subPath: pathSelect.value || settings.defaultSubpath,
      })
    }
    closeBanner(banner)
  })

  card
    .querySelector('#vc-ignore-btn')
    .addEventListener('click', () => closeBanner(banner))

  card.addEventListener('mouseenter', () => {
    pointerInside = true
    syncCloseTimer()
  })
  card.addEventListener('mouseleave', () => {
    pointerInside = false
    syncCloseTimer()
  })
  card.addEventListener('focusin', () => {
    focusInside = true
    syncCloseTimer()
  })
  card.addEventListener('focusout', (event) => {
    focusInside = !!event.relatedTarget && card.contains(event.relatedTarget)
    syncCloseTimer()
  })

  scheduleClose()
}

// Position functions of the icons on the page; each one removes its icon when
// its field is gone. Declared before the first injectQuickFillIcons() call.
// With Auto login, the account chosen on the username step of a split login
// is remembered (in memory only) so its password can follow on the next step
const PENDING_LOGIN_SECONDS = 60
let pendingLogin = null

const quickFillIcons = new Set()
let credentialsCheck = null

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    checkBadge()
    checkPendingSave()
    injectQuickFillIcons()
  })
} else {
  checkBadge()
  checkPendingSave()
  injectQuickFillIcons()
}

// Whether Vault has a secret for this site. Cached for a short time so that
// page changes do not repeat the request.
function pageHasCredentials() {
  const now = Date.now()
  if (!credentialsCheck || now - credentialsCheck.at > 30000) {
    credentialsCheck = {
      at: now,
      result: browser.runtime
        .sendMessage({
          type: 'has_credentials_for_page',
          hostname: window.location.hostname,
        })
        // 'locked' still gets the icon: its list explains how to unlock
        .then((found) => found === true || found === 'locked')
        .catch(() => false),
    }
  }
  return credentialsCheck.result
}

// Split logins swap the form without a page load: look again when the page
// changes (once the changes settle)
let iconTimer
new MutationObserver(() => {
  clearTimeout(iconTimer)
  iconTimer = setTimeout(injectQuickFillIcons, 300)
}).observe(document.documentElement, { childList: true, subtree: true })

async function injectQuickFillIcons() {
  for (const reposition of [...quickFillIcons]) reposition()
  const settings = await getSettings()
  if (!settings.quickfillEnabled) return

  const passwordFields = [
    ...document.querySelectorAll(
      [
        "input[type='password']",
        "input[id*='password' i]",
        "input[name*='password' i]",
        "input[id*='pass' i]",
        "input[name*='pass' i]",
        "input[placeholder*='password' i]",
        "input[placeholder*='пароль' i]",
      ].join(',')
    ),
  ].filter((el) => el.tagName === 'INPUT')

  const labelFields = [
    ...document.querySelectorAll(
      [
        "label[for*='password' i]",
        "label[for*='pass' i]",
        "label[for*='пароль' i]",
      ].join(',')
    ),
  ]
    .map((l) => document.getElementById(l.htmlFor))
    .filter(Boolean)

  const allFields = [...new Set([...passwordFields, ...labelFields])].filter(
    (el) => el && el.tagName === 'INPUT'
  )

  if (allFields.some(isVisible)) await continuePendingLogin()

  const fields = [...allFields]
  // A split login shows the username alone first: offer the icon there too, but
  // only when the page has no password field and there are secrets for the site
  if (!allFields.some(isVisible)) {
    const usernameField = findUsernameNodeIn(document, true)
    if (usernameField && (await pageHasCredentials())) {
      fields.push(usernameField)
    }
  }

  for (const field of fields) attachQuickFillIcon(field)
}

async function continuePendingLogin() {
  const pending = pendingLogin
  pendingLogin = null
  if (!pending || Date.now() - pending.at > PENDING_LOGIN_SECONDS * 1000) return
  const { autoLogin } = await browser.storage.sync.get('autoLogin')
  if (autoLogin !== true) return

  // Asked again so that a locked extension still gives nothing away
  const response = await browser.runtime
    .sendMessage({
      type: 'get_credentials_for_page',
      hostname: window.location.hostname,
    })
    .catch(() => null)
  if (!Array.isArray(response)) return
  const cred = response.find((c) => c.username === pending.username)
  if (!cred) return

  handleFillCredits({
    username: cred.username,
    password: cred.password,
    isUserTriggered: true,
    passwordOnly: true,
    autoLogin: true,
  })
}

function attachQuickFillIcon(field) {
  if (field.dataset.vcInjected) return
  field.dataset.vcInjected = 'true'

  const fieldHeight = field.offsetHeight
  const iconSize = Math.max(14, Math.min(20, fieldHeight - 6))
  const svgSize = Math.round(iconSize * 0.6)

  const icon = document.createElement('div')
  icon.style.cssText = `
    position: fixed;
    width: ${iconSize}px;
    height: ${iconSize}px;
    background: #1c96fc;
    border-radius: 3px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2147483646;
  `
  icon.innerHTML = `
    <svg width="${svgSize}" height="${svgSize}" viewBox="0 0 16 16" fill="none">
      <rect x="2" y="7" width="12" height="8" rx="1.5" stroke="#fff" stroke-width="1.5"/>
      <path d="M5 7V5a3 3 0 016 0v2" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="8" cy="11" r="1" fill="#fff"/>
    </svg>
  `

  document.body.appendChild(icon)

  const positionIcon = () => {
    if (!field.isConnected) {
      // The page replaced its form (split logins do): drop the stale icon
      icon.remove()
      quickFillIcons.delete(positionIcon)
      window.removeEventListener('scroll', positionIcon)
      window.removeEventListener('resize', positionIcon)
      return
    }
    const rect = field.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) {
      icon.style.display = 'none'
      return
    }
    icon.style.display = 'flex'
    icon.style.top = `${rect.top + rect.height / 2 - iconSize / 2}px`
    icon.style.left = `${rect.right - iconSize - 3}px`
  }

  quickFillIcons.add(positionIcon)
  positionIcon()
  window.addEventListener('scroll', positionIcon, { passive: true })
  window.addEventListener('resize', positionIcon, { passive: true })

  icon.addEventListener('click', async (e) => {
    e.stopPropagation()
    await showQuickFillDropdown(icon, field)
  })

  // Alt+Down opens the list from the keyboard, the way a combo box does. It
  // works in the username field too, where the user usually starts typing
  const usernameField = findUsernameNodeIn(document, true)
  for (const target of new Set([field, usernameField])) {
    if (!target || target.dataset.vcShortcut) continue
    target.dataset.vcShortcut = 'true'
    // A hidden field has a hidden icon (Google keeps one): anchor to the field
    const anchorFor = () =>
      icon.getBoundingClientRect().width > 0 ? icon : target

    target.addEventListener('keydown', (event) => {
      if (!event.altKey || event.key !== 'ArrowDown') return
      event.preventDefault()
      if (quickFill?.host.isConnected) {
        // Opened by a focus: Alt+Down moves into the list
        const { list } = quickFill
        ;(list.querySelector('[role="option"]') || list).focus()
        return
      }
      showQuickFillDropdown(anchorFor(), target)
    })

    // The optional "list accounts on focus": only for a focus the user caused
    target.addEventListener('focus', async () => {
      if (!isUserFocus(target)) return
      if (!(await getSettings()).listOnFocus) return
      showQuickFillDropdown(anchorFor(), target, { onFocus: true })
    })
    // A click on a field that already has the focus (after Esc, say) brings the
    // list back: no focus event comes for it
    target.addEventListener('pointerdown', async (event) => {
      if (!event.isTrusted || document.activeElement !== target) return
      if (quickFill?.host.isConnected) return
      if (!(await getSettings()).listOnFocus) return
      showQuickFillDropdown(anchorFor(), target, { onFocus: true })
    })
  }
}

// A focus counts as the user's own only right after a click on the field (or
// its label) or a Tab key press. A page that focuses a field by script, e.g.
// when it loads, must not open the list by itself.
const USER_FOCUS_WINDOW_MS = 400
let lastUserInput = null
document.addEventListener(
  'pointerdown',
  (event) => {
    if (event.isTrusted) {
      lastUserInput = { at: performance.now(), target: event.target }
    }
  },
  true
)
document.addEventListener(
  'keydown',
  (event) => {
    if (event.isTrusted && event.key === 'Tab') {
      lastUserInput = { at: performance.now(), target: null }
    }
  },
  true
)

function isUserFocus(field) {
  const input = lastUserInput
  lastUserInput = null
  if (!input || performance.now() - input.at > USER_FOCUS_WINDOW_MS) {
    return false
  }
  if (!input.target) return true
  return (
    field.contains(input.target) ||
    input.target.closest?.('label')?.control === field
  )
}

// Colours of the quick fill dropdown, following the dark theme setting
function quickFillColors(isDark) {
  return isDark
    ? {
        bg: '#1e2330',
        border: '#3a3f4a',
        shadow: '0 8px 24px rgba(0,0,0,0.5)',
        text: '#e2e6ed',
        subtext: '#9aa3b0',
        divider: '#2c3240',
        hover: '#252c3a',
      }
    : {
        bg: '#fff',
        border: '#bac1cc',
        shadow: '0 8px 24px rgba(0,0,0,0.12)',
        text: '#111',
        subtext: '#6f7682',
        divider: '#f0f2f5',
        hover: '#f7f8fa',
      }
}

// The password is asked for only now, after the user picked the account
async function fillAccount(account) {
  const credentials = await browser.runtime
    .sendMessage({
      type: 'get_password_for_account',
      hostname: window.location.hostname,
      id: account.id,
    })
    .catch(() => null)
  if (!credentials || credentials.locked || !credentials.password) return

  // The icon follows the same Auto login switch as the popup
  const { autoLogin } = await browser.storage.sync.get('autoLogin')
  browser.runtime
    .sendMessage({
      type: 'last_used_set',
      hostname: window.location.hostname,
      id: account.id,
    })
    .catch(() => {})
  handleFillCredits({
    username: credentials.username,
    password: credentials.password,
    isUserTriggered: true,
    autoLogin: autoLogin === true,
  })
}

// The open quick fill list: { host, list }, or null. The list lives in a closed
// shadow root (#65), so the page cannot find it with getElementById and the
// script keeps its own reference.
let quickFill = null

// "field" gets the focus back when the list is closed with the keyboard.
// With onFocus the list opened by itself: the field keeps the focus (the user
// may want to type), Down moves into the list, and an empty list stays hidden.
async function showQuickFillDropdown(anchor, field, { onFocus = false } = {}) {
  // Read before the toggle check, so two quick clicks cannot open two lists
  const isDark =
    (await browser.storage.sync.get('darkTheme')).darkTheme === true
  const c = quickFillColors(isDark)

  if (quickFill?.host.isConnected) {
    if (!onFocus) quickFill.host.remove()
    return
  }

  // The list lives in a closed shadow root: page scripts cannot read the
  // account names, watch the list or restyle it. `all: initial` on the host
  // stops inherited page styles from leaking in.
  const host = document.createElement('div')
  host.id = 'vc-quickfill'
  host.style.cssText = `
    all: initial;
    position: absolute;
    z-index: 2147483647;
  `
  const root = host.attachShadow({ mode: 'closed' })

  const dropdown = document.createElement('div')
  dropdown.id = 'vc-quickfill-dropdown'
  dropdown.style.cssText = `
    background: ${c.bg};
    border: 0.5px solid ${c.border};
    border-radius: 8px;
    box-shadow: ${c.shadow};
    min-width: 220px;
    font-family: sans-serif;
    overflow: hidden;
  `

  // The list ends at the right edge of the anchor and stays inside the window
  const rect = anchor.getBoundingClientRect()
  const left = Math.max(8, rect.right - 200)
  host.style.top = `${rect.bottom + window.scrollY + 6}px`
  host.style.left = `${left + window.scrollX}px`

  const loading = document.createElement('div')
  loading.style.cssText = `padding:12px 14px;font-size:13px;color:${c.subtext};`
  loading.textContent = 'Loading...'
  dropdown.appendChild(loading)
  root.appendChild(dropdown)
  document.body.appendChild(host)
  quickFill = { host, list: dropdown }

  let items = []
  const fieldListeners = []
  const onDocumentClick = (event) => {
    if (!host.isConnected) {
      document.removeEventListener('click', onDocumentClick)
      return
    }
    // The click that focused the field must not close the list it opened
    if (onFocus && field?.contains(event.target)) return
    dismiss()
  }
  const dismiss = () => {
    host.remove()
    document.removeEventListener('click', onDocumentClick)
    for (const [type, listener] of fieldListeners) {
      field.removeEventListener(type, listener)
    }
  }
  const close = () => {
    dismiss()
    // Not a focus of the user: the list must not open again by itself
    lastUserInput = null
    field?.focus()
  }

  if (onFocus) {
    // The list is a hint: typing, leaving the field or Esc put it away
    const listen = (type, listener) => {
      field.addEventListener(type, listener)
      fieldListeners.push([type, listener])
    }
    listen('keydown', (event) => {
      if (event.key === 'ArrowDown' && items.length > 0) {
        event.preventDefault()
        event.stopPropagation()
        items[0].focus()
      } else if (event.key === 'Escape') {
        event.stopPropagation()
        dismiss()
      }
    })
    listen('input', dismiss)
    listen('blur', (event) => {
      // Seen from the page, a focus inside the list is on the host
      if (event.relatedTarget !== host) dismiss()
    })
  }

  // Закриваємо при кліку поза dropdown
  setTimeout(() => document.addEventListener('click', onDocumentClick), 0)

  // Names only: no password is sent to the page before the user picks one
  const response = await browser.runtime.sendMessage({
    type: 'get_accounts_for_page',
    hostname: window.location.hostname,
  })
  // Closed while loading (the user already left the field)
  if (!host.isConnected) return

  dropdown.innerHTML = ''
  const activators = new Map()

  if (response && response.locked) {
    // The PIN is never typed into a web page: unlock in the extension popup.
    // The message opens the popup; if that is not possible it stays a hint.
    const locked = document.createElement('div')
    const hint = `padding:12px 14px;font-size:13px;color:${c.subtext};`
    locked.style.cssText = `${hint}cursor:pointer;text-decoration:underline;`
    locked.textContent =
      'VaultCreds is locked. Click here to enter the PIN in the popup.'
    locked.tabIndex = -1
    locked.setAttribute('role', 'button')
    locked.addEventListener('click', async (event) => {
      // Keep the list open: the click must not reach the "click outside" handler
      event.stopPropagation()
      const result = await browser.runtime
        .sendMessage({ type: 'open_popup' })
        .catch(() => null)
      if (result && result.opened) {
        dismiss()
        return
      }
      locked.style.cssText = hint
      locked.textContent =
        'VaultCreds is locked. Click the extension icon and enter the PIN.'
    })
    dropdown.appendChild(locked)
  } else if (!Array.isArray(response) || response.length === 0) {
    if (onFocus) {
      dismiss()
      return
    }
    const empty = document.createElement('div')
    empty.style.cssText = `padding:12px 14px;font-size:13px;color:${c.subtext};`
    empty.textContent = 'No credentials found'
    dropdown.appendChild(empty)
  } else {
    for (const cred of response) {
      const item = document.createElement('div')
      item.style.cssText = `
        padding:10px 14px;
        font-size:13px;
        cursor:pointer;
        border-bottom:0.5px solid ${c.divider};
        display:flex;
        flex-direction:column;
        gap:2px;
      `
      const usernameLabel = document.createElement('span')
      usernameLabel.style.cssText = `font-weight:600;color:${c.text};`
      usernameLabel.textContent = cred.username
      const hostnameLabel = document.createElement('span')
      hostnameLabel.style.cssText = `color:${c.subtext};font-size:11px;`
      hostnameLabel.textContent = cred.lastUsed
        ? `${cred.hostname} · last used`
        : cred.hostname
      item.append(usernameLabel, hostnameLabel)
      item.tabIndex = -1
      item.setAttribute('role', 'option')
      item.addEventListener(
        'mouseenter',
        () => (item.style.background = c.hover)
      )
      item.addEventListener('mouseleave', () => {
        if (root.activeElement !== item) item.style.background = c.bg
      })
      // The focused account is marked like the hovered one, plus an outline
      item.addEventListener('focus', () => {
        item.style.background = c.hover
        item.style.outline = '2px solid #1c96fc'
        item.style.outlineOffset = '-2px'
      })
      item.addEventListener('blur', () => {
        item.style.background = c.bg
        item.style.outline = 'none'
      })
      const pick = () => {
        dismiss()
        fillAccount(cred)
      }
      activators.set(item, pick)
      // A click made by the page's own script must not fetch a password
      item.addEventListener('click', (event) => {
        if (event.isTrusted) pick()
      })
      dropdown.appendChild(item)
    }
  }

  items = [...dropdown.querySelectorAll('[role="option"]')]
  if (items.length > 0) {
    dropdown.setAttribute('role', 'listbox')
    dropdown.setAttribute('aria-label', 'VaultCreds accounts')
  }

  // The keys never reach the page, which may have shortcuts of its own
  dropdown.tabIndex = -1
  dropdown.addEventListener('keydown', (event) => {
    event.stopPropagation()
    const index = items.indexOf(root.activeElement)
    const last = items.length - 1
    let target
    switch (event.key) {
      case 'ArrowDown':
        target = items[index >= last ? 0 : index + 1]
        break
      case 'ArrowUp':
        target = items[index <= 0 ? last : index - 1]
        break
      case 'Home':
        target = items[0]
        break
      case 'End':
        target = items[last]
        break
      case 'Enter':
      case ' ': {
        event.preventDefault()
        const activate = activators.get(root.activeElement)
        if (activate) {
          if (event.isTrusted) activate()
        } else if (root.activeElement !== dropdown) {
          root.activeElement.click()
        }
        return
      }
      case 'Escape':
      case 'Tab':
        // Tab would leave the list for the end of the page: back to the field
        event.preventDefault()
        close()
        return
      default:
        return
    }
    event.preventDefault()
    target?.focus()
  })

  // The first account (or the hint, when there is none) takes the focus; a list
  // that opened by itself leaves the focus in the field
  if (!onFocus) {
    const first = items[0] || dropdown.firstElementChild || dropdown
    first.focus()
  }
}

detectFormSubmit()
