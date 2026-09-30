import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { audit } from '../src/core.js';
import { parseManifest } from '../src/manifest.js';
import { reportJson } from '../src/report.js';
const app = await build({
  entryPoints: ['web/main.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
});
const script = app.outputFiles[0].text;
const html = (await readFile('web/index.html', 'utf8')).replace(/<script>[\s\S]*?<\/script>/, '');
async function setup() {
  const w = new Window({ url: 'https://example.invalid' });
  w.document.write(html);
  let saved = '';
  w.URL.createObjectURL = (blob: any) => {
    void blob.text().then((text: string) => (saved = text));
    return 'blob:local-test';
  };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {};
  w.eval(script);
  await new Promise((r) => setTimeout(r, 40));
  return { w, getSaved: () => saved };
}
const click = (w: any, id: string) => w.document.getElementById(id).click();
const fill = (w: any, id: string, value: string) => {
  const el = w.document.getElementById(id);
  el.value = value;
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
};
const wait = () => new Promise((r) => setTimeout(r, 40));
test('browser sample uses shared core and exported JSON matches', async () => {
  const { w, getSaved } = await setup();
  assert.ok(w.document.body.textContent?.includes('SYNTHETIC SAMPLE'));
  const paths = JSON.parse((w.document.getElementById('manifest') as any).value);
  const expected = reportJson(audit(parseManifest(JSON.stringify(paths))));
  click(w, 'json-export');
  await wait();
  assert.equal(getSaved(), expected);
  await w.happyDOM.close();
});
test('browser invalid JSON stays incomplete, clean input recovers, reset clears', async () => {
  const { w } = await setup();
  fill(w, 'manifest', 'invalid');
  click(w, 'audit');
  await wait();
  assert.ok(
    w.document.getElementById('result-body')?.textContent?.includes('Inspection is incomplete'),
  );
  fill(w, 'manifest', '["clean.txt"]');
  click(w, 'audit');
  await wait();
  assert.ok(
    w.document.getElementById('result-body')?.textContent?.includes('No modeled name issues'),
  );
  click(w, 'reset');
  assert.ok(w.document.getElementById('live')?.textContent?.includes('Inputs cleared'));
  await w.happyDOM.close();
});
test('stale root prevents exporting even after changing filters', async () => {
  const { w } = await setup();
  fill(w, 'root', 'C:\\new');
  assert.equal((w.document.getElementById('json-export') as any).disabled, true);
  (w.document.querySelector('[data-filter="warning"]') as any).click();
  assert.equal((w.document.getElementById('json-export') as any).disabled, true);
  click(w, 'audit');
  await wait();
  assert.equal((w.document.getElementById('json-export') as any).disabled, false);
  await w.happyDOM.close();
});
test('hostile path HTML is text, not DOM content', async () => {
  const { w } = await setup();
  fill(w, 'manifest', JSON.stringify(['<img src=x onerror=alert(1)>']));
  click(w, 'audit');
  await wait();
  assert.equal(w.document.getElementById('result-body')?.querySelector('img'), null);
  assert.ok(w.document.getElementById('result-body')?.textContent?.includes('<img'));
  await w.happyDOM.close();
});
test('filter switches findable warning cards', async () => {
  const { w } = await setup();
  (w.document.querySelector('[data-filter="warning"]') as any).click();
  assert.equal(w.document.querySelectorAll('.finding.error').length, 0);
  assert.ok(w.document.querySelectorAll('.finding.warning').length > 0);
  await w.happyDOM.close();
});
test('loading ZIP then changing root keeps ZIP input', async () => {
  const { w, getSaved } = await setup();
  const zip = Buffer.alloc(22);
  zip.writeUInt32LE(0x06054b50, 0);
  const f = {
    name: 'empty.zip',
    size: 22,
    arrayBuffer: async () => zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength),
  };
  Object.defineProperty(w.document.getElementById('file'), 'files', {
    value: [f],
    configurable: true,
  });
  w.document.getElementById('file')!.dispatchEvent(new w.Event('change'));
  await wait();
  fill(w, 'root', 'C:\\target');
  click(w, 'audit');
  await wait();
  click(w, 'json-export');
  await wait();
  assert.equal(JSON.parse(getSaved()).source, 'zip');
  assert.equal(JSON.parse(getSaved()).complete, true);
  await w.happyDOM.close();
});
test('late file read cannot overwrite a newer manual input', async () => {
  const { w } = await setup();
  let resolve!: (v: ArrayBuffer) => void;
  const pending = new Promise<ArrayBuffer>((r) => (resolve = r));
  const f = { name: 'old.json', size: 2, arrayBuffer: () => pending };
  Object.defineProperty(w.document.getElementById('file'), 'files', {
    value: [f],
    configurable: true,
  });
  w.document.getElementById('file')!.dispatchEvent(new w.Event('change'));
  fill(w, 'manifest', '["new.txt"]');
  click(w, 'audit');
  await wait();
  resolve(new TextEncoder().encode('["CON"]').buffer);
  await wait();
  assert.equal((w.document.getElementById('manifest') as any).value, '["new.txt"]');
  await w.happyDOM.close();
});
