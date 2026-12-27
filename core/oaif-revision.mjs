/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// The single textual home of the pinned OAIF revision inside this repository.
//
// Studio's OAIF lane verifies its artefacts against one immutable upstream
// commit object id. A commit object id is content-addressed, so it survives a
// force-push, a rename or a branch move; a branch name or a tree URL would not.
// That identifier used to be written out by hand in ten modules, which turned a
// cutover — an act the ecosystem treats as an authorization act — into an
// unguarded multi-file string edit that no check could invalidate.
//
// Authority stays outside this module. The vendored index at
// examples/oaif-5.0.0/index.json and the release pin at
// docs/oaif-5.0.0-release-pin.json record what these bytes are and what status
// they carry; their status is derived from those records, never hand-asserted
// here. This module states the identifiers and nothing else: no authorization,
// no gate result and no verdict.
//
// THE EDITION AXES ARE DISTINCT AND STAY DISTINCT (measured at this revision):
//   release / VERSION ........ 5.0.0
//   interface format token .... oaif/3.0.0
//     `specification/core.md` §1 declares exactly `oaif/3.0.0` for an interface
//     declaration, and `grammar/identity-token-model.md` states that edition 5
//     "admits oaif/3.0.0 for interface documents and 4.0.0 for the binding and
//     review record grammars. These tokens identify syntax independently of the
//     release." A release-versioned token is the trap: `oaif/5.0.0` does not
//     exist upstream, and `oaif/4.0.0` is the binding/review grammar family.
//   canonical profile ......... oaif-canonical-json/1, profile_version 4.0.0
//   schema `$id` family ....... https://zarc-labs.github.io/OAIF/schemas/4/…
//     while the on-disk directory is the flat `schemas/`; the `$id` path is not
//     a file path and must never be resolved as one.
export const OAIF_UPSTREAM_REPOSITORY = 'zarc-labs/OAIF';
export const PINNED_OAIF_REVISION = 'f449a24253748631d7f4e4328a13a9897238bc16';
/** The commit's own tree object id, verified against upstream plumbing. */
export const PINNED_OAIF_TREE = '0209f4d6e6722ae3fb5472566213f774213a2fc6';
/** `VERSION` as shipped at the pinned commit. Release identity, not a token. */
export const OAIF_RELEASE = '5.0.0';
/** The `format` const an interface document must carry at this release. */
export const OAIF_INTERFACE_FORMAT = 'oaif/3.0.0';
/** The representation profile and its own independently-versioned release. */
export const OAIF_CANONICAL_PROFILE = 'oaif-canonical-json/1';
export const OAIF_CANONICAL_PROFILE_VERSION = '4.0.0';
/** The `$id` namespace of the published schemas. Not a resolvable file path. */
export const OAIF_SCHEMA_ID_BASE = 'https://zarc-labs.github.io/OAIF/schemas/4/';
