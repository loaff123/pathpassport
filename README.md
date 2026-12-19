# PathPassport

**Read-only cross-platform filename and ZIP conflict inspection.**

Before moving a source tree, releasing an archive, or asking a Windows teammate to clone a project, inspect the names. PathPassport explains collisions, reserved names and ambiguous paths without touching the input.

Version 0.1.0 · MIT licensed · No npm registry publication yet.

**[Check file names in your browser](https://loaff123.github.io/pathpassport/)** · [Alternate site](https://pathpassport.lyczz.chatgpt.site) · [简体中文](docs/README.zh-CN.md)

## Why another tool?

Filename validation is established work. [pre-commit-hooks](https://github.com/pre-commit/pre-commit-hooks) already provides `check-case-conflict` and `check-illegal-windows-names`. [CrossRename](https://github.com/Jemeni11/CrossRename) offers cross-platform filename harmonization. PathPassport does not claim a new validation algorithm. Its focus is a read-only, whole-tree / whole-archive review: implied directories, duplicate ZIP records, explanations, original byte names and portable reports in a browser or CI.

## Quick start

Requires Node.js 22 or newer. From this source package:

```sh
npm ci
npm test
npm run check
npm run build
node dist/cli.js --help
node dist/cli.js demo
```

The built CLI has no runtime package dependencies. `site-dist/PathPassport-Offline.html` is a self-contained browser app: open it locally in a browser that permits local HTML scripts. It needs no server or account. Hosting adds the hosting provider's access layer; the app itself has no account or backend.

```sh
node dist/cli.js manifest examples/demo-paths.json --format json
node dist/cli.js zip release.zip --profile portable --format html
node dist/cli.js directory ./project
node dist/cli.js git ./repository --root 'C:\Projects\repository'
```

CLI reports go to stdout. Redirect them yourself to a new file if desired; avoid redirecting over an input. Errors go to stderr. Exit status: **0** = no modeled issues, **1** = findings, including warnings, **2** = incomplete or input error. The demo intentionally exits 1.

## Input format

Use JSON rather than a newline-delimited list. Newlines inside names stay intact:

```json
[
  "src/main.ts",
  "a\nfilename.txt",
  {"path": "assets", "kind": "directory"},
  {"path": "link", "kind": "symlink"}
]
```

`{"paths": [...]}` is also accepted. Strings ending in `/` are directories. Object `kind` is optional and must be `file`, `directory` or `symlink`. Paths use `/` separators and are relative to the source root. Backslashes are flagged as ambiguous. The tool never treats a filename as shell code.

Directory mode enumerates the tree, including hidden folders, without reading file contents. Symlinks are listed, not traversed. Permission errors, invalid UTF-8 names, depth or entry limits make the scan incomplete. Scan a stable tree: concurrent filesystem changes are not an atomic snapshot.

Git mode runs `git -C <directory> ls-files --cached --stage -z` with fixed arguments and no shell. It reads the index, not untracked files or a working-tree snapshot. NUL delimiters preserve embedded newlines. Unmerged stages and submodule contents cause incomplete status; symlink entries are identified from the index mode.

## Checks

- Windows forbidden/control characters, device names including superscript COM/LPT digits and extensions, trailing dots/spaces
- ASCII case collisions, including implied directories (`Assets/logo` vs `assets/icon`)
- Exact duplicate entries, file/directory conflicts and trailing-dot/space aliases
- Absolute/drive-qualified paths, dot traversal, NULs and ambiguous separators
- Potential Unicode NFC and non-ASCII case equivalences, clearly labeled warnings
- UTF-16 component length; portable profile additionally checks a common UTF-8 byte component budget
- Optional destination root for legacy `MAX_PATH` warnings, never a blanket 260-character limit

[Semantics and limits](docs/SEMANTICS.md) explain what “clear” does and does not mean. Both profiles are conservative. They are not emulations of a particular NTFS, APFS, network share, extraction utility or OS configuration.

## ZIP support and safety

Reads classic single-disk ZIP metadata only. Stored and deflated entries can be inspected, but **payloads are never decompressed or extracted**. Original entry order, duplicate names and raw filename bytes are retained. ASCII names or explicitly flagged UTF-8 are supported. ZIP64, encryption, unsupported flags/methods, unknown legacy encodings and alternate Unicode path extras are incomplete, never clear.

Metadata checks cover end/central/local header bounds and matching declarations, entry counts, payload range bounds, descriptor declarations and overlapping local entry ranges. **This is not archive integrity validation:** payload CRCs, compressed streams, executable contents and malware are not checked. A corrupt payload can have valid filename metadata.

Limits: 128 MiB ZIP, 8 MiB manifest / metadata budget, 20,000 entries, 4,096 UTF-16 units per path, 256 components, 50,000 finding groups. Implied-node expansion is capped at 50,000 nodes / 4 Mi UTF-16 units. Crossing a limit produces incomplete status. UI shows at most 200 groups/entries and 15 paths per group; exports contain all inspected records.

## Privacy

No app backend, telemetry, external font CDN, analytics, upload, storage or account. Browser work happens in memory, with no default persistence. Clearing inputs drops app references; this is not secure memory erasure. Downloaded reports include filenames and your optional root, so review them before sharing. The app CSP blocks network connections. External documentation links only navigate when clicked.

## Reports and automation

JSON schema version 1 is deterministic for the same input/order/options and contains no timestamp. HTML is self-contained, script-free, escaped and printable. The CLI and browser call the same analysis core. Core module use:

```js
import {audit, parseManifest} from './dist/core.js';
const report = audit(parseManifest('["Assets/a", "assets/b"]'));
```

Tests include UTF-8/UTF-16 distinctions, Turkish I/sharp S, malformed ZIPs, no-decompression bomb metadata, unchanged input hashes, newline Git paths, report escaping and CLI/browser parity. Windows/Linux CI passed on Node 22 and 24 for the initial release commit ([run](https://github.com/loaff123/pathpassport/actions/runs/36729736624)). See [QA](docs/QA.md) and [measured benchmarks](docs/BENCHMARKS.md).

## Developing

`src/core.ts` owns rules; `src/manifest.ts` and `src/zip.ts` parse bounded inputs; `src/node-inputs.ts` owns read-only Node enumeration; `src/cli.ts` is the terminal wrapper; `src/report.ts` is deterministic export; `web/` is the browser UI; `scripts/build.mjs` bundles the dependency-free outputs. No formatter rewrites or hidden network calls run during analysis.

See [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md), [CHANGELOG](CHANGELOG.md) and [LICENSE](LICENSE).
