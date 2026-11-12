// The addons.mozilla.org (AMO) part of a release (#74): the Firefox variant of
// the extension is sent to AMO as a new version of the listed add-on. Mozilla
// reviews and signs it; a signed package is the only one that a normal Firefox
// installs for good. The sending is done by web-ext, the tool of Mozilla.
//
// The add-on must exist on AMO: its first version is submitted by hand (the
// description, the category, the licence and the screenshots are asked there).
//
// The access comes from the CI variables below (the API keys of the Mozilla
// account). Their values are never written to the log: only the names of the
// missing ones are.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import webExt from 'web-ext'
import { buildFirefox, FIREFOX_ID } from './firefox.mjs'

// The names that web-ext itself uses for the keys
const VARIABLES = {
  apiKey: 'WEB_EXT_API_KEY',
  apiSecret: 'WEB_EXT_API_SECRET',
}
// How long AMO may take to validate the package (milliseconds)
const VALIDATION_TIMEOUT = 300_000

// The keys of AMO from the variables; throws when one is missing
export function amoAccess(env = process.env) {
  const missing = Object.values(VARIABLES).filter((name) => !env[name])
  if (missing.length > 0) {
    throw new Error(`CI variables are not set: ${missing.join(', ')}`)
  }
  return Object.fromEntries(
    Object.entries(VARIABLES).map(([option, name]) => [option, env[name]])
  )
}

// Sends the Firefox variant of the extension in "dist" to AMO and waits until
// AMO has validated the package (not for the review). Returns the release
// information for semantic-release. baseUrl is another AMO, for the tests.
export async function publishToAmo({
  dist,
  env,
  logger,
  baseUrl,
  timeout = VALIDATION_TIMEOUT,
}) {
  const access = amoAccess(env)
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-amo-'))
  try {
    const sourceDir = path.join(work, 'extension')
    const manifest = buildFirefox(dist, sourceDir)
    logger.log(`Sending version ${manifest.version} of ${FIREFOX_ID} to AMO`)
    await webExt.cmd.sign({
      ...access,
      sourceDir,
      artifactsDir: path.join(work, 'artifacts'),
      channel: 'listed',
      amoBaseUrl: baseUrl,
      timeout,
      // The review of a listed add-on can take days: the release does not wait
      // for it, and the signed package is taken from AMO by the users
      approvalTimeout: 0,
    })
    logger.log('AMO accepted the package; it is published after the review')
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
  return {
    name: 'Firefox Add-ons',
    url: `https://addons.mozilla.org/firefox/addon/${encodeURIComponent(FIREFOX_ID)}/`,
  }
}
