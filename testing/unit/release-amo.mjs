// Unit tests of build/amo.mjs and of the AMO steps of build/release.mjs: the
// Firefox variant is sent to addons.mozilla.org (#74). AMO is a fake server on
// this machine; web-ext talks to it as it would to the real one.
// Usage: node testing/unit/release-amo.mjs [extension dir]
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { amoAccess, publishToAmo } from '../../build/amo.mjs'
import { FIREFOX_ID } from '../../build/firefox.mjs'
import { publishAmo, verifyAmo } from '../../build/release.mjs'
import { readZip } from '../lib/zip.mjs'

const results = []
const t = (name, ok, extra = '') => {
  results.push(ok)
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}
const dist = process.argv[2] ?? path.resolve(import.meta.dirname, '../../dist')
const env = {
  WEB_EXT_API_KEY: 'user:12345:67',
  WEB_EXT_API_SECRET: 'amo-secret-value',
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-amo-test-'))
const manifestBefore = fs.readFileSync(path.join(dist, 'manifest.json'))

// The fake AMO. "answers" may replace the answer of a kind of request:
// { upload, validation, version } as [http status, body] or a list of them
// (one for every request of the kind, the last one stays).
let calls = []
let answers = {}
const kindOf = (method, url) => {
  if (method === 'POST' && url === '/api/v5/addons/upload/') return 'upload'
  if (method === 'GET' && url.startsWith('/api/v5/addons/upload/')) {
    return 'validation'
  }
  if (method === 'PUT' && url.startsWith('/api/v5/addons/addon/')) {
    return 'version'
  }
  return 'unknown'
}
const server = http.createServer((request, response) => {
  const chunks = []
  request.on('data', (chunk) => chunks.push(chunk))
  request.on('end', () => {
    const kind = kindOf(request.method, request.url)
    calls.push({
      kind,
      method: request.method,
      url: request.url,
      authorization: request.headers.authorization ?? '',
      type: request.headers['content-type'] ?? '',
      body: Buffer.concat(chunks),
    })
    const defaults = {
      upload: [201, { uuid: 'upload-1' }],
      validation: [200, { uuid: 'upload-1', processed: true, valid: true }],
      version: [200, { version: { id: 7, edit_url: 'https://amo/edit' } }],
    }
    const answer = answers[kind] ?? defaults[kind] ?? [404, {}]
    const [status, json] = Array.isArray(answer[0])
      ? answer.length > 1
        ? answer.shift()
        : answer[0]
      : answer
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(json))
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const baseUrl = `http://127.0.0.1:${server.address().port}/api/v5/`
const fakeAmo = (replaced = {}) => {
  calls = []
  answers = replaced
}

const kinds = () => calls.map((call) => call.kind).join(' ')
const logger = () => {
  const lines = []
  return { lines, log: (line) => lines.push(String(line)) }
}
const failure = async (call) => {
  try {
    await call()
    return ''
  } catch (error) {
    return error.message
  }
}
// The file of a multipart form, as a Buffer
function uploadedFile(call) {
  const boundary = Buffer.from(`\r\n--${call.type.split('boundary=')[1]}`)
  const field = call.body.indexOf('name="upload"')
  const start = call.body.indexOf('\r\n\r\n', field) + 4
  return call.body.subarray(start, call.body.indexOf(boundary, start))
}
// Is it a token that only the owner of the secret could have made?
function tokenIsOurs(authorization) {
  const [scheme, token = ''] = authorization.split(' ')
  const [header, payload, signature] = token.split('.')
  if (scheme !== 'JWT' || !signature) return false
  const expected = crypto
    .createHmac('sha256', env.WEB_EXT_API_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url')
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString())
  return (
    signature === expected &&
    claims.iss === env.WEB_EXT_API_KEY &&
    claims.exp > Date.now() / 1000
  )
}
const send = (options = {}) =>
  publishToAmo({ dist, env, baseUrl, logger: logger(), ...options })

try {
  // ===== the variables
  for (const name of Object.keys(env)) {
    const message = await failure(() => amoAccess({ ...env, [name]: '' }))
    t(
      `${name} is required, the error names it and no value`,
      message.includes(name) &&
        !message.includes(env.WEB_EXT_API_SECRET) &&
        !message.includes(env.WEB_EXT_API_KEY),
      message
    )
  }

  // ===== a version is sent
  fakeAmo({
    validation: [
      [200, { uuid: 'upload-1', processed: false }],
      [200, { uuid: 'upload-1', processed: true, valid: true }],
    ],
  })
  const log = logger()
  const release = await send({ logger: log })
  t(
    'the package is uploaded, validated, then made a version of the add-on',
    kinds() === 'upload validation validation version',
    kinds()
  )
  const [upload, validation, , version] = calls
  t(
    'the upload is for the listed channel (the catalogue of AMO)',
    upload.body.includes('name="channel"') &&
      /name="channel"\r\n\r\nlisted\r\n/.test(upload.body.toString('latin1')),
    upload.type
  )
  const packed = path.join(temp, 'uploaded.zip')
  fs.writeFileSync(packed, uploadedFile(upload))
  const entries = readZip(packed)
  const manifest = JSON.parse(
    entries.find((entry) => entry.name === 'manifest.json').data.toString()
  )
  t(
    'the uploaded package is the Firefox variant of the extension',
    manifest.browser_specific_settings.gecko.id === FIREFOX_ID &&
      manifest.background.scripts?.length === 1 &&
      !manifest.background.service_worker &&
      manifest.version === JSON.parse(manifestBefore).version &&
      entries.some((entry) => entry.name === 'background.js') &&
      entries.some((entry) => entry.name === 'icons/logo128.png'),
    JSON.stringify(manifest.background)
  )
  t(
    'the validation of this upload is asked for until it is done',
    validation.url === '/api/v5/addons/upload/upload-1/'
  )
  t(
    'the version is added to our add-on, from this upload',
    decodeURIComponent(version.url) === `/api/v5/addons/addon/${FIREFOX_ID}/` &&
      JSON.parse(version.body).version.upload === 'upload-1',
    version.url
  )
  t(
    'every request is signed with the keys of the variables',
    calls.every((call) => tokenIsOurs(call.authorization)),
    calls.map((call) => call.authorization.slice(0, 12)).join(' ')
  )
  t(
    'the secret is in no request and in no line of the log',
    calls.every(
      (call) =>
        !call.body.includes(env.WEB_EXT_API_SECRET) &&
        !call.authorization.includes(env.WEB_EXT_API_SECRET)
    ) && !log.lines.join('\n').includes(env.WEB_EXT_API_SECRET),
    log.lines.join(' | ')
  )
  t(
    'the release does not wait for the review of Mozilla',
    !calls.some((call) => call.url.includes('/versions/'))
  )
  t(
    'semantic-release gets the name and the page of the add-on',
    release.name === 'Firefox Add-ons' &&
      release.url.startsWith('https://addons.mozilla.org/') &&
      decodeURIComponent(release.url).includes(FIREFOX_ID),
    JSON.stringify(release)
  )
  t(
    'the log names the version and the add-on',
    log.lines.some(
      (line) => line.includes(manifest.version) && line.includes(FIREFOX_ID)
    ),
    log.lines.join(' | ')
  )

  // ===== what AMO can refuse
  fakeAmo({
    validation: [
      200,
      {
        uuid: 'upload-1',
        processed: true,
        valid: false,
        validation: { messages: [{ message: 'The manifest is wrong' }] },
      },
    ],
  })
  let message = await failure(send)
  t(
    'a package that AMO finds invalid fails the step, with the findings',
    message.includes('The manifest is wrong') && !kinds().includes('version'),
    `${message} | ${kinds()}`
  )

  fakeAmo({ validation: [200, { uuid: 'upload-1', processed: false }] })
  message = await failure(() => send({ timeout: 1500 }))
  t(
    'a validation that never ends fails the step',
    message.toLowerCase().includes('timeout') && !kinds().includes('version'),
    `${message} | ${kinds()}`
  )

  fakeAmo({ upload: [401, { detail: 'Signature has expired' }] })
  message = await failure(send)
  t(
    'refused keys fail the step with the reason of AMO',
    message.includes('Signature has expired') && kinds() === 'upload',
    `${message} | ${kinds()}`
  )

  fakeAmo({
    version: [409, { version: ['Version 1.8.0 already exists.'] }],
  })
  message = await failure(send)
  t(
    'a version that AMO already has fails the step with the reason',
    message.includes('already exists'),
    message
  )

  // ===== the steps of semantic-release
  fakeAmo()
  message = await failure(() =>
    verifyAmo({}, { env: { WEB_EXT_API_KEY: 'x' }, logger: logger() })
  )
  t(
    'steps: verifyAmo stops the release when a key is missing',
    message.includes('WEB_EXT_API_SECRET') && calls.length === 0,
    message
  )
  const stepLog = logger()
  await verifyAmo({}, { env, logger: stepLog })
  t(
    'steps: verifyAmo passes with both keys, without a request',
    calls.length === 0 && stepLog.lines.length === 1
  )
  const skipLog = logger()
  const skipping = { AMO_UPLOAD: 'skip' }
  await verifyAmo({}, { env: skipping, logger: skipLog })
  const skipped = await publishAmo(
    {},
    { cwd: path.dirname(dist), env: skipping, logger: skipLog }
  )
  t(
    'steps: AMO_UPLOAD=skip needs no key, sends nothing, and says so',
    skipped === false &&
      calls.length === 0 &&
      skipLog.lines.filter((line) => line.includes('AMO_UPLOAD=skip'))
        .length === 2,
    skipLog.lines.join(' | ')
  )

  t(
    'the extension directory of the repository is not changed',
    fs.readFileSync(path.join(dist, 'manifest.json')).equals(manifestBefore) &&
      !fs.existsSync(path.join(dist, '.amo-upload-uuid'))
  )
} finally {
  server.close()
  server.closeAllConnections()
  fs.rmSync(temp, { recursive: true, force: true })
}

const failed = results.filter((ok) => !ok).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
