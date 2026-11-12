// The packages of a release (#69): the zip for the Chrome Web Store and the zip
// of the Firefox variant (build/firefox.mjs).
//
//   node build/package.mjs                       both zips, into the repository
//   node build/package.mjs --version 1.2.3 --out /tmp/packages
//
// Run by hand it is the dry run of the release: the zips are built from a copy
// of dist/, so nothing in the repository is changed and nothing is uploaded.
// The release itself calls buildPackages() from build/release.mjs.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import yazl from 'yazl'
import { buildFirefox } from './firefox.mjs'

export const CHROME_PACKAGE = 'vaultcreds.zip'
export const FIREFOX_PACKAGE = 'vaultcreds-firefox.zip'

// Every file of a zip gets this time and these rights, so the same files give
// the same zip, byte for byte, wherever and whenever it is built
const FILE_TIME = new Date(2000, 0, 1)
const FILE_MODE = 0o100644

// Writes the version into the manifest of the extension in "dist"
export function writeManifestVersion(dist, version) {
  const file = path.join(dist, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  fs.writeFileSync(
    file,
    JSON.stringify({ ...manifest, version }, null, 2) + '\n'
  )
}

// The files of the directory (not the directories), as sorted paths with "/"
function filesOf(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(dir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join('/')
    )
    .sort()
}

// Zips the files of the directory "dir" into "file"; the paths in the zip are
// relative to "dir". Returns the paths.
export async function zipDirectory(dir, file) {
  const names = filesOf(dir)
  const zip = new yazl.ZipFile()
  for (const name of names) {
    zip.addFile(path.join(dir, name), name, {
      mtime: FILE_TIME,
      mode: FILE_MODE,
    })
  }
  zip.end()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await pipeline(zip.outputStream, fs.createWriteStream(file))
  return names
}

// Builds both packages of the extension in "dist" into the directory "out".
// With a version, the version is first written into the manifest of "dist".
// Returns the paths of the two zips.
export async function buildPackages({ dist, out, version }) {
  if (version) writeManifestVersion(dist, version)
  const chrome = path.join(out, CHROME_PACKAGE)
  const firefox = path.join(out, FIREFOX_PACKAGE)
  await zipDirectory(dist, chrome)

  const variant = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-firefox-'))
  try {
    buildFirefox(dist, variant)
    await zipDirectory(variant, firefox)
  } finally {
    fs.rmSync(variant, { recursive: true, force: true })
  }
  return { chrome, firefox }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(import.meta.dirname, '..')
  const { values } = parseArgs({
    options: {
      dist: { type: 'string', default: path.join(root, 'dist') },
      out: { type: 'string', default: root },
      version: { type: 'string' },
    },
  })
  // A copy: the dry run must not change the manifest of the repository
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-package-'))
  try {
    fs.cpSync(values.dist, copy, { recursive: true })
    const packages = await buildPackages({
      dist: copy,
      out: values.out,
      version: values.version,
    })
    for (const file of Object.values(packages)) {
      console.log(
        `${path.relative(process.cwd(), file)}  ${fs.statSync(file).size} bytes`
      )
    }
  } finally {
    fs.rmSync(copy, { recursive: true, force: true })
  }
}
