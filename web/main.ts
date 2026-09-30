import { audit } from '../src/core.js';
import { parseManifest } from '../src/manifest.js';
import { parseZip, MAX_ZIP_BYTES } from '../src/zip.js';
import { escapeHtml, reportHtml, reportJson } from '../src/report.js';
import type { AuditReport, InputResult, Profile } from '../src/types.js';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const manifest = $<HTMLTextAreaElement>('manifest'),
  file = $<HTMLInputElement>('file'),
  profile = $<HTMLSelectElement>('profile'),
  root = $<HTMLInputElement>('root'),
  run = $<HTMLButtonElement>('audit');
const e = escapeHtml;
let current: InputResult | undefined,
  report: AuditReport | undefined,
  filter = 'all',
  sampleMode = false,
  dirty = false,
  busy = false,
  generation = 0;
const sample = [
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
const titles: Record<string, string> = {
  'ascii-case-collision': 'Same path, different case',
  'windows-device': 'Reserved Windows device name',
  'windows-trailing': 'Trailing dot or space',
  'file-directory': 'File or directory? Both.',
  'unicode-normalization': 'Visually similar, Unicode-equivalent',
  'unicode-case': 'Potential Unicode case collision',
  'duplicate-entry': 'Duplicate archive or manifest entry',
  'windows-character': 'Windows-incompatible character',
  'absolute-path': 'Absolute or drive-qualified path',
  'path-traversal': 'Path traversal component',
  'nul-byte': 'Embedded NUL character',
  'backslash-path': 'Ambiguous backslash separator',
  'windows-alias': 'Windows name alias',
  'utf8-component-length': 'UTF-8 component byte budget',
  'utf16-component-length': 'Long UTF-16 component',
  'legacy-path-length': 'Legacy path-length risk',
  symlink: 'Symbolic link needs separate review',
  'empty-path': 'Empty entry name',
  'invalid-unicode': 'Invalid Unicode string',
  'ambiguous-separator': 'Repeated path separator',
};
function live(message: string, state = '') {
  const el = $('live');
  el.textContent = message;
  el.className = 'status-line ' + state;
}
function save(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function render() {
  const r = report;
  if (!r) return;
  const states = {
    issues: [
      '!',
      'Naming issues found',
      'Resolve the errors before using ordinary case-insensitive Windows workflows.',
    ],
    warnings: [
      '?',
      'Potential portability risks',
      'Review these warnings against the actual destination.',
    ],
    incomplete: [
      '…',
      'Inspection is incomplete',
      'Some input could not be inspected. This result cannot be treated as clear.',
    ],
    clear: [
      '✓',
      'No modeled name issues',
      'The inspected names passed the selected checks. This is not a transfer guarantee.',
    ],
  };
  const [icon, title, subtitle] = states[r.status];
  const findings = r.findings.filter((f) => filter === 'all' || f.severity === filter);
  const shown = findings.slice(0, 200);
  $('source-label').textContent = sampleMode ? 'SYNTHETIC SAMPLE' : r.source.toUpperCase();
  $('result-body').innerHTML =
    `<div class="result-wrap"><div class="overview"><div class="result-status"><span class="status-icon ${r.status}" aria-hidden="true">${icon}</span><div><h3>${title}</h3><p class="subtext">${subtitle}</p></div></div><span class="complete-tag">${r.complete ? 'ALL ENTRIES INSPECTED' : 'PARTIAL / UNSUPPORTED'}</span></div><div class="stats"><div class="stat"><strong>${r.entryCount.toLocaleString()}</strong><span>input entries</span></div><div class="stat"><strong>${r.directoryCount.toLocaleString()}</strong><span>directories¹</span></div><div class="stat errors"><strong>${r.errorCount.toLocaleString()}</strong><span>error groups</span></div><div class="stat warnings"><strong>${r.warningCount.toLocaleString()}</strong><span>warning groups</span></div></div>${r.problems.length ? `<div class="problems"><strong>Why the inspection is incomplete</strong><ul>${r.problems.map((p) => '<li>' + e(p) + '</li>').join('')}</ul></div>` : ''}<div class="toolbar"><div class="tabs" aria-label="Filter findings">${[
      ['all', 'All findings'],
      ['error', 'Errors'],
      ['warning', 'Warnings'],
    ]
      .map(
        ([v, l]) =>
          `<button class="filter ${filter === v ? 'active' : ''}" data-filter="${v}" aria-pressed="${filter === v}">${l}</button>`,
      )
      .join(
        '',
      )}</div><div class="exports"><button class="export" id="json-export" ${dirty ? 'disabled' : ''}>JSON report</button><button class="export" id="html-export" ${dirty ? 'disabled' : ''}>HTML report</button></div></div><div id="findings">${
      shown.length
        ? shown
            .map(
              (f, i) =>
                `<details class="finding ${f.severity}" ${i < 3 ? 'open' : ''}><summary>${e(titles[f.code] ?? f.code)}<span class="badge">${f.severity.toUpperCase()}</span></summary><div class="finding-body"><p>${e(f.message)}</p><div class="pathlist">${f.paths
                  .slice(0, 15)
                  .map((p) => '<code>' + e(JSON.stringify(p)) + '</code>')
                  .join(
                    '',
                  )}${f.paths.length > 15 ? '<span class="small">More paths in exported report</span>' : ''}</div><p class="advice">${e(f.recommendation)}</p></div></details>`,
            )
            .join('')
        : `<div class="no-findings"><h3>${r.complete ? 'No ' + (filter === 'all' ? 'modeled issues' : filter + 's') + ' in this view' : 'No findings in inspected entries'}</h3><p>${r.complete ? 'See scope and limitations below.' : 'The input is incomplete; missing findings are not a pass.'}</p></div>`
    }</div>${findings.length > 200 ? '<p class="small">Showing the first 200 groups. The exported report includes all inspected findings.</p>' : ''}<details class="tree"><summary>Original path inventory · ${r.entryCount} entries</summary><div class="tree-body">${r.entries
      .slice(0, 200)
      .map(
        (p) =>
          `<div class="tree-row"><span>${p.kind === 'directory' ? '▸' : p.kind === 'symlink' ? '↗' : '·'}</span><code>${e(JSON.stringify(p.path))}</code></div>`,
      )
      .join(
        '',
      )}${r.entries.length > 200 ? '<p class="small">First 200 entries shown. Export for the complete inventory.</p>' : ''}</div></details><p class="report-note">¹ Includes implied directories. Collision groups may overlap; counts are not counts of distinct affected files. Reports contain filenames. Nothing has been changed.</p></div>`;
  document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      filter = b.dataset.filter!;
      render();
    }),
  );
  $('json-export').addEventListener('click', () => {
    if (report && !dirty) save(reportJson(report), 'pathpassport-report.json', 'application/json');
  });
  $('html-export').addEventListener('click', () => {
    if (report && !dirty) save(reportHtml(report), 'pathpassport-report.html', 'text/html');
  });
}
async function inspect(input?: InputResult) {
  if (busy) return;
  ++generation;
  busy = true;
  run.disabled = true;
  live('Inspecting names locally…', 'busy');
  await new Promise((resolve) => setTimeout(resolve, 15));
  try {
    if (input) current = input;
    else if (!current || current.source === 'manifest') current = parseManifest(manifest.value);
    report = audit(current!, { profile: profile.value as Profile, root: root.value || undefined });
    dirty = false;
    render();
    live(
      sampleMode
        ? 'Synthetic sample · Try your own file or edit the JSON list.'
        : `${report.entryCount.toLocaleString()} entries loaded · ${report.profile} profile · ${report.complete ? 'name inspection complete' : 'incomplete'}`,
    );
  } catch (err) {
    current = {
      source: 'manifest',
      entries: [],
      complete: false,
      problems: [err instanceof Error ? err.message : 'Unexpected input error.'],
    };
    report = audit(current);
    dirty = false;
    render();
    live('Could not complete this inspection.', 'stale');
  } finally {
    busy = false;
    run.disabled = false;
  }
}
function markDirty() {
  dirty = true;
  sampleMode = false;
  live('Input changed. Run the audit again before exporting.', 'stale');
  if (report) render();
}
async function openFile(f: File) {
  if (busy) return;
  const token = ++generation;
  sampleMode = false;
  const zip = f.name.toLowerCase().endsWith('.zip'),
    limit = zip ? MAX_ZIP_BYTES : 8 * 1024 * 1024;
  if (f.size > limit) {
    await inspect({
      source: zip ? 'zip' : 'manifest',
      complete: false,
      entries: [],
      problems: [`File exceeds the ${zip ? '128' : '8'} MiB input limit.`],
    });
    return;
  }
  live('Reading file locally…', 'busy');
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (token !== generation) return;
    if (zip) {
      manifest.value = '';
      manifest.placeholder =
        'ZIP names are read from the archive metadata. Paste JSON here to switch input.';
      await inspect(parseZip(bytes));
    } else {
      manifest.value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      await inspect(parseManifest(manifest.value));
    }
  } catch (err) {
    if (token !== generation) return;
    await inspect({
      source: zip ? 'zip' : 'manifest',
      complete: false,
      entries: [],
      problems: [err instanceof Error ? err.message : 'Could not read this file.'],
    });
  }
}
run.addEventListener('click', () => inspect());
manifest.addEventListener('input', () => {
  ++generation;
  current = undefined;
  markDirty();
});
root.addEventListener('input', () => {
  dirty = true;
  live('Destination root changed. Run the audit to update the report.', 'stale');
  if (report) render();
});
profile.addEventListener('change', () => inspect());
file.addEventListener('change', () => {
  if (file.files?.[0]) void openFile(file.files[0]);
});
$('sample').addEventListener('click', loadSample);
function loadSample() {
  sampleMode = true;
  manifest.value = JSON.stringify(sample, null, 2);
  file.value = '';
  void inspect(parseManifest(manifest.value));
}
$('reset').addEventListener('click', () => {
  if (busy) return;
  ++generation;
  current = undefined;
  report = undefined;
  dirty = false;
  sampleMode = false;
  manifest.value = '';
  file.value = '';
  root.value = '';
  $('source-label').textContent = 'NO INPUT';
  $('result-body').innerHTML =
    '<div class="empty-state"><span aria-hidden="true">⌕</span><h3>Ready for a fresh inspection</h3><p>Open a file, paste a JSON path list, or load the sample.</p></div>';
  live('Inputs cleared. This app keeps no saved history.');
  manifest.focus();
});
const drop = $('dropzone');
drop.addEventListener('dragover', (event) => {
  event.preventDefault();
  drop.classList.add('drag');
});
drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
drop.addEventListener('drop', (event) => {
  event.preventDefault();
  drop.classList.remove('drag');
  if (event.dataTransfer?.files[0]) void openFile(event.dataTransfer.files[0]);
});
loadSample();
