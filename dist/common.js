/* eslint-disable no-unused-vars */
/* global browser chrome */

// Vault token storage. A token from a password login is kept in
// storage.session (gone when the browser closes); a token from web login or
// the token grabber is kept in storage.local. Only one of them is stored at a
// time, and the session token wins when reading.
async function getVaultToken() {
  const session = (await browser.storage.session.get('vaultToken')).vaultToken
  if (session) return session
  return (await browser.storage.local.get('vaultToken')).vaultToken
}

async function setVaultToken(token, { persistent }) {
  const [keep, drop] = persistent ? ['local', 'session'] : ['session', 'local']
  await browser.storage[keep].set({ vaultToken: token })
  await browser.storage[drop].remove('vaultToken')
}

async function clearVaultToken() {
  await browser.storage.session.remove('vaultToken')
  await browser.storage.local.remove('vaultToken')
}

function storePathComponents(storePath) {
  let path = 'secret/vaultCreds'
  if (storePath && storePath.length > 0) {
    path = storePath.replace(/\/+$/, '')
  }
  const pathComponents = path.split('/')
  const storeRoot = pathComponents[0]
  const storeSubPath =
    pathComponents.length > 0 ? pathComponents.slice(1).join('/') : ''

  return {
    root: storeRoot,
    subPath: storeSubPath,
  }
}

if (!browser.browserAction) {
  browser.browserAction = chrome.browserAction ?? chrome.action
}

function applyTheme(isDark) {
  document.body.classList.toggle('dark-theme', isDark)
}

async function initTheme() {
  const result = await browser.storage.sync.get('darkTheme')
  applyTheme(result.darkTheme === true)
}

initTheme()
