# PRJ-010 — bounded local revision watching

Run `node cli/project-watch.mjs project DIRECTORY 10 1000` or replace
`project` with `workspace`. The operator chooses an existing local directory.
The command holds the existing cooperative store lock, reads the validated
current document at bounded intervals and emits newline-delimited state and
digest changes (including the initial observation). It does not emit document
contents, reload an editor, modify project data, or watch recursively. It stops
on read errors and releases its lock on ordinary completion. The maximum
observation window is one hour. Changes between samples may be missed;
this is not an OS event stream, hostile filesystem sandbox or cross-platform
qualification. A concurrent cooperating writer is refused while the command
holds the lock. Browser/desktop editor integration remains separate.

Repeat locally with `node --test tests/project-watch.test.mjs`.
