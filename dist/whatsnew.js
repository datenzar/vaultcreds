/* global browser */

async function initTheme() {
  const result = await browser.storage.sync.get('darkTheme')
  document.body.classList.toggle('dark-theme', result.darkTheme === true)
}

async function loadNotes() {
  const response = await fetch(browser.runtime.getURL('whatsnew.json'))
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

// The notes are shown as text only: nothing from the file is read as HTML
function renderNotes({ version, date, groups }) {
  document.getElementById('whatsnew-title').textContent =
    `What’s new in ${version}`
  document.getElementById('whatsnew-date').textContent = date

  const container = document.getElementById('whatsnew-groups')
  for (const group of groups) {
    const title = document.createElement('h3')
    title.className = 'whatsnew__group'
    title.textContent = group.title

    const list = document.createElement('ul')
    list.className = 'whatsnew__list'
    for (const item of group.items) {
      const row = document.createElement('li')
      if (item.scope) {
        const scope = document.createElement('strong')
        scope.textContent = `${item.scope}: `
        row.append(scope)
      }
      row.append(item.text)
      list.append(row)
    }
    container.append(title, list)
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initTheme()
  // Opening the page answers the banner in the popup
  await browser.storage.local.remove('whatsNewPending')
  try {
    renderNotes(await loadNotes())
  } catch {
    document.getElementById('whatsnew-empty').hidden = false
  }
})
