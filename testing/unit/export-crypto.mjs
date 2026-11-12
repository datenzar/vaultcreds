// Unit tests of dist/export-crypto.js: the encrypted export file (#67).
// Usage: node testing/unit/export-crypto.mjs [extension dir]
import vm from 'node:vm'
import fs from 'node:fs'
import path from 'node:path'
import { webcrypto } from 'node:crypto'
const results = []
const t = (name, ok, extra = '') => {
  results.push(ok)
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}
const dist = process.argv[2] ?? path.resolve(import.meta.dirname, '../../dist')
const ctx = { crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob }
vm.createContext(ctx)
vm.runInContext(
  fs.readFileSync(path.join(dist, 'export-crypto.js'), 'utf8') +
    ';this.api={encryptExport,decryptExport,looksLikeEncryptedExport,parseEncryptedExport,passphraseProblem,EXPORT_ITERATIONS,EXPORT_MIN_PASSPHRASE}',
  ctx
)
const a = ctx.api
// The message of the error a promise is rejected with ("" when it is not)
const failure = (promise) =>
  promise.then(
    () => '',
    (error) => error.message
  )

const CSV =
  '"path","username","password","url"\n' +
  '"main/site.example","alice","s3cret-Пароль-密码","site.example"\n' +
  '"main/site.example","bob","b0b,with ""quotes""","site.example"'
const PASS = 'correct horse battery'

const text = await a.encryptExport(CSV, PASS)
const file = JSON.parse(text)

t(
  'the file names its format, version and algorithms',
  file.format === 'vaultcreds-export' &&
    file.version === 1 &&
    file.kdf.name === 'PBKDF2' &&
    file.kdf.hash === 'SHA-256' &&
    file.kdf.iterations === 600000 &&
    file.cipher.name === 'AES-GCM',
  JSON.stringify({ ...file, data: '...' })
)
t(
  'the salt has 16 bytes and the IV 12',
  Buffer.from(file.kdf.salt, 'base64').length === 16 &&
    Buffer.from(file.cipher.iv, 'base64').length === 12
)
t(
  'the file holds no username, password or path in clear text',
  !['alice', 'bob', 's3cret', 'b0b', 'site.example', 'main/', PASS].some(
    (secret) =>
      text.includes(secret) ||
      Buffer.from(file.data, 'base64').toString('latin1').includes(secret)
  )
)
t(
  'round trip: the same passphrase gives the same text back',
  (await a.decryptExport(text, PASS)) === CSV
)

const second = JSON.parse(await a.encryptExport(CSV, PASS))
t(
  'every file has its own salt, IV and data',
  second.kdf.salt !== file.kdf.salt &&
    second.cipher.iv !== file.cipher.iv &&
    second.data !== file.data
)

t(
  'a wrong passphrase: a clear error, no text',
  (await failure(a.decryptExport(text, 'correct horse batterx'))) ===
    'Wrong passphrase or damaged file'
)
t(
  'the passphrase is case sensitive',
  (await failure(a.decryptExport(text, PASS.toUpperCase()))) ===
    'Wrong passphrase or damaged file'
)

// ---- a changed file
const changed = (change) => {
  const copy = structuredClone(file)
  change(copy)
  return JSON.stringify(copy)
}
const flip = (base64, index = 0) => {
  const bytes = Buffer.from(base64, 'base64')
  bytes[index] ^= 1
  return bytes.toString('base64')
}
t(
  'a changed byte of the data is refused',
  (await failure(
    a.decryptExport(
      changed((f) => (f.data = flip(f.data, 5))),
      PASS
    )
  )) === 'Wrong passphrase or damaged file'
)
t(
  'a changed last byte (the authentication tag) is refused',
  (await failure(
    a.decryptExport(
      changed(
        (f) => (f.data = flip(f.data, Buffer.from(f.data, 'base64').length - 1))
      ),
      PASS
    )
  )) === 'Wrong passphrase or damaged file'
)
t(
  'a changed IV or salt is refused',
  (await failure(
    a.decryptExport(
      changed((f) => (f.cipher.iv = flip(f.cipher.iv))),
      PASS
    )
  )) === 'Wrong passphrase or damaged file' &&
    (await failure(
      a.decryptExport(
        changed((f) => (f.kdf.salt = flip(f.kdf.salt))),
        PASS
      )
    )) === 'Wrong passphrase or damaged file'
)
t(
  'a cut file is refused',
  (await failure(
    a.decryptExport(
      changed(
        (f) =>
          (f.data = Buffer.from(f.data, 'base64')
            .subarray(0, 20)
            .toString('base64'))
      ),
      PASS
    )
  )) === 'Wrong passphrase or damaged file'
)

// ---- a header that cannot be used is refused before any key is derived
const damaged = 'The encrypted export is damaged'
const headerProblems = {
  'too few iterations': (f) => (f.kdf.iterations = 1000),
  'too many iterations': (f) => (f.kdf.iterations = 2000000000),
  'iterations not a number': (f) => (f.kdf.iterations = '600000'),
  'another key function': (f) => (f.kdf.name = 'scrypt'),
  'another hash': (f) => (f.kdf.hash = 'SHA-1'),
  'another cipher': (f) => (f.cipher.name = 'AES-CBC'),
  'no data': (f) => delete f.data,
  'empty data': (f) => (f.data = ''),
  'data that is not base64': (f) => (f.data = '***'),
  'a short salt': (f) => (f.kdf.salt = 'AAAA'),
  'a short IV': (f) => (f.cipher.iv = 'AAAA'),
  'no kdf': (f) => delete f.kdf,
}
for (const [name, change] of Object.entries(headerProblems)) {
  const message = await failure(a.decryptExport(changed(change), PASS))
  t(`header: ${name} is refused as damaged`, message === damaged, message)
}
t(
  'another version is refused with its number',
  /version 2/.test(
    await failure(
      a.decryptExport(
        changed((f) => (f.version = 2)),
        PASS
      )
    )
  )
)
t(
  'a file of another kind is not an export',
  (await failure(a.decryptExport('{"format":"other"}', PASS))) ===
    'This is not a VaultCreds encrypted export' &&
    (await failure(a.decryptExport('path,username\n', PASS))) ===
      'This is not a VaultCreds encrypted export' &&
    (await failure(a.decryptExport('null', PASS))) ===
      'This is not a VaultCreds encrypted export'
)

// ---- what the import uses to tell the two kinds of file apart
t(
  'looksLikeEncryptedExport: an export, also with spaces before it',
  a.looksLikeEncryptedExport(text) && a.looksLikeEncryptedExport('\n  ' + text)
)
t(
  'looksLikeEncryptedExport: not a CSV, not other JSON, not broken JSON',
  !a.looksLikeEncryptedExport(CSV) &&
    !a.looksLikeEncryptedExport('path,username,password,url\n') &&
    !a.looksLikeEncryptedExport('{"a":1}') &&
    !a.looksLikeEncryptedExport('{"format":"vaultcreds-export"') &&
    !a.looksLikeEncryptedExport('')
)

// ---- other texts
t(
  'an empty text and a long text survive the round trip',
  (await a.decryptExport(await a.encryptExport('', PASS), PASS)) === '' &&
    (await a.decryptExport(
      await a.encryptExport('x'.repeat(300000), PASS),
      PASS
    )) === 'x'.repeat(300000)
)
t(
  'a passphrase typed in another Unicode form opens the file',
  (await a.decryptExport(
    await a.encryptExport(CSV, 'pässwörd-é'.normalize('NFC')),
    'pässwörd-é'.normalize('NFD')
  )) === CSV
)

// ---- the rules for a passphrase
t(
  'passphrase: at least 8 characters',
  a.EXPORT_MIN_PASSPHRASE === 8 &&
    /at least 8/.test(a.passphraseProblem('1234567', '1234567')) &&
    a.passphraseProblem('12345678', '12345678') === ''
)
t(
  'passphrase: the two must be the same',
  /not the same/.test(a.passphraseProblem('12345678', '12345679'))
)
t(
  'passphrase: one value only (the import) is checked for length',
  a.passphraseProblem('12345678') === '' && a.passphraseProblem('short') !== ''
)

const failed = results.filter((x) => !x).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
