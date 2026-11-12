// Unit tests of build/webstore.mjs and of the store steps of build/release.mjs:
// the upload to the Chrome Web Store (#69). The store is a fake: the fetch of
// Node is replaced, nothing leaves this machine.
// Usage: node testing/unit/release-webstore.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { publish, verifyConditions } from '../../build/release.mjs'
import {
  publishToStore,
  storeClient,
  verifyStore,
} from '../../build/webstore.mjs'

const results = []
const t = (name, ok, extra = '') => {
  results.push(ok)
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}

const EXTENSION = 'abcdefghijklmnopabcdefghijklmnop'
const item = { extensionId: EXTENSION, publisherId: 'pub-1' }
const ITEM = `publishers/pub-1/items/${EXTENSION}`
const env = {
  GOOGLE_CLIENT_ID: 'client-id-value',
  GOOGLE_CLIENT_SECRET: 'client-secret-value',
  GOOGLE_REFRESH_TOKEN: 'refresh-token-value',
}
const SECRETS = [
  env.GOOGLE_CLIENT_ID,
  env.GOOGLE_CLIENT_SECRET,
  env.GOOGLE_REFRESH_TOKEN,
  'access-token-value',
]

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-webstore-test-'))
const asset = path.join(temp, 'vaultcreds.zip')
fs.writeFileSync(asset, 'the content of the zip')

// The fake store. "answers" may replace the answer of a kind of request:
// { upload, status, publish, token } as [http status, body] or a list of them
// (one for every request of the kind, the last one stays).
let calls = []
function fakeStore(answers = {}) {
  calls = []
  const defaults = {
    token: [200, { access_token: 'access-token-value' }],
    upload: [200, { uploadState: 'SUCCEEDED', crxVersion: '1.2.3' }],
    status: [200, { lastAsyncUploadState: 'SUCCEEDED' }],
    publish: [200, { state: 'PENDING_REVIEW' }],
  }
  const kindOf = (url) => {
    if (url.includes('/oauth2/')) return 'token'
    if (url.endsWith(':upload')) return 'upload'
    if (url.endsWith(':fetchStatus')) return 'status'
    if (url.endsWith(':publish')) return 'publish'
    return 'unknown'
  }
  globalThis.fetch = async (url, options = {}) => {
    const kind = kindOf(String(url))
    let body = options.body
    // The upload sends a stream: read it, as the store would
    if (body && typeof body !== 'string') {
      const chunks = []
      for await (const chunk of body) chunks.push(chunk)
      body = Buffer.concat(chunks).toString()
    }
    calls.push({
      kind,
      url: String(url),
      method: options.method ?? 'GET',
      authorization: options.headers?.Authorization,
      body,
    })
    const answer = answers[kind] ?? defaults[kind] ?? [404, {}]
    const [status, json] = Array.isArray(answer[0])
      ? answer.length > 1
        ? answer.shift()
        : answer[0]
      : answer
    return { ok: status < 400, status, json: async () => json }
  }
}
const kinds = () => calls.map((call) => call.kind).join(' ')
const logger = () => {
  const lines = []
  return { lines, log: (line) => lines.push(String(line)) }
}
// The message of the error that the call ends with ('' when it does not)
const failure = async (call) => {
  try {
    await call()
    return ''
  } catch (error) {
    return error.message
  }
}
const leaks = (text) => SECRETS.filter((secret) => text.includes(secret))
const realFetch = globalThis.fetch

try {
  // ===== the variables
  for (const name of Object.keys(env)) {
    const message = await failure(() =>
      storeClient(item, { ...env, [name]: '' })
    )
    t(
      `${name} is required, the error names it and no value`,
      message.includes(name) && leaks(message).length === 0,
      message
    )
  }
  t(
    'the id of the extension and the id of the publisher are required',
    (
      await failure(() => storeClient({ ...item, extensionId: '' }, env))
    ).includes('extension') &&
      (
        await failure(() => storeClient({ ...item, publisherId: '' }, env))
      ).includes('publisher')
  )

  // ===== the check before a release
  fakeStore()
  let log = logger()
  await verifyStore({ item, env, logger: log })
  t(
    'verify: asks for a token, then for the status of our item',
    kinds() === 'token status' &&
      calls[1].url ===
        `https://chromewebstore.googleapis.com/v2/${ITEM}:fetchStatus` &&
      calls[1].authorization === 'Bearer access-token-value',
    JSON.stringify(calls.map((call) => call.url))
  )
  t(
    'verify: the token request carries the access of the variables',
    (() => {
      const sent = JSON.parse(calls[0].body)
      return (
        sent.client_id === env.GOOGLE_CLIENT_ID &&
        sent.client_secret === env.GOOGLE_CLIENT_SECRET &&
        sent.refresh_token === env.GOOGLE_REFRESH_TOKEN &&
        sent.grant_type === 'refresh_token'
      )
    })()
  )
  fakeStore({ token: [400, { error: 'invalid_grant' }] })
  let message = await failure(() =>
    verifyStore({ item, env, logger: logger() })
  )
  t(
    'verify: a refused access stops the release, without a value in the error',
    message.includes('Chrome Web Store') && leaks(message).length === 0,
    message
  )
  fakeStore({ status: [403, { error: { message: 'No access to the item' } }] })
  message = await failure(() => verifyStore({ item, env, logger: logger() }))
  t(
    'verify: a wrong publisher or item stops the release with the reason',
    message.includes('No access to the item'),
    message
  )

  // ===== the upload and the publishing
  fakeStore()
  log = logger()
  const release = await publishToStore({
    item,
    asset,
    env,
    logger: log,
  })
  t(
    'publish: one token, the upload, then the publishing',
    kinds() === 'token upload publish',
    kinds()
  )
  t(
    'publish: the zip goes to the upload address of our item',
    calls[1].method === 'POST' &&
      calls[1].url ===
        `https://chromewebstore.googleapis.com/upload/v2/${ITEM}:upload` &&
      calls[1].body === 'the content of the zip',
    JSON.stringify(calls[1])
  )
  t(
    'publish: the item is published in the default way',
    calls[2].method === 'POST' &&
      calls[2].url ===
        `https://chromewebstore.googleapis.com/v2/${ITEM}:publish` &&
      JSON.parse(calls[2].body).publishType === 'DEFAULT_PUBLISH',
    JSON.stringify(calls[2])
  )
  t(
    'publish: semantic-release gets the name and the page of the store',
    release.name === 'Chrome Web Store' && release.url.endsWith(EXTENSION),
    JSON.stringify(release)
  )
  t(
    'publish: the log has the version and the state, and no secret',
    log.lines.some((line) => line.includes('1.2.3')) &&
      log.lines.some((line) => line.includes('PENDING_REVIEW')) &&
      leaks(log.lines.join('\n')).length === 0,
    log.lines.join(' | ')
  )

  fakeStore({
    upload: [200, { uploadState: 'IN_PROGRESS' }],
    status: [
      [200, { lastAsyncUploadState: 'IN_PROGRESS' }],
      [200, { lastAsyncUploadState: 'SUCCEEDED' }],
    ],
  })
  await publishToStore({
    item,
    asset,
    env,
    logger: logger(),
    pollSeconds: 0.01,
  })
  t(
    'publish: an upload in progress is waited for, then published',
    kinds() === 'token upload status status publish',
    kinds()
  )

  fakeStore({
    upload: [200, { uploadState: 'IN_PROGRESS' }],
    status: [200, { lastAsyncUploadState: 'IN_PROGRESS' }],
  })
  message = await failure(() =>
    publishToStore({
      item,
      asset,
      env,
      logger: logger(),
      waitSeconds: 0.03,
      pollSeconds: 0.01,
    })
  )
  t(
    'publish: an upload that never ends fails and is not published',
    message.includes('IN_PROGRESS') && !kinds().includes('publish'),
    `${message} | ${kinds()}`
  )

  fakeStore({ upload: [200, { uploadState: 'FAILED' }] })
  message = await failure(() =>
    publishToStore({ item, asset, env, logger: logger() })
  )
  t(
    'publish: a failed upload fails the step and is not published',
    message.includes('FAILED') && !kinds().includes('publish'),
    `${message} | ${kinds()}`
  )

  fakeStore({
    upload: [400, { error: { message: 'Version 1.2.3 is not greater' } }],
  })
  message = await failure(() =>
    publishToStore({ item, asset, env, logger: logger() })
  )
  t(
    'publish: a refused upload fails with the reason of the store',
    message.includes('is not greater') && !kinds().includes('publish'),
    message
  )

  fakeStore({ publish: [400, { error: { message: 'Item is in review' } }] })
  message = await failure(() =>
    publishToStore({ item, asset, env, logger: logger() })
  )
  t(
    'publish: a refused publishing fails with the reason of the store',
    message.includes('Item is in review'),
    message
  )

  fakeStore({
    publish: [
      200,
      {
        state: 'PENDING_REVIEW',
        warningInfo: {
          warnings: [{ reason: 'BROAD_HOST', description: 'In-depth review' }],
        },
      },
    ],
  })
  log = logger()
  await publishToStore({ item, asset, env, logger: log })
  t(
    'publish: the warnings of the store are in the log',
    log.lines.some(
      (line) => line.includes('BROAD_HOST') && line.includes('In-depth review')
    ),
    log.lines.join(' | ')
  )

  // ===== the steps of semantic-release
  fakeStore()
  log = logger()
  const options = item
  await verifyConditions(options, { env, logger: log })
  const published = await publish(options, { cwd: temp, env, logger: log })
  t(
    'steps: verifyConditions checks the store, publish uploads the zip',
    kinds() === 'token status token upload publish' &&
      published.name === 'Chrome Web Store' &&
      calls[3].body === 'the content of the zip',
    kinds()
  )

  fakeStore()
  log = logger()
  const skipping = { WEBSTORE_UPLOAD: 'skip' }
  await verifyConditions(options, { env: skipping, logger: log })
  const skipped = await publish(options, {
    cwd: temp,
    env: skipping,
    logger: log,
  })
  t(
    'steps: WEBSTORE_UPLOAD=skip asks the store nothing, and says so',
    calls.length === 0 &&
      skipped === false &&
      log.lines.filter((line) => line.includes('WEBSTORE_UPLOAD=skip'))
        .length === 2,
    `${kinds()} | ${log.lines.join(' | ')}`
  )
} finally {
  globalThis.fetch = realFetch
  fs.rmSync(temp, { recursive: true, force: true })
}

const failed = results.filter((ok) => !ok).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
