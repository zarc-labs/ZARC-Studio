# Governance

This document describes how decisions are made in the ZARC Studio project.

## Project Structure

ZARC Studio is developed under the [ZARC Labs](https://github.com/zarc-labs) organization on GitHub. The upstream [ZARC project](https://github.com/zarc-labs/ZARC) provides automotive engineering requirements and architecture. Studio is a separate product with independent scope and approval state.

## Roles

### Maintainers

Maintainers have write access to the repository. Responsibilities include:

- Reviewing and merging pull requests
- Managing releases and branch protection
- Enforcing code standards and architecture boundaries
- Coordinating with the upstream ZARC project

To become a maintainer, a contributor must demonstrate sustained, high-quality contributions and be nominated by an existing maintainer. Approval requires consensus among current maintainers.

### Contributors

Anyone may contribute by opening issues or submitting pull requests. Contributors are not required to have any specific role — see the [contributing guide](CONTRIBUTING.md) to get started.

## Decision-Making

### Technical Decisions

Technical decisions follow a proposal-and-review process:

1. **Proposal** — Open an issue or pull request describing the change.
2. **Discussion** — Community and maintainers review the proposal. Significant changes require a reasonable discussion period before merging.
3. **Resolution** — A maintainer merges the change after review approval. Disagreements among maintainers are resolved by consensus or, failing that, by a majority vote of active maintainers.

### Architecture Changes

Changes that affect module boundaries, layer dependencies, or the public contract require review against the [architecture boundaries](docs/architecture-boundaries.md) and must pass the verification tools (`python tools/verify.py`).

### Scope and Feature Decisions

Product scope is controlled by the [requirement register](requirements/register.json) and [authority register](requirements/authority.json). New features must trace to an approved requirement. See [change control](docs/change-control.md) for the baseline and feature change process.

## Review Requirements

- All pull requests require at least one maintainer review before merge.
- Architecture changes and dependency additions require review by at least two maintainers.
- Maintainers may not approve their own pull requests.

## Code of Conduct

All participants are bound by the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md).

## License

ZARC Studio is licensed under the [Apache License 2.0](LICENSE).
