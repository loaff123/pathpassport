# Measured benchmarks

Recorded 2026-09-30 in the build container: Node v24.19.0, Linux x64, Intel Xeon Platinum 8573C. Reproduce with `npm run bench`. Full numbers are in benchmark-results.json.

Method: one warmup followed by five measured `parseManifest` + `audit` calls per input size, portable profile, `performance.now()`. Synthetic clean paths are `src/group-N/file-I.ts`. No I/O, ZIP parsing, export rendering, browser layout or installation is included.

| Entries | JSON bytes | Median | Range |
|---:|---:|---:|---:|
| 1,000 | 25,891 | 20.01 ms | 11.43–46.20 ms |
| 10,000 | 277,891 | 116.29 ms | 97.13–132.24 ms |
| 20,000 | 577,891 | 294.03 ms | 225.00–354.80 ms |

These are single-container measurements, not hardware-independent throughput promises. Deep paths, many conflicts, exported report size and low-memory phones can be slower. Path/node/metadata limits deliberately stop pathological inputs with incomplete status. The UI works synchronously after yielding once; a large supported audit may briefly block interaction.
