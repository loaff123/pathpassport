import type { InputResult } from './types.js';
import { readdir, lstat, open } from 'node:fs/promises';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export function parseGitNames(bytes: Uint8Array): InputResult {
  const out: InputResult = { source: 'git', complete: true, entries: [], problems: [] };
  if (bytes.length > 8 * 1024 * 1024)
    return { ...out, complete: false, problems: ['Git path list exceeds 8 MiB.'] };
  if (bytes.length && bytes[bytes.length - 1] !== 0)
    return { ...out, complete: false, problems: ['Git output is not NUL-terminated.'] };
  let start = 0;
  for (let i = 0; i < bytes.length; i++)
    if (bytes[i] === 0) {
      try {
        out.entries.push({ path: utf8.decode(bytes.subarray(start, i)), kind: 'file' });
      } catch {
        out.complete = false;
        out.problems.push('Git contains filename bytes that are not valid UTF-8.');
      }
      start = i + 1;
      if (out.entries.length > 20_000) {
        out.entries.length = 20_000;
        out.complete = false;
        out.problems.push('Git entry limit exceeded.');
        break;
      }
    }
  return out;
}
export async function scanGit(root: string): Promise<InputResult> {
  const exec = promisify(execFile);
  const { stdout } = await exec('git', ['-C', root, 'ls-files', '--cached', '--stage', '-z'], {
    encoding: 'buffer',
    maxBuffer: 8 * 1024 * 1024,
    timeout: 30_000,
    shell: false,
  });
  const out = parseGitNames(stdout);
  for (const entry of out.entries) {
    const tab = entry.path.indexOf('\t'),
      header = entry.path.slice(0, tab);
    if (tab < 0 || !/^\d{6} [a-f0-9]+ [0-3]$/.test(header)) {
      out.complete = false;
      out.problems.push('Unexpected Git index record.');
      continue;
    }
    const mode = header.slice(0, 6);
    if (!header.endsWith(' 0')) {
      out.complete = false;
      out.problems.push('Git index has unmerged stages.');
    }
    entry.path = entry.path.slice(tab + 1);
    entry.kind = mode === '120000' ? 'symlink' : mode === '160000' ? 'directory' : 'file';
    if (mode === '160000') {
      out.complete = false;
      out.problems.push('Submodule contents are not included; scan them separately.');
    }
  }
  return out;
}
export async function scanDirectory(root: string, maxEntries = 20_000): Promise<InputResult> {
  const out: InputResult = { source: 'directory', complete: true, entries: [], problems: [] };
  const limit = Math.min(20_000, maxEntries);
  let budget = 0;
  const fail = (s: string) => {
    out.complete = false;
    if (!out.problems.includes(s)) out.problems.push(s);
  };
  const rootStat = await lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
    return {
      ...out,
      complete: false,
      problems: ['Directory input must be a real directory, not a symbolic link.'],
    };
  const visit = async (absolute: string, relative: string, depth: number): Promise<void> => {
    if (depth > 256) {
      fail('Directory depth exceeds 256.');
      return;
    }
    let items;
    try {
      items = await readdir(absolute, { withFileTypes: true, encoding: 'buffer' });
    } catch {
      fail('A directory could not be read.');
      return;
    }
    items.sort((a, b) => Buffer.compare(a.name, b.name));
    for (const item of items) {
      if (out.entries.length >= limit) {
        fail(`Directory entry limit (${limit}) reached.`);
        return;
      }
      let name;
      try {
        name = utf8.decode(item.name);
      } catch {
        fail('Directory has filename bytes that are not valid UTF-8.');
        continue;
      }
      const path = relative ? relative + '/' + name : name;
      budget += Buffer.byteLength(path);
      if (budget > 8 * 1024 * 1024) {
        fail('Directory name budget exceeds 8 MiB.');
        return;
      }
      let stat;
      try {
        stat = await lstat(join(absolute, name));
      } catch {
        fail('An entry changed or could not be inspected.');
        continue;
      }
      const kind = stat.isSymbolicLink() ? 'symlink' : stat.isDirectory() ? 'directory' : 'file';
      out.entries.push({ path, kind });
      if (kind === 'directory') await visit(join(absolute, name), path, depth + 1);
    }
  };
  await visit(root, '', 0);
  return out;
}
export async function readBounded(path: string, maxBytes: number): Promise<Uint8Array> {
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Input must be a regular file.');
    if (stat.size > maxBytes) throw new Error(`Input exceeds ${maxBytes} bytes.`);
    const buffer = Buffer.alloc(Math.min(stat.size + 1, maxBytes + 1));
    let n = 0;
    while (n < buffer.length) {
      const { bytesRead } = await file.read(buffer, n, buffer.length - n, null);
      if (!bytesRead) break;
      n += bytesRead;
    }
    if (n > stat.size) throw new Error('Input changed while reading.');
    return buffer.subarray(0, n);
  } finally {
    await file.close();
  }
}
