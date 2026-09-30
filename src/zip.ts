import type { InputResult } from './types.js';
export const MAX_ZIP_BYTES = 128 * 1024 * 1024;
/** Name-only classic ZIP parser. No decompression, extraction or payload verification. */
export function parseZip(
  bytes: Uint8Array,
  options: { maxEntries?: number; maxMetadataBytes?: number } = {},
): InputResult {
  const out: InputResult = { source: 'zip', complete: true, entries: [], problems: [] };
  const fail = (s: string) => {
    out.complete = false;
    if (!out.problems.includes(s)) out.problems.push(s);
    return out;
  };
  if (
    [options.maxEntries, options.maxMetadataBytes].some(
      (v) => v !== undefined && (!Number.isInteger(v) || v < 0),
    )
  )
    return fail('Invalid ZIP resource budget; use non-negative integers.');
  const maxEntries = Math.min(20000, Math.max(0, options.maxEntries ?? 20000)),
    maxMetadata = Math.min(
      8 * 1024 * 1024,
      Math.max(0, options.maxMetadataBytes ?? 8 * 1024 * 1024),
    );
  if (bytes.length > MAX_ZIP_BYTES) return fail('ZIP exceeds the 128 MiB input limit.');
  if (bytes.length < 22)
    return fail('ZIP is truncated or missing its end-of-central-directory record.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (p: number) => view.getUint16(p, true),
    u32 = (p: number) => view.getUint32(p, true);
  let end = -1;
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--)
    if (u32(p) === 0x06054b50 && p + 22 + u16(p + 20) === bytes.length) {
      end = p;
      break;
    }
  if (end < 0)
    return fail(
      'No complete classic ZIP end record found; trailing bytes and ZIP64 are unsupported.',
    );
  const count = u16(end + 10),
    size = u32(end + 12),
    offset = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count)
    return fail('Multi-disk ZIP archives are unsupported.');
  if (count === 65535 || size === 0xffffffff || offset === 0xffffffff)
    return fail('ZIP64 archives are unsupported.');
  if (size > maxMetadata)
    return fail('Central-directory metadata exceeds the configured budget (maximum 8 MiB).');
  if (count > maxEntries)
    return fail('ZIP entry count exceeds the configured budget (maximum 20,000).');
  if (offset + size !== end || offset > end)
    return fail(
      'Central-directory bounds are inconsistent or unsupported extra records are present.',
    );
  const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let pos = offset,
    metadata = 0;
  const ranges: [number, number][] = [];
  const extraCheck = (start: number, length: number) => {
    let p = start;
    const stop = start + length;
    while (p < stop) {
      if (p + 4 > stop) {
        fail('Malformed ZIP extra field.');
        return;
      }
      const tag = u16(p),
        len = u16(p + 2);
      if (p + 4 + len > stop) {
        fail('Truncated ZIP extra field.');
        return;
      }
      if (tag === 1) fail('ZIP64 extra fields are unsupported.');
      if (tag === 0x7075)
        fail(
          'Alternate Unicode path extra fields are unsupported; name interpretation is ambiguous.',
        );
      p += 4 + len;
    }
  };
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50)
      return fail(`Missing or truncated central record ${i + 1}.`);
    const flags = u16(pos + 8),
      method = u16(pos + 10),
      crc = u32(pos + 16),
      compressed = u32(pos + 20),
      uncompressed = u32(pos + 24),
      nameLen = u16(pos + 28),
      extraLen = u16(pos + 30),
      commentLen = u16(pos + 32),
      disk = u16(pos + 34),
      attributes = u32(pos + 38),
      local = u32(pos + 42),
      next = pos + 46 + nameLen + extraLen + commentLen;
    if (next > end) return fail(`Central record ${i + 1} exceeds its declared bounds.`);
    metadata += 46 + nameLen + extraLen + commentLen;
    if (metadata > maxMetadata) return fail('ZIP metadata budget reached.');
    if (u16(pos + 6) > 20) fail('ZIP required version is unsupported.');
    if (method === 0 && flags & 6) fail('Stored entry has unsupported compression option flags.');
    if (!nameLen) fail(`ZIP entry ${i + 1} has an empty name.`);
    if (disk || compressed === 0xffffffff || uncompressed === 0xffffffff || local === 0xffffffff)
      fail('Multi-disk or ZIP64 entry metadata is unsupported.');
    if ((flags & ~0x080e) !== 0) fail('Encrypted or unsupported ZIP flags found.');
    if (method !== 0 && method !== 8) fail(`Compression method ${method} is unsupported.`);
    if (method === 0 && compressed !== uncompressed)
      fail('Stored entry has inconsistent compressed/uncompressed lengths.');
    const name = bytes.subarray(pos + 46, pos + 46 + nameLen);
    let path: string | undefined;
    if (!(flags & 0x800) && name.some((n) => n >= 128))
      fail(`Entry ${i + 1} uses unknown legacy filename encoding. Export an explicitly UTF-8 ZIP.`);
    else {
      try {
        path = utf8.decode(name);
      } catch {
        fail(`Entry ${i + 1} has invalid UTF-8 filename bytes.`);
      }
    }
    extraCheck(pos + 46 + nameLen, extraLen);
    if (local + 30 > offset || u32(local) !== 0x04034b50)
      fail(`Entry ${i + 1} points to a missing or invalid local header.`);
    else {
      if (u16(local + 4) > 20) fail('Local ZIP required version is unsupported.');
      const ln = u16(local + 26),
        le = u16(local + 28),
        dataStart = local + 30 + ln + le,
        dataEnd = dataStart + compressed;
      metadata += 30 + ln + le;
      if (metadata > maxMetadata)
        return fail('Combined local and central metadata exceeds the 8 MiB budget.');
      if (dataStart > offset || dataEnd > offset)
        fail(`Entry ${i + 1} payload extends into the central directory or past the archive.`);
      else {
        if (
          u16(local + 6) !== flags ||
          u16(local + 8) !== method ||
          ln !== nameLen ||
          !name.every((n, j) => n === bytes[local + 30 + j])
        )
          fail(`Entry ${i + 1} local and central names or flags disagree.`);
        extraCheck(local + 30 + ln, le);
        let rangeEnd = dataEnd;
        if (flags & 8) {
          const descriptor =
            dataEnd + (dataEnd + 4 <= offset && u32(dataEnd) === 0x08074b50 ? 4 : 0);
          if (
            descriptor + 12 > offset ||
            u32(descriptor) !== crc ||
            u32(descriptor + 4) !== compressed ||
            u32(descriptor + 8) !== uncompressed
          )
            fail(`Entry ${i + 1} has an invalid or unsupported data descriptor.`);
          rangeEnd = descriptor + 12;
        } else if (
          u32(local + 14) !== crc ||
          u32(local + 18) !== compressed ||
          u32(local + 22) !== uncompressed
        )
          fail(`Entry ${i + 1} local and central sizes or checksum declarations disagree.`);
        ranges.push([local, rangeEnd]);
      }
    }
    if (path !== undefined) {
      const unix = u16(pos + 4) >> 8 === 3,
        mode = attributes >>> 16;
      out.entries.push({
        path,
        kind:
          unix && (mode & 0xf000) === 0xa000
            ? 'symlink'
            : path.endsWith('/') || (attributes & 16) !== 0
              ? 'directory'
              : 'file',
        rawNameHex: Array.from(name, (n) => n.toString(16).padStart(2, '0')).join(''),
      });
    }
    pos = next;
  }
  if (pos !== end) fail('Central-directory size does not match its entry records.');
  ranges.sort((a, b) => a[0] - b[0]);
  let covered = 0;
  for (const [start, stop] of ranges) {
    if (start !== covered) fail('Overlapping or unindexed local data is unsupported.');
    covered = Math.max(covered, stop);
  }
  if (covered !== offset) fail('Unindexed prefix, gap or trailing local data is unsupported.');
  return out;
}
