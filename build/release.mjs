// The steps of semantic-release that package and publish the extension (#69).
// .releaserc.js uses them as inline plugins, each at its place in the order:
// - verifyConditions: the access to the Chrome Web Store, before anything else
// - prepare: the version goes into dist/manifest.json, then both zips are
//   built (build/package.mjs)
// - publish: the zip of Chrome goes to the Chrome Web Store (build/webstore.mjs)
//
// WEBSTORE_UPLOAD=skip releases without the store: the zips are still built
// and attached to the GitLab release, nothing is uploaded.
// The options: { extensionId } (the item of the store).

import path from 'node:path'
import { buildPackages, CHROME_PACKAGE } from './package.mjs'
import { publishToStore, verifyStore } from './webstore.mjs'

const skipsStore = (env) => env.WEBSTORE_UPLOAD === 'skip'

export async function verifyConditions(
  { extensionId },
  { env = process.env, logger }
) {
  if (skipsStore(env)) {
    logger.log('WEBSTORE_UPLOAD=skip: the Chrome Web Store is not checked')
    return
  }
  await verifyStore({ extensionId, env, logger })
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
  { extensionId },
  { cwd = process.cwd(), env = process.env, logger }
) {
  if (skipsStore(env)) {
    logger.log('WEBSTORE_UPLOAD=skip: nothing is uploaded to the store')
    return false
  }
  return publishToStore({
    extensionId,
    asset: path.join(cwd, CHROME_PACKAGE),
    env,
    logger,
  })
}
