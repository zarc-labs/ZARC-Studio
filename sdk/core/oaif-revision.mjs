/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// The single textual home of the pinned OAIF revision inside this repository.
//
// Studio's OAIF lane verifies its artefacts against one immutable upstream
// commit object id. A commit object id is content-addressed, so it stays
// meaningful across the OAIF 2.0.0 clean sheet that retired the previous
// candidate tree; a branch name or a tree URL would not. That identifier used
// to be written out by hand in ten modules, which turned a cutover — an act the
// ecosystem treats as an authorization act — into an unguarded multi-file
// string edit that no check could invalidate.
//
// Authority stays outside this module. zarc-labs/ZARC
// docs/governance/oaif-2-0-0-candidate-pin.json is the governance pin record and
// docs/oaif-2-0-0-consumer-pin.json is Studio's derived consumer pin; the
// consumer-pin resolver in core/oaif2-pin.mjs reads them and their status is
// derived, never hand-asserted. This module only states the identifier once.
// It carries no status, no authorization, no gate result and no verdict.

export const OAIF_UPSTREAM_REPOSITORY = 'zarc-labs/OAIF';
export const PINNED_OAIF_REVISION = '932cdee7d47ff94adbf844ca27daca90bb932a30';
