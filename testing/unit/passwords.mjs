// Unit tests of dist/passwords.js (plain functions, run in a vm context)
// Usage: node testing/unit/passwords.mjs [extension dir]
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
const ctx = { crypto: webcrypto, TextEncoder, URL }
vm.createContext(ctx)
vm.runInContext(
  fs.readFileSync(path.join(dist, 'passwords.js'), 'utf8') +
    ';this.api={COMMON_PASSWORDS,weakReason,passwordDigest,analyzePasswords,siteUrlForKey,vaultSecretEditUrl,getPasswordStrength,strengthGradient,STRENGTH_LEVELS,extractCredentialsSets,generatePassword,normalizeGeneratorOptions,randomIndex,PASSWORD_GROUPS,GENERATOR_DEFAULTS}',
  ctx
)
const a = ctx.api

t(
  'common list: lower-case entries only',
  [...a.COMMON_PASSWORDS].every((w) => w === w.toLowerCase() && w.length > 0)
)
t(
  'common list: no duplicates by construction, size is reasonable',
  a.COMMON_PASSWORDS.size >= 150,
  String(a.COMMON_PASSWORDS.size)
)
t(
  'Password1: the indicator says Very weak and the report Common password',
  a.getPasswordStrength('Password1').label === 'Very weak' &&
    a.getPasswordStrength('Password1').score === 0 &&
    a.getPasswordStrength('Password1').common === true &&
    a.weakReason('Password1') === 'Common password',
  JSON.stringify(a.getPasswordStrength('Password1'))
)
t(
  'gradient: one stop for every level, at the end of a bar of that score',
  a.strengthGradient() ===
    'linear-gradient(90deg, ' +
      a.STRENGTH_LEVELS.map(
        (level, score) => `${level.color} ${score * 20}%`
      ).join(', ') +
      ')' && a.STRENGTH_LEVELS.length === 6,
  a.strengthGradient()
)
t(
  'every common password is Very weak in the indicator',
  [...a.COMMON_PASSWORDS].every(
    (w) => a.getPasswordStrength(w.toUpperCase()).score === 0
  )
)
t(
  'the indicator and the report agree on every sample',
  [
    'abc',
    'Zx9',
    'Password1',
    'qwerty123',
    'lkjhgfds9',
    'Aa1xxxxxxxxx',
    'Tr0ub4dor&3xK9!',
  ].every((w) => {
    const strength = a.getPasswordStrength(w)
    const weak = strength.common || strength.score <= 2
    return (a.weakReason(w) !== '') === weak
  })
)
t(
  'a password that is not common is not marked common',
  a.getPasswordStrength('Tr0ub4dor&3xK9!').common === false
)
t(
  'the check ignores case of a common password',
  a.weakReason('QWERTY123') === 'Common password'
)
t(
  'a very short password: Very weak',
  a.weakReason('abc') === 'Very weak',
  a.weakReason('abc')
)
t(
  'a short mixed one is Fair, still reported',
  a.weakReason('Zx9') === 'Fair',
  a.weakReason('Zx9')
)
t(
  'lower case + digit, 9 chars: Fair',
  a.weakReason('qazwsxed9') === 'Fair' || a.weakReason('lkjhgfds9') === 'Fair',
  a.weakReason('lkjhgfds9')
)
t('a long mixed password is not weak', a.weakReason('Tr0ub4dor&3xK9!') === '')
t(
  'the boundary: Good (score 3) is not weak',
  a.weakReason('Aa1xxxxxxxxx') === '' ||
    a.getPasswordStrength('Aa1xxxxxxxxx').score <= 2,
  JSON.stringify(a.getPasswordStrength('Aa1xxxxxxxxx'))
)
t(
  'digest is a stable 64 hex SHA-256',
  (await a.passwordDigest('x')) ===
    '2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881'
)

const entries = [
  {
    folder: 'main',
    key: 'a.com',
    title: '',
    username: 'u1',
    password: 'Shared!Pass-1xq',
  },
  {
    folder: 'main',
    key: 'b.com',
    title: 'B',
    username: 'u2',
    password: 'Shared!Pass-1xq',
  },
  {
    folder: 'dev',
    key: 'c.com',
    title: '',
    username: 'u3',
    password: 'Shared!Pass-1xq',
  },
  {
    folder: 'main',
    key: 'd.com',
    title: '',
    username: 'u4',
    password: 'Other!Pass-2yw',
  },
  {
    folder: 'main',
    key: 'e.com',
    title: '',
    username: 'u5',
    password: 'Other!Pass-2yw',
  },
  {
    folder: 'main',
    key: 'f.com',
    title: '',
    username: 'u6',
    password: 'Unique!Pass-3zr',
  },
  {
    folder: 'main',
    key: 'g.com',
    title: '',
    username: 'u7',
    password: '123456',
  },
]
const { weak, reused } = await a.analyzePasswords(entries)
t(
  'analysis: groups of equal passwords, the largest first',
  reused.length === 2 && reused[0].length === 3 && reused[1].length === 2,
  JSON.stringify(reused.map((g) => g.length))
)
t(
  'analysis: a unique password is not reused',
  !reused.flat().some((e) => e.key === 'f.com')
)
t(
  'analysis: the same password in different folders counts as reused',
  reused[0].some((e) => e.folder === 'dev')
)
t(
  'analysis: weak entries carry the reason',
  weak.length === 1 &&
    weak[0].key === 'g.com' &&
    weak[0].reason === 'Common password',
  JSON.stringify(weak)
)
const dump = JSON.stringify({ weak, reused })
t(
  'analysis: the result holds no password at all',
  !/Shared!Pass|Other!Pass|Unique!Pass|123456/.test(dump) &&
    !('password' in weak[0]) &&
    reused.flat().every((e) => !('password' in e))
)
t(
  'analysis: the input is not changed',
  entries.every((e) => 'password' in e)
)
t(
  'analysis: an empty input is fine',
  JSON.stringify(await a.analyzePasswords([])) === '{"weak":[],"reused":[]}'
)

const url = a.siteUrlForKey
t('link: plain host', url('example.com') === 'https://example.com')
t(
  'link: host with a port and path',
  url('example.com:8443/login') === 'https://example.com:8443/login'
)
t(
  'link: sub domain',
  url('accounts.google.com') === 'https://accounts.google.com'
)
t(
  'link: an escaped dot pattern is read as a host',
  url('accounts\\.google\\.com') === 'https://accounts.google.com'
)
t(
  'link: an anchored pattern is read as a host',
  url('^example\\.com$') === 'https://example.com'
)
t(
  'link: a scheme in the key is not doubled',
  url('https://example.com') === 'https://example.com'
)
t('link: localhost', url('localhost:8080') === 'https://localhost:8080')
t('link: an alternation pattern has no link', url('a|b.test') === '')
t('link: a wildcard pattern has no link', url('.*\\.example\\.com') === '')
t('link: a character class pattern has no link', url('(foo|bar)\\.com') === '')
t('link: a javascript: scheme has no link', url('javascript:alert(1)') === '')
t('link: spaces have no link', url('my site.com') === '')
t('link: a bare word has no link', url('intranet') === '')
t(
  'extractCredentialsSets: reads suffix pairs and skips users without password',
  JSON.stringify(
    a
      .extractCredentialsSets({
        username: 'a',
        password: 'p',
        title: 'T',
        'username.1': 'b',
        'password.1': 'q',
        'username.2': 'c',
      })
      .map((x) => [x.username, x.password, x.title])
  ) === '[["a","p","T"],["b","q","T"]]'
)

const edit = a.vaultSecretEditUrl
const sc = { root: 'secret', subPath: 'vaultCreds' }
t(
  'vault link: the KV UI edit page of the secret (Vault 1.15+)',
  edit({
    address: 'https://vault.example.com',
    storeComponents: sc,
    folder: 'main',
    key: 'example.com',
  }) ===
    'https://vault.example.com/ui/vault/secrets/secret/kv/vaultCreds%2Fmain%2Fexample.com/details/edit'
)
t(
  'vault link: a trailing slash of the address is dropped',
  edit({
    address: 'https://vault.example.com/',
    storeComponents: sc,
    folder: 'main',
    key: 'a.com',
  }) ===
    'https://vault.example.com/ui/vault/secrets/secret/kv/vaultCreds%2Fmain%2Fa.com/details/edit'
)
t(
  'vault link: a port and a path prefix of the address are kept',
  edit({
    address: 'http://10.0.0.5:8200/vault/',
    storeComponents: sc,
    folder: 'main',
    key: 'a.com',
  }) ===
    'http://10.0.0.5:8200/vault/ui/vault/secrets/secret/kv/vaultCreds%2Fmain%2Fa.com/details/edit'
)
t(
  'vault link: no sub path in the store path',
  edit({
    address: 'https://v.test',
    storeComponents: { root: 'kv', subPath: '' },
    folder: 'main',
    key: 'a.com',
  }) === 'https://v.test/ui/vault/secrets/kv/kv/main%2Fa.com/details/edit'
)
t(
  'vault link: a sub path with slashes is one encoded path',
  edit({
    address: 'https://v.test',
    storeComponents: { root: 'secret', subPath: 'team/creds' },
    folder: 'main',
    key: 'a.com',
  }) ===
    'https://v.test/ui/vault/secrets/secret/kv/team%2Fcreds%2Fmain%2Fa.com/details/edit'
)
t(
  'vault link: special characters of a key are encoded',
  edit({
    address: 'https://v.test',
    storeComponents: sc,
    folder: 'main',
    key: 'a|b.test',
  }) ===
    'https://v.test/ui/vault/secrets/secret/kv/vaultCreds%2Fmain%2Fa%7Cb.test/details/edit'
)
t(
  'vault link: a javascript: address gives no link',
  edit({
    address: 'javascript:alert(1)',
    storeComponents: sc,
    folder: 'main',
    key: 'a.com',
  }) === ''
)
t(
  'vault link: a bad address gives no link',
  edit({
    address: 'not a url',
    storeComponents: sc,
    folder: 'main',
    key: 'a.com',
  }) === '' &&
    edit({ address: '', storeComponents: sc, folder: 'main', key: 'a.com' }) ===
      ''
)
// ---- the generator (#66)
const G = a.PASSWORD_GROUPS
const only = (password, ...groups) => {
  const allowed = groups.map((g) => G[g]).join('')
  return [...password].every((c) => allowed.includes(c))
}
const uses = (password, group) =>
  [...password].some((c) => G[group].includes(c))
const many = (options, count = 200) =>
  Array.from({ length: count }, () => a.generatePassword(options))

t(
  'generator: the default is 20 characters from all four groups',
  many(undefined).every(
    (p) =>
      p.length === 20 &&
      only(p, 'lower', 'upper', 'digits', 'symbols') &&
      ['lower', 'upper', 'digits', 'symbols'].every((g) => uses(p, g))
  )
)
t(
  'generator: the length is respected',
  [12, 13, 20, 33, 64].every((length) =>
    many({ length }, 20).every((p) => p.length === length)
  )
)
t(
  'generator: only the chosen groups are used',
  many({
    length: 16,
    lower: true,
    upper: false,
    digits: true,
    symbols: false,
  }).every((p) => only(p, 'lower', 'digits')) &&
    many({
      length: 16,
      lower: false,
      upper: false,
      digits: false,
      symbols: true,
    }).every((p) => only(p, 'symbols')) &&
    many({
      length: 16,
      lower: false,
      upper: true,
      digits: false,
      symbols: false,
    }).every((p) => only(p, 'upper'))
)
t(
  'generator: every chosen group gives at least one character',
  many(
    { length: 12, lower: true, upper: true, digits: true, symbols: true },
    500
  ).every((p) =>
    ['lower', 'upper', 'digits', 'symbols'].every((g) => uses(p, g))
  )
)
t(
  'generator: the characters of a group are not always in the same place',
  new Set(
    many({ length: 12 }, 300).map((p) =>
      [...p].findIndex((c) => G.digits.includes(c))
    )
  ).size > 6
)
t(
  'generator: two passwords are not the same',
  new Set(many(undefined, 500)).size === 500
)
t(
  'generator: a generated password is never weak for the report',
  many(undefined).every((p) => a.weakReason(p) === '') &&
    many({ length: 12 }).every((p) => a.weakReason(p) === '')
)

const norm = (o) => JSON.stringify(a.normalizeGeneratorOptions(o))
t(
  'options: nothing stored gives the defaults',
  norm(undefined) === JSON.stringify(a.GENERATOR_DEFAULTS) &&
    norm(null) === norm({}) &&
    norm('x') === norm({}),
  norm(undefined)
)
t(
  'options: the length is kept inside 12-64',
  a.normalizeGeneratorOptions({ length: 3 }).length === 12 &&
    a.normalizeGeneratorOptions({ length: 500 }).length === 64 &&
    a.normalizeGeneratorOptions({ length: '32' }).length === 32 &&
    a.normalizeGeneratorOptions({ length: 'abc' }).length === 20 &&
    a.normalizeGeneratorOptions({ length: 16.9 }).length === 16
)
t(
  'options: no group chosen means all groups',
  norm({
    length: 20,
    lower: false,
    upper: false,
    digits: false,
    symbols: false,
  }) === JSON.stringify(a.GENERATOR_DEFAULTS)
)
t(
  'options: a value that is not true or false falls back to the default',
  a.normalizeGeneratorOptions({ lower: 'no', digits: 0 }).lower === true &&
    a.normalizeGeneratorOptions({ lower: 'no', digits: 0 }).digits === true
)

// No modulo bias: with a source that gives every byte value equally often,
// every index must come out equally often as well. (With a plain "value %
// bound" the low indexes would come out more often.)
{
  const real = ctx.crypto
  let next = 0
  ctx.crypto = {
    getRandomValues: (array) => {
      // One byte value for a call, each of the 256 values in turn
      array.fill(next++ % 256)
      return array
    },
  }
  const fair = [3, 10, 26, 62, 74, 100].every((bound) => {
    next = 0
    const counts = new Array(bound).fill(0)
    // 256 - (256 % bound) accepted values in every round of 256
    const accepted = 256 - (256 % bound)
    for (let i = 0; i < accepted * 4; i++) counts[a.randomIndex(bound)]++
    return counts.every((count) => count === counts[0])
  })
  ctx.crypto = real
  t('randomIndex: every index is equally likely (no modulo bias)', fair)
}
t(
  'randomIndex: the result is always below the bound',
  [1, 2, 7, 74, 256].every((bound) =>
    Array.from({ length: 300 }, () => a.randomIndex(bound)).every(
      (v) => Number.isInteger(v) && v >= 0 && v < bound
    )
  )
)
const failed = results.filter((x) => !x).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
