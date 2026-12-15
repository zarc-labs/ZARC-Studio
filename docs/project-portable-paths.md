# PRJ-016 — portable relative project directory declarations

Run `node cli/project-paths.mjs projects/Vehicle-A projects/Vehicle-B` to validate and emit an ordered, versioned directory-path list. The pure model admits 1–8 distinct directory declarations (the existing workspace collection limit), with bounded ASCII segments and slash separators. It preserves spelling and order. The profile intentionally rejects nonportable punctuation, reserved Windows device names, trailing dots, absolute or parent-relative names, case-insensitive duplicates and nested project directories. No normalization or silent rewriting is performed.

This is a declaration-only candidate for the future native workspace directory manifest described in `docs/project-storage.md`. It does not open or resolve filesystem paths, establish actual directory identity, authorize filesystem access, change the existing portable configuration format, or connect editor loading to directories. Symbolic links, filesystem identity and actual platform behavior require separate trusted-storage integration and qualification. Do not treat this syntax check as a filesystem sandbox or a path grant.

Repeat with `node --test tests/project-paths.test.mjs`. No independent acceptance is claimed.
