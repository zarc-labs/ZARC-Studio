# PRJ-014 — Versioned project migration admission candidate

Use the existing SchemaRegistry and portable project admission together. The
only published portable project version is 1. No older or newer schema is
approved, so this increment refuses any version transition rather than
inventing a mapping or silently dropping unknown top-level fields.

    node tools/project-migration.mjs project.json 1
    node --test tests/project-migration.test.mjs

The output is a deterministic offline preview containing exact input and
canonical candidate SHA-256 identities, version information and a validated
configuration. Same-version admission reports VALIDATED_SAME_VERSION with
an empty step list. It never writes the input or active workspace, executes
code, grants hardware authority, or claims actual upgrade qualification.
A real migration requires a reviewed source schema, explicit registered
step, loss analysis and representative fixtures. PRJ-014 remains open for
that work and native integration. No controlled verdict is promoted.
