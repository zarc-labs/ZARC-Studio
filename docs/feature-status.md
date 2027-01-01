# Feature status

Labels: **Planned** means not implemented. **Prototype** means implemented and supported only by internal evidence. **Verified** means accepted under the evidence ladder, which requires a named owner approval; none exists. **Released** means distributed to a user; the only artifact distributed today is the unsigned `v6.0.1` source distribution published on 2026-12-31, so no installer, package registry entry, signed artifact or update channel exists. A row may also be marked **Retired** when it was superseded before release. *(Corrected 2027-01-01, `DELEGATED_AGENT_REMEDIATION_2027-01-01`: this sentence previously counted two distributions, naming the unsigned `v1.0.0` source distribution published on 2026-12-18 beside `v6.0.1`. Those bytes no longer distribute anything: an owner-authorized stale sweep deleted the `v1.0.0` tag ref, its GitHub Release and all eight of its assets on 2027-01-01, measured with `gh api repos/zarc-labs/ZARC-Studio/releases/tags/v1.0.0` answering 404 and with `git ls-remote --tags origin 'refs/tags/v*'` answering only `refs/tags/v6.0.1`. The 2026-12-18 publication is not denied here — it happened, and `evidence/release-publication-register-2026-12-24.json` with its dated 2027-01-01 correction stays the authority for it. What changed is the present-tense claim of distribution.)*

| Capability | State |
|---|---|
| Controlled Studio register, generated publication | Prototype: 16 of 71 requirements carry internal evidence (requirements/trace.json: 13 INTERNAL TEST, 3 INTERNAL REVIEW; 55 NOT RUN); none accepted |
| Declarative vendor namespaces, removal of definition package | Prototype: internal unit tests passed |
| Fixed-step educational dynamics, virtual ECU preview/remove/restore | Prototype: internal unit tests passed |
| Browser projected schematic, sliders, signal plots | Retired: superseded by the Babylon viewport candidate below |
| Babylon viewport: PBR, studio environment, shadows, exploded views, animated link flows, layout presets | Prototype: internal browser smoke passed on software rasterization |
| Bounded local glTF/GLB import with metres, declared component anchors, authored materials, embedded base-colour textures and declared wheels | Prototype: parser unit tests and browser smoke passed |
| Adaptive graphics with reported degradation and list fallback | Prototype: degradation is reported; handset and GPU benchmarks outstanding |
| Portable project lifecycle: named creation, validated open, configuration-only export, confirmation and session reset | Prototype: domain tests and the browser smoke passed on software rasterization |
| Extension lifecycle store, version coexistence, offline local discovery and SDK contracts | Prototype: internal unit tests passed; declarative admission boundaries unchanged |
| Scenario validation, regression evidence packages and architecture trade-off comparison | Prototype: internal unit tests passed; optional final-value tolerances in the comparison API, exact differences retained |
| Signal views, declarative simulation fidelity, co-simulation, environment and fault-injection contracts | Prototype: internal unit tests passed; declarative educational scope, no physical qualification |
| Security event recording, advisory assistant policy and release record manifest | Prototype: internal unit tests passed; release approval remains pending and unsigned |
| Accessibility, viewport camera and SDV signal binding contracts | Prototype: internal unit tests passed; browser-level re-verification outstanding, XR not implemented |
| Interaction latency budget admission | Prototype: internal unit tests passed; no host measurement claimed |
| Authorized local collaboration without cloud accounts | Prototype: internal unit tests passed; not a hosted sync service |
| Audience documentation, standalone demo guide and status label legend | Prototype: documents describe only verified commands |
| React/TypeScript workspace, XR | Planned: not implemented |
| Physical telemetry, executable plugins, independent simulator | Planned: not implemented; SIL/MIL/HIL exist only as read-only declarative adapter descriptors |
| Qualified safety, cybersecurity, performance, conformance | Planned: not assessed |
| Release to any user | Prototype: one unsigned source distribution is published on the GitHub Release page today — `v6.0.1` (tag object `42ddff0cd371856e8a700d5e8a6c1c72c4cbb3f3` at commit `cf276dbdf77e384fe56d0b38301a620aad84d10b`, nine assets, built by the consolidated verification run `52893921838` at that exact revision) — with its manifest, digests and build metadata; no installer, signed artifact, package registry entry or update channel exists and acceptance is NOT RUN. *(Corrected 2027-01-01, `DELEGATED_AGENT_REMEDIATION_2027-01-01`: this row previously read "two unsigned source distributions are published", naming `v1.0.0` (tag object `cd41a66e719867bf0ab287bfec2d82cb34292615` at commit `ff791807d560bf997780f740a1fa5927b6fa16d4`, eight assets, published 2026-12-18) beside it. That Release, its tag ref and its eight assets were deleted on 2027-01-01 by an owner-authorized stale sweep, so no user can obtain those bytes any more; `gh api repos/zarc-labs/ZARC-Studio/releases/tags/v1.0.0` answers 404. The recorded identities above are kept because they are the measured publication facts, and `evidence/release-publication-register-2026-12-24.json` keeps them with its dated 2027-01-01 correction.)* *(Corrected again 2027-01-01, `DELEGATED_AGENT_REMEDIATION_2027-01-01`: the run this row cites as live evidence — `52893921838`, "built by the consolidated verification run" — is itself now a deleted hosted record. Re-measured with `gh api repos/zarc-labs/ZARC-Studio/actions/runs/52893921838`, which answers **HTTP 404 Not Found**, so the run's job list, conclusions and artifact endpoints can no longer be read back from the remote and the attribution above is retained as the recorded statement it was, not as a re-checkable link. The reference is kept visible rather than struck. What remains live and re-measurable is the publication itself: `gh api repos/zarc-labs/ZARC-Studio/releases/tags/v6.0.1` answers release id 504873349 with nine assets at tag object `42ddff0cd371856e8a700d5e8a6c1c72c4cbb3f3` and target commit `cf276dbdf77e384fe56d0b38301a620aad84d10b`, and that archive has since been rebuilt from its tag and byte-compared on hosted runners — see the dated correction in `docs/governance/hosted-evidence-loss-2027-01-01.md`, measurement 4 of which records this same 404.)* |

No feature is verified. The published `v6.0.1` artifacts — and the `v1.0.0` artifacts that were published until that Release, tag and asset set were deleted on 2027-01-01 — were unsigned candidates, not accepted releases, and they distribute source only. See evidence/README.md and docs/premium-3d.md.

## Industrial evidence preflight

Use `node tools/qa-release-gate.mjs --industrial ROOT policy.json report.json`
on the corresponding checkout with a separately reviewed policy. This is a
stricter mode of the manifest and artifact byte check. It requires the existing
`studioSha`, `upstreamSha`, provider, toolchain, run and artifact bindings.
Every required check has a policy `kind` and reports positive integer
`executed` and zero `skipped`. All seven kinds must be present.

| Kind | Additional evidence |
| --- | --- |
| register | Current register validation including revision-bound authority |
| applicability | Exact-snapshot upstream ledger validation with reviewed allocations |
| bridge | Paired execution at the pinned revisions |
| delivery | `signatureVerified` and `cleanInstall`, plus `networkDisabled` if policy sets `offlineRequired` |
| bench | Named `benchId`, successful `roundTrip`, matching `unit` and measured `maxError` within the policy limit |
| handset, gpu | Named `device`, hardware rendering (`softwareRasterizer: false`), `fallbackTested`, measured `p95FrameMs` and `peakMiB` inside the policy limits |

Budget values must be supplied by the program. The checker reads the controlled
register, trace and allocation ledger and blocks incomplete decisions. Input
reports are declarations. Verify their link to actual runs and inspect signed
material independently. This mode does not sign packages, approve requirements,
supply devices or perform bench measurements.

For synthetic comparisons pass a third argument to `compareScenarioRuns` or
a fourth to `buildScenarioRegressionPackage`, for example
`{speed:{absolute:0.1,relative:0.02}}`. The allowed difference is the greater
of the absolute threshold in field units and the relative fraction of baseline
magnitude. `numericReview` covers only the requested final fields. The original
exact comparison remains unchanged. Package inspection recomputes both results.
