/* eslint-disable no-console */
/* eslint-disable no-unused-vars */
/* global browser chrome */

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
