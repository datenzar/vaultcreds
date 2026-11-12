/* eslint-disable no-unused-vars */
// The encrypted export file (#67): the text of the CSV export, encrypted with a
// passphrase. Plain functions that use only Web Crypto, so that they can be
// tested alone.
//
// The file is JSON:
//   {
//     "format": "vaultcreds-export", "version": 1,
//     "kdf":    { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64>" },
//     "cipher": { "name": "AES-GCM", "iv": "<base64>" },
//     "data":   "<base64>"
//   }
// The key is derived from the passphrase with PBKDF2; the salt and the IV are
// random for every file. The header is authenticated together with the data
// (AES-GCM additional data), so a changed header fails like a changed text.

const EXPORT_FORMAT = 'vaultcreds-export'
const EXPORT_VERSION = 1
const EXPORT_ITERATIONS = 600000
const EXPORT_MIN_PASSPHRASE = 8
// What a file may ask for: a changed file must not make the browser work for
// minutes, or accept a key that is cheap to guess
const EXPORT_ITERATION_LIMITS = { min: 100000, max: 5000000 }
const EXPORT_SALT_BYTES = 16
const EXPORT_IV_BYTES = 12

const WRONG_PASSPHRASE = 'Wrong passphrase or damaged file'
const NOT_AN_EXPORT = 'This is not a VaultCreds encrypted export'
const DAMAGED_FILE = 'The encrypted export is damaged'

function bytesToBase64(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(text) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

// Why a passphrase cannot be used ("" when it can)
function passphraseProblem(passphrase, repeated) {
  if (passphrase.length < EXPORT_MIN_PASSPHRASE) {
    return `The passphrase must have at least ${EXPORT_MIN_PASSPHRASE} characters`
  }
  if (repeated !== undefined && passphrase !== repeated) {
    return 'The two passphrases are not the same'
  }
  return ''
}

// The header fields as one text: authenticated with the data
function exportHeaderBytes({ kdf, cipher }) {
  return new TextEncoder().encode(
    [
      EXPORT_FORMAT,
      EXPORT_VERSION,
      kdf.name,
      kdf.hash,
      kdf.iterations,
      kdf.salt,
      cipher.name,
      cipher.iv,
    ].join('|')
  )
}

async function deriveExportKey(passphrase, salt, iterations) {
  // The same passphrase typed on another keyboard or system gives the same key
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

// The text of an encrypted export file for "text"
async function encryptExport(text, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(EXPORT_SALT_BYTES))
  const iv = crypto.getRandomValues(new Uint8Array(EXPORT_IV_BYTES))
  const file = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: EXPORT_ITERATIONS,
      salt: bytesToBase64(salt),
    },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
  }
  const key = await deriveExportKey(passphrase, salt, EXPORT_ITERATIONS)
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: exportHeaderBytes(file) },
    key,
    new TextEncoder().encode(text)
  )
  file.data = bytesToBase64(new Uint8Array(encrypted))
  return JSON.stringify(file, null, 2)
}

// True when the text of a file is an encrypted export (of any version), so
// that the import knows it has to ask for the passphrase
function looksLikeEncryptedExport(text) {
  if (!text.trimStart().startsWith('{')) return false
  try {
    return JSON.parse(text).format === EXPORT_FORMAT
  } catch {
    return false
  }
}

// The parts of an encrypted export file, checked. Throws an Error with a
// message for the user when the file cannot be read.
function parseEncryptedExport(text) {
  let file
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error(NOT_AN_EXPORT)
  }
  if (!file || file.format !== EXPORT_FORMAT) throw new Error(NOT_AN_EXPORT)
  if (file.version !== EXPORT_VERSION) {
    throw new Error(
      `This export has version ${file.version}; this VaultCreds reads version ${EXPORT_VERSION}`
    )
  }

  const { kdf, cipher, data } = file
  const iterations = kdf?.iterations
  const known =
    kdf?.name === 'PBKDF2' &&
    kdf.hash === 'SHA-256' &&
    cipher?.name === 'AES-GCM' &&
    Number.isInteger(iterations) &&
    iterations >= EXPORT_ITERATION_LIMITS.min &&
    iterations <= EXPORT_ITERATION_LIMITS.max &&
    [kdf.salt, cipher.iv, data].every((value) => typeof value === 'string')
  if (!known) throw new Error(DAMAGED_FILE)

  try {
    const parts = {
      file,
      salt: base64ToBytes(kdf.salt),
      iv: base64ToBytes(cipher.iv),
      data: base64ToBytes(data),
    }
    if (
      parts.salt.length !== EXPORT_SALT_BYTES ||
      parts.iv.length !== EXPORT_IV_BYTES ||
      parts.data.length === 0
    ) {
      throw new Error(DAMAGED_FILE)
    }
    return parts
  } catch {
    throw new Error(DAMAGED_FILE)
  }
}

// The text that was encrypted. Throws an Error with a message for the user: a
// wrong passphrase and a changed file cannot be told apart.
async function decryptExport(text, passphrase) {
  const { file, salt, iv, data } = parseEncryptedExport(text)
  const key = await deriveExportKey(passphrase, salt, file.kdf.iterations)
  let decrypted
  try {
    decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: exportHeaderBytes(file) },
      key,
      data
    )
  } catch {
    throw new Error(WRONG_PASSPHRASE)
  }
  return new TextDecoder().decode(decrypted)
}
