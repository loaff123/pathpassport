# Contributing

Contributions are welcome. Use the repository issue tracker for reproducible bugs or improvements. No npm registry release is available yet.

Use Node 22+, `npm ci`, `npm test`, `npm run check`, `npm run build`. Add a failing fixture before changing a parser or rule. Keep the pure core free of filesystem/network APIs. Preserve original names and raw ZIP bytes. Never turn unsupported input into a passing result or silently normalize/repair input.

Tests should cover false positives as well as positive cases, malformed/truncated records, resource limits and adversarial names. Include accessibility and mobile checks for UI changes. Explain benchmark hardware/input/methodology; do not advertise unmeasured throughput. Keep English and Chinese behavior descriptions aligned.

Do not submit private filenames, credentials, real private archives or personal data in examples. Synthetic fixtures are preferred. Contributions are provided under the MIT license.
