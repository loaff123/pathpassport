import type { AuditReport, AuditOptions, InputResult, Finding, Entry } from './types.js';
export type { AuditReport, AuditOptions, InputResult, Finding, Entry, Profile } from './types.js';
export { parseManifest } from './manifest.js';
const ascii = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const uniq = (values: string[]) => [...new Set(values)].sort(order);
const encoder = new TextEncoder();
type NodeInfo = { path: string; file: boolean; directory: boolean };
export function audit(input: InputResult, options: AuditOptions = {}): AuditReport {
  const profile = options.profile ?? 'windows';
  const validLimit =
    options.maxEntries === undefined ||
    (Number.isInteger(options.maxEntries) && options.maxEntries >= 0);
  const limit = validLimit ? Math.min(20_000, options.maxEntries ?? 20_000) : 20_000;
  const problems = [...input.problems];
  let complete = input.complete;
  const entries: Entry[] = input.entries
    .slice(0, limit)
    .map((e) => ({ ...e, kind: e.kind ?? (e.path.endsWith('/') ? 'directory' : 'file') }));
  const findings: Finding[] = [];
  const dedup = new Set<string>();
  const incomplete = (s: string) => {
    complete = false;
    if (!problems.includes(s)) problems.push(s);
  };
  const add = (
    code: string,
    severity: Finding['severity'],
    message: string,
    paths: string[],
    recommendation: string,
  ) => {
    const sorted = uniq(paths),
      key = code + '\0' + JSON.stringify(sorted);
    if (dedup.has(key)) return;
    if (findings.length >= 50_000) {
      incomplete('Finding limit reached; results are partial.');
      return;
    }
    dedup.add(key);
    findings.push({ code, severity, message, paths: sorted, recommendation });
  };
  if (!validLimit) incomplete('Invalid entry budget; use a non-negative integer.');
  if (input.entries.length > limit)
    incomplete(`Entry limit (${limit}) reached; results are partial.`);
  if (profile !== 'windows' && profile !== 'portable') incomplete('Unsupported target profile.');
  const explicit = new Map<string, number>();
  const nodes = new Map<string, NodeInfo>();
  let totalUnits = 0,
    nodeUnits = 0;
  entriesLoop: for (const e of entries) {
    const path = e.path;
    totalUnits += path.length;
    if (totalUnits > 8 * 1024 * 1024) {
      incomplete('Total path text exceeds the 8 MiB analysis budget.');
      break;
    }
    if (path.length > 4096) {
      incomplete('A path exceeds the 4,096 UTF-16 unit analysis limit.');
      continue;
    }
    explicit.set(path, (explicit.get(path) ?? 0) + 1);
    if (!path)
      add(
        'empty-path',
        'error',
        'An entry has no name.',
        [''],
        'Supply a non-empty relative name.',
      );
    if (path.includes('\0'))
      add(
        'nul-byte',
        'error',
        'NUL is not a valid filename character.',
        [path],
        'Inspect the producer. Do not extract this entry.',
      );
    if (/^(?:[/\\]|[a-zA-Z]:)/.test(path))
      add(
        'absolute-path',
        'error',
        'Absolute or drive-qualified paths can escape a chosen destination.',
        [path],
        'Use relative paths and review the archive producer.',
      );
    if (path.includes('\\'))
      add(
        'backslash-path',
        'error',
        'Backslashes can be interpreted as separators on Windows.',
        [path],
        'Use forward slashes as manifest/ZIP separators; review ambiguous names manually.',
      );
    const unified = path.replace(/\\/g, '/');
    const clean = unified.endsWith('/') ? unified.slice(0, -1) : unified;
    const parts = clean.split('/');
    if (parts.length > 256) {
      incomplete('A path exceeds the 256-component analysis limit.');
      continue;
    }
    if (parts.some((p) => p === '.' || p === '..'))
      add(
        'path-traversal',
        'error',
        'Dot components can change the extraction destination.',
        [path],
        'Remove traversal at the source; this tool does not extract or repair paths.',
      );
    if (clean.includes('//'))
      add(
        'ambiguous-separator',
        'error',
        'Repeated separators have ambiguous path semantics.',
        [path],
        'Review the original name and choose an unambiguous relative path.',
      );
    if (/[\uD800-\uDFFF]/u.test(path))
      add(
        'invalid-unicode',
        'error',
        'Unpaired UTF-16 surrogate is not a valid Unicode scalar.',
        [path],
        'Correct the source encoding before transferring.',
      );
    for (const part of parts) {
      if (/[<>:"|?*\x00-\x1F]/.test(part))
        add(
          'windows-character',
          'error',
          'Name contains a character forbidden by ordinary Windows filename conventions.',
          [path],
          'Choose a name without control characters or < > : " | ? *.',
        );
      if (/[. ]$/.test(part))
        add(
          'windows-trailing',
          'error',
          'A component ends in a dot or space, which Windows shell workflows do not support reliably.',
          [path],
          'Remove trailing dots/spaces at the source after reviewing all collisions.',
        );
      if (/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(part.replace(/[. ]+$/, '')))
        add(
          'windows-device',
          'error',
          'A component uses a reserved Windows device name, including when followed by an extension.',
          [path],
          'Choose a different base name. Reserved names apply in every directory.',
        );
      if (part.length > 255)
        add(
          'utf16-component-length',
          'warning',
          `A component is ${part.length} UTF-16 units; many Windows volumes allow 255 per component.`,
          [path],
          'Check the target volume and application. Shorten the component if needed.',
        );
      const bytes = encoder.encode(part).length;
      if (profile === 'portable' && bytes > 255)
        add(
          'utf8-component-length',
          'warning',
          `A component is ${bytes} UTF-8 bytes; this exceeds a common 255-byte component budget.`,
          [path],
          'Check the actual filesystem. UTF-8 bytes are different from characters and UTF-16 units.',
        );
    }
    if (options.root) {
      const combined = options.root.replace(/[/\\]+$/, '') + '\\' + clean.replace(/\//g, '\\');
      if (combined.length >= 260)
        add(
          'legacy-path-length',
          'warning',
          `Root plus relative path is ${combined.length} UTF-16 units before the terminator. Legacy MAX_PATH workflows may fail.`,
          [path],
          'Check the exact Windows app and long-path configuration; 260 is not a universal Windows limit.',
        );
    }
    if (e.kind === 'symlink')
      add(
        'symlink',
        'warning',
        'Symbolic link entry is listed but its target is not inspected or followed.',
        [path],
        'Review link targets with a trusted platform-specific tool.',
      );
    let prefix = '';
    for (let i = 0; i < parts.length; i++) {
      prefix += (i ? '/' : '') + parts[i];
      const existing = nodes.get(prefix);
      if (!existing) {
        nodeUnits += prefix.length;
        if (nodes.size >= 50_000 || nodeUnits > 4 * 1024 * 1024) {
          incomplete('Implied node expansion budget reached (50,000 nodes / 4 Mi UTF-16 units).');
          break entriesLoop;
        }
      }
      const n = existing ?? { path: prefix, file: false, directory: false };
      const isDir = i < parts.length - 1 || e.kind === 'directory';
      n.directory ||= isDir;
      n.file ||= !isDir;
      nodes.set(prefix, n);
    }
  }
  for (const [path, count] of explicit)
    if (count > 1)
      add(
        'duplicate-entry',
        'error',
        `${count} explicit entries have exactly the same path. Some tools silently overwrite earlier entries.`,
        [path],
        'Resolve the duplicates in the producer; names and ordering are preserved in this report.',
      );
  const groups = (key: (s: string) => string) => {
    const map = new Map<string, NodeInfo[]>();
    for (const n of nodes.values()) {
      const k = key(n.path),
        v = map.get(k);
      if (v) v.push(n);
      else map.set(k, [n]);
    }
    return map;
  };
  for (const group of groups(ascii).values()) {
    const names = uniq(group.map((n) => n.path));
    if (names.length > 1)
      add(
        'ascii-case-collision',
        'error',
        'Different spellings collide under ASCII case-insensitive comparison, including implied directories.',
        names,
        'Choose distinct names for case-insensitive destinations. Case-sensitive configurations can behave differently.',
      );
    if (group.some((n) => n.file) && group.some((n) => n.directory))
      add(
        'file-directory',
        'error',
        'A path is both a file and a directory, directly or through a child path.',
        names,
        'Resolve the conflicting structure at the source before transferring.',
      );
  }
  for (const group of groups((s) =>
    ascii(
      s
        .split('/')
        .map((p) => p.replace(/[. ]+$/, ''))
        .join('/'),
    ),
  ).values())
    if (uniq(group.map((n) => ascii(n.path))).length > 1)
      add(
        'windows-alias',
        'error',
        'Names may alias after Windows-style trailing dot/space trimming.',
        group.map((n) => n.path),
        'Review every member before renaming anything.',
      );
  for (const group of groups((s) => s.normalize('NFC')).values())
    if (group.length > 1)
      add(
        'unicode-normalization',
        'warning',
        'Names are Unicode NFC-equivalent. Some tools or filesystems may merge them; Windows does not automatically normalize names.',
        group.map((n) => n.path),
        'Check normalization behavior of the actual destination and tools.',
      );
  for (const transform of [(s: string) => s.toUpperCase(), (s: string) => s.toLowerCase()]) {
    for (const group of groups(transform).values())
      if (group.length > 1 && uniq(group.map((n) => ascii(n.path))).length > 1)
        add(
          'unicode-case',
          'warning',
          'Potential non-ASCII case equivalence under JavaScript Unicode casing. This is not an NTFS/APFS comparison emulator.',
          group.map((n) => n.path),
          'Test the exact target filesystem, locale and application.',
        );
  }
  findings.sort(
    (a, b) =>
      order(a.severity, b.severity) ||
      order(a.code, b.code) ||
      order(JSON.stringify(a.paths), JSON.stringify(b.paths)),
  );
  const errorCount = findings.filter((f) => f.severity === 'error').length,
    warningCount = findings.length - errorCount;
  return {
    schemaVersion: 1,
    toolVersion: '0.1.0',
    profile,
    ...(options.root ? { root: options.root } : {}),
    complete,
    status: !complete ? 'incomplete' : errorCount ? 'issues' : warningCount ? 'warnings' : 'clear',
    source: input.source,
    entryCount: entries.length,
    directoryCount: [...nodes.values()].filter((n) => n.directory).length,
    errorCount,
    warningCount,
    findings,
    problems: uniq(problems),
    entries,
    limitations: [
      'A clear result means no modeled name issues were found, not a portability or security guarantee.',
      'Unicode case and normalization checks are conservative warnings, not filesystem emulation.',
      'ZIP payloads, checksums, malware and symlink targets are not inspected.',
      'Reports contain filenames and optional destination root; review before sharing.',
    ],
  };
}
