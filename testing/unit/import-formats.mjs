// Unit tests of dist/import-formats.js: the CSV of VaultCreds, Bitwarden and
// KeePass for the import (#49).
// Usage: node testing/unit/import-formats.mjs [extension dir]
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const results = []
const t = (name, ok, extra = '') => {
  results.push(ok)
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + extra + ']'}`
  )
}
const dist = process.argv[2] ?? path.resolve(import.meta.dirname, '../../dist')
const ctx = { URL }
vm.createContext(ctx)
vm.runInContext(
  fs.readFileSync(path.join(dist, 'import-formats.js'), 'utf8') +
    ';this.api={parseCSV,withoutByteOrderMark,detectImportFormat,hostFromUrl,importEntries,hasCredential}',
  ctx
)
const a = ctx.api
// The result of the VM has other prototypes: compare as text
const same = (value, expected) =>
  JSON.stringify(value) === JSON.stringify(expected)
const read = (text) => {
  const rows = a.parseCSV(a.withoutByteOrderMark(text))
  const detected = a.detectImportFormat(rows[0])
  return { rows, detected, ...a.importEntries(rows, detected) }
}

// ===== the CSV text
t(
  'parseCSV: quotes, commas and line breaks inside a field',
  same(a.parseCSV('a,"b,""c""",d\r\n"x\ny",,z\n'), [
    ['a', 'b,"c"', 'd'],
    ['x\ny', '', 'z'],
  ])
)
t(
  'a byte order mark is removed, and only a mark',
  a.withoutByteOrderMark('﻿path,url') === 'path,url' &&
    a.withoutByteOrderMark('path') === 'path'
)

// ===== the format
const BITWARDEN_HEADER =
  'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp'
t(
  'a Bitwarden header is recognised',
  a.detectImportFormat(BITWARDEN_HEADER.split(',')).format === 'bitwarden'
)
t(
  'a KeePassXC header is recognised',
  a.detectImportFormat(
    ['Group', 'Title', 'Username', 'Password', 'URL', 'Notes'].map(String)
  ).format === 'keepass'
)
t(
  'a KeePass 2 header is recognised (Login Name, Web Site)',
  a.detectImportFormat(
    ['Account', 'Login Name', 'Password', 'Web Site', 'Comments'].map(String)
  ).format === 'keepass'
)
t(
  'the VaultCreds header is recognised, in any case and with spaces',
  a.detectImportFormat([' Path', 'USERNAME', 'password ', 'Url']).format ===
    'vaultcreds'
)
t(
  'the VaultCreds header wins over a file that also has a URL column',
  a.detectImportFormat(['path', 'username', 'password', 'url', 'notes'])
    .format === 'vaultcreds'
)
t(
  'a header of another kind is not a format',
  a.detectImportFormat(['name', 'email', 'phone']) === null &&
    a.detectImportFormat(['username', 'password']) === null
)

// ===== the host of an address
const host = (value) => a.hostFromUrl(value)
t(
  'host: scheme, www, port, path and query are cut off, lower case',
  host('https://WWW.GitHub.com:8443/login?next=/x#top') === 'github.com'
)
t(
  'host: an address without a scheme is a host too',
  host('github.com/login') === 'github.com' &&
    host('intranet') === 'intranet' &&
    host('192.168.1.10:8080/ui') === '192.168.1.10'
)
t(
  'host: the first web address of several is used',
  host('androidapp://com.x\nhttps://a.example\nhttps://b.example') ===
    'a.example'
)
t(
  'host: an app, a program or a file address is not a site',
  host('androidapp://com.x.y') === null &&
    host('cmd://notepad') === null &&
    host('file:///home/x') === null
)
t(
  'host: nothing or rubbish gives null',
  host('') === null &&
    host('   ') === null &&
    host('http://[::1]:8080/') === null &&
    host('http://') === null
)

// ===== Bitwarden
const bitwarden = read(
  [
    BITWARDEN_HEADER,
    ',0,login,GitHub,,,0,https://github.com/login,alice,pw-1,',
    'Work,1,login,Wiki,"a note, with comma",,0,"https://wiki.example.com\nhttps://wiki2.example.com","bob","p""w,2",',
    ',0,login,Twice,,,0,https://github.com/,alice,pw-1,',
    ',0,login,Other pw,,,0,https://github.com/,alice,pw-9,',
    ',0,note,A note,secret text,,0,,,,',
    ',0,card,A card,,,0,,,,',
    ',0,login,No site,,,0,,carol,pw-3,',
    ',0,login,App,,,0,androidapp://com.bank,dave,pw-4,',
    ',0,login,No user,,,0,https://nouser.example,,pw-5,',
    ',0,login,No pw,,,0,https://nopw.example,erin,,',
    'short,row',
  ].join('\n')
)
t(
  'Bitwarden: the logins become host, username and password',
  same(
    bitwarden.entries.map((e) => [e.host, e.username, e.password]),
    [
      ['github.com', 'alice', 'pw-1'],
      ['wiki.example.com', 'bob', 'p"w,2'],
      ['github.com', 'alice', 'pw-9'],
    ]
  ),
  JSON.stringify(bitwarden.entries)
)
t(
  'Bitwarden: the same host and username with another password is kept',
  bitwarden.entries.filter((e) => e.host === 'github.com').length === 2
)
t(
  'Bitwarden: every row that is left out has its record number and reason',
  same(bitwarden.skipped, [
    { record: 4, reason: 'same login twice in the file' },
    { record: 6, reason: 'not a login (note)' },
    { record: 7, reason: 'not a login (card)' },
    { record: 8, reason: 'no web address' },
    { record: 9, reason: 'not a web address' },
    { record: 10, reason: 'no username' },
    { record: 11, reason: 'no password' },
    { record: 12, reason: 'malformed row' },
  ]),
  JSON.stringify(bitwarden.skipped)
)
t(
  'Bitwarden: the record is the row of the file (the header is the first)',
  bitwarden.entries[0].record === 2 && bitwarden.entries[2].record === 5
)

// ===== KeePass
const keepassXc = read(
  [
    '﻿"Group","Title","Username","Password","URL","Notes"',
    '"Internet","GitLab","root","s3cret","https://gitlab.example.com/users/sign_in",""',
    '"Internet","No URL","x","y","",""',
    '"Windows","Share","adm","pw","cmd://explorer",""',
  ].join('\r\n')
)
t(
  'KeePassXC: a login is read, a row without an address is left out',
  same(
    keepassXc.entries.map((e) => [e.host, e.username, e.password]),
    [['gitlab.example.com', 'root', 's3cret']]
  ) &&
    same(keepassXc.skipped, [
      { record: 3, reason: 'no web address' },
      { record: 4, reason: 'not a web address' },
    ]),
  JSON.stringify([keepassXc.entries, keepassXc.skipped])
)
const keepass2 = read(
  [
    '"Account","Login Name","Password","Web Site","Comments"',
    '"Mail","me@example.com","pw 1","mail.example.com",""',
  ].join('\n')
)
t(
  'KeePass 2: Login Name and Web Site are the username and the address',
  same(
    keepass2.entries.map((e) => [e.host, e.username, e.password]),
    [['mail.example.com', 'me@example.com', 'pw 1']]
  )
)
t(
  'a password with spaces at its ends loses them like in the other import',
  read('Username,Password,URL\nu,  pw  ,a.example').entries[0].password === 'pw'
)

// ===== a secret of Vault
const secret = {
  username: 'alice',
  password: 'p1',
  'username.1': 'bob',
  'password.1': 'p2',
  'username.12': 'carl',
  'password.12': 'p3',
  title: 'Site',
}
t(
  'hasCredential: the base login and the numbered ones are found',
  a.hasCredential(secret, 'alice', 'p1') &&
    a.hasCredential(secret, 'bob', 'p2') &&
    a.hasCredential(secret, 'carl', 'p3')
)
t(
  'hasCredential: the username with another password is not the login',
  !a.hasCredential(secret, 'alice', 'p2') &&
    !a.hasCredential(secret, 'bob', 'p1') &&
    !a.hasCredential(secret, 'dave', 'p1') &&
    !a.hasCredential({}, 'alice', 'p1') &&
    !a.hasCredential(secret, 'Site', 'p1')
)

const failed = results.filter((ok) => !ok).length
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
