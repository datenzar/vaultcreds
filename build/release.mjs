// The steps of semantic-release that package and publish the extension (#69).
// .releaserc.js uses them as inline plugins, each at its place in the order:
// - verifyConditions: the access to the Chrome Web Store, before anything else
// - prepare: the version goes into dist/manifest.json, then both zips are
//   built (build/package.mjs)
// - publish: the zip of Chrome goes to the Chrome Web Store (build/webstore.mjs)
// - verifyAmo, publishAmo: the same two steps for addons.mozilla.org, which
//   gets the Firefox variant (build/amo.mjs)
//
// WEBSTORE_UPLOAD=skip releases without the Chrome Web Store, AMO_UPLOAD=skip
// without addons.mozilla.org: the zips are still built and attached to the
// GitLab release, nothing is sent to the skipped store.
// The options of the Chrome steps: { extensionId, publisherId } (the item of
// the store).

import path from 'node:path'
import { amoAccess, publishToAmo } from './amo.mjs'
import { buildPackages, CHROME_PACKAGE } from './package.mjs'
import { publishToStore, verifyStore } from './webstore.mjs'

const skipsStore = (env) => env.WEBSTORE_UPLOAD === 'skip'
const skipsAmo = (env) => env.AMO_UPLOAD === 'skip'

export async function verifyConditions(item, { env = process.env, logger }) {
  if (skipsStore(env)) {
    logger.log('WEBSTORE_UPLOAD=skip: the Chrome Web Store is not checked')
    return
  }
  await verifyStore({ item, env, logger })
}

export async function prepare(
  pluginConfig,
  { cwd = process.cwd(), nextRelease, logger }
) {
  const packages = await buildPackages({
    dist: path.join(cwd, 'dist'),
    out: cwd,
    version: nextRelease.version,
  })
  logger.log(`Wrote version ${nextRelease.version} to dist/manifest.json`)
  for (const file of Object.values(packages)) {
    logger.log(`Wrote ${path.relative(cwd, file)}`)
  }
}

export async function publish(
  item,
  { cwd = process.cwd(), env = process.env, logger }
) {
  if (skipsStore(env)) {
    logger.log('WEBSTORE_UPLOAD=skip: nothing is uploaded to the store')
    return false
  }
  return publishToStore({
    item,
    asset: path.join(cwd, CHROME_PACKAGE),
    env,
    logger,
  })
}

export async function verifyAmo(pluginConfig, { env = process.env, logger }) {
  if (skipsAmo(env)) {
    logger.log(
      'AMO_UPLOAD=skip: the keys of addons.mozilla.org are not checked'
    )
    return
  }
  amoAccess(env)
  logger.log('The keys of addons.mozilla.org are set')
}

export async function publishAmo(
  pluginConfig,
  { cwd = process.cwd(), env = process.env, logger }
) {
  if (skipsAmo(env)) {
    logger.log('AMO_UPLOAD=skip: nothing is sent to addons.mozilla.org')
    return false
  }
  return publishToAmo({ dist: path.join(cwd, 'dist'), env, logger })
}
