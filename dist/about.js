/* global browser */

async function applyTheme(isDark) {
  document.body.classList.toggle('dark-theme', isDark)
}

async function initTheme() {
  const result = await browser.storage.sync.get('darkTheme')
  applyTheme(result.darkTheme === true)
}

const REPORT_EMAIL = 'vaultcreds@afteroot.info'

// The mailbox turns each email into a GitLab issue, so users need no account.
// Only the version and the browser are added: no tokens, addresses or secrets.
function setupReportIssueLink(version) {
  const link = document.getElementById('report-issue')
  if (!link) return

  const body = [
    'What happened:',
    '',
    'What you expected:',
    '',
    'Steps to reproduce:',
    '1. ',
    '',
    '---',
    `VaultCreds: ${version}`,
    `Browser: ${navigator.userAgent}`,
  ].join('\n')
  const query = new URLSearchParams({
    subject: `VaultCreds ${version}: `,
    body,
  })
  // URLSearchParams encodes spaces as "+", which mail clients show literally
  link.href = `mailto:${REPORT_EMAIL}?${query.toString().replace(/\+/g, '%20')}`
}

document.addEventListener('DOMContentLoaded', async function () {
  await initTheme()

  const manifest = browser.runtime.getManifest()
  const versionElement = document.getElementById('version')
  if (versionElement && manifest.version) {
    versionElement.textContent = manifest.version
  }

  setupReportIssueLink(manifest.version)
})
