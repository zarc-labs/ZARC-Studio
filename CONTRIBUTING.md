# Contributing to ZARC Studio

Thank you for your interest in contributing to ZARC Studio. This document describes how to participate in the project.

## Code of Conduct

All participants are expected to uphold the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). Please report unacceptable behaviour privately through the [private advisory channel](https://github.com/zarc-labs/ZARC-Studio/security/advisories/new) or, independently of this project, through [GitHub abuse reporting](https://github.com/contact/report-abuse). Security vulnerabilities use the same private advisory intake — see [SECURITY.md](SECURITY.md). No project mailbox is published; the domain the earlier addresses used was never registered.

## How to Contribute

### Reporting Bugs

1. Check [existing issues](https://github.com/zarc-labs/ZARC-Studio/issues) to avoid duplicates.
2. Use the [bug report template](.github/ISSUE_TEMPLATE/bug-report.md) when filing a new issue.
3. Include your environment details: OS, Node.js version, Python version, and browser if applicable.
4. Provide minimal reproduction steps and expected vs. actual behavior.

### Suggesting Features

1. Check existing issues and the [roadmap](docs/roadmap.md) for related proposals.
2. Use the [feature request template](.github/ISSUE_TEMPLATE/feature-request.md).
3. Describe the problem the feature solves, not just the solution.

### Submitting Pull Requests

1. Create a branch from the current `pre-main` integration branch:
   ```
   git fetch origin
   git checkout -b type/short-description origin/pre-main
   ```
   Use prefixes such as `feat/`, `fix/`, `docs/`, `test/`, or `refactor/`.

2. Install dependencies:
   ```
   npm ci --ignore-scripts
   ```

3. Run the test suite and verification tools before submitting:
   ```
   npm test
   python tools/verify.py
   python tools/tasks.py
   node tools/de-generate-all.mjs
   ```
   The last command re-derives every published surface — the boundary publication, the dependency
   licence table, the test manifest, the SDK mirror, the maturity ladder, the completion dashboard
   and the stale-reference register — in the order their dependencies require, then verifies the
   result with the same drift gate CI runs. Commit whatever it writes. Never edit a generated file
   by hand to make a check pass; the gate compares publications with their generators and reports
   what it observed.

4. Ensure your changes pass all verification checks and do not introduce new warnings.

5. Keep pull requests focused. One logical change per PR. Target `pre-main` for feature changes; promote reviewed integrated changes to `main` in a separate PR. Preserve `pre-main` after promotion.

6. Keep verification and publication in the consolidated main workflow. Feature PRs target `pre-main`; run focused tests locally or invoke an existing verification workflow manually when needed. The consolidated workflow runs once per push to `main`. The linked upstream campaign generates its plan there; full execution remains an explicit manual workflow with `execute: true`. Static site validation runs on every main push; publication is gated by a relevant path change or an explicit standalone manual publication. Do not remove required checks until their replacement execution paths and branch rules have been reviewed.

7. Write a clear PR description using the [pull request template](.github/pull_request_template.md). Reference any related issue.

8. Respond to review feedback promptly and constructively.

## Code Standards

- **JavaScript/Modules**: Use ES modules (`.mjs`). Follow the existing module boundary rules documented in [architecture boundaries](docs/architecture-boundaries.md).
- **Python**: Follow PEP 8. Use type hints where practical. Target Python 3.10+. Use snake_case for importable Python modules and `test_*.py` for discoverable unit tests. Existing executable names are migration candidates, not permission to break callers.
- **Commit messages**: Use imperative mood, concise subject line. Reference issue numbers where applicable.
- **Tests**: Add or update tests for any behavioral change. The project uses `npm test` for recursive discovery of named `*.test.mjs` JavaScript suites and standard Python test tooling. Specialized browser/native and packaging workflows retain their explicit invocations.

Run `python tools/source_quality.py` to check portable tracked paths and Python syntax. Naming candidates are reported for coordinated review; the check does not claim semantic or language-wide code review.

## Dependency Policy

New dependencies require review. ZARC Studio maintains a strict dependency admission policy — see [dependency licences](docs/licences.md) and the [npm dependency policy](docs/decisions.md) before proposing additions.

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
