# Phase R — Professional Documentation Review

Date: 2026-12-12
Reviewer: Internal documentation audit
Scope: All ZARC Studio documentation across audience segments

---

## 1. Documentation Inventory by Audience

### 1.1 Developer Audience

| Document | Purpose | Length | Last verified |
|---|---|---|---|
| `README.md` | Entry point: setup, run commands, dependency notes | 51 lines | 2026-12-12 |
| `docs/decisions.md` | Architecture Decision Records (ADR-STU-001 through 005 plus amendment) | 16 lines | 2026-12-10 |
| `docs/architecture.md` | System boundaries, layering, data flow, project lifecycle, storage candidate | 20 lines | 2026-12-12 |
| `docs/extensions.md` | Extension SDK contract, lifecycle, vendor onboarding | 11 lines | 2026-12-12 |
| `docs/signals.md` | Signal envelope, timing, measurement session, MDF, trigger capture | 51 lines | 2026-12-12 |
| `docs/simulation.md` | Reference dynamics model, provider contract, ECU architecture, SI motion | 23 lines | 2026-12-12 |
| `docs/operations.md` | Development setup, CLI candidate, release process, troubleshooting | 23 lines | 2026-12-12 |
| `docs/premium-3d.md` | Babylon.js viewport increment, asset admission, renderer details, verification | 45 lines | 2026-12-10 |
| `docs/change-control.md` | Baseline and feature change procedures | 17 lines | 2026-12-12 |
| `runtime/README.md` | Runtime bridge profiles, firmware execution, host contract | 80 lines | 2026-12-12 |
| `docs/interoperability.md` | Candidate protocol/format interfaces, admission checklist | 11 lines | 2026-12-12 |

**Total developer-facing documents: 11**

### 1.2 Executive Audience

| Document | Purpose | Length | Last verified |
|---|---|---|---|
| `docs/vision.md` | Mission, scope, stakeholders, outcomes | 9 lines | 2026-12-12 |
| `docs/roadmap.md` | Delivery increments M0–M8, Studio 0.3 candidate, reconciliation checkpoints | 12 lines | 2026-12-12 |
| `docs/competitive-benchmark.md` | Partial competitor review | Not reviewed in detail | — |
| `docs/governance.md` | Authority hierarchy, change control, baseline control, licensing | 16 lines | 2026-12-12 |

**Total executive-facing documents: 4**

### 1.3 OEM / Supplier Engineer Audience

| Document | Purpose | Length | Last verified |
|---|---|---|---|
| `docs/architecture.md` | Boundaries, data flow, interfaces, deployment, enforced layering | 20 lines | 2026-12-12 |
| `docs/signals.md` | Signal envelope, timing, compatibility, measurement session | 51 lines | 2026-12-12 |
| `docs/extensions.md` | SDK contract, vendor onboarding, proprietary support | 11 lines | 2026-12-12 |
| `docs/interoperability.md` | Protocol/format candidates, admission checklist | 11 lines | 2026-12-12 |
| `docs/simulation.md` | Reference model, provider contract, ECU architecture | 23 lines | 2026-12-12 |
| `docs/premium-3d.md` | Asset admission rules, glTF/GLB constraints | 45 lines | 2026-12-10 |

**Total OEM/supplier-facing documents: 6**

### 1.4 Quality Reviewer Audience

| Document | Purpose | Length | Last verified |
|---|---|---|---|
| `docs/features.md` | Feature register with requirement-to-feature-to-test matrix (122 lines) | 122 lines | 2026-12-12 |
| `docs/feature-status.md` | Capability state labels: Planned / Prototype / Verified / Released | 21 lines | 2026-12-12 |
| `docs/requirements.md` | Generated requirements table (71 requirements, 83 lines) | 83 lines | 2026-12-12 |
| `docs/verification.md` | Evidence policy, verdict ladder, gates, performance, browser evidence | 17 lines | 2026-12-12 |
| `docs/change-control.md` | Baseline and feature change procedures | 17 lines | 2026-12-12 |
| `docs/governance.md` | Authority hierarchy, implementation task control, baseline control | 16 lines | 2026-12-12 |

**Total quality-reviewer-facing documents: 6**

### 1.5 Student Audience

| Document | Purpose | Length | Last verified |
|---|---|---|---|
| *None found* | No getting-started guide, tutorial, or student-oriented documentation exists | — | — |

Requirement STU-DOC-001 explicitly mandates "getting-started, user, developer, vendor, operations and verification documentation." This requirement is currently DRAFT / NOT RUN. The directive task DOC-031 ("Create video or interactive tutorial workflows") and QA-020 ("Perform beginner-engineer usability testing") are both uncompleted.

**Total student-facing documents: 0**

### 1.6 Independent Reviewer Audience

| Document | Purpose | Length | Last verified |
|---|---|---|---|
| `docs/governance.md` | Authority hierarchy, change control, baseline control, licensing | 16 lines | 2026-12-12 |
| `docs/verification.md` | Evidence policy, verdict ladder, gates | 17 lines | 2026-12-12 |
| `docs/trust.md` | Trust boundaries, safety, privacy and IP | 9 lines | 2026-12-12 |
| `docs/risks.md` | Risk register (R01–R12) | 19 lines | 2026-12-12 |
| `docs/upstream-baseline.md` | Generated upstream digest and approval state | Not reviewed in detail | — |
| `docs/repository-audit.md` | Upstream reconciliation, feature inventories, technical debt | Not reviewed in detail | — |
| `evidence/README.md` | Internal evidence index | Not reviewed in detail | — |

**Total independent-reviewer-facing documents: 7**

---

## 2. Quality Assessment per Audience

### 2.1 Developer Audience — Rating: ADEQUATE with caveats

**Strengths:**
- `README.md` provides clear run instructions with exact commands and version pins (Node.js 22+, Python 3.10+, Babylon.js 7.54.3).
- Architecture decisions are recorded with ADR identifiers and amendment history.
- `runtime/README.md` is thorough (80 lines) with profile tables, provisioning steps and verification commands.
- `docs/premium-3d.md` documents exact asset admission bounds, verification actually performed, and explicit limitations.
- Enforced layering is machine-checked by `tools/architecture.py` and `architecture/boundaries.json`.

**Weaknesses:**
- No CONTRIBUTING.md or developer onboarding guide exists.
- `docs/operations.md` is minimal (23 lines) — troubleshooting section is a single paragraph.
- No API reference documentation for `core/`, `lab/`, or `services/` modules.
- `docs/extensions.md` references "schemas and examples" without direct file links.
- No error code reference or common failure mode guide.
- Several documents describe outstanding work without clear ownership or timeline.

### 2.2 Executive Audience — Rating: ADEQUATE

**Strengths:**
- `docs/vision.md` concisely states mission, scope, stakeholders and non-goals.
- `docs/roadmap.md` covers M0–M8 increments with explicit scope discipline.
- Reconciliation checkpoint in roadmap honestly addresses the historical directive and explains count discrepancies.
- Governance hierarchy is clearly defined with four authority levels.

**Weaknesses:**
- `docs/vision.md` is only 9 lines — too terse for executive decision-making. No success metrics, timeline estimates, or resource requirements.
- No executive summary document combining vision, status, risks and next steps in one readable format.
- `docs/roadmap.md` M0–M8 descriptions are single-sentence each with no dates, dependencies, or staffing.
- No cost/benefit analysis or ROI documentation.
- `docs/competitive-benchmark.md` is acknowledged as "sourced partial competitor review and unmeasured product targets" — incomplete.

### 2.3 OEM / Supplier Engineer Audience — Rating: PARTIAL

**Strengths:**
- `docs/architecture.md` clearly defines system boundaries, data flow and enforced layering.
- `docs/extensions.md` specifies the vendor onboarding process and proprietary binary model support path.
- `docs/interoperability.md` lists all candidate protocols and formats with an admission checklist.
- Signal envelope specification preserves vendor namespaces and provenance.

**Weaknesses:**
- No OEM integration guide or step-by-step supplier onboarding walkthrough.
- `docs/extensions.md` is only 11 lines — insufficient for a supplier engineer to implement an adapter.
- No interface control document (ICD) for any admitted protocol.
- `docs/interoperability.md` lists many formats (DBC, ARXML, MDF, etc.) but none are qualified beyond DBC definitions.
- No compatibility matrix showing tested vs. planned format support.
- Vendor onboarding section is aspirational — no worked examples or reference implementations.

### 2.4 Quality Reviewer Audience — Rating: STRONG

**Strengths:**
- `docs/features.md` provides a complete 14-feature register with requirement mappings, baseline records and test counts.
- `docs/feature-status.md` uses a four-level state model (Planned / Prototype / Verified / Released) with honest labeling — no feature is Verified or Released.
- `docs/requirements.md` is generated from `requirements/register.json` — 71 requirements with acceptance criteria and verification methods.
- `docs/verification.md` defines a three-level verdict ladder (DRAFT / TESTED / ACCEPTED) with tooling enforcement.
- `docs/change-control.md` documents exact procedures for baseline and feature changes.
- Machine-checked tools (`tools/register.py`, `tools/features.py`, `tools/baseline.py`) prevent documentation drift.

**Weaknesses:**
- 37 of 71 requirements remain DRAFT / NOT RUN.
- No independent test report or third-party audit record exists.
- Evidence is self-declared by the coding agent; no named human reviewer has signed any record.
- `docs/feature-status.md` is only 21 lines — could benefit from more context per capability.
- No test coverage metrics or code quality dashboard.

### 2.5 Student Audience — Rating: ABSENT

**Strengths:**
- `docs/vision.md` mentions "Student: concepts and experiments" as a stakeholder.
- `docs/simulation.md` describes an "educational longitudinal point-mass approximation."
- `docs/experience.md` names a Student workspace preset.

**Weaknesses:**
- **No getting-started guide exists.** A student cannot find a path from "what is ZARC Studio" to "I ran my first experiment."
- No tutorial, walkthrough, or worked example documentation.
- No glossary of automotive engineering terms for learners.
- No installation guide separate from the developer-oriented README.
- STU-DOC-001 explicitly requires getting-started documentation — this is unmet.
- The README assumes familiarity with Node.js, Python, npm, and automotive engineering concepts.

### 2.6 Independent Reviewer Audience — Rating: STRONG

**Strengths:**
- `docs/governance.md` establishes a clear four-level authority hierarchy with the coding agent explicitly unable to sign ACCEPTED.
- `docs/verification.md` distinguishes internal test, external test, physical validation and formal acceptance.
- `docs/trust.md` explicitly states no safety/cybersecurity certification exists.
- `docs/risks.md` lists 12 identified risks with mitigations, all residual state Open.
- Upstream baseline is recorded by digest with PENDING approval state — never described as approved.
- Multiple documents state "NOT RUN," "not accepted," "internal evidence only" — consistent honesty about limitations.

**Weaknesses:**
- No independent reviewer has actually reviewed any document.
- All risk mitigations remain Open with no owners assigned.
- No security audit, penetration test report, or threat model beyond the risk register.
- `docs/trust.md` is only 9 lines — insufficient for a thorough trust analysis.
- No compliance matrix mapping requirements to ISO 26262, ISO/SAE 21434, or UNECE obligations.

---

## 3. Terminology Consistency Check

### 3.1 Verdict / Status Ladders

The project uses **multiple overlapping status systems** that could confuse readers:

| Term | Where used | Meaning |
|---|---|---|
| DRAFT / TESTED / ACCEPTED | Requirements register, verification.md, governance.md | Requirement verdict ladder |
| Planned / Prototype / Verified / Released | feature-status.md | Feature capability state |
| TESTED / IMPLEMENTED / PROPOSED | features.md feature table | Feature state (different from feature-status.md) |
| PENDING | upstream-baseline.json, governance.md | Upstream approval state |
| NOT RUN | evidence records | Evidence has not been executed |
| INTERNAL TEST / INTERNAL REVIEW | evidence column in requirements.md | Evidence source type |

**Issue:** `docs/features.md` uses "TESTED" and "IMPLEMENTED" and "PROPOSED" for feature states, while `docs/feature-status.md` uses "Planned / Prototype / Verified / Released." These are **two different classification systems for closely related concepts.** A reader consulting both documents will be confused about whether a feature is "TESTED" or "Prototype."

**Recommendation:** Add a cross-reference note in each document explaining the mapping between the two systems, or consolidate to a single state model.

### 3.2 "Candidate" vs. "Implementation" vs. "Prototype"

These terms appear interchangeably in several documents:
- `docs/architecture.md`: "Local storage candidate (ARC-007)"
- `docs/feature-status.md`: "Prototype: internal unit tests passed"
- `docs/decisions.md`: "React + TypeScript; Tauri desktop candidate"
- `docs/experience.md`: "development candidate"

The project uses "candidate" to mean "not yet accepted" and "prototype" to mean "implemented with internal evidence only." The distinction is consistent in intent but the vocabulary varies.

### 3.3 "Admitted" vs. "Accepted" vs. "Approved"

- **Admitted**: Used for dependencies, assets, and protocols that pass structural checks.
- **Accepted**: Reserved for the ACCEPTED verdict level requiring named owner approval.
- **Approved**: Used for upstream baseline approval state.

These three terms are distinct but easily confused. A terminology glossary would help all audiences.

### 3.4 "Synthetic" vs. "Virtual" vs. "Illustrative"

- **Synthetic**: Generated data, not from physical sources.
- **Virtual**: Simulated components (virtual ECU).
- **Illustrative**: Visual-only, no engineering claim.

Consistently distinguished in most documents, but `docs/simulation.md` uses "educational" and "reference" as additional qualifiers that overlap.

### 3.5 Consistent Terms (Positive Findings)

- "Upstream ZARC" consistently refers to the separate ZARC project.
- "Studio" consistently refers to this product.
- "Provider" consistently means an external data or simulation source.
- "Project" consistently means a versioned local configuration document.
- "Session" consistently means a runtime identity scoped to a project generation.

---

## 4. Missing Documentation Gaps

### 4.1 Critical Gaps

| Gap | Affected Audience | Requirement | Priority |
|---|---|---|---|
| **No getting-started guide** | Student, new developer | STU-DOC-001 | High |
| **No glossary / terminology page** | All audiences | STU-DOC-001 | High |
| **No CONTRIBUTING.md** | Developer | — | High |
| **No API reference for core modules** | Developer | — | High |
| **No installation troubleshooting guide** | Developer, student | — | Medium |
| **No OEM integration walkthrough** | OEM/supplier engineer | — | Medium |
| **No supplier adapter reference implementation** | OEM/supplier engineer | STU-EXT-008 | Medium |

### 4.2 Moderate Gaps

| Gap | Affected Audience | Requirement | Priority |
|---|---|---|---|
| **No executive summary / one-pager** | Executive | — | Medium |
| **No roadmap with dates or milestones** | Executive | — | Medium |
| **No security audit or threat model** | Independent reviewer | — | Medium |
| **No compliance matrix (ISO 26262, 21434)** | OEM/supplier, independent reviewer | — | Medium |
| **No performance benchmark results** | Developer, quality reviewer | STU-PERF-001/002 | Medium |
| **No accessibility audit results** | Quality reviewer, student | ADR-STU-001 | Medium |
| **No release notes or changelog** | All audiences | STU-GOV-005 | Medium |
| **No error code reference** | Developer | — | Low |
| **No FAQ document** | Student, executive | — | Low |
| **No video or interactive tutorial** | Student | DOC-031 | Low |

### 4.3 Structural Gaps

- **No documentation build or publishing pipeline**: Documents are individual Markdown files with no site generator, search, or navigation beyond the README link list.
- **No documentation versioning**: Documents reflect current state only; no historical versions are preserved for cross-referencing.
- **No documentation testing**: STU-DOC-001 requires "independent walkthrough with recorded results" — this has not been performed.

---

## 5. Outdated Documentation Identification

### 5.1 Potentially Outdated

| Document | Issue | Details |
|---|---|---|
| `docs/decisions.md` ADR-STU-001 | Outstanding items accumulate | Three.js comparison and accessibility review were required before Babylon.js dependency introduction; neither has been completed. The amendment notes this but the original text remains. |
| `docs/decisions.md` ADR-STU-002 | React/TypeScript deferred | The ADR proposes React + TypeScript but the amendment defers it. Both the original and amendment coexist, which could mislead a reader scanning only the original. |
| `docs/operations.md` | Incomplete CLI documentation | Documents `cli/main.mjs` but states "this document does not record a passing run." No update since initial CLI candidate. |
| `docs/roadmap.md` | No date-based progress tracking | M0–M8 increments have no dates. The "Studio 0.3 candidate (M1 partial)" section describes work done but doesn't indicate what percentage of M1 is complete. |
| `docs/risks.md` | All risks remain Open | R01–R12 all show "Open" residual state with no owners. No evidence of periodic risk review. |
| `README.md` | Version references | States "root demonstration is frozen at 0.1.0-draft" and "virtual lab candidate in lab/ is 0.3.0-draft" — accurate as of review date but no mechanism to detect when these become stale. |

### 5.2 Documents That May Mislead

| Document | Risk | Explanation |
|---|---|---|
| `docs/features.md` | State column ambiguity | Uses TESTED/IMPLEMENTED/PROPOSED which differs from feature-status.md's Planned/Prototype/Verified/Released. |
| `docs/experience.md` | Scope creep appearance | Seven increment sections describe development candidates without clearly separating what exists from what is planned. A reader may assume all described features are functional. |
| `docs/signals.md` | Density without navigation | 51 lines covering envelope, timing, measurement, MDF, trigger, replay, Renode import — no table of contents or section anchors. |

### 5.3 Generated Documents at Risk of Drift

| Document | Generator | Drift risk |
|---|---|---|
| `docs/requirements.md` | `tools/register.py` via `--generate` | Low — tooling prevents hand edits |
| `docs/features.md` | `tools/features.py` via `--generate` | Low — tooling prevents hand edits |
| `docs/upstream-baseline.md` | `tools/baseline.py` via `--generate` | Low — tooling prevents hand edits |
| `docs/architecture-boundaries.md` | `tools/architecture.py` | Low — generated from manifest |
| `ZARC_STUDIO_MASTER_TODO.md` | `tools/tasks.py` | Low — generated from task register |
| `docs/studio-progress.md` | `tools/tasks.py` | Low — generated from task register |

---

## 6. Recommended Documentation Improvements

### 6.1 High Priority

1. **Create `docs/getting-started.md`**: A step-by-step guide for a new user to install dependencies, start the server, open the lab, and perform a basic exploration workflow. Target audience: student and new developer. Addresses STU-DOC-001.

2. **Create `docs/glossary.md`**: Define all project-specific terms (admitted, candidate, provider, synthetic, virtual, illustrative, verdict ladder levels, gate numbers). Cross-reference between documents. Addresses terminology confusion identified in Section 3.

3. **Create `CONTRIBUTING.md`**: Developer onboarding with branch naming, PR process, test requirements, evidence recording, and documentation generation instructions. Addresses the absent developer workflow guide.

4. **Consolidate feature state labels**: Add a mapping note between `docs/features.md` (TESTED/IMPLEMENTED/PROPOSED) and `docs/feature-status.md` (Planned/Prototype/Verified/Released) so readers can reconcile the two systems.

5. **Add section navigation to long documents**: `docs/signals.md` (51 lines), `docs/features.md` (122 lines), `docs/requirements.md` (83 lines), and `docs/experience.md` (39 lines with seven increment sections) need tables of contents or anchor links.

### 6.2 Medium Priority

6. **Create `docs/executive-summary.md`**: A one-page document combining vision, current status, key risks, and next milestones. Extract from existing documents but present in executive-readable format.

7. **Expand `docs/operations.md` troubleshooting**: Add common error scenarios, diagnostic commands, and resolution steps. Current troubleshooting is a single paragraph.

8. **Create `docs/api-reference.md` or per-module README files**: Document the public API of `core/`, `lab/`, and `services/` modules for developer reference.

9. **Expand `docs/trust.md`**: Current 9 lines are insufficient. Add a threat model outline, data flow trust boundaries diagram, and explicit statement of what is and is not protected.

10. **Add dates to roadmap milestones**: `docs/roadmap.md` M0–M8 increments need target dates or actual completion dates for progress tracking.

11. **Create `docs/compliance-matrix.md`**: Map applicable ISO 26262, ISO/SAE 21434, SOTIF and UNECE obligations to Studio requirements. Addresses the gap for OEM/supplier and independent reviewer audiences.

12. **Assign risk owners**: `docs/risks.md` R01–R12 all remain Open with no owners. Each risk needs a named responsible party and a review date.

### 6.3 Low Priority

13. **Create `docs/faq.md`**: Frequently asked questions for each audience segment.

14. **Add a changelog**: `CHANGELOG.md` following Keep a Changelog format, even if initially sparse.

15. **Create video or interactive tutorial**: Addresses directive task DOC-031. Low priority because it requires working features first.

16. **Perform documentation walkthrough testing**: STU-DOC-001 requires "independent walkthrough with recorded results." Have someone unfamiliar with the project follow the documentation and record where they get stuck.

17. **Consider a documentation site generator**: Replace the flat Markdown structure with a searchable site (e.g., MkDocs, Docusaurus) as the document count grows.

### 6.4 Documentation Quality Metrics

| Metric | Current | Target |
|---|---|---|
| Total documents reviewed | 20+ | — |
| Documents with generation tooling | 6 | 6 (maintain) |
| Requirements at TESTED | 34 of 71 | Increase toward 71 |
| Requirements at ACCEPTED | 0 of 71 | Requires named owner |
| Feature states with test evidence | 11 of 14 | 14 of 14 |
| Getting-started guide | Missing | Present |
| Glossary | Missing | Present |
| CONTRIBUTING.md | Missing | Present |
| Terminology cross-references | Missing | Present |
| Documents with TOC | 0 of 20+ | All documents >30 lines |

---

## Summary

ZARC Studio documentation is **strong on governance, verification and honest limitation disclosure**. The machine-checked generation pipeline prevents drift between code and requirements. The verdict ladder and evidence separation are well-documented and consistently applied.

The primary gaps are:
1. **No student/onboarding documentation** — STU-DOC-001 is unmet.
2. **Terminology fragmentation** — multiple overlapping status systems without cross-references.
3. **Executive documentation is too terse** — vision and roadmap need expansion for decision-making.
4. **OEM/supplier documentation is aspirational** — lists what will be supported but provides no implementation guides.
5. **Long documents lack navigation** — no tables of contents in documents over 30 lines.

The documentation culture is healthy: claims are honest, limitations are explicit, and generated documents cannot drift from their sources. The next phase should focus on accessibility for new audiences (students, suppliers, executives) while maintaining the verification rigor already established.
