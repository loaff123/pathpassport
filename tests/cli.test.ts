import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { audit } from '../src/core.js';
import { parseManifest } from '../src/manifest.js';
import { scanGit } from '../src/node-inputs.js';
const cli = (args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
    encoding: 'utf8',
    timeout: 15000,
  });
test('CLI help and version are usable', () => {
  const help = cli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Exit codes/);
  assert.equal(cli(['--version']).stdout, '0.1.0\n');
});
test('CLI JSON agrees with shared core and exits for findings', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pp-cli-'));
  const path = join(dir, 'names.json'),
    text = '["A/x","a/y"]';
  await writeFile(path, text);
  const result = cli(['manifest', path, '--format', 'json']);
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), audit(parseManifest(text)));
});
test('CLI clear, invalid input and unknown option exit codes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pp-status-')),
    p = join(dir, 'paths.json');
  await writeFile(p, '["clean"]');
  assert.equal(cli(['manifest', p]).status, 0);
  await writeFile(p, 'broken');
  assert.equal(cli(['manifest', p]).status, 2);
  assert.equal(cli(['demo', '--nonsense', 'x']).status, 2);
});
test('Git index scan preserves actual unusual names without shell interpretation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pp-git-'));
  assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0);
  const names =
    process.platform === 'win32' ? ['ordinary.txt'] : ['line\nname', 'semi;echo-danger'];
  for (const name of names) await writeFile(join(dir, name), 'unchanged');
  assert.equal(spawnSync('git', ['-C', dir, 'add', '--', ...names]).status, 0);
  const r = await scanGit(dir);
  assert.equal(r.complete, true);
  assert.deepEqual(r.entries.map((e) => e.path).sort(), names.sort());
});
