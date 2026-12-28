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
// examples/oaif-6.0.0/index.json and the release pin at
// docs/oaif-6.0.0-release-pin.json record what these bytes are and what status
// they carry; their status is derived from those records, never hand-asserted
// here. This module states the identifiers and nothing else: no authorization,
// no gate result and no verdict.
//
// THE EDITION AXES ARE DISTINCT AND STAY DISTINCT. Each literal below is re-derived
// from the upstream file named after it at the pinned commit (re-measured 2026-12-28 at the
// live main tip of zarc-labs/OAIF, which sits 19 commits ahead of the revision this pin
// previously carried; the superseded revision is an ancestor of this one, so the move is
// forward along one line of history and not a branch choice):
//   release / VERSION ........ 6.0.0
//     from VERSION at the pinned commit — the only one of the vendored identity
//     fields that moved when the release did.
//   commit / tree ........... 154a7585881b06a0e45547a9b7536eec277e62d3 and its tree
//     6b3383249af01d112cf28739d8de2ceb5b4786de, from git rev-parse of the commit
//     object and of that commit's tree object.
//   interface format token .... oaif/3.0.0
//     from specification/core.md line 12 at the pinned commit: the §1 field table
//     states "Exactly oaif/3.0.0 for an interface declaration". This revision MOVED that file
//     (blob 7df66d63c… -> adbef9e5b…, 54543 -> 54493 bytes), so the token was re-read from the
//     new bytes instead of inherited: the upstream change is the deletion of one dead link near
//     §6 and line 12 still states the same token, which is why the axis holds while the file
//     carrying it does not. grammar/identity-token-model.md (blob
//     28f6f708573fa58282365af9d55d6a5487d25649 at this commit, byte-identical across the move)
//     still reads, verbatim, "Edition 5.0.0 admits oaif/3.0.0 for interface
//     documents and 4.0.0 for the binding and review record grammars. These tokens
//     identify syntax independently of the release." Studio quotes that sentence
//     as shipped rather than restating it for the current release, because the
//     grammar family 4.0.0 is upstream's own value at 6.0.0.
//     A release-versioned token is the trap: no token formed by writing the
//     release number after the format prefix exists upstream, and 4.0.0 is the
//     binding/review grammar family, not the release.
//   canonical profile ......... oaif-canonical-json/1, profile_version 4.0.0
//     both from conformance/manifest.json at the pinned commit (blob
//     379f81a18c838fdb0978c766e49c0424c81477a7 — unchanged from the previous
//     release), which also states the corpus counts 22 accept / 13 refuse / 35 total.
//   schema `$id` family ....... https://zarc-labs.github.io/OAIF/schemas/4/…
//     from the $id of each of the twelve published schemas at this commit; the 4
//     here is the schema-namespace axis, not the release. The on-disk directory is
//     the flat schemas/, so the $id path is not a file path and must never be
//     resolved as one.
//   edition-6 bundle format ... oaif/6.0.0
//     a NEW axis, separate from the interface token above: it is the format of an
//     edition-6 bundle, stated in edition6/release.json (blob
//     3869a4c4eac2d2e740e708253474c2d08832a4e4) as its `format` field. That same
//     record states publication and the three open decisions, so Studio reads them
//     from the vendored bytes rather than from this module: the constants below are
//     identifiers, and a status word has no home here.
//   moved Edition 6 payloads ... not identifiers, so not constants here
//     re-measurement at 154a75858 shows fourteen changed blobs upstream between the
//     superseded revision and this one, and two of them are bytes Studio carries
//     inline: edition6/bundle.schema.json (blob ef62403bd… -> f92a4d8bb…, 59388 ->
//     60597) and edition6/LANGUAGE.md (blob dbec9c917… -> cc1b30f2b…, 8810 -> 8965).
//     Those two were NOT in the vendored set, which is precisely how a stale embedded
//     copy went unnoticed; they are pinned by path, blob and length in
//     docs/oaif-6.0.0-release-pin.json now. Every other Edition 6 record Studio
//     consumes — genesis-zonal.json, release.json, provenance.json,
//     migrated-temperature.json, example-leaves.json — is byte-identical across the
//     move, so the demo payload itself does not change.
export const OAIF_UPSTREAM_REPOSITORY = 'zarc-labs/OAIF';
export const PINNED_OAIF_REVISION = '154a7585881b06a0e45547a9b7536eec277e62d3';
/** The commit's own tree object id, verified against upstream plumbing. */
export const PINNED_OAIF_TREE = '6b3383249af01d112cf28739d8de2ceb5b4786de';
/** `VERSION` as shipped at the pinned commit. Release identity, not a token. */
export const OAIF_RELEASE = '6.0.0';
/** The `format` const an interface document must carry at this release. */
export const OAIF_INTERFACE_FORMAT = 'oaif/3.0.0';
/** The representation profile and its own independently-versioned release. */
export const OAIF_CANONICAL_PROFILE = 'oaif-canonical-json/1';
export const OAIF_CANONICAL_PROFILE_VERSION = '4.0.0';
/** The `$id` namespace of the published schemas. Not a resolvable file path. */
export const OAIF_SCHEMA_ID_BASE = 'https://zarc-labs.github.io/OAIF/schemas/4/';
