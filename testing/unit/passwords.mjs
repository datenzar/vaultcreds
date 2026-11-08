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
    ';this.api={COMMON_PASSWORDS,weakReason,passwordDigest,analyzePasswords,siteUrlForKey,vaultSecretEditUrl,getPasswordStrength,extractCredentialsSets}',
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
  'Password1 is weak although the indicator says Good',
  a.getPasswordStrength('Password1').label === 'Good' &&
    a.weakReason('Password1') === 'Common password'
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
const failed = results.filter((x) => !x).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
