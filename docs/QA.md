# Verification record

Local verification on 2026-09-30, Node v24.19.0 / Linux x64:

- 59 automated tests pass across core rules, ZIP parser, Node adapters, CLI, DOM workflows and production bundle
- TypeScript strict check and production build pass
- Formatting check passes
- npm dependency audit: 0 reported vulnerabilities (build/test dependencies included; the distributed CLI/app have no runtime package dependencies)
- npm-packed archive installs offline into a fresh directory; executable `--help` works; demo JSON returns the expected findings and exit code 1
- Synthetic 10-entry sample produces 4 error groups and 1 warning group
- A real deflated ZIP fixture retains exact duplicate records and original Unicode names without expanding its payloads
- 500 deterministic mutated ZIP variants do not throw; unsupported or inconsistent metadata is incomplete
- Content hashes remain unchanged after read-only directory inspection
- HTML escaping, production CSP script hash, no-network CSP, stale-report export prevention, late-file-read cancellation and ZIP/root rerun are tested

DOM tests execute the real bundled app in happy-dom. They do not prove browser layout, screen-reader behavior or touchscreen usability. The cloud browser could not open the local HTTP preview (net::ERR_BLOCKED_BY_CLIENT), so no bypass was attempted. **Desktop pixel QA, mobile pixel QA and real-browser download behavior remain unverified.** Responsive CSS and native semantic controls are included, with visible keyboard focus and reduced-motion support.

GitHub Actions run [36729736624](https://github.com/loaff123/pathpassport/actions/runs/36729736624) completed successfully for commit bf1b146c5fbbdd8c43c02f3c4d49b89d62e2c4bd across Windows/Linux and Node 22/24. This is a recorded release-baseline result; check the Actions page for later commits. Windows tests avoid creating filenames forbidden by Windows itself, while pure-core tests still cover those names.

The parser verifies supported name metadata, not ZIP payload integrity or malware safety. A valid metadata result may coexist with corrupt compressed content. Unsupported encoding is never silently guessed. Unicode comparison warnings remain conservative heuristics.
