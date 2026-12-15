# PRJ-011 — explicit local autosave

Use `node cli/project-autosave.mjs project DIRECTORY INPUT_FILE EXPECTED_SHA256_OR_none 10 1000`
(or `workspace`). This opt-in, bounded command periodically reads the explicitly
selected portable configuration input and saves it through the existing trusted
store with exact revision checks. Use `none` only for an absent destination;
otherwise obtain its digest from the existing store read command. Each successful
sample returns digest, change status and durability; unchanged configurations
do not cause writes. Invalid input, stale revision, or storage failure stops the
command rather than retrying or overwriting newer bytes. Previous valid data uses
the existing backup policy. No implicit editor-content retention, network
transfer, recovery-copy deletion, or background daemon is introduced. This is
a local command surface, not a fully integrated desktop autosave preference.

Repeat locally with `node --test tests/project-autosave.test.mjs`.
