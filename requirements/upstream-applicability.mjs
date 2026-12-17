// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Read-only applicability view. Git blob identity is not authentication.
async function blob(bytes, cryptoProvider) {
  const head = new TextEncoder().encode("blob " + bytes.length + "\0");
  const input = new Uint8Array(head.length + bytes.length);
  input.set(head); input.set(bytes, head.length);
  return [...new Uint8Array(await cryptoProvider.subtle.digest("SHA-1", input))]
    .map(x => x.toString(16).padStart(2, "0")).join("");
}
export async function buildApplicability(snapshotBytes, registerBytes, ledger, cryptoProvider=globalThis.crypto) {
  if (!cryptoProvider?.subtle) throw Error("Exact-byte identity check unavailable");
  const snapshot = JSON.parse(new TextDecoder().decode(snapshotBytes));
  const register = JSON.parse(new TextDecoder().decode(registerBytes));
  const basis = ledger?.basis;
  if (ledger?.schema !== "studio.upstream-applicability/1" || ledger.status !== "CANDIDATE_REVIEW" ||
      !basis || basis.upstream_commit !== snapshot.source.commit ||
      basis.upstream_snapshot_blob !== await blob(snapshotBytes,cryptoProvider) ||
      basis.studio_register_blob !== await blob(registerBytes,cryptoProvider))
    throw Error("Stale or invalid applicability basis; review required");
  const expected = new Map(), reverse = new Map(), byId = new Map();
  for (const [kind,ids] of [["requirement",snapshot.ids.requirements],["clause",snapshot.ids.clauses]])
    for (const id of ids) {
      if (expected.has(id)) throw Error("Duplicate upstream ID");
      expected.set(id,kind);
    }
  for (const r of register.requirements) {
    if (reverse.has(r.id)) throw Error("Duplicate local ID");
    reverse.set(r.id,[]);
  }
  const counts = {APPLICABLE:0,PARTIAL:0,NOT_APPLICABLE:0,PENDING:0};
  for (const row of ledger.records) {
    const {id,kind,disposition,studio_requirement_ids:links,rationale,reviewer} = row;
    if (byId.has(id)||expected.get(id)!==kind||!Object.hasOwn(counts,disposition)||
        !Array.isArray(links)||new Set(links).size!==links.length||links.some(id=>!reverse.has(id)))
      throw Error("Invalid applicability record: "+id);
    if (disposition==="PENDING") {
      if (links.length||rationale!==null||reviewer!==null) throw Error("Pending allocation claims review");
    } else {
      if (typeof rationale!=="string"||!rationale.trim()||typeof reviewer!=="string"||!reviewer.trim()||
          Boolean(links.length)!==["APPLICABLE","PARTIAL"].includes(disposition))
        throw Error("Incomplete candidate disposition: "+id);
    }
    byId.set(id,row);counts[disposition]++;
    for (const local of links) reverse.get(local).push(id);
  }
  if (byId.size!==expected.size) throw Error("Missing applicability record");
  return {byId,reverse,counts,authority:"CANDIDATE ONLY"};
}
