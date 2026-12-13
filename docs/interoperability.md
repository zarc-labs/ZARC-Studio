# Interoperability

## Candidate interfaces (not claimed implementations)
Evaluate CAN/CAN FD, LIN, FlexRay, Automotive Ethernet, SOME/IP, DDS, MQTT and proprietary transports via authorized adapters. Evaluate DBC, ARXML, FIBEX, LDF, MDF, BLF, ASC, CSV; COVESA VSS for semantic mapping; FMI/FMU and ASAM OSI for simulation; OpenDRIVE/OpenSCENARIO/OpenCRG for environments; XIL for testing; authorized UDS/DoIP/SOVD/ODX and XCP/A2L read-only use where appropriate. Pin exact versions and rights at admission. No real vehicle scanning, writing, or unauthorized protocol discovery.
## Upstream interface package

The vendored package under `contracts/zarc-interfaces/` is pinned to the reviewed upstream package recorded in `contracts/integrity.json`, not to moving ZARC main. A newer upstream package requires a deliberate review of its schemas, manifest, validator coverage, runtime consumers and exact byte pins before admission. The presence of a published schema alone does not establish consumer validation or runtime compatibility.

## Admission checklist
Document licensing, interface scope, exact version, semantics, test vectors, known gaps, performance, data rights, trust boundary, migration and independent peer. Reject unsupported features explicitly. Potential vendors and OEMs are ecosystem targets only; no confirmed partnership or compatibility. Proprietary models remain behind documented interfaces.

## Offline compatibility candidate

See [Agent 06 standards applicability and offline profiles](agent06-standards.md) for bounded DBC definitions, semantic and inventory projections, XML and legacy metadata inspection, test vectors and remaining admission gates. No general format compatibility or standards conformance is claimed.
