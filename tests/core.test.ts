import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../src/core.js';
import { parseManifest } from '../src/manifest.js';
const run = (paths: unknown[], options = {}) =>
  audit(parseManifest(JSON.stringify(paths)), options);
const has = (paths: unknown[], code: string) => run(paths).findings.some((f) => f.code === code);
test('clean relative paths are clear', () =>
  assert.equal(run(['src/main.ts', 'README.md']).status, 'clear'));
test('reserved devices and superscript digits before extension', () => {
  for (const p of ['CON', 'nul.tar.gz', 'COM¹.log', 'Lpt²', 'AUX.', 'PRN '])
    assert.ok(has([p], 'windows-device'), p);
  assert.equal(has(['COM0', 'COM10', 'CONSOLE'], 'windows-device'), false);
});
test('forbidden control punctuation and trailing characters', () => {
  for (const p of ['a?.txt', 'a:b', 'a\n.txt', 'a<', 'x|y'])
    assert.ok(has([p], 'windows-character'));
  for (const p of ['foo.', 'a ']) assert.ok(has([p], 'windows-trailing'));
});
test('implied directory ASCII case collisions', () =>
  assert.ok(has(['Foo/a.txt', 'foo/b.txt'], 'ascii-case-collision')));
test('files conflict with implied directories, including case fold', () => {
  assert.ok(has(['docs', 'docs/a'], 'file-directory'));
  assert.ok(has(['Docs', 'docs/a'], 'file-directory'));
});
test('exact duplicate manifest paths preserved', () => {
  const r = run(['a', 'a']);
  assert.equal(r.entryCount, 2);
  assert.ok(r.findings.some((f) => f.code === 'duplicate-entry'));
});
test('NFC equivalence is potential only', () => {
  const f = run(['café', 'cafe\u0301']).findings.find((x) => x.code === 'unicode-normalization');
  assert.equal(f?.severity, 'warning');
});
test('Unicode case warnings never treated as exact filesystem equality', () => {
  for (const pair of [
    ['straße', 'STRASSE'],
    ['ı', 'I'],
    ['İ', 'i\u0307'],
    ['ß', 'ẞ'],
  ]) {
    const r = run(pair);
    assert.ok(
      r.findings.some((f) => f.code === 'unicode-case'),
      pair.join(','),
    );
    assert.ok(!r.findings.some((f) => f.code === 'ascii-case-collision'));
  }
});
test('emoji length distinguishes UTF8 bytes and UTF16 units', () => {
  const p = '😀'.repeat(70);
  assert.ok(
    run([p], { profile: 'portable' as const }).findings.some(
      (f) => f.code === 'utf8-component-length',
    ),
  );
  assert.ok(!run([p]).findings.some((f) => f.code === 'utf16-component-length'));
});
test('legacy root warning only when root supplied', () => {
  const p = 'a/'.repeat(100) + 'x';
  assert.ok(!run([p]).findings.some((f) => f.code === 'legacy-path-length'));
  assert.ok(
    run([p], { root: 'C:\\' + 'r'.repeat(70) }).findings.some(
      (f) => f.code === 'legacy-path-length',
    ),
  );
});
test('NUL traversal absolute and backslash flagged', () => {
  for (const p of ['../a', 'a/../b']) assert.ok(has([p], 'path-traversal'));
  for (const p of ['/etc/passwd', 'C:/foo', '\\\\srv\\x']) assert.ok(has([p], 'absolute-path'));
  assert.ok(has(['a\0b'], 'nul-byte'));
  assert.ok(has(['a\\b'], 'backslash-path'));
});
test('invalid manifest cannot be green', () => {
  for (const s of [
    'nonsense',
    '{}',
    '[1]',
    '[null]',
    '[{"path":4}]',
    '[{"path":"a","kind":"whatever"}]',
  ])
    assert.equal(audit(parseManifest(s)).status, 'incomplete');
});
test('manifest newline is not split, directory and symlink retained', () => {
  const r = run([
    'one\ntwo',
    { path: 'folder', kind: 'directory' },
    { path: 'link', kind: 'symlink' },
  ]);
  assert.equal(r.entryCount, 3);
  assert.ok(r.findings.some((f) => f.code === 'symlink'));
});
test('deterministic order and no timestamp', () => {
  assert.equal(JSON.stringify(run(['b', 'A', 'a'])), JSON.stringify(run(['b', 'A', 'a'])));
});
test('entry cap cannot be clear', () =>
  assert.equal(run(['a', 'b'], { maxEntries: 1 }).status, 'incomplete'));
test('empty paths and malformed separators are findings', () => {
  assert.ok(has([''], 'empty-path'));
  assert.ok(has(['a//b'], 'ambiguous-separator'));
  assert.ok(has(['a/./b'], 'path-traversal'));
});
test('invalid analysis budgets cannot silently pass', () => {
  for (const maxEntries of [NaN, Infinity, -1, 1.5])
    assert.equal(run(['a'], { maxEntries }).status, 'incomplete');
});
test('implied directory expansion is bounded and incomplete', () => {
  const paths = Array.from({ length: 2000 }, (_, i) => `${i}/` + 'x/'.repeat(250) + 'f');
  const r = run(paths);
  assert.equal(r.complete, false);
  assert.ok(r.problems.some((x) => x.includes('node')));
});
