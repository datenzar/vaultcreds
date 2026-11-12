// Unit tests of build/package.mjs: the packages of a release (#69).
// Usage: node testing/unit/release-package.mjs [extension dir]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FIREFOX_ID } from '../../build/firefox.mjs'
import {
  buildPackages,
  CHROME_PACKAGE,
  FIREFOX_PACKAGE,
  writeManifestVersion,
  zipDirectory,
} from '../../build/package.mjs'
import { prepare } from '../../build/release.mjs'
import { readZip } from '../lib/zip.mjs'

const results = []
const t = (name, ok, extra = '') => {
  results.push(ok)
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}
const source =
  process.argv[2] ?? path.resolve(import.meta.dirname, '../../dist')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-package-test-'))
const dist = path.join(temp, 'dist')
fs.cpSync(source, dist, { recursive: true })

const filesOf = (dir) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort()
const manifestOf = (entries) =>
  JSON.parse(
    entries.find((entry) => entry.name === 'manifest.json').data.toString()
  )
const sourceManifest = fs.readFileSync(path.join(source, 'manifest.json'))

try {
  // ===== the version of the manifest
  const before = JSON.parse(sourceManifest)
  writeManifestVersion(dist, '9.8.7')
  const text = fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8')
  const after = JSON.parse(text)
  t('the version is written into the manifest', after.version === '9.8.7')
  t(
    'nothing else of the manifest changes, the order of the keys too',
    JSON.stringify({ ...after, version: before.version }) ===
      JSON.stringify(before)
  )
  t(
    'the manifest keeps its form: two spaces and a last line break',
    text === JSON.stringify(after, null, 2) + '\n'
  )

  // ===== a zip of a directory
  const zipFile = path.join(temp, 'out', 'one.zip')
  const names = await zipDirectory(dist, zipFile)
  const entries = readZip(zipFile)
  const expected = filesOf(dist)
  t(
    'the zip has every file of the directory and nothing else',
    JSON.stringify(entries.map((entry) => entry.name)) ===
      JSON.stringify(expected) &&
      JSON.stringify(names) === JSON.stringify(expected) &&
      expected.includes('icons/logo128.png'),
    JSON.stringify(entries.map((entry) => entry.name))
  )
  t(
    'the paths are relative to the directory (the manifest is at the top)',
    entries.some((entry) => entry.name === 'manifest.json') &&
      entries.every(
        (entry) => !entry.name.startsWith('/') && !entry.name.includes('\\')
      )
  )
  const different = entries
    .filter(
      (entry) =>
        !entry.data.equals(fs.readFileSync(path.join(dist, entry.name)))
    )
    .map((entry) => entry.name)
  t(
    'every file of the zip has the content of the file',
    different.length === 0,
    different.join(', ')
  )
  t(
    'every file is an ordinary file with the same time',
    entries.every((entry) => entry.mode === 0o100644) &&
      new Set(entries.map((entry) => `${entry.date} ${entry.time}`)).size === 1
  )
  // The files get another time on the disk: the zip must not notice
  const later = new Date(Date.now() + 86_400_000)
  for (const name of expected)
    fs.utimesSync(path.join(dist, name), later, later)
  const again = path.join(temp, 'out', 'two.zip')
  await zipDirectory(dist, again)
  t(
    'the same files give the same zip, byte for byte',
    fs.readFileSync(zipFile).equals(fs.readFileSync(again))
  )

  // ===== both packages
  const out = path.join(temp, 'packages')
  const packages = await buildPackages({ dist, out, version: '1.2.3' })
  t(
    'the two packages have their names',
    packages.chrome === path.join(out, CHROME_PACKAGE) &&
      packages.firefox === path.join(out, FIREFOX_PACKAGE) &&
      CHROME_PACKAGE !== FIREFOX_PACKAGE,
    JSON.stringify(packages)
  )
  const chrome = readZip(packages.chrome)
  const firefox = readZip(packages.firefox)
  const chromeManifest = manifestOf(chrome)
  const firefoxManifest = manifestOf(firefox)
  t(
    'Chrome package: the version of the release, a service worker, no gecko',
    chromeManifest.version === '1.2.3' &&
      Boolean(chromeManifest.background.service_worker) &&
      !chromeManifest.browser_specific_settings,
    JSON.stringify(chromeManifest.background)
  )
  t(
    'Firefox package: the version of the release, an event page, the id',
    firefoxManifest.version === '1.2.3' &&
      firefoxManifest.background.scripts?.length === 1 &&
      !firefoxManifest.background.service_worker &&
      firefoxManifest.browser_specific_settings.gecko.id === FIREFOX_ID,
    JSON.stringify(firefoxManifest.background)
  )
  const code = (entries) =>
    JSON.stringify(
      entries
        .filter((entry) => entry.name !== 'manifest.json')
        .map((entry) => [entry.name, entry.data.toString('base64')])
    )
  t(
    'the two packages differ only in the manifest',
    code(chrome) === code(firefox) && chrome.length === firefox.length
  )
  t(
    'the version is also in the manifest of the directory (for the commit)',
    JSON.parse(fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8'))
      .version === '1.2.3'
  )
  const keeps = path.join(temp, 'keeps')
  await buildPackages({ dist, out: keeps })
  t(
    'without a version the manifest keeps its version',
    manifestOf(readZip(path.join(keeps, CHROME_PACKAGE))).version === '1.2.3'
  )

  // ===== the prepare step of semantic-release
  const log = []
  await prepare(
    {},
    {
      cwd: temp,
      nextRelease: { version: '2.0.0' },
      logger: { log: (line) => log.push(line) },
    }
  )
  t(
    'prepare: both zips of the new version are in the working directory',
    manifestOf(readZip(path.join(temp, CHROME_PACKAGE))).version === '2.0.0' &&
      manifestOf(readZip(path.join(temp, FIREFOX_PACKAGE))).version === '2.0.0',
    log.join(' | ')
  )
  t(
    'prepare: the log names the version and the two files',
    log.some((line) => line.includes('2.0.0')) &&
      log.some((line) => line.endsWith(CHROME_PACKAGE)) &&
      log.some((line) => line.endsWith(FIREFOX_PACKAGE)),
    log.join(' | ')
  )

  t(
    'the extension directory of the repository is not changed',
    fs.readFileSync(path.join(source, 'manifest.json')).equals(sourceManifest)
  )
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}

const failed = results.filter((ok) => !ok).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
