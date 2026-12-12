# Security Policy

## Supported Versions

ZARC Studio is pre-release development software. No version is currently designated as a supported production release. Security reports are accepted and reviewed on a best-effort basis for the current `main` branch.

## Reporting a Vulnerability

If you discover a security vulnerability in ZARC Studio, please report it responsibly.

**Do not open a public GitHub issue for security vulnerabilities.**

### How to Report

Send a description of the vulnerability to [security@zarc-labs.org](mailto:security@zarc-labs.org). Include:

- A description of the issue and its potential impact
- Steps to reproduce or a proof-of-concept if available
- The affected component or module

You will receive an acknowledgment within 5 business days. We will work with you to understand and validate the issue before coordinated disclosure.

### What to Expect

1. **Acknowledgment** — We confirm receipt and begin initial triage.
2. **Assessment** — We evaluate the severity and scope of the vulnerability.
3. **Resolution** — We develop and test a fix on a private branch.
4. **Disclosure** — We coordinate a public disclosure timeline with the reporter.

## Security Considerations

ZARC Studio is a local-first engineering environment. Key security boundaries:

- The development server (`npm start`) is for local use only. Do not expose it to network access.
- The lab viewport (`lab/`) handles local glTF/GLB import. Only supply synthetic files you trust.
- The native runtime bridge (`runtime/`) invokes pinned upstream ZARC code in isolated checkouts. Review the [runtime documentation](runtime/README.md) before use.
- No vendor code, hardware connections, or physical telemetry are involved.

## Dependency Security

ZARC Studio maintains a minimal dependency surface. The single admitted npm dependency is Babylon.js (Apache-2.0). See [dependency licences](docs/licences.md) for the full inventory. Dependency additions require review per the [contributing guide](CONTRIBUTING.md#dependency-policy).
