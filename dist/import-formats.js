/* eslint-disable no-unused-vars */
// The CSV files of the import (Settings, Data): the VaultCreds CSV and the
// exports of Bitwarden and KeePass (#49). Plain functions without the DOM or
// Vault, so that they can be tested alone.
//
// A Bitwarden or a KeePass file holds logins with a web address. The
// extension keeps a login in the secret of its host ("github.com" in the
// folder), so the host is cut from the address and the rest of the address is
// dropped. A row that cannot become such a login is not imported and is
// reported with its reason.
//
// Bitwarden:  folder,favorite,type,name,notes,fields,reprompt,login_uri,
//             login_username,login_password,login_totp
// KeePassXC:  "Group","Title","Username","Password","URL","Notes",...
// KeePass 2:  "Account","Login Name","Password","Web Site","Comments"

// Where the three values are in the header of each format; the names are
// lower case. The first name of a list that the header has is used.
const IMPORT_FORMATS = {
  bitwarden: {
    label: 'Bitwarden',
    url: ['login_uri'],
    username: ['login_username'],
    password: ['login_password'],
  },
  keepass: {
    label: 'KeePass',
    url: ['url', 'web site'],
    username: ['username', 'login name'],
    password: ['password'],
  },
}

// A file that is shown before it is written is shown in pieces of this size
const IMPORT_PREVIEW_ROWS = 50

// The records of the CSV text (a record can hold line breaks inside quotes)
function parseCSV(text) {
  const lines = []
  let currentLine = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    const nextChar = text[i + 1]

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === ',' && !inQuotes) {
      currentLine.push(currentField)
      currentField = ''
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++
      }
      if (currentField || currentLine.length > 0) {
        currentLine.push(currentField)
        lines.push(currentLine)
        currentLine = []
        currentField = ''
      }
    } else {
      currentField += char
    }
  }

  if (currentField || currentLine.length > 0) {
    currentLine.push(currentField)
    lines.push(currentLine)
  }

  return lines
}

// A text without the mark of the byte order that some programs put first
function withoutByteOrderMark(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

// Which format the header of a CSV is: { format, columns } with the index of
// every column, or null when it is none of the three.
// format: vaultcreds | bitwarden | keepass
function detectImportFormat(headerRow) {
  const header = headerRow.map((name) => name.toLowerCase().trim())
  const indexOfAny = (names) => {
    for (const name of names) {
      if (header.includes(name)) return header.indexOf(name)
    }
    return -1
  }

  const own = {
    path: header.indexOf('path'),
    username: header.indexOf('username'),
    password: header.indexOf('password'),
    url: header.indexOf('url'),
  }
  if (Object.values(own).every((index) => index !== -1)) {
    return { format: 'vaultcreds', columns: own }
  }

  for (const [format, names] of Object.entries(IMPORT_FORMATS)) {
    const columns = {
      url: indexOfAny(names.url),
      username: indexOfAny(names.username),
      password: indexOfAny(names.password),
      type: format === 'bitwarden' ? header.indexOf('type') : -1,
    }
    if (
      columns.url !== -1 &&
      columns.username !== -1 &&
      columns.password !== -1
    ) {
      return { format, columns }
    }
  }
  return null
}

// The host of the web address of a login, the way the extension names a
// secret: lower case, without "www." and without port or path. The value can
// hold several addresses (Bitwarden separates them by a line break): the first
// web address counts. Returns null when there is none.
function hostFromUrl(value) {
  for (const candidate of String(value).split(/\s+/).filter(Boolean)) {
    const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)
    // Addresses of apps and of programs ("androidapp://", "cmd://") are not
    // sites; "host:8080" is a host with a port, not a scheme
    if (hasScheme && !/^https?:\/\//i.test(candidate)) continue
    let url
    try {
      url = new URL(hasScheme ? candidate : `https://${candidate}`)
    } catch {
      continue
    }
    const host = url.hostname.replace(/^www\./, '')
    // A host in brackets (IPv6) cannot be the name of a secret
    if (host && !host.includes('[')) return host
  }
  return null
}

// The logins of the rows of a Bitwarden or a KeePass file:
//   { entries: [{ host, username, password, record }],
//     skipped: [{ record, reason }] }
// "record" is the number of the row in the file, the header being the first.
function importEntries(rows, { columns }) {
  const entries = []
  const skipped = []
  const seen = new Set()
  const needed = Math.max(...Object.values(columns)) + 1

  for (let index = 1; index < rows.length; index++) {
    const row = rows[index]
    const record = index + 1
    const skip = (reason) => skipped.push({ record, reason })

    if (row.length < needed) {
      skip('malformed row')
      continue
    }
    if (columns.type !== -1) {
      const type = row[columns.type].trim().toLowerCase()
      if (type && type !== 'login') {
        skip(`not a login (${type})`)
        continue
      }
    }
    const username = row[columns.username].trim()
    const password = row[columns.password].trim()
    const address = row[columns.url].trim()
    if (!address) {
      skip('no web address')
      continue
    }
    const host = hostFromUrl(address)
    if (!host) {
      skip('not a web address')
      continue
    }
    if (!username) {
      skip('no username')
      continue
    }
    if (!password) {
      skip('no password')
      continue
    }
    const identity = JSON.stringify([host, username, password])
    if (seen.has(identity)) {
      skip('same login twice in the file')
      continue
    }
    seen.add(identity)
    entries.push({ host, username, password, record })
  }
  return { entries, skipped }
}

// Is the login in the data of a secret? A secret holds "username" and
// "password", then "username.1" and "password.1" and so on.
function hasCredential(secretData, username, password) {
  return Object.keys(secretData).some((key) => {
    const match = /^username(\.\d+)?$/.exec(key)
    return (
      match &&
      secretData[key] === username &&
      secretData[`password${match[1] ?? ''}`] === password
    )
  })
}
