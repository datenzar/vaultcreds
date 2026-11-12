/* global browser Notify html initTheme ensureUnlocked getVaultToken storePathComponents checkFolder extractCredentialsSets analyzePasswords generatePassword siteUrlForKey vaultSecretEditUrl */

const notify = new Notify(document.querySelector('#notify'))

const runButton = document.getElementById('run-report')
const progress = document.getElementById('report-progress')

// Secrets read at the same time: enough to be quick, few enough for Vault
const CONCURRENCY = 6

async function readSecret({ address, token, storeComponents, folder, key }) {
  const url = `${address}/v1/${storeComponents.root}/data/${storeComponents.subPath}/${folder}/${key}`
  const response = await fetch(url, {
    headers: { 'X-Vault-Token': token, 'Content-Type': 'application/json' },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const body = await response.json()
  return extractCredentialsSets(body.data.data)
}

// Runs the tasks with at most "limit" of them in progress at once
async function runPool(tasks, limit, onDone) {
  let next = 0
  let done = 0
  const workers = Array.from({ length: limit }, async () => {
    while (next < tasks.length) {
      const task = tasks[next++]
      await task()
      onDone(++done)
    }
  })
  await Promise.all(workers)
}

// Reads every secret of the active folders: { entries, failed, folders }
// An entry holds a password for the analysis only; it never leaves this page.
async function collectEntries() {
  const { vaultAddress, storePath, secrets } = await browser.storage.sync.get([
    'vaultAddress',
    'storePath',
    'secrets',
  ])
  const token = await getVaultToken()
  const folders = [
    ...new Set((secrets || []).map((path) => path.replace(/\/+$/, ''))),
  ]
  if (!token || !vaultAddress) return { error: 'login' }
  if (folders.length === 0) return { error: 'folders' }

  const address = vaultAddress.replace(/\/+$/, '')
  const storeComponents = storePathComponents(storePath)
  const listed = await Promise.all(
    folders.map((folder) =>
      checkFolder({ address, token, storeComponents, folder })
    )
  )

  const secretsToRead = listed.flatMap(({ folder, keys }) =>
    keys.map((key) => ({ folder, key }))
  )
  const entries = []
  let failed = 0
  const tasks = secretsToRead.map(({ folder, key }) => async () => {
    try {
      const sets = await readSecret({
        address,
        token,
        storeComponents,
        folder,
        key,
      })
      for (const set of sets) {
        entries.push({
          folder,
          key,
          title: set.title,
          username: set.username,
          password: set.password,
        })
      }
    } catch {
      // One unreadable secret must not stop the report
      failed++
    }
  })
  await runPool(tasks, CONCURRENCY, (done) => {
    progress.textContent = `Read ${done} of ${tasks.length} secrets...`
  })
  return {
    entries,
    failed,
    secretCount: tasks.length,
    address,
    storeComponents,
  }
}

function entryRow(entry, extra, vault) {
  const row = document.createElement('li')
  row.className = 'report__row'

  const name = document.createElement('strong')
  name.textContent = entry.title || entry.key
  row.append(name)

  const detail = document.createElement('span')
  detail.className = 'report__detail'
  detail.textContent = `${entry.username} \u00b7 ${entry.folder}/${entry.key}`
  row.append(detail)

  if (extra) {
    const badge = document.createElement('span')
    badge.className = 'report__badge'
    badge.textContent = extra
    row.append(badge)
  }

  // Both links open in a new tab: the password is changed on the site and in Vault
  const links = document.createElement('span')
  links.className = 'report__links'
  const site = siteUrlForKey(entry.key)
  if (site) links.append(reportLink(site, 'Open site'))
  const secret = vaultSecretEditUrl({
    ...vault,
    folder: entry.folder,
    key: entry.key,
  })
  if (secret) links.append(reportLink(secret, 'Edit in Vault'))

  const regenerate = document.createElement('button')
  regenerate.type = 'button'
  regenerate.className = 'button report__generate'
  regenerate.textContent = 'Generate and save'
  regenerate.addEventListener('click', () => askToReplace(row, entry))
  links.append(regenerate)
  row.append(links)
  return row
}

// The password of an entry is replaced only after the user has confirmed it
// for this very entry
function askToReplace(row, entry) {
  row.querySelector('.report__confirm')?.remove()
  const confirm = document.createElement('fieldset')
  confirm.className = 'report__confirm'

  const question = document.createElement('span')
  question.textContent = `Replace the password of ${entry.username} in ${entry.folder}/${entry.key}? A new version is saved in Vault; the old one stays in its history.`

  const yes = document.createElement('button')
  yes.type = 'button'
  yes.className = 'button button--primary'
  yes.textContent = 'Replace'
  yes.addEventListener('click', () => replacePassword(entry))

  const no = document.createElement('button')
  no.type = 'button'
  no.className = 'button'
  no.textContent = 'Cancel'
  no.addEventListener('click', () => confirm.remove())

  confirm.append(question, yes, no)
  row.append(confirm)
}

// The only place where a password is shown: the new one, once
const generated = document.getElementById('report-generated')

function clearGenerated() {
  generated.textContent = ''
  generated.hidden = true
}

function showGenerated(entry, password) {
  clearGenerated()
  const text = document.createElement('p')
  text.textContent = `New password for ${entry.username} in ${entry.folder}/${entry.key}. It is shown only now: set it on the site before leaving this page.`

  const value = document.createElement('code')
  value.className = 'report__password'
  value.textContent = password

  const copy = document.createElement('button')
  copy.type = 'button'
  copy.className = 'button'
  copy.textContent = 'Copy'
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(password)
      copy.textContent = 'Copied'
    } catch {
      copy.textContent = 'Copy failed'
    }
  })

  const done = document.createElement('button')
  done.type = 'button'
  done.className = 'button'
  done.textContent = 'Hide'
  done.addEventListener('click', clearGenerated)

  generated.append(text, value, copy, done)
  const site = siteUrlForKey(entry.key)
  if (site) generated.append(reportLink(site, 'Open site'))
  generated.hidden = false
}

async function replacePassword(entry) {
  notify.clear()
  if (!(await ensureUnlocked({ cancellable: true }))) return
  // The generator options chosen in the save form of the popup
  const { generatorOptions } =
    await browser.storage.sync.get('generatorOptions')
  const password = generatePassword(generatorOptions)
  const answer = await browser.runtime.sendMessage({
    type: 'set_account_password',
    folder: entry.folder,
    key: entry.key,
    username: entry.username,
    password,
  })
  if (!answer?.ok) {
    notify.error(
      `The password was not changed: ${answer?.error || 'no answer'}`
    )
    return
  }
  showGenerated(entry, password)
  // The list is checked again: the entry should be gone from it
  await runReport()
}

function reportLink(href, text) {
  const link = document.createElement('a')
  link.className = 'link'
  link.href = href
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.textContent = text
  return link
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

// Names only: the analysis result has no password
function renderReport(
  { weak, reused },
  { failed, secretCount, address, storeComponents }
) {
  const vault = { address, storeComponents }
  const summary = [
    `Checked ${plural(secretCount - failed, 'secret', 'secrets')}.`,
  ]
  if (failed > 0) {
    summary.push(`${plural(failed, 'secret', 'secrets')} could not be read.`)
  }
  document.getElementById('report-summary').textContent = summary.join(' ')

  const weakSection = document.getElementById('report-weak')
  const weakList = document.getElementById('report-weak-list')
  weakList.textContent = ''
  weakSection.hidden = weak.length === 0
  document.getElementById('report-weak-title').textContent =
    `Weak passwords (${weak.length})`
  for (const entry of weak) {
    weakList.append(entryRow(entry, entry.reason, vault))
  }

  const reusedSection = document.getElementById('report-reused')
  const groups = document.getElementById('report-reused-groups')
  groups.textContent = ''
  reusedSection.hidden = reused.length === 0
  document.getElementById('report-reused-title').textContent =
    `Reused passwords (${plural(reused.length, 'group', 'groups')})`
  for (const group of reused) {
    const heading = document.createElement('p')
    heading.className = 'report__group'
    heading.textContent = `The same password in ${group.length} entries`
    const list = document.createElement('ul')
    list.className = 'report__list'
    for (const entry of group) list.append(entryRow(entry, '', vault))
    groups.append(heading, list)
  }

  document.getElementById('report-ok').hidden =
    weak.length > 0 || reused.length > 0
  document.getElementById('report-result').hidden = false
}

async function runReport() {
  runButton.disabled = true
  notify.clear()
  progress.textContent = 'Reading secrets...'
  document.getElementById('report-result').hidden = true
  try {
    const collected = await collectEntries()
    if (collected.error === 'login') {
      notify.info(
        html`Log in on the
          <a href="/options.html" class="link">options page</a> first.`,
        { removeOption: false }
      )
      return
    }
    if (collected.error === 'folders') {
      notify.info(
        html`No folders are selected. Choose them on the
          <a href="/options.html" class="link">options page</a>.`,
        { removeOption: false }
      )
      return
    }
    progress.textContent = 'Checking...'
    const result = await analyzePasswords(collected.entries)
    // The passwords are not needed any more
    collected.entries.length = 0
    renderReport(result, collected)
  } catch (error) {
    notify.error(`The check failed: ${error.message}`)
  } finally {
    progress.textContent = ''
    runButton.disabled = false
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initTheme()
  // Nothing is read until the PIN (if one is set) is entered
  if (!(await ensureUnlocked({ cancellable: false }))) return
  runButton.addEventListener('click', runReport)
})
