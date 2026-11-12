// Reads a zip file back, for the tests of the release packages. Only what the
// packages use: files that are stored or deflated, no zip64, no encryption.

import fs from 'node:fs'
import zlib from 'node:zlib'

const END_OF_DIRECTORY = 0x06054b50
const DIRECTORY_ENTRY = 0x02014b50

// The entries of the zip, in the order of its directory:
// [{ name, time, date, mode, data }] (data is the unpacked content)
export function readZip(file) {
  const zip = fs.readFileSync(file)
  // The end record is the last thing of the file (the packages have no comment)
  const end = zip.length - 22
  if (zip.readUInt32LE(end) !== END_OF_DIRECTORY) {
    throw new Error(`${file} is not a zip of the expected form`)
  }
  const count = zip.readUInt16LE(end + 10)
  let offset = zip.readUInt32LE(end + 16)

  const entries = []
  for (let index = 0; index < count; index++) {
    if (zip.readUInt32LE(offset) !== DIRECTORY_ENTRY) {
      throw new Error(`${file}: broken directory at ${offset}`)
    }
    const method = zip.readUInt16LE(offset + 10)
    const packedSize = zip.readUInt32LE(offset + 20)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    const local = zip.readUInt32LE(offset + 42)
    // The content follows the local header of the file
    const start =
      local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const packed = zip.subarray(start, start + packedSize)
    entries.push({
      name: zip.toString('utf8', offset + 46, offset + 46 + nameLength),
      time: zip.readUInt16LE(offset + 12),
      date: zip.readUInt16LE(offset + 14),
      mode: zip.readUInt32LE(offset + 38) >>> 16,
      data: method === 0 ? Buffer.from(packed) : zlib.inflateRawSync(packed),
    })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}
