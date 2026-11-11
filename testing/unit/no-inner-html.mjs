// No `innerHTML = <something that can hold page or Vault data>` in the extension (#70).
// Usage: node testing/unit/no-inner-html.mjs [extension dir]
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

// What may be assigned: nothing, a fixed character, the markup of a SafeHtml
// (Notify.js), or a template whose only values are the colours and the size
// that content.js computes itself, or a choice between two fixed texts
const FIXED = ["''", "'✖'", 'message.markup']
const SAFE_VALUE = /^\$\{(c\.\w+|svgSize|update \? '[^'$]*' : '[^'$]*')\}$/

function problem(source) {
  const found = []
  for (const match of source.matchAll(/\.innerHTML\s*=\s*/g)) {
    const rest = source.slice(match.index + match[0].length)
    if (rest.startsWith('`')) {
      const body = rest.slice(1, rest.indexOf('`', 1))
      const values = body.match(/\$\{[^}]*\}/g) ?? []
      const bad = values.filter((value) => !SAFE_VALUE.test(value))
      if (bad.length > 0) found.push(bad.join(' '))
    } else {
      const value = rest.split('\n')[0].trim()
      if (!FIXED.includes(value)) found.push(value)
    }
  }
  return found
}

const files = fs
  .readdirSync(dist)
  .filter((name) => name.endsWith('.js') && !name.includes('polyfill'))
for (const name of files) {
  const found = problem(fs.readFileSync(path.join(dist, name), 'utf8'))
  t(
    `${name}: innerHTML only gets fixed markup`,
    found.length === 0,
    found.join('; ')
  )
}
// Other ways to parse a string as HTML
for (const name of files) {
  const source = fs.readFileSync(path.join(dist, name), 'utf8')
  t(
    `${name}: no insertAdjacentHTML, outerHTML or document.write`,
    !/insertAdjacentHTML|\.outerHTML\s*=|document\.write\(/.test(source)
  )
}
console.log(`${total - failed}/${total} passed`)
process.exit(failed ? 1 : 0)
