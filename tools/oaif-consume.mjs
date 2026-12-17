/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Print the read-only Studio consumption report over a sibling OAIF checkout.
// Usage: node tools/oaif-consume.mjs
//
// Checkout resolution order: OAIF_STUDIO_ROOT, then the documented default
// ../../OAIF, then verified Git checkout discovery over the checkout's
// ancestors (so programme worktrees and relocated checkouts resolve without
// configuration); if nothing is found the report carries an actionable reason
// naming the expected sibling layout.
//
// The report is a review input, not an acceptance record: OAIF contracts are
// DRAFT, contract approval is PENDING and acceptance, semantic equivalence and
// physical qualification are all reported as NOT RUN. An absent checkout exits
// 0 with an explicit skip reason, because a missing sibling reference is a
// declared skip and not a defect in this repository.
import { consumeSiblingOaif } from './oaif-consumer-source.mjs';

const extra = process.argv.slice(2);
if (extra.length !== 0) throw Error('usage: node tools/oaif-consume.mjs');

const { source, report } = await consumeSiblingOaif();
console.log(JSON.stringify({ source, report }, null, 1));