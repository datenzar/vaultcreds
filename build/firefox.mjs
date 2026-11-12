// The Firefox variant of the extension (#46): a copy of dist/ whose manifest is
// changed for Firefox. The code is the same for both browsers.
//
//   node build/firefox.mjs                 dist/ -> firefox-dist/
//   node build/firefox.mjs --dist a --out b
//
// What Firefox needs in the manifest:
// - "background.scripts" (an event page): Firefox does not run a service worker
//   as the background of an extension
// - "browser_specific_settings.gecko.id": a fixed id of the extension, without
//   it storage.sync does not work and an update is another extension
// - "strict_min_version": the oldest Firefox the extension is made for
// - "data_collection_permissions": what data the extension collects, asked by
//   addons.mozilla.org of every new extension

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

export const FIREFOX_ID = 'vaultcreds@afteroot.info'
// Firefox 128 (ESR): the host permissions of a Manifest V3 extension are
// granted at the installation since Firefox 127, storage.session exists
// since 115
export const FIREFOX_MIN_VERSION = '128.0'

// The manifest of the Firefox variant for the manifest of dist/
export function firefoxManifest(manifest) {
  const { background, ...rest } = manifest
  if (!background?.service_worker) {
    throw new Error('The manifest has no background.service_worker')
  }
  return {
    ...rest,
    background: { scripts: [background.service_worker] },
    browser_specific_settings: {
      gecko: {
        id: FIREFOX_ID,
        strict_min_version: FIREFOX_MIN_VERSION,
        // Nothing is sent to the author of the extension: the passwords go
        // only to the Vault server that the user has set
        data_collection_permissions: { required: ['none'] },
      },
    },
  }
}

// Writes the Firefox variant of the extension in "dist" to "out" (which is
// emptied first). Returns the manifest that was written.
export function buildFirefox(dist, out) {
  const manifest = firefoxManifest(
    JSON.parse(fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8'))
  )
  fs.rmSync(out, { recursive: true, force: true })
  fs.cpSync(dist, out, { recursive: true })
  fs.writeFileSync(
    path.join(out, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n'
  )
  return manifest
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(import.meta.dirname, '..')
  const { values } = parseArgs({
    options: {
      dist: { type: 'string', default: path.join(root, 'dist') },
      out: { type: 'string', default: path.join(root, 'firefox-dist') },
    },
  })
  const manifest = buildFirefox(values.dist, values.out)
  console.log(
    `Firefox variant ${manifest.version} written to ${path.relative(process.cwd(), values.out) || '.'}`
  )
}
