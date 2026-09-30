#!/usr/bin/env node
import { audit } from './core.js';
import { parseManifest } from './manifest.js';
import { parseZip, MAX_ZIP_BYTES } from './zip.js';
import { scanDirectory, scanGit, readBounded } from './node-inputs.js';
import { reportHtml, reportJson } from './report.js';
import type { InputResult, Profile } from './types.js';
const help = `PathPassport 0.1.0 — read-only filename compatibility audit

Usage: pathpassport <manifest|zip|directory|git> <path> [options]
       pathpassport demo [options]

Options:
  --profile windows|portable   Windows rules; portable also checks UTF-8 bytes
  --root PATH                  Optional destination root for legacy length warning
  --format text|json|html       Report on stdout (default text)
  --help                       Show help
  --version                    Show version

Exit codes: 0 no modeled issues, 1 findings (warnings included), 2 incomplete/input error.
No extraction or renaming. Reports include names. JSON manifests preserve newline names.
Git reads the index via fixed arguments and NUL separators; no shell is used.
`;
export const demoPaths = [
  'README.md',
  'src/index.ts',
  'Assets/logo.svg',
  'assets/icon.svg',
  'docs/CON.txt',
  'notes/final.',
  'data',
  'data/2026.csv',
  'café.md',
  'cafe\u0301.md',
];
async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help')) {
    process.stdout.write(help);
    return;
  }
  if (args[0] === '--version') {
    process.stdout.write('0.1.0\n');
    return;
  }
  const command = args.shift();
  let path = '';
  if (command !== 'demo') path = args.shift() ?? '';
  let profile: Profile = 'windows',
    root: string | undefined,
    format = 'text';
  while (args.length) {
    const flag = args.shift(),
      value = args.shift();
    if (!value) throw new Error(`Missing value for ${flag}.`);
    if (flag === '--profile' && ['windows', 'portable'].includes(value)) profile = value as Profile;
    else if (flag === '--root') root = value;
    else if (flag === '--format' && ['text', 'json', 'html'].includes(value)) format = value;
    else throw new Error(`Invalid option ${flag}. See --help.`);
  }
  let input: InputResult;
  if (command === 'demo') input = parseManifest(JSON.stringify(demoPaths));
  else if (!path) throw new Error('An input path is required.');
  else if (command === 'manifest')
    input = parseManifest(
      new TextDecoder('utf-8', { fatal: true }).decode(await readBounded(path, 8 * 1024 * 1024)),
    );
  else if (command === 'zip') input = parseZip(await readBounded(path, MAX_ZIP_BYTES));
  else if (command === 'directory') input = await scanDirectory(path);
  else if (command === 'git') input = await scanGit(path);
  else throw new Error('Unknown input mode. See --help.');
  const r = audit(input, { profile, root });
  if (format === 'json') process.stdout.write(reportJson(r));
  else if (format === 'html') process.stdout.write(reportHtml(r) + '\n');
  else {
    process.stdout.write(
      `PathPassport: ${r.status.toUpperCase()} | ${r.entryCount} entries | ${r.errorCount} error groups | ${r.warningCount} warning groups\n`,
    );
    for (const p of r.problems) process.stdout.write(`INCOMPLETE: ${p}\n`);
    for (const f of r.findings)
      process.stdout.write(
        `${f.severity.toUpperCase()} ${f.code}\n  ${f.paths.map((p) => JSON.stringify(p)).join('\n  ')}\n  ${f.message}\n  ${f.recommendation}\n`,
      );
    process.stdout.write(
      'Name inspection only; no payload or malware scan. Reports contain filenames.\n',
    );
  }
  process.exitCode = !r.complete ? 2 : r.findings.length ? 1 : 0;
}
main().catch((error) => {
  process.stderr.write(
    `PathPassport: INCOMPLETE — ${error instanceof Error ? error.message : 'Input error'}\n`,
  );
  process.exitCode = 2;
});
