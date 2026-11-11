// Every link that opens a new tab has rel="noopener noreferrer" (#73): the page
// it opens gets no handle to the extension page and no referrer.
// Usage: node testing/unit/links-noopener.mjs [extension dir]
import fs from 'node:fs'
import path from 'node:path'

const dist = process.argv[2] ?? path.resolve(import.meta.dirname, '../../dist')
let total = 0
let failed = 0
const t = (name, ok, extra = '') => {
  total++
  if (!ok) failed++
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}
const hasRel = (text) => /noopener/.test(text) && /noreferrer/.test(text)

const names = fs.readdirSync(dist)

// Markup: the rel attribute of the tag itself
for (const name of names.filter((n) => n.endsWith('.html'))) {
  const source = fs.readFileSync(path.join(dist, name), 'utf8')
  const tags = source.match(/<a\b[^>]*target="_blank"[^>]*>/g) ?? []
  const bad = tags.filter(
    (tag) => !hasRel(tag.match(/rel="([^"]*)"/)?.[1] ?? '')
  )
  t(
    `${name}: ${tags.length} link(s) to a new tab, all with rel`,
    bad.length === 0,
    bad.join(' ')
  )
}

// Scripts: a link made in code sets rel next to target
const scripts = names.filter(
  (n) => n.endsWith('.js') && !n.startsWith('browser-polyfill')
)
for (const name of scripts) {
  const lines = fs.readFileSync(path.join(dist, name), 'utf8').split('\n')
  const bad = []
  lines.forEach((line, index) => {
    if (!/\.target\s*=\s*['"]_blank['"]/.test(line)) return
    const near = lines.slice(Math.max(0, index - 3), index + 4).join('\n')
    if (!hasRel(near.match(/\.rel\s*=\s*['"]([^'"]*)['"]/)?.[1] ?? '')) {
      bad.push(`line ${index + 1}`)
    }
  })
  t(`${name}: links made in code set rel`, bad.length === 0, bad.join(', '))
}

console.log(`${total - failed}/${total} passed`)
process.exit(failed ? 1 : 0)
