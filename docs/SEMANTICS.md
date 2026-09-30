# Semantics and boundaries

## Results

`complete` means every supported input record was parsed and considered within configured limits. It does **not** mean an archive's payload is valid or that every rule of a real destination was modeled. `incomplete` dominates all other statuses. Otherwise, errors produce `issues`, warnings produce `warnings`, and an empty finding list produces `clear`. Empty supported manifests/ZIPs can be clear with zero entries.

Findings are groups, not unique affected-file counts. A file can appear in multiple groups; implied directory names can appear without an explicit entry. Original entries retain original spelling and order, including duplicates. Findings sort lexically, without locale-dependent ordering or timestamps.

## Comparison model

ASCII case-insensitive collisions are errors for the conservative target, including inferred parent directories. A case-sensitive Windows directory may accept those names; an ordinary transfer destination may not. File-v-directory conflicts use the same ASCII grouping.

NFC normalization and JavaScript Unicode upper/lower comparisons produce potential warnings only. These are heuristics, not Unicode full-case-folding or real NTFS/APFS comparison tables. They can both over-report and miss filesystem-specific equivalences. Windows filename APIs do not normalize names automatically. Check a real target when non-ASCII distinctions matter.

Windows trailing-dot/space alias checks conservatively model common shell behavior. Device names are checked by basename before an extension. Input backslashes are flagged and treated as separators for secondary collision analysis; original strings are retained. No automatic repair is proposed as safe.

Portable adds a 255 UTF-8-byte component warning. Both profiles warn beyond 255 UTF-16 units. Those are common budgets, not promises about a volume. A supplied destination root enables a warning when root + separator + relative path reaches 260 UTF-16 units before its terminator. Extended paths and application/OS opt-ins change actual behavior; no registry setting is changed.

Node expansion is separately limited to 50,000 distinct explicit/implied nodes and 4 Mi UTF-16 units of expanded node paths, preventing a compact deep manifest from exhausting memory. Reaching this limit is incomplete.

## Explicit exclusions

No 8.3 alias prediction, locale-specific mapping, normalization/case combination emulation, alternate data-stream interpretation, permissions assessment, file-content scan, payload CRC, decompression, extraction, archive repair, rename, delete, executable/malware inspection or symlink-target inspection. No secure sandbox guarantee is made for subsequent use of the files.

Classic ZIP encoding support intentionally fails closed: unflagged non-ASCII bytes are not guessed as CP437. UTF-8 is decoded fatally. ZIP64, multi-disk, encrypted, unsupported methods/flags, Unicode path extra fields, contradictory local/central records and malformed descriptor declarations are incomplete. Unindexed prefix data, gaps, overlapping records and self-extracting prefixes are unsupported. Local payload ranges are checked without reading or expanding content. Stored/deflate metadata can be understood even when actual compressed bytes are invalid.

Directory scans require a real directory root; they use lstat and never intentionally follow symlinks. They are not race-resistant security boundaries against concurrent hostile modifications. File input is bounded before allocation and checked for growth while reading. Git input uses a fixed executable argument array and never interprets names as commands. Invalid UTF-8 filesystem/index names are incomplete rather than silently replaced.

## Sources

- [Microsoft: Naming Files, Paths, and Namespaces](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file), verified 2026-09-30
- [Microsoft: Maximum Path Length Limitation](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation), verified 2026-09-30
- [PKWARE APPNOTE](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT), ZIP record layout reference
