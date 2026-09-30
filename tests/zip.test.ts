import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseZip } from '../src/zip.js';
import { audit } from '../src/core.js';
export function makeZip(names: (string | Uint8Array)[], flags = 0x800): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const name of names) {
    const n = typeof name === 'string' ? Buffer.from(name) : Buffer.from(name);
    const l = Buffer.alloc(30 + n.length);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(20, 4);
    l.writeUInt16LE(flags, 6);
    l.writeUInt16LE(n.length, 26);
    n.copy(l, 30);
    parts.push(l);
    const c = Buffer.alloc(46 + n.length);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(flags, 8);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    n.copy(c, 46);
    central.push(c);
    offset += l.length;
  }
  const cd = Buffer.concat(central),
    e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(names.length, 8);
  e.writeUInt16LE(names.length, 10);
  e.writeUInt32LE(cd.length, 12);
  e.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, e]);
}
test('classic ZIP preserves names, byte representation and duplicate entries', () => {
  const z = parseZip(makeZip(['a', 'a', '目录/文件']));
  assert.equal(z.complete, true);
  assert.equal(z.entries.length, 3);
  assert.equal(z.entries[2].path, '目录/文件');
  assert.equal(z.entries[0].rawNameHex, '61');
  assert.equal(audit(z).status, 'issues');
});
test('empty ZIP valid', () => assert.equal(parseZip(makeZip([])).complete, true));
test('ASCII without UTF8 flag accepted; unknown legacy encoding incomplete', () => {
  assert.equal(parseZip(makeZip(['ascii'], 0)).complete, true);
  assert.equal(parseZip(makeZip([new Uint8Array([0xe9])], 0)).complete, false);
});
test('invalid flagged UTF8 is incomplete', () =>
  assert.equal(parseZip(makeZip([new Uint8Array([0xc0, 0xaf])])).complete, false));
test('truncation and random bytes never green', () => {
  const z = makeZip(['abc']);
  for (const n of [0, 1, 21, z.length - 1, z.length - 20])
    assert.equal(audit(parseZip(z.slice(0, n))).status, 'incomplete');
  assert.equal(parseZip(new Uint8Array(100)).complete, false);
});
test('entry and metadata budgets produce incomplete', () => {
  assert.equal(parseZip(makeZip(['a', 'b']), { maxEntries: 1 }).complete, false);
  assert.equal(parseZip(makeZip(['longname']), { maxMetadataBytes: 5 }).complete, false);
});
test('ZIP64 and multidisk unsupported', () => {
  for (const at of [4, 6]) {
    const z = Buffer.from(makeZip(['a']));
    z.writeUInt16LE(1, z.length - 22 + at);
    assert.equal(parseZip(z).complete, false);
  }
  const z = Buffer.from(makeZip(['a']));
  z.writeUInt16LE(65535, z.length - 12);
  assert.equal(parseZip(z).complete, false);
});
test('local and central names must agree', () => {
  const z = Buffer.from(makeZip(['abc']));
  z[30] = 120;
  assert.equal(parseZip(z).complete, false);
});
test('encrypted flags incomplete', () =>
  assert.equal(parseZip(makeZip(['a'], 0x801)).complete, false));
test('bad central offsets and sizes incomplete', () => {
  for (const at of [12, 16]) {
    const z = Buffer.from(makeZip(['a']));
    z.writeUInt32LE(0xfffffff0, z.length - 22 + at);
    assert.equal(parseZip(z).complete, false);
  }
});
test('unsupported compression incomplete', () => {
  const z = Buffer.from(makeZip(['a']));
  z.writeUInt16LE(99, 8);
  z.writeUInt16LE(99, 31 + 10);
  assert.equal(parseZip(z).complete, false);
});
test('uncompressed bomb size does not inflate or allocate', () => {
  const z = Buffer.from(makeZip(['bomb']));
  const c = 34;
  z.writeUInt16LE(8, 8);
  z.writeUInt16LE(8, c + 10);
  z.writeUInt32LE(0xfffffffe, 22);
  z.writeUInt32LE(0xfffffffe, c + 24);
  const start = performance.now();
  const r = parseZip(z);
  assert.equal(r.entries.length, 1);
  assert.ok(performance.now() - start < 1000);
});
test('parser leaves input bytes unchanged', () => {
  const z = makeZip(['a', 'b']);
  const before = Buffer.from(z);
  parseZip(z);
  assert.deepEqual(z, before);
});
test('NUL path is a finding, not a silently truncated name', () => {
  const r = audit(parseZip(makeZip(['a\0b'])));
  assert.equal(r.entries[0].path.length, 3);
  assert.ok(r.findings.some((f) => f.code === 'nul-byte'));
});
test('payload overlap with central directory is rejected', () => {
  const z = Buffer.from(makeZip(['a']));
  z.writeUInt32LE(10000, 18);
  z.writeUInt32LE(10000, 31 + 20);
  assert.equal(parseZip(z).complete, false);
});
test('invalid ZIP budgets are incomplete', () => {
  assert.equal(parseZip(makeZip(['a']), { maxEntries: NaN }).complete, false);
  assert.equal(parseZip(makeZip(['a']), { maxMetadataBytes: -1 }).complete, false);
});
test('bounded deterministic mutation corpus never throws', () => {
  let seed = 123;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const base = makeZip(['a', 'dir/b']);
  for (let n = 0; n < 500; n++) {
    const data = Buffer.from(base);
    for (let k = 0; k < 3; k++) data[next() % data.length] = next() & 255;
    assert.doesNotThrow(() => parseZip(data));
  }
});
test('unindexed prefix data makes ZIP incomplete', () => {
  const z = Buffer.from(makeZip([]));
  z.writeUInt32LE(4, z.length - 6);
  const prefixed = Buffer.concat([Buffer.alloc(4), z]);
  assert.equal(parseZip(prefixed).complete, false);
});
test('UTF8 filename BOM is preserved as name content', () =>
  assert.equal(parseZip(makeZip(['\ufeffname'])).entries[0].path, '\ufeffname'));
test('unsupported required ZIP version is incomplete', () => {
  const z = Buffer.from(makeZip(['a']));
  z.writeUInt16LE(63, 4);
  z.writeUInt16LE(63, 31 + 6);
  assert.equal(parseZip(z).complete, false);
});
test('real deflated fixture preserves duplicates without payload decoding', async () => {
  const { readFile } = await import('node:fs/promises');
  const bytes = await readFile('examples/demo-archive.zip');
  const r = parseZip(bytes);
  assert.equal(r.complete, true);
  assert.equal(r.entries.length, 12);
  assert.equal(r.entries.filter((e) => e.path === 'duplicate.txt').length, 2);
  assert.ok(audit(r).findings.some((f) => f.code === 'duplicate-entry'));
});
