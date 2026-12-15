# PRJ-022 — Configuration-only local sharing package

This increment reuses the admitted portable project parser and serializer.
Create and inspect a bounded JSON envelope locally:

```sh
node tools/project-sharing-package.mjs create project.json > package.json
node tools/project-sharing-package.mjs inspect package.json EXPECTED_PROJECT_SHA256
node --test tests/project-sharing-package.test.mjs
```

Use a project digest independently obtained from the intended sender through
an authorized channel. The envelope contains canonical configuration text
and its SHA-256, with a fixed CONFIGURATION_ONLY scope. It contains no separate
attachments, session state, credentials, source files or evidence artifacts.
The operator must review the configuration for sensitive content before sharing.
Inspection checks the supplied digest, schema and canonical project admission;
it never writes or installs a project. A matching digest does not authenticate
the sender or grant authorization. No network transfer, managed import,
upstream exchange-conformance claim or independent acceptance is implemented.
