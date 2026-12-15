# SAF-024 — tool-confidence documentation

The offline tool-confidence declaration workflow records a configuration-specific
tool inventory against CR-001 SAF-WP-08. Each user-authored JSON document has
schema `zarc-studio.tool-confidence-declarations/1`, exact SHA-256 of the current
CR-001 direction file, a configuration SHA-256, and 1–100 tool records. Every
record has `id`, `name`, `version`, `artifact_sha256`, `intended_use`,
`possible_error`, `detection_method`, `validation_plan` and `evidence_refs`.
The digest and references are declarations only.

Run `python tools/tool_confidence.py assessment.json` to validate and produce a
repeatable report. Missing evidence is explicitly visible; nonempty references
do not establish evidence validity. Unknown fields, duplicate identifiers,
stale directions, oversized documents and asserted approval fields are refused.

Run `python -m unittest discover -s tests -p test_tool_confidence.py -v`.
This workflow does not select confidence levels, execute a tool, inspect
artifact bytes, or make an ASIL or qualification determination. Independent
assessment and actual configuration-bound validation remain necessary.
