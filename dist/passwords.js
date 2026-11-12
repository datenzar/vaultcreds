/* eslint-disable no-unused-vars */
// Password checks shared by the popup and the password report: the strength
// indicator, the weak and reused password analysis and the helpers around it.
// Plain functions without any browser API, so that they can be tested alone.

function extractCredentialsSets(data) {
  const keys = Object.keys(data)
  const credentials = []

  for (const key of keys) {
    if (key.startsWith('username')) {
      const passwordField = 'password' + key.substring(8)
      if (data[passwordField]) {
        credentials.push({
          username: data[key],
          password: data['password' + key.substring(8)],
          title: Object.hasOwn(data, 'title' + key.substring(8))
            ? data['title' + key.substring(8)]
            : Object.hasOwn(data, 'title')
              ? data['title']
              : '',
          comment: Object.hasOwn(data, 'comment' + key.substring(8))
            ? data['comment' + key.substring(8)]
            : Object.hasOwn(data, 'comment')
              ? data['comment']
              : '',
        })
      }
    }
  }

  return credentials
}

// The generator of passwords. The options say how long the password is and
// which groups of characters it is made of; they are kept in storage.sync
// (generatorOptions) and used by the popup and the password report.
const PASSWORD_GROUPS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*-_+=',
}
const GENERATOR_LENGTH = { min: 12, max: 64 }
const GENERATOR_DEFAULTS = {
  length: 20,
  lower: true,
  upper: true,
  digits: true,
  symbols: true,
}

// Stored or typed options made safe to use: the length inside its limits, the
// groups as true or false, and all groups when none is chosen
function normalizeGeneratorOptions(options) {
  const raw = options && typeof options === 'object' ? options : {}
  const length = Number.parseInt(raw.length, 10)
  const result = {
    length: Number.isNaN(length)
      ? GENERATOR_DEFAULTS.length
      : Math.min(GENERATOR_LENGTH.max, Math.max(GENERATOR_LENGTH.min, length)),
  }
  for (const group of Object.keys(PASSWORD_GROUPS)) {
    result[group] =
      typeof raw[group] === 'boolean' ? raw[group] : GENERATOR_DEFAULTS[group]
  }
  if (!Object.keys(PASSWORD_GROUPS).some((group) => result[group])) {
    for (const group of Object.keys(PASSWORD_GROUPS)) result[group] = true
  }
  return result
}

// A random whole number from 0 to below "bound" (at most 256) from the
// browser's secure generator. A value is dropped when it would make some
// numbers more likely than others (no modulo bias).
function randomIndex(bound) {
  const limit = 256 - (256 % bound)
  for (;;) {
    for (const value of crypto.getRandomValues(new Uint8Array(16))) {
      if (value < limit) return value % bound
    }
  }
}

// A random password. Every chosen group gives at least one character, so the
// password is accepted by sites that ask for "a digit and a symbol"; the
// places of those characters are random too.
function generatePassword(options) {
  const chosen = normalizeGeneratorOptions(options)
  const groups = Object.keys(PASSWORD_GROUPS)
    .filter((group) => chosen[group])
    .map((group) => PASSWORD_GROUPS[group])
  const all = groups.join('')

  const characters = groups.map((group) => group[randomIndex(group.length)])
  while (characters.length < chosen.length) {
    characters.push(all[randomIndex(all.length)])
  }
  // Fisher-Yates shuffle: the characters taken from each group move anywhere
  for (let index = characters.length - 1; index > 0; index--) {
    const other = randomIndex(index + 1)
    ;[characters[index], characters[other]] = [
      characters[other],
      characters[index],
    ]
  }
  return characters.join('')
}

// The levels of a password, by score (0 to 5)
const STRENGTH_LEVELS = [
  { label: 'Very weak', color: '#dc3545' },
  { label: 'Weak', color: '#dc3545' },
  { label: 'Fair', color: '#ffc107' },
  { label: 'Good', color: '#8bc34a' },
  { label: 'Strong', color: '#28a745' },
  { label: 'Very strong', color: '#1e7e34' },
]

// The colours of all levels as one CSS gradient over the whole scale: the
// colour of a level is at the place where a bar of that score ends, so the
// bar changes colour smoothly as it grows and does not jump between levels
function strengthGradient() {
  const last = STRENGTH_LEVELS.length - 1
  const stops = STRENGTH_LEVELS.map(
    ({ color }, score) => `${color} ${(score / last) * 100}%`
  )
  return `linear-gradient(90deg, ${stops.join(', ')})`
}

// The strength of a password, 0 (Very weak) to 5 (Very strong). A common
// password is Very weak whatever its length and characters, so the indicator
// of the save form and the password report never disagree.
function getPasswordStrength(password) {
  if (!password) return { score: 0, label: '', color: '', common: false }

  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { score: 0, ...STRENGTH_LEVELS[0], common: true }
  }

  let score = 0
  if (password.length >= 8) score++
  if (password.length >= 14) score++
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^a-zA-Z0-9]/.test(password)) score++

  return { score, ...STRENGTH_LEVELS[score], common: false }
}

// The most common passwords. A password in this list is Very weak whatever its
// length and characters ("Password1" has length, case and a digit).
const COMMON_PASSWORDS = new Set(
  `
  000000 0987654321 1111 111111 11111111 111111111 1111111111 112233 121212
  123123 123321 1234 12341234 12345 123454321 123456 1234567 12345678
  123456789 1234567890 123456a 123456aa 1234abcd 1234qwer 123qwe 131313
  159753 1q2w3e 1q2w3e4r 1q2w3e4r5t 1qaz1qaz 1qaz2wsx 1qazxsw2 2000 2024 2025
  2026 555555 654321 666666 696969 777777 7777777 987654321 a123456 a1234567
  a1b2c3 a1b2c3d4 aa123456 aaaaaa abc123 abc12345 abcd123 abcd1234 access
  admin admin1 admin123 admin1234 admin12345 administrator administrator1
  amanda andrew asdf1234 asdfgh asdfgh123 asdfghjkl ashley austin autumn2024
  autumn2025 autumn2026 baseball baseball1 batman batman123 biteme buster
  changeme changeme123 charlie cheese chelsea company company123 computer
  dallas daniel debian default demo demo123 dragon dragon123 football
  football1 freedom george ginger guest harley hashicorp hashicorp123 hockey
  hunter iloveyou iloveyou1 iloveyou123 jennifer jessica jordan joshua killer
  letmein letmein! letmein1 letmein123 linux linux123 login love maggie
  master matrix matthew michael michelle monkey monkey123 mustang nicole
  p@ssw0rd p@ssword pa$$word pass passw0rd password password! password1
  password1! password12 password123 password1234 password2024 password2025
  password2026 pepper princess princess1 q1w2e3r4 q1w2e3r4t5 qazwsx qazwsxedc
  qwer1234 qwer4321 qwerty qwerty! qwerty1 qwerty12 qwerty123 qwerty1234
  qwerty12345 qwerty2024 qwerty2025 qwertyui qwertyuiop ranger robert root
  root123 secret secret1 secret123 server server123 service service123 shadow
  soccer spring2024 spring2025 spring2026 starwars summer summer2024
  summer2025 summer2026 sunshine sunshine1 superman superman1 taylor temp
  temp123 test test123 testing thomas thunder tigger toor trustno1 ubuntu
  user user123 vault vault123 welcome welcome1 welcome123 winter2024
  winter2025 winter2026 yankees zaq12wsx zxcv1234 zxcvbn zxcvbnm zxcvbnm123
`
    .trim()
    .split(/\s+/)
)

// The strength indicator scores 0-5; "Fair" (2) and lower is reported as weak
const WEAK_MAX_SCORE = 2

// Why a password is weak ("" when it is not): a common password or its strength
function weakReason(password) {
  const { score, label, common } = getPasswordStrength(password)
  if (common) return 'Common password'
  return score <= WEAK_MAX_SCORE ? label : ''
}

// SHA-256 of a password as hex. Passwords are compared by this value, so the
// analysis never uses a password as a key or a map entry of its own.
async function passwordDigest(password) {
  const bytes = new TextEncoder().encode(password)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

// entries: [{ folder, key, title, username, password }]
// Returns { weak, reused } that hold names only, never a password:
//   weak:   [{ folder, key, title, username, reason }]
//   reused: [[{ folder, key, title, username }, ...], ...] (largest group first)
async function analyzePasswords(entries) {
  const weak = []
  const groups = new Map()
  for (const entry of entries) {
    const { password, ...info } = entry
    const reason = weakReason(password)
    if (reason) weak.push({ ...info, reason })

    const digest = await passwordDigest(password)
    if (!groups.has(digest)) groups.set(digest, [])
    groups.get(digest).push(info)
  }
  const reused = [...groups.values()]
    .filter((group) => group.length > 1)
    .sort((a, b) => b.length - a.length)
  return { weak, reused }
}

// The site of an entry for a link, or "" when the key is not a plain host name
// (a key may be a pattern for page URLs, see the README)
function siteUrlForKey(key) {
  const host = key
    .replace(/^\^/, '')
    .replace(/\$$/, '')
    .replace(/^https?:\/\//, '')
    .replace(/\\\./g, '.')
  const plain =
    /^(localhost|([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?)(:\d{1,5})?(\/[^\s]*)?$/i
  return plain.test(host) ? `https://${host}` : ''
}

// The secret in the Vault web UI, on the form for a new version of it. The path
// is the one of the KV secrets engine UI of Vault 1.15 and newer. Returns ""
// when the Vault address is not an http(s) URL.
function vaultSecretEditUrl({ address, storeComponents, folder, key }) {
  let base
  try {
    base = new URL(address)
  } catch {
    return ''
  }
  if (!['http:', 'https:'].includes(base.protocol)) return ''
  const path = [storeComponents.subPath, folder, key].filter(Boolean).join('/')
  const root = base.origin + base.pathname.replace(/\/+$/, '')
  return `${root}/ui/vault/secrets/${encodeURIComponent(storeComponents.root)}/kv/${encodeURIComponent(path)}/details/edit`
}
