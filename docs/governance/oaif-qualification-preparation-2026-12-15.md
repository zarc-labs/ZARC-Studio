# OAIF ecosystem qualification preparation — 2026-12-15

Review-only snapshot; not independent qualification or release authorization.
This document tracks blockers rather than marking unfinished requirements
complete. Source references are exact engineering candidate revisions.

| Repository | Candidate | Revision | Evidence |
| --- | --- | --- | --- |
| OAIF | #92 | 0741c52b534628dc2db5bd291031c0db177e5a1f | Standalone workflow 49544420622 successful |
| ZARC | #1301 | 56e5d31eb578c8a5e06bf3f4ca701702979e76ea | Consolidated source; full regression NOT RUN |
| Studio | #554 and #555 | 9de79ced1db7193280cc77028fcdee7081adab12 | Seven Node methods passed from four hash-verified files; browser blocked |

The Studio integration candidate adds trusted static asset registration and
browser regression checks to the latter source. Those changes require
verification at the new exact head. The existing ZARC combined runner pins
Studio #554, not the combined visual candidate; an updated review peer and
fresh producer/validator/consumer campaign are required.

## Qualification gates

| Gate | State | Required evidence |
| --- | --- | --- |
| OAIF standalone verification | PASS at cited head only | Repeat on any changed revision |
| ZARC complete checkout verification | NOT RUN | Native and Python suites, complete governance/requirement verification |
| Studio complete checkout verification | NOT RUN | Node, architecture/reuse catalog, browser smoke and trusted host checks |
| Exact three-repository interoperability | NOT RUN | Producer raw bytes, pinned OAIF admission/correlation/delta, Studio comparison |
| Native lifecycle equivalence | OPEN | Explicit state effect, deadlines, cancellation and dependency semantics; existing ZARC expiry policy differs |
| Provider semantic equivalence | OPEN | Immutable artifact and representation identities, explicit role/direction authorization and multi-role policy |
| Requirements and evidence closure | OPEN | Trace obligations to exact implementation and test evidence; preserve NOT RUN where unverified |
| Physical and independent qualification | NOT RUN | Target execution, calibration, review outside implementer, independent evidence |
| Rights and naming clearance | OPEN | Per-artifact rights, DCO and naming clearance |
| Branch administration and review enforcement | OPEN | Verify actual configured independent approval, required check and current base gates |
| Immutable approved release and consumer cutover | BLOCKED | Exact revision authorization, normative admission, signed release scope and compatibility evidence |

OAIF governance/project-policy-decision.json dated 2026-12-14 approves
project direction only: current contract authority remains ZARC; the
target version 1.0.0 is not a published release. The standing engineering
approval is not evidence of third-party rights, independent review or
signed release authorization. No release tag, product pin or normative
registry is changed here. Direct Git access failed DNS resolution in the
preparation environment; use clean trusted local checkouts for reproducible
whole-repository verification.
