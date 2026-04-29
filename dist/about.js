/* eslint-disable no-console */
/* global browser */

async function applyTheme(isDark) {
  document.body.classList.toggle('dark-theme', isDark)
}

async function initTheme() {
  const result = await browser.storage.sync.get('darkTheme')
  applyTheme(result.darkTheme === true)
}

document.addEventListener('DOMContentLoaded', async function () {
  await initTheme()

  const manifest = browser.runtime.getManifest()
  const versionElement = document.getElementById('version')
  if (versionElement && manifest.version) {
    versionElement.textContent = manifest.version
  }
})
