// The Chrome Web Store part of a release (#69): the zip of the extension is
// uploaded to the item of the store and sent for publishing. It uses the API
// v2 of the store (https://developer.chrome.com/docs/webstore/using-api)
// through chrome-webstore-upload.
//
// The item is named by two ids that are not secrets (.releaserc.js has them):
// the id of the extension and the id of the publisher account, shown on the
// Account page of the Developer Dashboard. The access comes from the CI
// variables below. Their values are never written to the log: only the names
// of the missing ones are.

import chromeWebstoreUpload from 'chrome-webstore-upload'

const VARIABLES = {
  clientId: 'GOOGLE_CLIENT_ID',
  clientSecret: 'GOOGLE_CLIENT_SECRET',
  refreshToken: 'GOOGLE_REFRESH_TOKEN',
}
// How long the store may take to process an upload, and how often it is asked
const UPLOAD_WAIT_SECONDS = 180
const UPLOAD_POLL_SECONDS = 3

const sleep = (seconds) =>
  new Promise((resolve) => setTimeout(resolve, seconds * 1000))

// The client of the store for the item { extensionId, publisherId }; throws
// when an id or a variable is missing
export function storeClient({ extensionId, publisherId }, env = process.env) {
  if (!extensionId) throw new Error('The id of the extension is not set')
  if (!publisherId) throw new Error('The id of the publisher is not set')
  const missing = Object.values(VARIABLES).filter((name) => !env[name])
  if (missing.length > 0) {
    throw new Error(`CI variables are not set: ${missing.join(', ')}`)
  }
  const access = Object.fromEntries(
    Object.entries(VARIABLES).map(([option, name]) => [option, env[name]])
  )
  return chromeWebstoreUpload({ extensionId, publisherId, ...access })
}

// Checks, before anything is released, that the store lets us in
export async function verifyStore({ item, env, logger }) {
  const client = storeClient(item, env)
  try {
    await client.get()
  } catch (error) {
    throw new Error(
      `The Chrome Web Store did not accept the access: ${error.message}`,
      { cause: error }
    )
  }
  logger.log('The access to the Chrome Web Store is valid')
}

// Uploads the zip "asset" to the item and sends it for publishing. Returns the release
// information for semantic-release.
export async function publishToStore({
  item,
  asset,
  env,
  logger,
  waitSeconds = UPLOAD_WAIT_SECONDS,
  pollSeconds = UPLOAD_POLL_SECONDS,
}) {
  const client = storeClient(item, env)
  const token = await client.fetchToken()

  logger.log(`Uploading ${asset} to the Chrome Web Store`)
  const upload = await client.uploadExisting(asset, token)
  let state = upload.uploadState
  // A big package is processed after the answer: ask until it is done
  for (
    let waited = 0;
    state === 'IN_PROGRESS' && waited < waitSeconds;
    waited += pollSeconds
  ) {
    await sleep(pollSeconds)
    state = (await client.get(token)).lastAsyncUploadState
  }
  if (state !== 'SUCCEEDED') {
    throw new Error(`The upload to the Chrome Web Store ended as ${state}`)
  }
  logger.log(`Uploaded version ${upload.crxVersion ?? '(not told)'}`)

  const published = await client.publish('DEFAULT_PUBLISH', token)
  logger.log(`Sent for publishing, the state of the item: ${published.state}`)
  for (const warning of published.warningInfo?.warnings ?? []) {
    logger.log(
      `Warning of the store: ${warning.reason}: ${warning.description}`
    )
  }
  return {
    name: 'Chrome Web Store',
    url: `https://chromewebstore.google.com/detail/${item.extensionId}`,
  }
}
