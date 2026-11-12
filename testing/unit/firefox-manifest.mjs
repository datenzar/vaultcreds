// Unit tests of build/firefox.mjs: the Firefox variant of the extension (#46).
// Usage: node testing/unit/firefox-manifest.mjs [extension dir]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  buildFirefox,
  firefoxManifest,
  FIREFOX_ID,
  FIREFOX_MIN_VERSION,
} from '../../build/firefox.mjs'

const results = []
const t = (name, ok, extra = '') => {
  results.push(ok)
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}
const dist = process.argv[2] ?? path.resolve(import.meta.dirname, '../../dist')
const read = (dir) =>
  JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
const chrome = read(dist)
const before = JSON.stringify(chrome)
const firefox = firefoxManifest(chrome)
const gecko = firefox.browser_specific_settings?.gecko

t(
  'the background is an event page with the script of the service worker',
  JSON.stringify(firefox.background) ===
    JSON.stringify({ scripts: [chrome.background.service_worker] }),
  JSON.stringify(firefox.background)
)
t(
  'the id and the oldest Firefox are set',
  gecko?.id === FIREFOX_ID &&
    gecko.strict_min_version === FIREFOX_MIN_VERSION &&
    /^[\w.-]+@[\w.-]+$/.test(FIREFOX_ID) &&
    /^\d+\.\d+$/.test(FIREFOX_MIN_VERSION),
  JSON.stringify(gecko)
)
t(
  'the extension says that it collects no data',
  JSON.stringify(gecko?.data_collection_permissions) ===
    JSON.stringify({ required: ['none'] }),
  JSON.stringify(gecko?.data_collection_permissions)
)
const { background, browser_specific_settings: specific, ...same } = firefox
const { background: chromeBackground, ...chromeSame } = chrome
t(
  'everything else is the manifest of Chrome, unchanged',
  JSON.stringify(same) === JSON.stringify(chromeSame) &&
    Boolean(background && specific && chromeBackground),
  JSON.stringify(same)
)
t(
  'the manifest of Chrome is not changed by the call',
  JSON.stringify(chrome) === before
)
t(
  'the manifest of Chrome has no key of Firefox',
  chrome.browser_specific_settings === undefined &&
    chrome.background.scripts === undefined
)
let message = ''
try {
  firefoxManifest({ ...chrome, background: {} })
} catch (error) {
  message = error.message
}
t('a manifest without a service worker is refused', message !== '', message)

// The whole variant: a copy of the directory with the other manifest
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-firefox-unit-'))
fs.writeFileSync(path.join(out, 'stale.txt'), 'from an older build')
const written = buildFirefox(dist, out)
const list = (dir) => fs.readdirSync(dir, { recursive: true }).sort()
t(
  'the variant has the same files as dist',
  JSON.stringify(list(out)) === JSON.stringify(list(dist)),
  JSON.stringify(list(out).filter((name) => !list(dist).includes(name)))
)
t(
  'the written manifest is the Firefox one, with the version of dist',
  JSON.stringify(read(out)) === JSON.stringify(firefox) &&
    written.version === chrome.version,
  JSON.stringify(read(out).background)
)
t(
  'the code is the same as in dist',
  ['background.js', 'content.js', 'popup.js', 'common.js'].every(
    (name) =>
      fs.readFileSync(path.join(out, name), 'utf8') ===
      fs.readFileSync(path.join(dist, name), 'utf8')
  )
)
t('dist itself is not changed', JSON.stringify(read(dist)) === before)
fs.rmSync(out, { recursive: true, force: true })

const failed = results.filter((x) => !x).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
