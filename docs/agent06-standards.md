# Agent 06 — Automotive standards, formats and interoperability

Priority P1. Candidate increment against Studio main `86291f4a33c26337d896afeca9fc392908c61df5`. This is a technical disposition and offline format profile, not a normative interpretation, approved applicability decision, standards certification or upstream compatibility claim. Controlled requirements and task verdicts are unchanged. Scope relates to STU-SIG-008, STU-GOV-003 and STU-SAFE-002. Existing measurement JSON/CSV and execution contracts remain authoritative for their own profiles.

## Implemented offline profile

`lab/dbc-profile.mjs` exports three dependency-free functions:

- `parseDbcProfile(text)`: returns a normalized, versioned definition model for a deliberately narrow DBC-style subset. Headers VERSION, empty NS_, empty BS_, BU_; unique standard 11-bit message identifiers; 1–8 byte messages; declared senders/receivers (or Vector__XXX); non-overlapping Intel little-endian signed/unsigned signals with factor, offset, min, max and unit. This is a project-defined candidate subset (`zarc-studio.dbc-classic-le/1`), not an external standards revision. It reads definitions only: no payload decoding, traffic, transport, command, scheduling or hardware operation.
- `exportDbcProfile(model)`: serializes the exact canonical AST returned by import and revalidates it. The normalized AST is preserved on round-trip; original whitespace, numeric spelling and line endings are not retained. Arbitrary objects with unknown fields, changed byte order or noncanonical field order are refused. Numeric fields use JavaScript finite numbers, not arbitrary-precision decimal arithmetic; exact lexical preservation is outside this profile.
- `validateSemanticMapping(input)`: verifies explicit one-to-one relationships between supplied typed source IDs and supplied Vehicle-prefixed semantic paths. Types and units must match exactly; no inferred mappings or conversion. The output lists unmapped IDs and paths and retains the caller-declared catalogue revision and digest. The digest is a declaration, not independently recomputed or authenticated. The synthetic fixture uses invented paths; no official COVESA VSS catalogue is bundled or implied.

DBC input is bounded to 262,144 ASCII characters, 4,096 lines of 1,024 characters, 128 nodes/messages and 512 total signals. The semantic mapping catalogue and mapping lists are limited to 512 entries each. Unsupported constructs are rejected, never silently skipped: extended IDs, CAN FD lengths, Motorola byte order, multiplexing, value tables, attributes, comments, nonempty namespace/bit timing declarations, duplicate identities, overlap, unknown records and non-ASCII text. The importer does not claim comprehensive DBC syntax, precision, range semantics or compatibility with proprietary tools. The parser is standalone; no existing workspace composition or measurement catalog is modified.

## Verification

Run `node --test tests/agent06-interoperability.test.mjs` from the repository root. The test contains synthetic positive and refusal vectors, including repeated normalized round-trip, mixed signedness, unsupported byte order, overlap, nonfinite factor, unsupported headers, size, duplicate identity, missing mapping endpoints, type and unit mismatch. All 33 focused check groups executed successfully in the isolated JavaScript evaluation harness before publication. This is internal focused evidence, not the Node CI result, full-checkout verification or independent implementation comparison. No external, physical or product acceptance evidence is claimed.

## Standards task applicability and disposition

Names and identifiers are taken from the controlled task register. The table deliberately leaves exact normative editions, permitted rights, applicability decisions, independent comparison and conformance open until the admission checklist is satisfied. In particular, a row marked candidate partial is not a task closure or a change to the register.

| Task | Register scope | Disposition | Remaining boundary |
|---|---|---|---|
| STD-001 | ISO 26262. | Open | Functional safety lifecycle relevance; independent safety assessment and approved evidence remain external. |
| STD-002 | ISO/SAE 21434. | Open | Cybersecurity lifecycle relevance; no cybersecurity qualification or live discovery capability. |
| STD-003 | ISO 21448. | Open | Safety of intended functionality relevance; no scenario adequacy or qualification assertion. |
| STD-004 | ISO/IEC/IEEE 15288. | Open | Systems engineering lifecycle; assess against approved process and evidence. |
| STD-005 | ISO/IEC/IEEE 12207. | Open | Software lifecycle; assess against approved process and evidence. |
| STD-006 | ISO/IEC/IEEE 29148. | Open | Requirements engineering; controlled registers are not proof of process conformity. |
| STD-007 | Automotive SPICE. | Open | Process assessment; requires agreed scope and independent assessment. |
| STD-008 | UNECE R155. | Open | Regulatory cybersecurity scope; applicability depends on vehicle/type-approval context. |
| STD-009 | UNECE R156. | Open | Regulatory software update scope; no type-approval or update-system claim. |
| STD-010 | ISO 11898 family. | Open | Network applicability; the DBC definition subset is not CAN protocol implementation or ISO conformance. |
| STD-011 | ISO 14229 family. | Open | Diagnostic applicability; no live diagnostic command or vehicle access. |
| STD-012 | ISO 13400 family. | Open | Diagnostic transport applicability; no live network access. |
| STD-013 | ISO 15765 family. | Open | Diagnostic transport applicability; no live transport implementation in this increment. |
| STD-014 | Applicable LIN standards. | Open | LIN applicability; LDF admission and test vectors outstanding. |
| STD-015 | Applicable Ethernet and IEEE standards. | Open | Ethernet applicability; no physical/network performance or compliance claim. |
| STD-016 | Applicable TSN standards. | Open | Time-sensitive networking applicability; clock and timing evidence outstanding. |
| STD-017 | POSIX applicability. | Open | Platform applicability; evaluate against pinned operating systems and supported APIs. |
| STD-018 | AUTOSAR Classic interoperability. | Open | ARXML/model exchange; exact release, licensed schema and independent fixtures outstanding. |
| STD-019 | AUTOSAR Adaptive interoperability. | Open | ARXML/model exchange; exact release, licensed schema and independent fixtures outstanding. |
| STD-020 | ASAM MDF. | Open | MDF/MF4; current pinned upstream lacks an exporter; do not silently revive historical implementation. |
| STD-021 | ASAM XCP. | Open | Measurement/calibration interface evaluation; authorized offline/recorded scope only. |
| STD-022 | ASAM MCD-2 MC/A2L. | Open | A2L definition import; exact profile and legal fixtures outstanding. |
| STD-023 | ASAM ODX. | Open | ODX definition import; exact profile and legal fixtures outstanding. |
| STD-024 | ASAM XIL. | Open | Test interface evaluation; admitted provider/version and independent fixtures outstanding. |
| STD-025 | ASAM ODS. | Open | Measurement data service evaluation; admitted provider/version outstanding. |
| STD-026 | ASAM OpenDRIVE. | Open | Environment model exchange; exact schema/profile and independent fixtures outstanding. |
| STD-027 | ASAM OpenSCENARIO. | Open | Scenario exchange; exact schema/profile and independent fixtures outstanding. |
| STD-028 | ASAM OSI. | Open | Simulation interface evaluation; exact schema/version and independent fixtures outstanding. |
| STD-029 | FMI. | Open | Model exchange/co-simulation evaluation; executable FMUs are not admitted by this increment. |
| STD-030 | ReqIF. | Open | Requirements exchange; schema, identifiers, trace/loss semantics and independent fixtures outstanding. |
| STD-031 | SPDX. | Open | SBOM exchange evaluation; exact version and independent validation outstanding. |
| STD-032 | CycloneDX. | Open | SBOM exchange evaluation; exact version and independent validation outstanding. |
| STD-033 | COVESA VSS. | Candidate partial | Candidate: explicit typed/unit-preserving path mapping against a caller-supplied catalogue, with unmapped entries reported. No official VSS catalogue/version validation. |
| STD-034 | DDS interoperability. | Open | Messaging interface evaluation; no transport or live connection in this increment. |
| STD-035 | MQTT interoperability. | Open | Messaging interface evaluation; no transport or live connection in this increment. |
| STD-036 | Create format compatibility test datasets. | Candidate partial | Candidate: synthetic DBC and semantic mapping fixtures plus negative vectors in tests/agent06-interoperability.test.mjs. |
| STD-037 | Verify import/export round-trip behavior. | Candidate partial | Candidate: normalized DBC AST import/export round-trip and idempotence; not byte-preserving or generic DBC. |
| STD-038 | Verify compatibility using independent implementations where available. | Open | Outstanding: no independent parser or comparison run; self-round-trip is not independent evidence. |
| STD-039 | Document unsupported features and limitations. | Candidate partial | Candidate: supported and refused constructs documented below; other format-specific limitations remain open. |
| STD-040 | Produce a standards applicability and conformance matrix. | Candidate partial | Candidate: applicability/disposition table below; no approved conformance matrix or claimed conformity. |

## Additional exchange backlog

DBC (NET-033): bounded offline definition subset above; general compatibility remains open. LDF (NET-034), FIBEX (NET-035), ARXML (NET-036), PCAP/PCAPNG (NET-037), ODX (DIA-012), A2L (MCL-030), MDF import/export (MCL-031/032), ReqIF (RST-026/027), FMI/FMU (SIM-027), OpenDRIVE/OpenSCENARIO (SIM-028/029), and official COVESA VSS interoperability (SDV-008) remain open. BLF and ASC remain unadmitted. Preserve existing canonical Studio measurement JSON/CSV rather than introduce a competing arbitrary CSV format.

For each additional format: identify exact version and profile, rights and source artifact provenance; acquire authorized positive/negative golden fixtures; implement bounded read-only admission and explicit unsupported-feature refusals; preserve identity, units, timing, provenance and loss; independently compare outputs where available; record exact revision, commands and evidence; obtain owner and independent review as applicable. Never promote acceptance on a self-round-trip alone. No proprietary datasets, licensed standard text, executable FMUs, physical access or unsupported compliance claims are added.

## Integration handoff

The module, focused test and this document are isolated from shared workspace composition and generated publications. The integration coordinator should review the exact branch diff and hosted CI before merging; no shared task or requirement status is promoted. The full local repository could not be cloned because DNS resolution of GitHub failed.

## Reconciled increment: additional format admission

PR #81's original nested module was outside the enforced architecture graph; the replacement places both pure JavaScript modules directly in the domain layer and accounts for the focused Node tests in the generated boundary publication. The original branch and its failed CI remain historical evidence.

- `lab/standards-inventory.mjs`: `importSbomInventory(text)` projects top-level components from SPDX 2.3 JSON (packages) and CycloneDX 1.5 JSON (components). Explicit component identities are required; duplicates, unsupported versions, ambiguous roots and nested components are refused. This is a deliberately lossy inventory, not an SBOM validator, writer, or licence/compliance decision. Licences, relationships, hashes and other source fields are not retained, and the result explicitly reports partial completeness. JSON object duplicate-key detection and full schema validation are not provided.
- `importVssFlatCatalog(text)` accepts the project-defined `zarc-studio.vss-flat/1` envelope, a bounded already-flattened list of caller-declared Vehicle paths, data types and explicit units. Its output can feed the earlier semantic mapping profile. Integer signedness/width and float width are explicitly lost; arrays and 64-bit integers are refused. This does not read arbitrary official VSS trees or validate their release/digest.
- `python3 tools/standards-xml.py < authorized.xml` inspects bounded UTF-8 XML metadata only: FMI 2.0/3.0 model-description roots, OpenDRIVE/OpenSCENARIO declared header versions, ReqIF and ARXML namespace markers, ODX model-version and FIBEX namespace/version markers. It does not import their engineering content, load FMUs, validate schemas, resolve external references, or claim support for any full standard version. DTD/entity declarations and XInclude are refused. The command consumes at most 1 MiB plus one byte; parsed trees have element, depth and attribute budgets. Metadata-only and schemaValidated:false are returned explicitly.

Tests: `node --test tests/agent06-interoperability.test.mjs tests/agent06-standards-inventory.test.mjs tests/agent06-xml-metadata.test.mjs`. The additional inventory vectors passed 23 focused checks in the JavaScript evaluation harness (56 groups including the original DBC/mapping checks). The XML subprocess fixtures require Python 3 and the hosted Node campaign; their results are not preclaimed. No independent implementation comparison has run.

STD-031/032/033 and related format intake now have partial candidate evidence; STD-018/019/023/026–030 and FIBEX have metadata-only triage, not full interoperability. The original task register remains unchanged. MDF, LDF, BLF, ASC, PCAP/PCAPNG, A2L, full ReqIF/ARXML/FMI and other format semantics remain open. No safety, regulatory, live-network or conformance claim is added.

## Final integration increment — owner-directed merge without waiting for Actions

Base: `c6d83201a3465f1121bb64bc7bc5bf67289cd56c`. Preserve the other agents' architecture entries and prior Agent 06 source blobs. `lab/legacy-format-metadata.mjs` provides strictly bounded, offline metadata inspection for:

- MDF: 64-byte identification block with MDF marker and declared 3.x/4.x version string; no data blocks or channel interpretation.
- BLF: LOGG marker and declared header length; no object records or decompression.
- A2L: one leading ASAP2_VERSION declaration; no calibration values, addresses, memory access or execution.
- LDF: ordered protocol/language/speed header; no signals, schedules or frame parsing.
- ASC: date text, numeric base and timestamp mode; no frame parsing or clock conversion.

All results are metadata-only, explicitly not schema validated, and do not preserve source content. Eighteen focused synthetic checks passed in an isolated JavaScript evaluation harness. The prior 82 focused cases were recorded at the previous exact PR #86 head; the six corresponding source/test blobs are reused unchanged. No general format implementation, full integrated local suite or independent interoperability validation is inferred. No requirement/task verdict is promoted. The owner directed integration without waiting for GitHub Actions; hosted verification is not a precondition for this candidate merge, but remains unverified and is required before claiming acceptance. The full local clone was unavailable. No approved standards conformance, regulatory compliance, physical testing or production hardware access is asserted.

## Offline content exchange increment

This increment upgrades six previously partial format families (LDF, SPDX, CycloneDX, FMI, OpenDRIVE and ReqIF) without changing the existing shared execution contracts, architecture imports, admitted dependencies or live access scope.

- `parseLdfProfile` / `exportLdfProfile` in `lab/legacy-format-metadata.mjs`: normalized LIN 2.0–2.2 definition subset with an explicit master and slave list, timing header, bounded scalar signals, publisher/subscriber identities, unconditional frames and bit placements. Duplicate names/identifiers, overlapping bits, unknown endpoints, repeated or unassigned signals, reserved IDs, oversized declarations and unknown/trailing sections are refused. Round-trip preserves the normalized model, not original formatting. The subset does not support full LDF grammar, schedules, diagnostic/event-triggered/sporadic frames, signal arrays, encodings, comments or runtime communication.
- `exportComponentInventory(input, format)` in `lab/standards-inventory.mjs`: deterministic component-only SPDX 2.3 and CycloneDX 1.5 JSON candidates from an explicit versioned inventory with caller-supplied document identity, UTC timestamp, tool creator, component IDs, names, versions and types. Component IDs/name/version round-trip through the existing inventory reader. SPDX package IDs must be valid SPDXRef identifiers; unknown licenses, download locations and copyrights are declared NOASSERTION, not invented. Component type is omitted in SPDX, document name/namespace in CycloneDX; unknown dependencies, licenses, hashes, vulnerabilities and source files are explicit limitations. These documents have not been independently schema validated or approved as complete SBOMs.
- `python3 tools/standards-xml.py --content < authorized.xml`: applies the existing byte, element, depth and entity restrictions before projecting actual selected content. FMI 2.0/3.0 scalar model-variable names, value references, explicit units/types/causality/variability and lexical start attributes; no array, unit inheritance, alias resolution, defaults or FMU execution. OpenDRIVE 1.6/1.7/1.8 straight reference-line road segments with declared distance continuity and matching road length; no lane topology, arcs, spirals, elevation, coordinate continuity or georeference claims. ReqIF string-valued specification objects with explicit object/type/attribute references and declared string-length limits; no hierarchy, rich text, relations or export yet. All XML projections return partial completeness and explicit omitted fields. The original metadata-only command remains unchanged. Other XML format families remain metadata-only here.

Design references (public documentation, not reproduced normative text): FMI specification (https://fmi-standard.org/docs/main/), ASAM OpenDRIVE 1.7.0 (https://www.asam.net/fileadmin/Standards/OpenDRIVE/ASAM_OpenDRIVE_BS_V1-7-0.html), OMG ReqIF 1.2 (https://www.omg.org/spec/ReqIF/1.2/). Version-specific schema validation and third-party interoperability remain separate admission gates.

Verification: 18 new LDF and 15 new SBOM focused check groups executed successfully against the exact committed JavaScript source/test text in an isolated V8 harness; the 14 new XML projection fixtures (4 positive and 10 refusal) and existing 26 XML metadata fixtures passed in local Node 22.16.0/Python 3.13.5. Exact Python source blob 009ca9b825383459a85a01e6128ee7139b3b6f59 and test blob 045358adb528fda540cce8e5686b56dc26139cf3 match the locally executed files. The new vectors total 47 across this increment; they are not independent standards-conformance tests. Run `node --test tests/agent06-legacy-formats.test.mjs tests/agent06-standards-inventory.test.mjs tests/agent06-xml-metadata.test.mjs` to repeat. Full checkout/hosted integrated checks are not claimed. Owner requested merge without awaiting Actions; no verification workflows or acceptance states are removed or promoted.

Remaining: general DBC/LDF, full ARXML/FIBEX/ODX/A2L/MDF/BLF/ASC/PCAP interoperability, full ReqIF import/export, FMI executable provider admission, OpenDRIVE lane/scenario semantics, official VSS catalogue/version validation, independent comparison, remaining interface implementations and standards/regulatory applicability approval. This is a bounded development increment, not a closure of STD-001–040.
