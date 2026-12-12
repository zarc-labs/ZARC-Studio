# Standards Applicability Matrix — Phase L

Phase L deliverable. Produced 2026-12-12. Supersedes no prior register entry; this is a candidate research matrix, not an approved applicability decision, conformance claim, normative interpretation or certification record.

## Scope and methodology

This matrix consolidates every standard, format and interface referenced by the Studio task register (`requirements/tasks.json` STD-001 through STD-040), the Agent 06 standards disposition (`docs/agent06-standards.md`), the controlled applicability register (`requirements/standards-applicability.json`) and the interoperability guidance (`docs/interoperability.md`). For each entry it records:

1. **Applicable scope** — where and how the standard is relevant to Studio.
2. **Edition** — the normative edition under review; `NOT_SELECTED` where no edition has been pinned.
3. **Supported features** — what Studio can demonstrably handle today, with implementation and test references.
4. **Unsupported features** — explicit limitations, refused constructs and open admission gates.
5. **Evidence** — internal test vectors, evidence records and their boundaries.
6. **Verification method** — how the candidate capability was or should be verified.
7. **Licensing** — rights, provenance and IP constraints for the standard and any fixtures.
8. **Outstanding qualification** — what remains before any conformance or acceptance claim.

No row promotes a task verdict, requirement status or feature label. All capability levels below are candidate and internally focused unless explicitly stated otherwise.

### Capability level key

| Level | Meaning |
|---|---|
| NONE | No implementation, profile or evidence exists. |
| METADATA_ONLY | Bounded header/identifier inspection only; no engineering content. |
| LIMITED_PROFILE | A deliberately narrow, project-defined subset with explicit refusals. |
| PARTIAL | Multiple profile capabilities demonstrated but not full standard scope. |
| FULL | Not claimed for any entry in this matrix. |

---

## 1. Functional safety and lifecycle standards

### 1.1 ISO 26262 — Road vehicles — Functional safety

| Field | Entry |
|---|---|
| Register | STD-001 |
| Scope | Functional safety lifecycle for series-production vehicles; item definition, hazard analysis, safety goals, ASIL decomposition, safety case and evidence. Studio may review and organise safety artefacts but does not perform safety assessment or claim ASIL compliance. |
| Edition | 2018 published baseline; edition selection pending (`NOT_SELECTED`). Parts 1–12. |
| Supported features | None. Studio provides project organisation and requirements registers that could host safety artefacts, but no safety-specific parsing, validation or lifecycle automation exists. |
| Unsupported features | All: hazard analysis and risk assessment (HARA), item definition, ASIL decomposition, safety case compilation, FMEDA, safety validation, confirmation review, tool qualification (Part 8 Cl. 11). |
| Evidence | None. |
| Verification method | Review required against approved process and qualified safety assessor. |
| Licensing | ISO standards are copyrighted; reproduction of normative text is not permitted. Studio references public catalogue URLs only. |
| Outstanding qualification | Item definition scope, ASIL allocation, independent safety assessment, approved evidence chain, tool qualification under Part 8. |

### 1.2 ISO/SAE 21434 — Road vehicles — Cybersecurity engineering

| Field | Entry |
|---|---|
| Register | STD-002 |
| Scope | Cybersecurity engineering lifecycle across concept, development, production, operation and decommissioning. Studio may organise cybersecurity requirements and traceability but performs no TARA, no risk assessment and no cybersecurity qualification. |
| Edition | ISO/SAE 21434:2021 (`NOT_SELECTED` as normative pin). |
| Supported features | None. Requirements registers and trace model can host cybersecurity items, but no cybersecurity-specific capability exists. |
| Unsupported features | All: threat analysis and risk assessment (TARA), cybersecurity goals, concept development, validation, monitoring, independent cybersecurity assessment. |
| Evidence | None. |
| Verification method | Review against approved cybersecurity process and independent assessor. |
| Licensing | ISO/SAE copyrighted standard. |
| Outstanding qualification | TARA scope, cybersecurity case, independent assessment, live discovery capability. |

### 1.3 ISO 24089 — Road vehicles — Software update engineering

| Field | Entry |
|---|---|
| Register | Related to STD-009 (UNECE R156) |
| Scope | Software update management system (SUMS) and over-the-air update engineering for series vehicles. Studio has no update delivery, packaging or type-approval capability. |
| Edition | ISO 24089:2023 (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: update campaign management, update package verification, rollback validation, SUMS process. |
| Evidence | None. |
| Verification method | Type-approval context and regulatory scope assessment required. |
| Licensing | ISO copyrighted standard. |
| Outstanding qualification | Complete — no implementation or profile exists. |

### 1.4 ISO 21448 — Safety of the Intended Functionality (SOTIF)

| Field | Entry |
|---|---|
| Register | STD-003 |
| Scope | SOTIF for ADAS and AD functions; scenario-based safety validation, known/unknown unsafe limitations, trigger conditions. Studio has simulation scenario infrastructure but makes no scenario adequacy or SOTIF qualification claim. |
| Edition | ISO 21448:2022 (`NOT_SELECTED`). |
| Supported features | Deterministic fixed-step simulation (STU-SIM-004, internal tests) can generate scenario stimuli. OpenDRIVE/OpenSCENARIO metadata inspection exists (STD-026, STD-027) but only for header/structure triage. |
| Unsupported features | All SOTIF-specific: scenario adequacy assessment, trigger condition identification, known/unknown limitation analysis, SOTIF validation, acceptance criteria. |
| Evidence | Simulation determinism evidence (`evidence/node-tests.txt`); no SOTIF-specific evidence. |
| Verification method | Independent safety review and scenario adequacy validation required. |
| Licensing | ISO copyrighted standard. |
| Outstanding qualification | Scenario catalogue, trigger identification, independent SOTIF assessment. |

### 1.5 Automotive SPICE — Process assessment model

| Field | Entry |
|---|---|
| Register | STD-007 |
| Scope | Process capability assessment for automotive software development. Studio's requirements register, trace model and evidence ladder are process-supporting artefacts but do not constitute an assessment. |
| Edition | VDA QMC Automotive SPICE publication catalogue; version `NOT_SELECTED` (4.0 under review). |
| Supported features | Machine-readable requirements register (`requirements/register.json`), generated publication (`docs/requirements.md`), evidence records (`requirements/evidence.json`), authority records (`requirements/authority.json`), task trace (`requirements/tasks.json`). These map to SYS.2–SYS.5, SWE.1–SWE.6, SUP.8, MAN.3 process areas in principle, but no assessment has been performed. |
| Unsupported features | All: formal process assessment, capability level determination, assessor qualification, base practice attribution, work product evaluation against process-specific attributes. |
| Evidence | Internal requirement and evidence records exist but are not assessed against A-Splice. |
| Verification method | Agreed scope, qualified assessor and independent assessment required. |
| Licensing | VDA QMC published model; assessment requires licensed assessor. |
| Outstanding qualification | Assessment scope agreement, qualified assessor, independent assessment execution. |

### 1.6 ISO/IEC/IEEE 15288 — Systems life cycle processes

| Field | Entry |
|---|---|
| Register | STD-004 |
| Scope | Systems engineering lifecycle process framework. Studio's architecture model, project lifecycle and requirements register are supporting artefacts. |
| Edition | ISO/IEC/IEEE 15288:2023 (`NOT_SELECTED`). |
| Supported features | Project lifecycle (create, open, export, session reset), architecture topology model, requirements register with evidence ladder. |
| Unsupported features | All process conformity claims; agreement, organisational project-enabling, technical management, technical processes against approved evidence. |
| Evidence | Internal tests for project lifecycle and architecture; no systems engineering process assessment. |
| Verification method | Assess against approved process and evidence mapping. |
| Licensing | ISO/IEC/IEEE copyrighted. |
| Outstanding qualification | Process-to-artefact mapping, approved evidence, independent assessment. |

### 1.7 ISO/IEC/IEEE 12207 — Software life cycle processes

| Field | Entry |
|---|---|
| Register | STD-005 |
| Scope | Software development, maintenance and quality processes. Studio's development workflow, test infrastructure and evidence ladder are supporting artefacts. |
| Edition | ISO/IEC/IEEE 12207:2026 (`NOT_SELECTED`). |
| Supported features | Node.js test infrastructure, evidence records, generated boundary and publication verification. |
| Unsupported features | All software process conformity claims. |
| Evidence | Internal test evidence; no process assessment. |
| Verification method | Edition and process assessment scope must be agreed. |
| Licensing | ISO/IEC/IEEE copyrighted. |
| Outstanding qualification | Process scope agreement, edition pin, independent assessment. |

### 1.8 ISO/IEC/IEEE 29148 — Requirements engineering

| Field | Entry |
|---|---|
| Register | STD-006 |
| Scope | Requirements engineering process and artefact conformance. Studio's controlled register, evidence ladder and generated publication are requirements artefacts. |
| Edition | ISO/IEC/IEEE 29148:2018 (`NOT_SELECTED`). |
| Supported features | Machine-readable register with stable IDs, verification methods, evidence states and authority records. Generated publication derived from register. |
| Unsupported features | Conformity claim — controlled registers alone do not prove process conformance. |
| Evidence | Internal evidence records for 34 of 71 requirements; none accepted. |
| Verification method | Process conformance assessment against approved evidence. |
| Licensing | ISO/IEC/IEEE copyrighted. |
| Outstanding qualification | Process conformance assessment, approved evidence chain. |

---

## 2. Cybersecurity and regulatory standards

### 2.1 UNECE R155 — Cybersecurity and CSMS

| Field | Entry |
|---|---|
| Register | STD-008 |
| Scope | Regulatory cybersecurity management system for vehicle type approval. Studio has no CSMS, live discovery or type-approval capability. |
| Edition | UN Regulation No. 155 (latest amendment; `NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: CSMS, type-approval, cybersecurity monitoring, incident response. |
| Evidence | None. |
| Verification method | Applicability depends on vehicle type approval, jurisdiction and role. |
| Licensing | UN regulation; public text. |
| Outstanding qualification | Complete — no implementation exists. |

### 2.2 UNECE R156 — Software updates and SUMS

| Field | Entry |
|---|---|
| Register | STD-009 |
| Scope | Regulatory software update management system for vehicle type approval. Studio has no update packaging, delivery or SUMS capability. |
| Edition | UN Regulation No. 156 (latest amendment; `NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: SUMS, type-approval, update campaign management, software identification. |
| Evidence | None. |
| Verification method | Applicability depends on type approval, jurisdiction and role. |
| Licensing | UN regulation; public text. |
| Outstanding qualification | Complete — no implementation exists. |

---

## 3. AUTOSAR platform standards

### 3.1 AUTOSAR Classic Platform

| Field | Entry |
|---|---|
| Register | STD-018 |
| Scope | Classic Platform ARXML model exchange for ECU configuration, software composition and communication matrix. Studio can recognise ARXML namespace markers but cannot parse, import or export Classic Platform content. |
| Edition | AUTOSAR Classic release catalogue; release `NOT_SELECTED` (R22-11 and R23-11 under review). Licensed schema required. |
| Supported features | XML namespace marker recognition via `tools/standards-xml.py` — identifies ARXML namespace presence as metadata triage only. |
| Unsupported features | All: schema validation, software composition import, communication matrix extraction, ECU configuration, runnable mapping, port connection, full ARXML grammar for any release. |
| Evidence | XML metadata test fixtures (`tests/agent06-xml-metadata.test.mjs`). |
| Verification method | Run `node --test tests/agent06-xml-metadata.test.mjs`; namespace triage is not schema validation or platform interoperability. |
| Licensing | AUTOSAR standards require membership or licence agreement; schema files are not redistributed. No licensed schema has been admitted. |
| Outstanding qualification | Exact release pin, licensed schema acquisition, independent ARXML fixtures, full parser admission. |

### 3.2 AUTOSAR Adaptive Platform

| Field | Entry |
|---|---|
| Register | STD-019 |
| Scope | Adaptive Platform ARXML model exchange for service-oriented architecture, manifest and communication definition. Studio can recognise ARXML namespace markers but cannot parse Adaptive content. |
| Edition | AUTOSAR Adaptive release catalogue; release `NOT_SELECTED` (R22-11 and R23-11 under review). Licensed schema required. |
| Supported features | XML namespace marker recognition via `tools/standards-xml.py` — same triage as Classic, cannot distinguish platform-specific semantics. |
| Unsupported features | All: schema validation, service interface definition, manifest parsing, communication management, state management, full Adaptive grammar. |
| Evidence | XML metadata test fixtures (`tests/agent06-xml-metadata.test.mjs`). |
| Verification method | Same as Classic; namespace triage is not Adaptive model interoperability. |
| Licensing | AUTOSAR licence required; no licensed schema admitted. |
| Outstanding qualification | Exact release pin, licensed schema, independent fixtures, full parser. |

---

## 4. POSIX, MISRA and coding standards

### 4.1 POSIX (IEEE Std 1003.1)

| Field | Entry |
|---|---|
| Register | STD-017 |
| Scope | Portable operating system interface for Node.js runtime and Python tooling. Studio runs on Windows (primary), Linux and macOS; POSIX API usage is implicit through Node.js and Python abstractions. |
| Edition | IEEE Std 1003.1 / POSIX Issue 8 (`NOT_SELECTED`). |
| Supported features | Node.js 22.x and Python 3.13.x provide POSIX-compatible abstractions on Linux/macOS. Windows compatibility is via Win32 API or POSIX emulation layers. |
| Unsupported features | No POSIX conformity claim. No systematic API audit against POSIX.1-2024. No real-time POSIX (p1003.13) assessment. |
| Evidence | Node tests pass on Windows; Linux/macOS CI workflows exist (`.github/workflows/verify.yml`). |
| Verification method | Evaluate against pinned operating systems and supported API subsets. |
| Licensing | IEEE standard; POSIX is a conformance mark. |
| Outstanding qualification | Supported OS matrix, API subset audit, POSIX conformity decision. |

### 4.2 MISRA C / MISRA C++

| Field | Entry |
|---|---|
| Register | Not directly registered; relevant to STD-005 (software lifecycle) and AUTOSAR Classic (STD-018) where C/C++ ECU code is in scope. |
| Scope | Coding guidelines for safety-critical C and C++ in embedded automotive ECU software. Studio does not generate, analyse or lint ECU C/C++ code. |
| Edition | MISRA C:2023 (3rd ed., 2nd amendment); MISRA C++:2023 (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: MISRA rule checking, compliance scanning, deviation management. Studio's JavaScript/Python codebase is not in MISRA scope. |
| Evidence | None. |
| Verification method | Separate tool qualification required for any ECU code analysis. |
| Licensing | MISRA guidelines are copyrighted; compliance tools require licences. |
| Outstanding qualification | Complete — not applicable to Studio's own codebase; ECU code analysis is out of scope. |

---

## 5. COVESA Vehicle Signal Specification

### 5.1 COVESA VSS

| Field | Entry |
|---|---|
| Register | STD-033 |
| Scope | Standardised vehicle signal taxonomy for semantic mapping of communication definitions to vehicle-level paths. Studio supports a project-defined flat catalogue format, not official VSS trees. |
| Edition | COVESA VSS release catalogue; version `NOT_SELECTED`. No official VSS catalogue is bundled or validated. |
| Supported features | **Import**: `importVssFlatCatalog(text)` in `lab/standards-inventory.mjs` accepts the project-defined `zarc-studio.vss-flat/1` envelope — a bounded already-flattened list of caller-declared Vehicle paths, data types and explicit units. **Semantic mapping**: `validateSemanticMapping(input)` in `lab/dbc-profile.mjs` verifies explicit typed/unit-preserving one-to-one relationships between source IDs and Vehicle-prefixed semantic paths with unmapped entry reporting. **Export**: `exportComponentInventory` in `lab/standards-inventory.mjs` can emit SPDX 2.3 and CycloneDX 1.5 component inventories referencing VSS-sourced components. |
| Unsupported features | Official VSS tree parsing, release/digest validation, nested tree structures, unit inheritance, type widening, 64-bit integers, arrays, VSS tool chain interoperability. Integer signedness/width and float width are lost in the flat profile. |
| Evidence | 23 focused check groups in `tests/agent06-standards-inventory.test.mjs`; semantic mapping checks in `tests/agent06-interoperability.test.mjs` (56 total groups including DBC). Synthetic fixtures only — no official VSS catalogue used. |
| Verification method | `node --test tests/agent06-standards-inventory.test.mjs tests/agent06-interoperability.test.mjs`. Internal focused evidence; not independent standards conformance. |
| Licensing | COVESA VSS is published under open terms; Studio does not redistribute VSS content. The synthetic fixture uses invented paths; no official catalogue is implied. |
| Outstanding qualification | Official VSS catalogue/version pin, release digest validation, full tree import, independent VSS interoperability (SDV-008). |

---

## 6. ASAM standards

### 6.1 ASAM MDF (Measurement Data Format)

| Field | Entry |
|---|---|
| Register | STD-020 |
| Scope | Measurement data file format for calibration and measurement. Studio supports metadata inspection and a separate bounded MDF 4.10 numeric projection, not full MDF import/export. |
| Edition | ASAM MDF catalogue; version `NOT_SELECTED`. MDF 3.x and 4.x identification supported; MDF 4.10 numeric projection exists separately. |
| Supported features | **Metadata**: `inspectLegacyFormat(input, "MDF")` in `lab/legacy-format-metadata.mjs` reads the 64-byte identification block — MDF marker and declared 3.x/4.x version string. No data block or channel interpretation. **Python projection**: `tools/measurement_mdf.py` provides a bounded MDF 4.10 numeric projection (separate from the JS metadata reader). |
| Unsupported features | Full MDF import/export, channel group/channel hierarchy, data block decompression, attachment handling, bus logging channels, arbitrary release admission. |
| Evidence | Legacy format metadata tests (`tests/agent06-legacy-formats.test.mjs`); Python MDF tests (`tests/test_measurement_mdf.py`). |
| Verification method | `node --test tests/agent06-legacy-formats.test.mjs`; `python3 -m pytest tests/test_measurement_mdf.py`. Metadata-only; not full MDF conformance. |
| Licensing | ASAM standards require membership or licence; no ASAM schema or fixture has been admitted. |
| Outstanding qualification | Exact MDF release pin, ASAM licence, independent MDF fixtures, full import/export admission. |

### 6.2 ASAM XIL (Test Interface Standard)

| Field | Entry |
|---|---|
| Register | STD-024 |
| Scope | Standardised test service interfaces for SIL, MIL, HIL and test automation. Studio's test infrastructure is Node.js-based; no XIL service interface exists. |
| Edition | ASAM XIL catalogue; version `NOT_SELECTED`. |
| Supported features | None. |
| Unsupported features | All: XIL service interface, test automation adapter, provider-specific bindings. |
| Evidence | None. |
| Verification method | Select version and test provider; independent fixtures required. |
| Licensing | ASAM licence required. |
| Outstanding qualification | Version pin, provider selection, independent fixture acquisition, adapter implementation. |

### 6.3 ASAM ODX (Open Diagnostic data eXchange)

| Field | Entry |
|---|---|
| Register | STD-023 |
| Scope | Diagnostic communication definitions for ECU service description exchange. Studio supports bounded ODX XML metadata inspection and a separate bounded DTC projection. |
| Edition | ASAM MCD-2 D catalogue; ODX 2.2.0 DTC projection exists. Full ODX version `NOT_SELECTED`. |
| Supported features | **Metadata**: `tools/standards-xml.py` recognises ODX model-version markers as XML metadata triage. **DTC projection**: `diagnostics/odx_metadata.py` provides bounded ODX 2.2.0 diagnostic trouble code metadata extraction. |
| Unsupported features | Full ODX diagnostic model, service parameter definitions, ECU variant handling, diagnostic session management, executable diagnostic commands. |
| Evidence | XML metadata tests (`tests/agent06-xml-metadata.test.mjs`); ODX DTC tests (`tests/diagnostic-odx.test.mjs`). |
| Verification method | `node --test tests/agent06-xml-metadata.test.mjs tests/diagnostic-odx.test.mjs`. Metadata and bounded DTC only. |
| Licensing | ASAM licence required; no licensed ODX fixture admitted. |
| Outstanding qualification | Full ODX profile, legal fixture acquisition, diagnostic model import. |

### 6.4 ASAM OpenDRIVE

| Field | Entry |
|---|---|
| Register | STD-026 |
| Scope | Road network description for driving simulation environments. Studio supports bounded straight reference-line road segment inspection for versions 1.6–1.8. |
| Edition | ASAM OpenDRIVE 1.6/1.7/1.8 header inspection; full version `NOT_SELECTED`. |
| Supported features | **Content projection**: `python3 tools/standards-xml.py --content < authorized.xml` projects straight reference-line road segments with declared distance continuity and matching road length for OpenDRIVE 1.6/1.7/1.8. |
| Unsupported features | Lane topology, junction modelling, arcs, spirals, elevation profiles, coordinate continuity, georeference, signal/object placement, full schema validation, export. |
| Evidence | XML projection fixtures in `tests/agent06-xml-metadata.test.mjs` (14 new fixtures including 10 refusal vectors). |
| Verification method | `python3 tools/standards-xml.py --content < authorized.xml` with bounded test fixtures. Local Node 22.16.0/Python 3.13.5. |
| Licensing | ASAM licence required; no licensed schema admitted. |
| Outstanding qualification | Full lane/scenario semantics, schema validation, independent fixtures, georeference claims. |

### 6.5 ASAM OpenSCENARIO

| Field | Entry |
|---|---|
| Register | STD-027 |
| Scope | Scenario description language for driving simulation. Studio supports XML header metadata inspection only. |
| Edition | ASAM OpenSCENARIO catalogue; version `NOT_SELECTED`. |
| Supported features | **Metadata**: `tools/standards-xml.py` recognises OpenSCENARIO XML header version markers. |
| Unsupported features | All scenario content: story/actions, catalogs, entities, routes, traffic, scenario execution, full schema validation. |
| Evidence | XML metadata test fixtures (`tests/agent06-xml-metadata.test.mjs`). |
| Verification method | `python3 tools/standards-xml.py < authorized.xml`. Header inspection only. |
| Licensing | ASAM licence required. |
| Outstanding qualification | Scenario content exchange, execution, schema validation, independent fixtures. |

### 6.6 ASAM OSI (Open Simulation Interface)

| Field | Entry |
|---|---|
| Register | STD-028 |
| Scope | Standardised simulation environment interface for sensor model and environment data exchange. Studio has no OSI implementation. |
| Edition | ASAM OSI catalogue; version `NOT_SELECTED`. |
| Supported features | None. |
| Unsupported features | All: OSI message definitions, ground truth, sensor input, traffic interface, full schema. |
| Evidence | None. |
| Verification method | Select schema/version and independent provider fixtures. |
| Licensing | ASAM licence required. |
| Outstanding qualification | Schema version pin, provider selection, protobuf/gRPC admission, independent fixtures. |

---

## 7. Simulation and model exchange standards

### 7.1 FMI (Functional Mock-up Interface)

| Field | Entry |
|---|---|
| Register | STD-029 |
| Scope | Standard for tool-independent exchange of simulation models. Studio supports bounded FMI 2.0/3.0 model-description scalar metadata inspection; no FMU execution. |
| Edition | FMI 2.0 and 3.0 model-description inspection; full version `NOT_SELECTED`. Reference: https://fmi-standard.org/docs/main/ |
| Supported features | **Content projection**: `python3 tools/standards-xml.py --content < authorized.xml` extracts FMI 2.0/3.0 scalar model-variable names, value references, explicit units/types/causality/variability and lexical start attributes. |
| Unsupported features | FMU execution, model exchange, co-simulation, array variables, unit inheritance, alias resolution, default value computation, structured types, FMU packaging (.fmu archive), full schema validation. |
| Evidence | XML projection fixtures in `tests/agent06-xml-metadata.test.mjs`. |
| Verification method | `python3 tools/standards-xml.py --content < authorized.xml`. Metadata projection only; not FMU execution. |
| Licensing | FMI standard is publicly specified; no FMU binary or licensed schema admitted. |
| Outstanding qualification | Executable FMU provider admission, full model import, co-simulation evaluation, independent fixtures. |

### 7.2 ReqIF (Requirements Interchange Format)

| Field | Entry |
|---|---|
| Register | STD-030 |
| Scope | OMG-standardised requirements data exchange format. Studio supports a canonical project-specific ReqIF profile and bounded string-attribute XML projection. |
| Edition | OMG ReqIF 1.2 reference (https://www.omg.org/spec/ReqIF/1.2/); full schema version `NOT_SELECTED`. |
| Supported features | **Import**: `requirements/reqif.mjs` provides Studio canonical ReqIF project profile import. **Content projection**: `tools/standards-xml.py --content` extracts string-valued specification objects with explicit object/type/attribute references and declared string-length limits. **Export**: bounded ReqIF export from the canonical project profile. **Round-trip**: canonical profile round-trip preserves the normalised model. |
| Unsupported features | Hierarchy, rich text, external object relations, full OMG schema validation, ReqIF export from arbitrary sources, loss semantics for non-string attributes, cross-document references. |
| Evidence | XML metadata tests (`tests/agent06-xml-metadata.test.mjs`); requirements exchange tests (`tests/requirements-exchange.test.mjs`). |
| Verification method | `node --test tests/agent06-xml-metadata.test.mjs tests/requirements-exchange.test.mjs`. Canonical profile only. |
| Licensing | OMG specification is publicly available; no licensed schema admitted. |
| Outstanding qualification | Full ReqIF schema validation, external tool interoperability, loss semantics, independent comparison. |

---

## 8. Communication definition formats

### 8.1 DBC (CAN Database)

| Field | Entry |
|---|---|
| Register | STD-010 (related to ISO 11898 family) |
| Scope | CAN/CAN FD network definition exchange. Studio supports a deliberately narrow project-defined DBC subset (`zarc-studio.dbc-classic-le/1`), not general DBC. |
| Edition | Project-defined profile `zarc-studio.dbc-classic-le/1`; not an external standards revision. Related to ISO 11898 family (part 1:2024 reference; `NOT_SELECTED`). |
| Supported features | **Import**: `parseDbcProfile(text)` in `lab/dbc-profile.mjs` — normalised versioned definition model for 11-bit standard IDs, 1–8 byte messages, Intel little-endian signed/unsigned signals with factor/offset/min/max/unit, declared senders/receivers. **Export**: `exportDbcProfile(model)` — serializes canonical AST, revalidates, preserves normalised model (not original formatting). **Validation**: `validateSemanticMapping(input)` — typed one-to-one signal-to-semantic-path mapping. **Limits**: 262,144 ASCII chars, 4,096 lines, 128 nodes/messages, 512 signals. |
| Unsupported features | Extended (29-bit) IDs, CAN FD lengths, Motorola byte order, multiplexing, value tables, attributes, comments, non-empty namespace/bit timing declarations, duplicate identities, overlap, unknown records, non-ASCII text. |
| Evidence | 33 focused check groups in `tests/agent06-interoperability.test.mjs` including positive, refusal and round-trip vectors. |
| Verification method | `node --test tests/agent06-interoperability.test.mjs`. Internal focused evidence; not independent parser comparison. |
| Licensing | DBC format is a de facto standard (Vector Informatik); no proprietary dataset or licensed tool is redistributed. |
| Outstanding qualification | Independent parser comparison (STD-038), general DBC compatibility, physical CAN qualification. |

### 8.2 LDF (LIN Description File)

| Field | Entry |
|---|---|
| Register | STD-014 (related to LIN standards) |
| Scope | LIN network definition exchange. Studio supports a bounded unconditional LIN 2.0–2.2 definition subset. |
| Edition | Project-defined profile `zarc-studio.ldf-unconditional/1`; LIN 2.0–2.2. Related to ISO 17987 LIN family (`NOT_SELECTED`). |
| Supported features | **Import**: `parseLdfProfile(text)` in `lab/legacy-format-metadata.mjs` — master/slave node list, timing header (time base, jitter), bounded scalar signals, publisher/subscriber, unconditional frames, bit placements. **Export**: `exportLdfProfile(model)` — normalised round-trip. **Limits**: 512 signals, 60 frames, 64 slaves, 24,000 tokens. |
| Unsupported features | Schedules, diagnostic/event-triggered/sporadic frames, signal arrays, encodings, comments, runtime communication, full LDF grammar. |
| Evidence | 18 focused LDF check groups in `tests/agent06-legacy-formats.test.mjs`. |
| Verification method | `node --test tests/agent06-legacy-formats.test.mjs`. Internal focused evidence. |
| Licensing | LDF is a de facto standard; no proprietary dataset redistributed. |
| Outstanding qualification | Full LDF grammar, independent comparison, LIN protocol conformance. |

### 8.3 FIBEX (Field Bus Exchange Format)

| Field | Entry |
|---|---|
| Register | Related to NET-035 (additional exchange backlog in `docs/agent06-standards.md`) |
| Scope | XML-based field bus description for multi-bus network modelling. Studio supports metadata triage only. |
| Edition | FIBEX catalogue; version `NOT_SELECTED`. |
| Supported features | **Metadata**: `tools/standards-xml.py` recognises FIBEX namespace and version markers as XML metadata triage. |
| Unsupported features | All content: signal definitions, frame structures, ECU mappings, multi-bus topology, full schema validation. |
| Evidence | XML metadata test fixtures (`tests/agent06-xml-metadata.test.mjs`). |
| Verification method | `python3 tools/standards-xml.py < authorized.xml`. Metadata triage only. |
| Licensing | ASAM/ISO licence may apply; no licensed schema admitted. |
| Outstanding qualification | Full FIBEX profile, schema validation, independent fixtures. |

### 8.4 ARXML (AUTOSAR XML)

| Field | Entry |
|---|---|
| Register | STD-018, STD-019 (see Section 3) |
| Scope | Covered under AUTOSAR Classic (3.1) and Adaptive (3.2). |
| Note | ARXML is the common XML format for both AUTOSAR platforms; see Section 3 for full entry. |

---

## 9. Network and diagnostic protocol families

### 9.1 ISO 11898 — CAN/CAN FD

| Field | Entry |
|---|---|
| Register | STD-010 |
| Scope | CAN and CAN FD data link layer and physical signalling. Studio's DBC subset is a definition exchange profile, not a CAN protocol implementation. |
| Edition | ISO 11898 family; part 1:2024 reference (`NOT_SELECTED`). |
| Supported features | DBC definition subset (see Section 8.1). |
| Unsupported features | CAN protocol implementation, physical transmission, bus monitoring, traffic decoding, CAN FD bit timing. |
| Evidence | DBC test vectors only. |
| Verification method | DBC profile tests; no CAN protocol conformance assessment. |
| Licensing | ISO copyrighted. |
| Outstanding qualification | CAN protocol scope decision, physical bus qualification. |

### 9.2 ISO 14229 — Unified Diagnostic Services (UDS)

| Field | Entry |
|---|---|
| Register | STD-011 |
| Scope | Application-layer diagnostic services for ECU communication. Studio has no live diagnostic capability. |
| Edition | ISO 14229 family; part 2:2021 reference (`NOT_SELECTED`). |
| Supported features | None. ODX metadata (STD-023) covers diagnostic data exchange, not live UDS. |
| Unsupported features | All: UDS service implementation, session management, security access, routine control, live diagnostic communication. |
| Evidence | None. |
| Verification method | Select UDS service/profile and authorized provider; no live diagnostic qualification. |
| Licensing | ISO copyrighted. |
| Outstanding qualification | Service profile selection, authorized provider, isolated test environment. |

### 9.3 ISO 13400 — DoIP (Diagnostics over Internet Protocol)

| Field | Entry |
|---|---|
| Register | STD-012 |
| Scope | Diagnostic communication over IP transport. Studio has no DoIP implementation. |
| Edition | ISO 13400 family (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: DoIP transport, vehicle identification, routing activation, diagnostic session over IP. |
| Evidence | None. |
| Verification method | DoIP version, provider and authorized transport fixtures required. |
| Licensing | ISO copyrighted. |
| Outstanding qualification | Complete — no implementation exists. |

### 9.4 ISO 15765 — CAN diagnostic transport

| Field | Entry |
|---|---|
| Register | STD-013 |
| Scope | Diagnostic message transport layer over CAN. Studio has no ISO-TP implementation. |
| Edition | ISO 15765 family; part 2:2024 reference (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: ISO-TP segmentation/reassembly, flow control, multi-frame transport. |
| Evidence | None. |
| Verification method | Diagnostic transport version and authorized fixtures required. |
| Licensing | ISO copyrighted. |
| Outstanding qualification | Complete — no implementation exists. |

### 9.5 PCAP/PCAPNG (Packet Capture)

| Field | Entry |
|---|---|
| Register | Related to NET-037 (additional exchange backlog) |
| Scope | Network packet capture format for bus and network traffic recording. Studio has no PCAP/PCAPNG import or inspection capability. |
| Edition | PCAP/PCAPNG format specification; version `NOT_SELECTED`. |
| Supported features | None. |
| Unsupported features | All: file parsing, packet decoding, protocol dissection, timestamp extraction. |
| Evidence | None. |
| Verification method | Format profile, version pin and authorized fixtures required. |
| Licensing | Open format; libpcap BSD-licensed. |
| Outstanding qualification | Complete — no implementation exists. |

---

## 10. Modelling and specification standards

### 10.1 UML (Unified Modeling Language)

| Field | Entry |
|---|---|
| Register | Not directly registered; relevant to architecture modelling (STU-ARC-*). |
| Scope | General-purpose modelling language for software and system architecture. Studio's architecture topology model is a project-defined graph, not UML-conformant. |
| Edition | OMG UML 2.5.1 (`NOT_SELECTED`). |
| Supported features | None. Architecture topology uses a custom JSON model (`lab/architecture-topology.mjs`). |
| Unsupported features | All: UML diagram notation, XMI exchange, OCL constraints, profile/stereotype mechanism, metamodel conformance. |
| Evidence | None. |
| Verification method | UML conformance assessment against OMG specification. |
| Licensing | OMG specification publicly available. |
| Outstanding qualification | Complete — not in current scope; architecture uses project-defined model. |

### 10.2 SysML (Systems Modeling Language)

| Field | Entry |
|---|---|
| Register | Not directly registered; relevant to systems engineering lifecycle (STD-004). |
| Scope | Modelling language for systems engineering. Studio has no SysML capability. |
| Edition | OMG SysML v1.6 / SysML v2 (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: SysML diagram types, model exchange, requirement diagrams, parametric diagrams. |
| Evidence | None. |
| Verification method | SysML conformance assessment. |
| Licensing | OMG specification publicly available. |
| Outstanding qualification | Complete — not in current scope. |

---

## 11. Software bill of materials

### 11.1 SPDX (Software Package Data Exchange)

| Field | Entry |
|---|---|
| Register | STD-031 |
| Scope | Open standard for software bill of materials (SBOM) exchange. Studio supports component-only SPDX 2.3 import and export. |
| Edition | SPDX 2.3 JSON; full version `NOT_SELECTED`. |
| Supported features | **Import**: `importSbomInventory(text)` in `lab/standards-inventory.mjs` projects top-level packages from SPDX 2.3 JSON with explicit component identities. **Export**: `exportComponentInventory(input, "spdx")` produces deterministic component-only SPDX 2.3 JSON with caller-supplied document identity, UTC timestamp, tool creator, component IDs/names/versions/types. Unknown licences, download locations and copyrights are declared `NOASSERTION`. **Round-trip**: component IDs/name/version survive import→export→import. |
| Unsupported features | Full SPDX schema validation, licences (retained as NOASSERTION only), package relationships, file-level data, hashes, vulnerability data, snippet matching, tag-value format, RDF format. |
| Evidence | 23 focused check groups in `tests/agent06-standards-inventory.test.mjs` (shared with CycloneDX). |
| Verification method | `node --test tests/agent06-standards-inventory.test.mjs`. Internal focused evidence; not independent SBOM schema validation. |
| Licensing | SPDX is an open standard (Linux Foundation); no licensed content redistributed. |
| Outstanding qualification | Full SPDX schema validation, independent SBOM comparison, licence and relationship support. |

### 11.2 CycloneDX

| Field | Entry |
|---|---|
| Register | STD-032 |
| Scope | SBOM standard for component inventory and vulnerability disclosure. Studio supports component-only CycloneDX 1.5 import and export. |
| Edition | CycloneDX 1.5 JSON; full version `NOT_SELECTED`. |
| Supported features | **Import**: `importSbomInventory(text)` in `lab/standards-inventory.mjs` projects top-level components from CycloneDX 1.5 JSON. **Export**: `exportComponentInventory(input, "cyclonedx")` produces deterministic component-only CycloneDX 1.5 JSON with document name/namespace, UTC timestamp, tool creator. **Round-trip**: component identity preserved. |
| Unsupported features | Full CycloneDX schema validation, dependencies, services, vulnerabilities, compositions, external references, nested components, XML format. |
| Evidence | 23 focused check groups in `tests/agent06-standards-inventory.test.mjs` (shared with SPDX). |
| Verification method | `node --test tests/agent06-standards-inventory.test.mjs`. Internal focused evidence. |
| Licensing | CycloneDX is an open standard (OWASP/CycloneDX); no licensed content redistributed. |
| Outstanding qualification | Full schema validation, independent SBOM comparison, vulnerability and dependency support. |

---

## 12. Additional interface standards

### 12.1 ASAM XCP

| Field | Entry |
|---|---|
| Register | STD-021 |
| Scope | Measurement and calibration protocol for ECU communication. Studio has no XCP implementation. |
| Edition | ASAM XCP catalogue (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: XCP protocol, DAQ lists, calibration, stimulation, live access. Only authorized read-only/offline evaluation scope. |
| Evidence | None. |
| Verification method | Authorized read-only/offline evaluation only; no live access. |
| Licensing | ASAM licence required. |
| Outstanding qualification | Complete — no implementation exists. |

### 12.2 ASAM MCD-2 MC (A2L)

| Field | Entry |
|---|---|
| Register | STD-022 |
| Scope | ECU calibration definition exchange. Studio supports leading version metadata only. |
| Edition | ASAM MCD-2 MC catalogue (`NOT_SELECTED`). |
| Supported features | **Metadata**: `inspectLegacyFormat(input, "A2L")` in `lab/legacy-format-metadata.mjs` reads one leading `ASAP2_VERSION` declaration. No calibration values, addresses or memory access. |
| Unsupported features | All: A2L grammar, CHARACTERISTIC, MEASUREMENT, COMPU_METHOD, ADDRESS, memory segments, calibration execution. |
| Evidence | Legacy format metadata tests (`tests/agent06-legacy-formats.test.mjs`). |
| Verification method | `node --test tests/agent06-legacy-formats.test.mjs`. Metadata only. |
| Licensing | ASAM licence required. |
| Outstanding qualification | Full A2L profile, legal fixture acquisition, calibration import. |

### 12.3 ASAM ODS

| Field | Entry |
|---|---|
| Register | STD-025 |
| Scope | Open data services for measurement data management. Studio has no ODS implementation. |
| Edition | ASAM ODS catalogue (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: ODS server interface, data model, query API. |
| Evidence | None. |
| Verification method | Select data service and schema; provider and independent fixtures required. |
| Licensing | ASAM licence required. |
| Outstanding qualification | Complete — no implementation exists. |

### 12.4 DDS (Data Distribution Service)

| Field | Entry |
|---|---|
| Register | STD-034 |
| Scope | OMG standardised publish-subscribe messaging middleware. Studio has no DDS implementation. |
| Edition | OMG DDS catalogue; version `NOT_SELECTED`. |
| Supported features | None. |
| Unsupported features | All: DDS transport, QoS profiles, topic discovery, data writer/reader. |
| Evidence | None. |
| Verification method | Select version, transport/QoS profile and approved independent provider. |
| Licensing | OMG specification publicly available. |
| Outstanding qualification | Complete — no implementation exists. |

### 12.5 MQTT

| Field | Entry |
|---|---|
| Register | STD-035 |
| Scope | Lightweight publish-subscribe messaging protocol. Studio has no MQTT implementation. |
| Edition | OASIS MQTT 5.0 (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: MQTT broker/client, topic hierarchy, QoS levels, retained messages. |
| Evidence | None. |
| Verification method | Select broker/client profile and authorized provider. |
| Licensing | OASIS specification publicly available. |
| Outstanding qualification | Complete — no implementation exists. |

### 12.6 IEEE 802.3 (Ethernet)

| Field | Entry |
|---|---|
| Register | STD-015 |
| Scope | Ethernet physical and data link layers for automotive applications. Studio has no Ethernet implementation. |
| Edition | IEEE 802.3 working group catalogue (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: physical layer, link negotiation, Automotive Ethernet profiles (BroadR-Reach, 100BASE-T1). |
| Evidence | None. |
| Verification method | Select media, link, network and timing profiles. |
| Licensing | IEEE standard. |
| Outstanding qualification | Complete — no implementation exists. |

### 12.7 IEEE 802.1 TSN (Time-Sensitive Networking)

| Field | Entry |
|---|---|
| Register | STD-016 |
| Scope | Deterministic Ethernet timing and scheduling. Studio has no TSN implementation. |
| Edition | IEEE 802.1 TSN project catalogue (`NOT_SELECTED`). |
| Supported features | None. |
| Unsupported features | All: time synchronisation, traffic shaping, frame preemption, path reservation. |
| Evidence | None. |
| Verification method | Select timing, scheduling and synchronization profiles. |
| Licensing | IEEE standard. |
| Outstanding qualification | Complete — no implementation exists. |

---

## 13. Documentation and intellectual property standards

### 13.1 SPDX identifiers (see Section 11.1)

Covered under SBOM exchange.

### 13.2 CycloneDX (see Section 11.2)

Covered under SBOM exchange.

---

## Summary matrix

| Standard | Register | Capability | Implementation | Tests | Edition pinned |
|---|---|---|---|---|---|
| ISO 26262 | STD-001 | NONE | — | — | No |
| ISO/SAE 21434 | STD-002 | NONE | — | — | No |
| ISO 24089 | Related STD-009 | NONE | — | — | No |
| ISO 21448 (SOTIF) | STD-003 | NONE | — | — | No |
| Automotive SPICE | STD-007 | NONE | — | — | No |
| ISO/IEC/IEEE 15288 | STD-004 | NONE | — | — | No |
| ISO/IEC/IEEE 12207 | STD-005 | NONE | — | — | No |
| ISO/IEC/IEEE 29148 | STD-006 | NONE | — | — | No |
| UNECE R155 | STD-008 | NONE | — | — | No |
| UNECE R156 | STD-009 | NONE | — | — | No |
| AUTOSAR Classic | STD-018 | METADATA_ONLY | tools/standards-xml.py | agent06-xml-metadata | No |
| AUTOSAR Adaptive | STD-019 | METADATA_ONLY | tools/standards-xml.py | agent06-xml-metadata | No |
| POSIX | STD-017 | NONE | — | — | No |
| MISRA C/C++ | — | NONE | — | — | No |
| COVESA VSS | STD-033 | LIMITED_PROFILE | standards-inventory.mjs, dbc-profile.mjs | agent06-standards-inventory, agent06-interoperability | No |
| ASAM MDF | STD-020 | METADATA_ONLY | legacy-format-metadata.mjs, measurement_mdf.py | agent06-legacy-formats, test_measurement_mdf | No |
| ASAM XIL | STD-024 | NONE | — | — | No |
| ASAM ODX | STD-023 | LIMITED_PROFILE | standards-xml.py, odx_metadata.py | agent06-xml-metadata, diagnostic-odx | No |
| ASAM OpenDRIVE | STD-026 | LIMITED_PROFILE | standards-xml.py | agent06-xml-metadata | No |
| ASAM OpenSCENARIO | STD-027 | METADATA_ONLY | standards-xml.py | agent06-xml-metadata | No |
| ASAM OSI | STD-028 | NONE | — | — | No |
| FMI | STD-029 | LIMITED_PROFILE | standards-xml.py | agent06-xml-metadata | No |
| ReqIF | STD-030 | LIMITED_PROFILE | reqif.mjs, standards-xml.py | agent06-xml-metadata, requirements-exchange | No |
| DBC | STD-010 | LIMITED_PROFILE | dbc-profile.mjs | agent06-interoperability | No (project profile) |
| LDF | STD-014 | LIMITED_PROFILE | legacy-format-metadata.mjs | agent06-legacy-formats | No (project profile) |
| FIBEX | NET-035 | METADATA_ONLY | standards-xml.py | agent06-xml-metadata | No |
| ARXML | STD-018/019 | METADATA_ONLY | standards-xml.py | agent06-xml-metadata | No |
| ISO 11898 (CAN) | STD-010 | NONE | — | — | No |
| ISO 14229 (UDS) | STD-011 | NONE | — | — | No |
| ISO 13400 (DoIP) | STD-012 | NONE | — | — | No |
| ISO 15765 (ISO-TP) | STD-013 | NONE | — | — | No |
| PCAP/PCAPNG | NET-037 | NONE | — | — | No |
| UML | — | NONE | — | — | No |
| SysML | — | NONE | — | — | No |
| SPDX | STD-031 | LIMITED_PROFILE | standards-inventory.mjs | agent06-standards-inventory | No |
| CycloneDX | STD-032 | LIMITED_PROFILE | standards-inventory.mjs | agent06-standards-inventory | No |
| ASAM XCP | STD-021 | NONE | — | — | No |
| ASAM A2L | STD-022 | METADATA_ONLY | legacy-format-metadata.mjs | agent06-legacy-formats | No |
| ASAM ODS | STD-025 | NONE | — | — | No |
| DDS | STD-034 | NONE | — | — | No |
| MQTT | STD-035 | NONE | — | — | No |
| IEEE 802.3 | STD-015 | NONE | — | — | No |
| IEEE 802.1 TSN | STD-016 | NONE | — | — | No |

---

## Cross-cutting observations

### Edition selection

No standard in this matrix has a pinned normative edition. All edition fields are `NOT_SELECTED`. This is deliberate: Studio is a development tool, not a certified product, and edition selection requires an approved applicability decision by the requirements owner.

### Licensing posture

- **ISO/IEC/IEEE/SAE standards**: Copyrighted. Studio references public catalogue URLs only. No normative text is reproduced.
- **ASAM standards**: Require membership or licence agreement. No licensed schema or fixture has been admitted.
- **AUTOSAR standards**: Require membership or licence. No licensed schema admitted.
- **OMG standards (ReqIF, DDS, UML, SysML)**: Publicly available specifications. No licensed schema admitted.
- **COVESA VSS**: Open terms. No official catalogue redistributed.
- **SPDX/CycloneDX**: Open standards. No licensed content redistributed.
- **MISRA**: Copyrighted guidelines. Not applicable to Studio's JavaScript/Python codebase.
- **De facto formats (DBC, LDF)**: No proprietary dataset redistributed; only synthetic test fixtures.

### Independent verification

No standard in this matrix has been verified by an independent implementation comparison (STD-038 remains open). All evidence is internally focused. Self-round-trip is explicitly not independent evidence.

### Work items STD-036 through STD-040

| Work item | Disposition |
|---|---|
| STD-036: Format compatibility test datasets | Candidate partial — synthetic DBC, LDF, SBOM and XML fixtures with negative vectors exist |
| STD-037: Import/export round-trip verification | Candidate partial — DBC, LDF, SPDX, CycloneDX and ReqIF normalised round-trip demonstrated |
| STD-038: Independent implementation comparison | Open — no independent parser comparison has run |
| STD-039: Unsupported features documentation | Candidate partial — this matrix and existing agent06 docs cover known limitations |
| STD-040: Standards applicability and conformance matrix | Candidate partial — this document is the candidate matrix; no conformance claim |

---

## Verification commands

Run from the repository root to reproduce all referenced evidence:

```
node --test tests/agent06-interoperability.test.mjs
node --test tests/agent06-legacy-formats.test.mjs
node --test tests/agent06-standards-inventory.test.mjs
node --test tests/agent06-xml-metadata.test.mjs
node --test tests/requirements-exchange.test.mjs
node --test tests/diagnostic-odx.test.mjs
python3 tools/standards-xml.py < examples/simulation-hardware.json
python3 tools/measurement_mdf.py
```

---

## Disclaimer

This matrix is a candidate research deliverable of Phase L. It does not constitute an approved applicability decision, normative interpretation, conformance claim, certification record or type-approval assertion. The controlled task register (`requirements/tasks.json`), requirements register (`requirements/register.json`) and evidence ladder (`requirements/evidence.json`) are unchanged. No requirement is promoted from TESTED to ACCEPTED. No feature label is changed. All capability assessments are candidate and internally focused.
