// Portable archives use one narrow subset of ZIP32. No extraction to disk,
// extras, descriptors, links, encryption, comments or arbitrary file paths.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'
import { maxArchive } from '@leandesk/shared'

const maxExpanded = 32 * 1024 * 1024
const maxEntries = 4096 + 3
function check(ok: boolean) {
  if (!ok) throw Error('Invalid or oversized ZIP')
}

function header(
  name: string,
  size: number,
  packed: number,
  crc: number,
  offset?: number,
) {
  const central = offset !== undefined
  const bytes = Buffer.alloc((central ? 46 : 30) + name.length)
  bytes.writeUInt32LE(central ? 0x02014b50 : 0x04034b50)
  const k = central ? 2 : 0
  if (central) {
    bytes.writeUInt16LE(20, 4)
    bytes.writeUInt32LE(offset, 42)
  }
  bytes.writeUInt16LE(20, 4 + k)
  bytes.writeUInt16LE(8, 8 + k)
  bytes.writeUInt16LE(33, 12 + k) // 1980-01-01. Actual timestamps in manifest.
  bytes.writeUInt32LE(crc, 14 + k)
  bytes.writeUInt32LE(packed, 18 + k)
  bytes.writeUInt32LE(size, 22 + k)
  bytes.writeUInt16LE(name.length, 26 + k)
  bytes.write(name, central ? 46 : 30, 'ascii')
  return bytes
}

function end(count: number, size: number, offset: number) {
  const bytes = Buffer.alloc(22)
  bytes.writeUInt32LE(0x06054b50)
  bytes.writeUInt16LE(count, 8)
  bytes.writeUInt16LE(count, 10)
  bytes.writeUInt32LE(size, 12)
  bytes.writeUInt32LE(offset, 16)
  return bytes
}

export function pack(files: Map<string, Buffer>) {
  check(files.size <= maxEntries)
  const local: Buffer[] = [],
    central: Buffer[] = []
  let offset = 0,
    total = 0
  for (const [name, raw] of files) {
    check(raw.length <= 4 * 1024 * 1024)
    total += raw.length
    check(total <= maxExpanded)
    const data = deflateRawSync(raw, { level: 4 })
    const crc = crc32(raw)
    const start = header(name, raw.length, data.length, crc)
    central.push(header(name, raw.length, data.length, crc, offset))
    local.push(start, data)
    offset += start.length + data.length
  }
  const directory = Buffer.concat(central)
  check(offset + directory.length + 22 <= maxArchive)
  return Buffer.concat([
    ...local,
    directory,
    end(files.size, directory.length, offset),
  ])
}

export function unpack(zip: Buffer) {
  check(zip.length <= maxArchive && zip.length >= 22)
  const count = zip.readUInt16LE(zip.length - 12)
  check(count >= 4 && count <= maxEntries)
  const files = new Map<string, Buffer>()
  let offset = 0,
    total = 0
  const central: Buffer[] = []
  for (let i = 0; i < count; i++) {
    const crc = zip.readUInt32LE(offset + 14)
    const packed = zip.readUInt32LE(offset + 18)
    const size = zip.readUInt32LE(offset + 22)
    total += size
    check(total <= maxExpanded && size <= 4 * 1024 * 1024)
    const n = zip.readUInt16LE(offset + 26)
    check(n <= 64)
    const name = zip.toString('latin1', offset + 30, offset + 30 + n)
    check(
      /^(manifest\.json|settings\.json|checksums\.json|worksheets\/[0-9]{4}\.lean)$/.test(
        name,
      ) && !files.has(name),
    )
    const start = header(name, size, packed, crc)
    check(zip.subarray(offset, offset + start.length).equals(start))
    central.push(header(name, size, packed, crc, offset))
    offset += start.length
    check(offset + packed <= zip.length)
    const { buffer, engine } = inflateRawSync(
      zip.subarray(offset, offset + packed),
      { maxOutputLength: Math.max(1, size), info: true },
    ) as unknown as { buffer: Buffer; engine: { bytesWritten: number } }
    check(
      engine.bytesWritten === packed &&
        buffer.length === size &&
        crc32(buffer) === crc,
    )
    files.set(name, buffer)
    offset += packed
  }
  const directory = Buffer.concat(central)
  check(
    zip
      .subarray(offset)
      .equals(Buffer.concat([directory, end(count, directory.length, offset)])),
  )
  return files
}
