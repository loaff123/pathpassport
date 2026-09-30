# Security and privacy

PathPassport is a name-compatibility checker, not an archive security scanner, malware detector or safe-extraction library. It never extracts, decompresses or executes archive payloads. Do not use a clear result as permission to run or extract untrusted content.

The app makes no analysis network requests, stores no history and has no telemetry. Reports contain path names and optional roots; those may be confidential. All user-controlled HTML report content is escaped; exported reports contain no JavaScript. The browser app uses a restrictive content-security policy and no external code/fonts. Build-time tooling uses packages from npm and is separate from runtime analysis.

Supported classic ZIP metadata is bounded. Unknown encoding, unsupported flags/methods or contradictory metadata are incomplete. Payload CRC/content validity is not verified. Directory scanning is not an atomic snapshot or hardened sandbox against concurrent filesystem mutation; symlinks are not intentionally followed.

For a suspected issue, send the owner a minimal synthetic reproducer privately through the distribution channel. A dedicated security contact is not configured in this initial release; do not disclose exploitable issues in public before contacting the repository owner. Avoid including private archives or path names. Maintainers should configure a dedicated supported disclosure channel.
