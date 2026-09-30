import type { Entry, InputResult } from './types.js';
export const MAX_ENTRIES = 20_000;
export const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;
export function parseManifest(text: string): InputResult {
  const result: InputResult = { source: 'manifest', entries: [], complete: true, problems: [] };
  const fail = (message: string) => {
    result.complete = false;
    result.problems.push(message);
    return result;
  };
  if (new TextEncoder().encode(text).length > MAX_MANIFEST_BYTES)
    return fail('Manifest exceeds the 8 MiB input limit.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail(
      'Invalid JSON. Use an array of path strings or {"paths": [...]}; escape newlines as \\n.',
    );
  }
  if (data && typeof data === 'object' && !Array.isArray(data))
    data = (data as { paths?: unknown }).paths;
  if (!Array.isArray(data)) return fail('Expected an array or an object with a paths array.');
  if (data.length > MAX_ENTRIES)
    fail(
      `Manifest has more than ${MAX_ENTRIES} entries; only the first ${MAX_ENTRIES} are inspected.`,
    );
  for (let i = 0; i < Math.min(data.length, MAX_ENTRIES); i++) {
    const item = data[i];
    if (typeof item === 'string')
      result.entries.push({ path: item, kind: item.endsWith('/') ? 'directory' : 'file' });
    else if (
      item &&
      typeof item === 'object' &&
      typeof item.path === 'string' &&
      (item.kind === undefined || ['file', 'directory', 'symlink'].includes(item.kind))
    ) {
      result.entries.push({
        path: item.path,
        kind: item.kind ?? (item.path.endsWith('/') ? 'directory' : 'file'),
      });
    } else
      fail(
        `Entry ${i + 1} must be a string or {path: string, kind?: "file" | "directory" | "symlink"}.`,
      );
  }
  return result;
}
