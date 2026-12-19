import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Window } from 'happy-dom';
execFileSync(process.execPath, ['scripts/build.mjs']);
const html = await readFile('site-dist/index.html', 'utf8');
test('production inline script matches CSP hash and denies network connections', () => {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1].replace(/\r\n?/g, '\n');
  const hash = html.match(/script-src 'sha256-([^']+)'/);
  assert.ok(hash, 'CSP must be present');
  assert.equal(hash[1], createHash('sha256').update(script).digest('base64'));
  assert.ok(html.includes("connect-src 'none'"));
});
test('built production bundle starts the synthetic sample', async () => {
  const w = new Window({ url: 'https://example.invalid' });
  w.document.write(html.replace(/<script>[\s\S]*?<\/script>/, ''));
  w.eval(html.match(/<script>([\s\S]*?)<\/script>/)![1]);
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(w.document.getElementById('result-body')!.textContent.includes('Naming issues found'));
  await w.happyDOM.close();
});
test('offline edition contains no broken relative download links', async () => {
  const offline = await readFile('site-dist/PathPassport-Offline.html', 'utf8');
  assert.ok(!offline.includes('href="./PathPassport-'));
});
