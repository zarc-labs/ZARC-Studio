# PRJ-018 — local project artifact browsing candidate

Run `node cli/project-artifacts.mjs /path/to/collaboration.json [all|requirements|source]`.
This is an explicitly selected, trusted local ledger file; the tool validates
and replays it through existing collaboration metadata admission. It presents
sorted artifact IDs, kinds, revision and content digests, sequence numbers and
requirement IDs without emitting source or requirement text. Historical and
unreconciled ledger references are distinguished from exact head matches.
The supplied ledger is not proof of actual live project state or authorization.
No recursive discovery, remote access, workspace mutation, executable artifact
handling or independent approval. GUI artifact browsing and live project
binding are separate work. Run `node --test tests/project-artifacts.test.mjs`.
