import { audit } from '../src/core.js';
import { parseManifest } from '../src/manifest.js';
import { cpus, platform, arch } from 'node:os';
const results = [];
for (const count of [1000, 10000, 20000]) {
  const text = JSON.stringify(
    Array.from({ length: count }, (_, i) => `src/group-${Math.floor(i / 100)}/file-${i}.ts`),
  );
  audit(parseManifest(text));
  const times = [];
  let r;
  for (let n = 0; n < 5; n++) {
    const start = performance.now();
    r = audit(parseManifest(text), { profile: 'portable' });
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  results.push({
    entries: count,
    utf8Bytes: Buffer.byteLength(text),
    medianMs: Number(times[2].toFixed(2)),
    minMs: Number(times[0].toFixed(2)),
    maxMs: Number(times[4].toFixed(2)),
    complete: r!.complete,
    findings: r!.findings.length,
  });
}
console.log(
  JSON.stringify(
    {
      date: '2026-09-30',
      node: process.version,
      os: platform(),
      arch: arch(),
      cpu: cpus()[0].model,
      method:
        '1 warmup; 5 measured parseManifest+audit runs, portable profile, performance.now; synthetic clean shallow names, no I/O or rendering',
      results,
    },
    null,
    2,
  ),
);
