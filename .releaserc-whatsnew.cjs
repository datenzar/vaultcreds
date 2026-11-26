// Turns the release notes of semantic-release into the small JSON file that the
// extension shows after an update (the "What's new" page). The file is written
// before the extension is zipped, so it always matches the released version.
const fs = require('node:fs')
const path = require('node:path')

const OUTPUT = path.join('dist', 'whatsnew.json')

// "## [1.7.0](https://.../compare/v1.6.3...v1.7.0) (2026-11-07)"
const HEADING =
  /^##\s+\[?(\d+\.\d+\.\d+[^\]\s)]*)\]?(?:\([^)]*\))?\s*\((\d{4}-\d{2}-\d{2})\)/m
// "* **scope:** text ([abc1234](https://.../commit/abc1234...))"
const ITEM = /^\*\s+(?:\*\*([^*]+?):\*\*\s+)?(.+)$/
const COMMIT_LINKS =
  /\s*\(\[[^\]]+\]\([^)]*\)(?:,\s*\[[^\]]+\]\([^)]*\))*\)\s*$/
// ", closes [#64](https://.../issues/64) group/project#5": the issues that the
// commit closes follow the commit links
const ISSUE_REFERENCES =
  /,\s*closes(?:\s+(?:\[[^\]]*#[^\]]*\]\([^)]*\)|[\w./-]*#[\w-]+))+\s*$/

// ":sparkles: Features" -> "Features"
function cleanTitle(title) {
  return title.replace(/:[a-z_]+:/g, '').trim()
}

// Plain text for the page: no links, no code marks, no commit or issue
// references
function cleanText(text) {
  return text
    .replace(ISSUE_REFERENCES, '')
    .replace(COMMIT_LINKS, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '')
    .trim()
}

// The first (newest) release of the notes -> { version, date, groups }
function parseNotes(notes) {
  const heading = HEADING.exec(notes)
  if (!heading) throw new Error('The release notes have no version heading')

  const body = notes.slice(heading.index + heading[0].length)
  const next = body.search(/^##\s/m)
  const lines = (next < 0 ? body : body.slice(0, next)).split('\n')

  const groups = []
  for (const line of lines) {
    if (line.startsWith('### ')) {
      groups.push({ title: cleanTitle(line.slice(4)), items: [] })
      continue
    }
    const item = ITEM.exec(line)
    if (item && groups.length > 0) {
      groups.at(-1).items.push({
        scope: item[1] || '',
        text: cleanText(item[2]),
      })
    }
  }
  return {
    version: heading[1],
    date: heading[2],
    groups: groups.filter((group) => group.items.length > 0),
  }
}

// semantic-release "prepare" step
function prepare(pluginConfig, { nextRelease, cwd = process.cwd(), logger }) {
  const target = path.join(cwd, OUTPUT)
  const data = parseNotes(nextRelease.notes)
  fs.writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`)
  logger?.log(`Wrote the release notes of ${data.version} to ${OUTPUT}`)
}

module.exports = { parseNotes, prepare }
