# Extensions

## SDK contract
An extension manifest has `apiVersion`, `id` (reverse-DNS), `version`, `permissions`, `dependencies`, `capabilities`, and `signals`, with optional `protocol`, `license` and `ecuTypes` metadata. Unknown fields are rejected, `permissions` and `dependencies` must be empty and `capabilities` must be exactly `signal-definitions`. Signals are keyed by extension ID, schema version and local ID. Do not flatten aliases into global IDs. Preserve original definitions; explicit conversions only. See schemas and examples. Reference packages are fictional.
## Lifecycle
Discover -> parse/validate -> resolve API/dependencies -> review publisher/license/permissions -> admit -> activate -> observe -> disable -> uninstall. Updates are side-by-side until compatibility and migration pass; rollback restores prior configuration. If safe live unloading cannot be guaranteed, restart a controlled process. Prototype supports only a limited declarative registry; no signature verification, executable loading, commercial registry or proprietary code execution.
## Future executable API
Provider capabilities: semantic definition, read-only source, simulator, asset importer, visualization widget, report exporter. Each needs version, inputs/outputs, error behavior, limits, cancellation, lifecycle, evidence and trust policy. Native libraries must not load into the privileged UI process. Authorization and trust are independent of schema validity. Untrusted packages receive no default network, filesystem, hardware or secret access.
## Vendor onboarding
Obtain interface rights and data processing scope; select schema and source adapters; create namespace, fixtures, and compatibility tests; provide sample assets and licensed models; validate offline; document limitations, support and exit/export. Independent test confirms no core changes. No partner claim until agreement exists.
