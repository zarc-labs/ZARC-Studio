# Phase H — E/E Architecture Model Review

**Date:** 2026-12-12
**Scope:** Machine-readable vehicle E/E architecture model assessment against directive Section 8 (Phase 8 — Vehicle Architecture Studio, AST-001 through AST-034) and Section 11 common model requirements.

---

## 1. Executive Summary

ZARC-Studio currently provides a **functional but abstract** E/E architecture model. The system models ECUs as flat nodes with a single CPU scalar, services as software tasks hosted on ECUs, and links as simple declared edges (network or power). Five architecture styles are supported as template generators: distributed, domain, zonal, centralized, and hybrid.

The model is sufficient for **educational topology exploration** — service dependency analysis, CPU budget tracking, network component discovery, and basic 3D visualization. However, it does **not** model the detailed E/E concepts required by the directive: no silicon-level hardware (microcontrollers, processors, memory), no communication bus protocols, no physical connectors or wiring, no power distribution hierarchy, and no rich software architecture (tasks, runnables, OS layers). The hardware fixture system (`virtual-hardware.mjs`) models peripheral I/O behavior but is orthogonal to the architecture model — the two are not integrated.

**Current maturity:** Approximate. The model captures *what ECUs exist and which services run where*, but not *what hardware is inside an ECU, how signals physically travel, or how power is distributed*.

---

## 2. Model Inventory

### 2.1 ECUs — `lab/domain.mjs`

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique identifier (e.g. `ecu-0`) |
| `name` | string | Human label (e.g. "zonal controller 1") |
| `xyz` | [x,y,z] | Physical position in metres |
| `cpu` | number | Single scalar CPU budget |
| `cost` | number | Illustrative cost |
| `enabled` | boolean | Active/disabled toggle |
| `capabilities` | string[] | Currently only `"simulation"` |

**Assessment:** ECUs are homogeneous abstract nodes. There is no type system distinguishing body controllers, domain controllers, zonal controllers, central computers, or gateways. No internal hardware structure (SoC, microcontroller, processor cores, memory). The `capabilities` array is a flat string list with no hardware semantics.

### 2.2 Services (Software) — `lab/domain.mjs`

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique identifier |
| `name` | string | Human label |
| `signal` | string | Primary output signal name |
| `unit` | string | Signal unit |
| `cpu` | number | CPU allocation |
| `ecu` | string | Host ECU reference |
| `version` | string | Semver version |
| `requires` | string[] | Service dependencies |

**Assessment:** Services are flat functional units. There is no concept of software tasks, runnables, threads, OS layers, or application containers. No deployment descriptors, no communication interfaces (SOME/IP, DDS, CAN signals). The `requires` field captures logical dependency but not communication protocol or timing.

### 2.3 Links — `lab/domain.mjs`

| Field | Type | Description |
|-------|------|-------------|
| `from` | string | Source ECU id |
| `to` | string | Target ECU id |
| `kind` | `"network"` \| `"power"` | Link category |

**Assessment:** Links are undifferentiated declared edges. No bus protocol (CAN, LIN, FlexRay, Automotive Ethernet), no bandwidth/latency, no physical layer, no connector references. A "network" link is a boolean declaration of connectivity — not a specification of *how* two ECUs communicate.

### 2.4 Architecture Templates — `lab/domain.mjs`

Five architecture styles are supported via `template(kind, architecture)`:

| Architecture | ECU count | Service mapping strategy |
|-------------|-----------|------------------------|
| `distributed` | 6 | Each service on its own ECU |
| `domain` | 3 | Services grouped by domain |
| `zonal` | 3 | Services grouped by zone |
| `centralized` | 1 | All services on single ECU |
| `hybrid` | 3 | Mixed assignment |

**Assessment:** Templates generate plausible starting configurations but are illustrative. The architecture label is metadata — it does not constrain what connections are valid, enforce zoning rules, or validate domain boundaries.

### 2.5 Virtual Hardware Fixtures — `lab/virtual-hardware.mjs`

A separate behavioral simulation layer with:
- **13 component types:** body-ecu, drive-ecu, power-ecu, sensor-ecu, relay, lamp, motor, fan, battery, supply, speed-sensor, temperature-sensor, voltage-sensor
- **5 fixed connections:** logical-gpio, logical-power, logical-pwm, logical-signal
- **Peripheral ports:** gpio, adc, dac, pwm, timer, counter (up to 64 ports, 64 connections)
- **Signal simulation:** tick-based with quality flags (valid/stale/unavailable)

**Assessment:** This is a behavioral fixture model for educational simulation, not an architecture model. Components are hardcoded; connections are logical (not physical bus topologies). The peripheral system supports configurable ports and connections but these are simulation I/O — they do not represent architecture-level hardware ports or interfaces. The two systems (architecture model and hardware fixtures) operate independently with no formal integration.

### 2.6 Packages — `lab/domain.mjs`

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | DNS-style identity |
| `version` | string | Semver |
| `signals` | array | Signal definitions (id, unit, type) |
| `ecuTypes` | array | Optional ECU type templates |

**Assessment:** Packages carry signal definitions and optional ECU type templates, but ecuTypes are flat (id, name, cpu, cost) — no internal hardware structure.

### 2.7 3D Viewport — `lab/architecture-viewport.mjs`

Babylon.js-based viewport rendering:
- Vehicle geometry (body, glass, interior, wheels) with X-ray/exploded/solid/network/isolated modes
- ECU markers as coloured boxes at physical positions
- Link lines (cyan = network, orange = power)
- Camera presets: engineering, chase, cockpit

**Assessment:** Visualization is functional. ECU markers are uniform boxes regardless of ECU type. No wire harness routing, no physical connector visualization, no bus topology rendering.

### 2.8 Topology Analysis — `lab/architecture-model.mjs`, `lab/architecture-topology.mjs`

Two parallel implementations of topology inspection:
- Network component discovery (connected components via BFS)
- Service dependency resolution with path validation
- CPU budget tracking
- Architecture diff/comparison
- Warning generation for missing network paths and disabled endpoints

**Assessment:** Analysis is sound for declared topology. No timing analysis, no bandwidth analysis, no safety or security boundary validation.

---

## 3. Schema Assessment

### Current Project Schema (version 1)

```
project
├── version: 1
├── name: string
├── kind: "EV" | "ICE" | "Hybrid" | "Commercial"
├── architecture: "distributed" | "domain" | "zonal" | "centralized" | "hybrid"
├── parameters: { mass, drag, traction }
├── ecus[]: { id, name, xyz, cpu, cost, enabled, capabilities }
├── services[]: { id, name, signal, unit, cpu, ecu, version, requires }
├── links[]: { from, to, kind }
└── packages[]: { apiVersion, id, version, permissions, dependencies,
                  capabilities, signals, ecuTypes?, protocol?, license? }
```

### Validation rules enforced:
- Identity uniqueness across ecus, services, packages
- CPU budget: sum of service CPU ≤ ECU CPU
- Dependency acyclicity (topological sort)
- Link endpoint existence
- Service host must have `"simulation"` capability
- Package signal definitions validated
- Limits: 128 ECUs, 256 services, 512 links, 32 packages

### Missing from schema:
- ECU type classification (domain controller, zonal controller, central computer, gateway)
- Internal ECU hardware (processor, microcontroller, memory, peripherals)
- Communication bus specifications (protocol, bandwidth, latency)
- Physical connector and port definitions
- Power domain hierarchy (voltage levels, fuse boxes, ground points)
- Wiring harness references
- Software architecture layers (OS, middleware, application, tasks/runnables)
- Timing constraints (periods, deadlines, execution times)
- Safety integrity levels and security trust boundaries

---

## 4. Topology Assessment

### Connection model:
The current topology is a **simple graph** where:
- Nodes = ECUs (abstract compute nodes)
- Edges = declared links (network or power)
- Graph is undirected for network analysis (BFS for connected components)
- Power links exist but carry no voltage/current/fuse data

### What works:
- Connected component analysis
- Service dependency path validation
- CPU load balancing visibility
- Architecture style comparison via `buildVariantMatrix`
- Diff/comparison between architecture versions

### What is absent:
- **Multi-layer topology:** No separation of physical topology (where things are connected) from logical topology (what communicates over which bus)
- **Bus topology:** No CAN bus segments, LIN clusters, Ethernet switches, or backbone networks
- **Hierarchical topology:** No parent-child relationships (domain controller → zonal controller → end device)
- **Physical routing:** No wire harness paths, connector pin-outs, or splice points
- **Power distribution tree:** No voltage domain hierarchy, fuse allocation, or ground topology

---

## 5. Gap Analysis

### Directive requirements (AST-001 through AST-034) vs current state:

| Requirement | Status | Notes |
|------------|--------|-------|
| AST-001 Graphical architecture editor | **Partial** | 3D viewport exists; 2D SVG graph in topology studio; no drag-and-drop editing |
| AST-002 Vehicle topology modeling | **Partial** | Basic ECU/link graph; no bus protocols, no physical layer |
| AST-003 Zonal architecture modeling | **Partial** | Template generates zonal layout; no zone enforcement or zone-crossing validation |
| AST-004 Centralized computing architecture | **Partial** | Template places all on one ECU; no SoC/processor modeling |
| AST-005 Distributed ECU architecture | **Partial** | Template generates distributed layout; no per-ECU hardware detail |
| AST-006 Domain-controller modeling | **Partial** | Template groups by domain; no domain boundary enforcement |
| AST-007 Hardware component modeling | **Minimal** | ECU is a flat node; no internal hardware (MCU, SoC, memory, transceivers) |
| AST-008 Software component modeling | **Minimal** | Services are flat; no tasks, runnables, OS, middleware layers |
| AST-009 Application and service modeling | **Partial** | Services with dependencies; no interfaces, no communication patterns |
| AST-010 Interface and port modeling | **Minimal** | Peripheral ports in hardware fixtures; not in architecture model |
| AST-011 Component connections | **Minimal** | Links are from/to/kind; no protocol, bandwidth, or physical attributes |
| AST-012 Data-flow diagrams | **Not started** | |
| AST-013 Control-flow diagrams | **Not started** | |
| AST-014 Sequence diagrams | **Not started** | |
| AST-015 State-machine diagrams | **Not started** | |
| AST-016 Deployment diagrams | **Partial** | Services mapped to ECUs; no OS/middleware deployment |
| AST-017 Network topology diagrams | **Partial** | SVG graph and 3D lines; no bus segmentation |
| AST-018 Hardware-software allocation | **Partial** | Service→ECU assignment; no hardware resource constraints beyond CPU |
| AST-019 Resource allocation | **Minimal** | CPU only; no memory, bus bandwidth, I/O count |
| AST-020 Timing constraints | **Not started** | |
| AST-021 Variant management | **Not started** | Architecture kind/vehicle type exist; no variant comparison |
| AST-022 Safety boundaries | **Not started** | |
| AST-023 Security trust boundaries | **Not started** | |
| AST-024 Architecture validation | **Partial** | CPU budget, dependency cycles, identity uniqueness; no bus/timing/safety validation |
| AST-025 Dependency visualization | **Partial** | Service dependency table and graph; no transitive closure or impact analysis |
| AST-026 Architecture change impact analysis | **Partial** | `compareArchitecture` diffs; no forward impact prediction |
| AST-027 Architecture version comparison | **Partial** | Diff with added/removed/changed; no semantic comparison |
| AST-028 Architecture-to-requirement traceability | **Not started** | |
| AST-029 Automatic diagram layout | **Partial** | Grid layout in model; force-directed or hierarchical layout absent |
| AST-030 Architecture report generation | **Partial** | JSON report export; no formatted document generation |
| AST-031 UML/SysML interoperability | **Not started** | |
| AST-032 AUTOSAR interoperability | **Not started** | |
| AST-033 Graphical-textual model synchronization | **Not started** | |
| AST-034 Code/configuration generation | **Not started** | |

### Directive Section 11 E/E concept coverage:

| E/E Concept | Modeled? | Detail |
|------------|----------|--------|
| ECUs | Yes (abstract) | Flat node with CPU scalar, no internal structure |
| Central computers | Template only | Single-ECU template; no hardware distinction |
| Domain controllers | Template only | Grouped assignment; no domain type |
| Zonal controllers | Template only | Grouped assignment; no zone boundary |
| Microcontrollers | **No** | |
| Processors / SoC | **No** | |
| Memory (RAM/Flash) | **No** | |
| Sensors | Fixture only | Hardcoded in virtual-hardware; not in architecture schema |
| Actuators | Fixture only | Hardcoded in virtual-hardware; not in architecture schema |
| Gateways | **No** | |
| Ethernet switches | **No** | |
| Transceivers (CAN/LIN) | **No** | |
| Communication channels | Minimal | Link kind "network" only; no protocol |
| Physical connectors | **No** | |
| Ports / Interfaces | Minimal | Peripheral ports in fixtures; not in architecture |
| Wiring harnesses | **No** | |
| Power domains | **No** | Link kind "power" exists; no voltage/fuse hierarchy |
| Fuses | **No** | |
| Ground connections | **No** | |
| Low/high voltage systems | **No** | |
| Battery management | Fixture only | SOC simulation in hardware tick; not architecture |
| Application deployment | Partial | Service→ECU assignment |
| Software services | Partial | Flat service with requires[]; no interface contracts |
| Hardware-software allocation | Partial | CPU budget check only |

---

## 6. Validation Capabilities

### Currently implemented:
1. **Schema validation** — `validate()` in `domain.mjs` enforces structure, types, ranges, uniqueness
2. **CPU budget check** — service CPU sum must not exceed ECU CPU capacity
3. **Dependency cycle detection** — topological sort rejects circular dependencies
4. **Link endpoint validation** — links must reference existing, distinct ECUs
5. **Service host capability** — host ECU must have `"simulation"` capability
6. **Network path analysis** — BFS connected components; warnings for services with no declared path
7. **Availability propagation** — service availability depends on host ECU enabled + all transitive dependencies
8. **Package validation** — semver, DNS identity, signal definition schema
9. **Peripheral topology limits** — max 64 ports, 64 connections
10. **Peripheral compatibility** — port kind matching, direction enforcement (output→input), single-driver rule

### Not implemented:
- Bus bandwidth / load analysis
- Timing / schedulability analysis
- Memory budget validation
- Safety integrity level (ASIL) checking
- Security trust boundary validation
- Zone-crossing communication rules
- Power budget analysis (voltage domains, fuse ratings)
- Electromagnetic compatibility constraints
- Redundancy analysis (dual-path, fallback)
- Architecture rule engines (e.g. "safety service must not cross zone boundary")

---

## 7. Recommended Implementation Priorities

Ordered by engineering importance and directive alignment:

### Priority 1 — ECU Type System (foundation for all architecture work)
Extend the ECU schema with a `type` field distinguishing:
- `central-computer` — high-performance centralized processing
- `domain-controller` — ADAS, powertrain, body, infotainment domains
- `zonal-controller` — physical zone aggregation
- `gateway` — cross-domain / cross-protocol routing
- `end-device` — simple sensor/actuator nodes

Add ECU hardware substructure: processor cores, memory (RAM/Flash), transceiver interfaces. This unblocks AST-003 through AST-007.

### Priority 2 — Communication Bus Model (the backbone of E/E)
Replace bare `links[]` with a bus-aware connection model:
- Bus instances (CAN backbone, sub-CAN, LIN, Automotive Ethernet)
- ECU attachment to bus via transceiver (with protocol and connector)
- Bus properties: protocol, bandwidth, max load, physical layer
- Signal routing over bus (which signals travel on which bus)

This unblocks AST-002, AST-011, AST-017, AST-024.

### Priority 3 — Sensor and Actuator Architecture Entities
Promote sensors and actuators from hardware fixture strings to first-class architecture entities:
- Sensor/actuator type catalogue (with physical quantities, ranges, interfaces)
- Attachment to ECU via port (ADC, GPIO, SPI, I2C, CAN)
- Integration with the existing peripheral port system

Unblocks AST-007, AST-010.

### Priority 4 — Power Distribution Model
Add power domain hierarchy:
- Voltage domains (12V, 48V, 400V/800V for EV)
- Fuse box definitions with rating and allocation
- Ground point topology
- Power consumption budgets per ECU and per bus

Unblocks AST-019, AST-024.

### Priority 5 — Software Architecture Layers
Enrich the service model:
- Software components with interfaces (provided/required)
- Task/runnable decomposition within services
- OS and middleware layer modeling
- Communication interfaces (SOME/IP, DDS, CAN signal definitions)
- Deployment descriptors mapping SW components to HW resources

Unblocks AST-008, AST-009, AST-016, AST-018.

### Priority 6 — Validation and Analysis Engine
Build on the enriched model:
- Bus load analysis (CAN utilization, Ethernet bandwidth)
- Timing / schedulability analysis (worst-case response times)
- Memory budget validation
- Power budget roll-up
- Zone/domain boundary rule checking
- Safety and security boundary validation

Unblocks AST-020, AST-022, AST-023, AST-024.

### Priority 7 — Diagrams and Interoperability
- Data-flow, control-flow, sequence, and state-machine diagrams
- UML/SysML model import/export (XMI)
- AUTOSAR ARXML interoperability
- Architecture report generation (formatted documents)

Unblocks AST-012 through AST-015, AST-030 through AST-033.

### Priority 8 — Integration with Existing Hardware Fixtures
Bridge the architecture model and the virtual-hardware peripheral system:
- Map architecture-level ports to simulation peripheral ports
- Derive fixture configurations from architecture declarations
- Validate that architecture-declared I/O matches simulation capabilities

Unblocks AST-034 (configuration generation).

---

## 8. Summary

The current E/E architecture model provides a **working foundation** — ECUs, services, links, five architecture templates, 3D visualization, and basic topology analysis. The schema validates structure, CPU budgets, and dependency acyclicity.

The primary gaps are:
1. **No ECU type system** — all ECUs are abstract identical nodes
2. **No bus model** — links are protocol-less declared edges
3. **No hardware internals** — no processors, memory, transceivers
4. **No power distribution** — power link exists but carries no electrical data
5. **No software layers** — services are flat with no interface contracts
6. **No diagram types** beyond basic topology graph
7. **No interoperability** with industry standards (AUTOSAR, UML/SysML)

The recommended path forward starts with the ECU type system and communication bus model — these are the structural foundation upon which all other architecture studio capabilities depend.
