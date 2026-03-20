/* eslint-disable no-console */
/* global browser */
// We can only access the TABs DOM with this script.
// It will get the credentials via message passing from the popup
// It is also responsible to copy strings to the clipboard

let justAutoFilled = false
let clipboardClearTimer = null

const SETTING_DEFAULTS = {
  autofillDelay: 800,
  bannerTimeout: 10,
  defaultSubpath: 'main',
  clipboardClear: true,
  clipboardTimeout: 30,
  saveBanner: true,
}

async function getSettings() {
  const result = await browser.storage.sync.get([
    'autofillDelay',
    'bannerTimeout',
    'defaultSubpath',
    'clipboardClear',
    'clipboardTimeout',
    'saveBanner',
  ])
  return {
    autofillDelay: result.autofillDelay ?? SETTING_DEFAULTS.autofillDelay,
    bannerTimeout: result.bannerTimeout ?? SETTING_DEFAULTS.bannerTimeout,
    defaultSubpath: result.defaultSubpath ?? SETTING_DEFAULTS.defaultSubpath,
    clipboardClear: result.clipboardClear ?? SETTING_DEFAULTS.clipboardClear,
    clipboardTimeout:
      result.clipboardTimeout ?? SETTING_DEFAULTS.clipboardTimeout,
    saveBanner: result.saveBanner ?? SETTING_DEFAULTS.saveBanner,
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
        if (s.saveBanner) {
          showSaveBanner(request.hostname, request.username, request.password)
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
      const result = document.execCommand('copy')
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
    '[autocomplete="email"]',
    '[autocomplete="username"]',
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
  // eslint-disable-next-line quotes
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
  if (!usernameNode) return

  fillIn(usernameNode, request.username)

  if (request.autoLogin) {
    const formNode = passwordNode?.closest('form') || document
    setTimeout(() => {
      clickSubmitButton(formNode)
    }, 300)
    browser.runtime.sendMessage({ message: 'close_popup' })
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

function clickSubmitButton(scope) {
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
        return true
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

  showSaveBanner(response.hostname, response.username, response.password)
}

function detectFormSubmit() {
  document.addEventListener(
    'submit',
    async (e) => {
      if (justAutoFilled) return

      const settings = await getSettings()
      if (!settings.saveBanner) return

      const form = e.target
      const passwordNode = form.querySelector('input[type="password"]')
      if (!passwordNode || !passwordNode.value) return

      const usernameNode = findUsernameNodeIn(form, false)
      if (!usernameNode || !usernameNode.value) return

      browser.runtime.sendMessage({
        type: 'check_credentials_exist',
        hostname: window.location.hostname,
        username: usernameNode.value,
        password: passwordNode.value,
      })
    },
    true
  )
}

async function showSaveBanner(hostname, username, password) {
  const existing = document.getElementById('vaultcreds-banner')
  if (existing) existing.remove()

  const settings = await getSettings()

  const secretList = (await browser.runtime.sendMessage({
    type: 'get_secret_list',
  })) || [settings.defaultSubpath]

  const options = secretList
    .map((p) => p.replace(/\/+$/, ''))
    .filter((v, i, a) => a.indexOf(v) === i)
    .map(
      (p) =>
        `<option value="${p}"${p === settings.defaultSubpath ? ' selected' : ''}>${p}</option>`
    )
    .join('')

  const banner = document.createElement('div')
  banner.id = 'vaultcreds-banner'
  banner.style.cssText = `
    position: fixed;
    top: -200px;
    right: 20px;
    z-index: 2147483647;
    background: #ffffff;
    border: 0.5px solid #bac1cc;
    border-left: 3px solid #1c96fc;
    border-radius: 10px;
    padding: 14px 16px;
    max-width: 300px;
    font-family: sans-serif;
    font-size: 13px;
    box-shadow: 0 8px 4px -4px rgba(10,10,10,0.1), 0 6px 8px -2px rgba(10,10,10,0.05);
    transition: top 650ms cubic-bezier(0.34, 1.56, 0.64, 1);
  `

  banner.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="2" y="7" width="12" height="8" rx="1.5" stroke="#1c96fc" stroke-width="1.5"/>
        <path d="M5 7V5a3 3 0 016 0v2" stroke="#1c96fc" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="8" cy="11" r="1" fill="#1c96fc"/>
      </svg>
      <span style="font-size:13px;font-weight:600;color:#111;">VaultCreds — Save password?</span>
    </div>
    <div style="background:#f7f8fa;border-radius:6px;padding:8px 10px;margin-bottom:10px;">
      <div style="color:#6f7682;font-size:12px;margin-bottom:2px;">${hostname}</div>
      <div style="color:#111;font-weight:600;font-size:12px;">Login: ${username}</div>
    </div>
    <div style="margin-bottom:10px;">
      <label style="font-size:11px;font-weight:600;color:#6f7682;display:block;margin-bottom:4px;">Save to:</label>
      <select id="vc-path-select" style="
        width:100%;
        height:32px;
        border:1px solid #bac1cc;
        border-radius:6px;
        padding:0 8px;
        font-size:12px;
        color:#111;
        background:#fff;
        cursor:pointer;
      ">${options}</select>
    </div>
    <div style="display:flex;gap:8px;">
      <button id="vc-save-btn" style="flex:1;background:#1c96fc;color:#fff;border:none;border-radius:6px;padding:7px 0;font-size:13px;font-weight:600;cursor:pointer;">💾 Save</button>
      <button id="vc-ignore-btn" style="flex:1;background:transparent;color:#6f7682;border:1px solid #bac1cc;border-radius:6px;padding:7px 0;font-size:13px;cursor:pointer;">❌ Ignore</button>
    </div>
  `

  document.body.appendChild(banner)

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      banner.style.top = '20px'
    })
  })

  function closeBanner(b) {
    b.style.top = '-200px'
    setTimeout(() => b?.remove(), 600)
  }

  document.getElementById('vc-save-btn').addEventListener('click', () => {
    const subPath =
      document.getElementById('vc-path-select').value || settings.defaultSubpath
    browser.runtime.sendMessage({
      type: 'save_credentials',
      hostname,
      username,
      password,
      subPath,
    })
    closeBanner(banner)
  })

  document.getElementById('vc-ignore-btn').addEventListener('click', () => {
    closeBanner(banner)
  })

  setTimeout(() => closeBanner(banner), settings.bannerTimeout * 1000)
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    checkBadge()
    checkPendingSave()
  })
} else {
  checkBadge()
  checkPendingSave()
}

detectFormSubmit()
