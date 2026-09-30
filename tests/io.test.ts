import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { reportHtml, reportJson } from '../src/report.js';
import { parseGitNames, scanDirectory } from '../src/node-inputs.js';
import { audit } from '../src/core.js';
import { parseManifest } from '../src/manifest.js';
test('HTML export escapes names, root and descriptions', () => {
  const r = audit(parseManifest('["<script>alert(1)</script>"]'), {
    root: '<img src=x onerror=alert(1)>',
  });
  const h = reportHtml(r);
  assert.ok(!h.includes('<script>'));
  assert.ok(!h.includes('<img'));
  assert.ok(h.includes('&lt;'));
  assert.ok(h.includes('Content-Security-Policy'));
});
test('report export deterministic JSON preserving names', () => {
  const r = audit(parseManifest('["a\\nb"]'));
  assert.equal(reportJson(r), reportJson(r));
  assert.equal(JSON.parse(reportJson(r)).entries[0].path, 'a\nb');
});
test('Git NUL names preserve newlines and reject unterminated list', () => {
  const r = parseGitNames(Buffer.from('first\nname\0second\0'));
  assert.equal(r.entries[0].path, 'first\nname');
  assert.equal(r.entries.length, 2);
  assert.equal(parseGitNames(Buffer.from('partial')).complete, false);
  assert.equal(parseGitNames(Buffer.from([0xff, 0])).complete, false);
});
test('directory scan does not follow symlinks or change files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pathpassport-'));
  await mkdir(join(dir, 'sub'));
  await writeFile(join(dir, 'sub', 'file'), 'payload');
  const before = createHash('sha256')
    .update(await readFile(join(dir, 'sub', 'file')))
    .digest('hex');
  if (process.platform !== 'win32') await symlink('sub', join(dir, 'link'));
  const r = await scanDirectory(dir);
  assert.equal(r.complete, true);
  assert.ok(r.entries.some((e) => e.path === 'sub/file'));
  assert.ok(!r.entries.some((e) => e.path === 'link/file'));
  assert.equal(
    createHash('sha256')
      .update(await readFile(join(dir, 'sub', 'file')))
      .digest('hex'),
    before,
  );
});
test('directory cap makes report incomplete', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pathpassport-limit-'));
  await writeFile(join(dir, 'one'), '1');
  await writeFile(join(dir, 'two'), '2');
  assert.equal((await scanDirectory(dir, 1)).complete, false);
});
test('Git filename BOM is preserved as name content', () =>
  assert.equal(parseGitNames(Buffer.from('\ufeffname\0')).entries[0].path, '\ufeffname'));
