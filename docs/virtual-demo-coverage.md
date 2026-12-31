# Virtual demonstration coverage

Open **Demo Center** in the Studio toolbar. The center runs inside the existing
workbench and uses its project model, navigation, validation and undo history.
Demo 05 creates a Genesis project, checks a rejected and an accepted virtual
controller, executes the same 50-step reference input before and after the
change, exports a report and restores the original configuration.

The other 24 entries are guided routes to existing tools. Recording an
inspection records an operator observation. It does not execute or qualify the
underlying tool. Open the linked workspace and use its controls to run the
operation. The guide report preserves this distinction.

## Coverage and remaining work

| Demo | Available path | Boundary |
|---|---|---|
| 01 | Vehicle, architecture, reference simulation, scenario | Educational model |
| 02 | Vehicle geometry, scene editor, image export | Reference geometry, no certified CAD |
| 03 | OAIF review and mapping inspection | Supply admitted artifacts; full OAIF authoring and conformance require upstream tools |
| 04 | Architecture and synthetic runtime, native connection | Native execution requires an authorized host |
| 05 | Validated virtual replacement, deterministic reference comparison and restore | CPU and project constraints only; no normative OAIF certification |
| 06 | Service allocation and scenario | Reassignment validates configured resources and dependencies |
| 07 | Architecture reference and trade-off review | Reference comparison, not automatic transformation |
| 08 | Virtual target inventory and native observation | Native targets require a connected provider |
| 09 | Mapping review and supported mixed-provider controls | Native middleware integration depends on admitted providers |
| 10 | DBC and mapping review, communication records | Only supported profiles and supplied records |
| 11 | Source editing and development provider | Native build and deployment require an authorized toolchain |
| 12 | Architecture snapshots and revision checkpoints | OTA campaign and physical rollback unavailable |
| 13 | Synthetic simulation and scenario checks | No validated ADAS or physical actuation |
| 14 | ECU impact, diagnostics, simulation | Virtual configuration and observations only |
| 15 | Reference capture, replay, comparison | Requires a retained capture |
| 16 | Offline calibration document editing | Requires admitted calibration data |
| 17 | Controlled trace, local draft coverage, export | Evidence maturity remains scoped to records |
| 18 | Artifact inventory and portable session export | Operator-controlled local exchange |
| 19 | Declarative package admission | No independently qualified supplier IP isolation |
| 20 | Reference trade-off comparison | Costs are illustrative assumptions |
| 21 | Virtual target and native observation review | Hardware comparison depends on supplied observations |
| 22 | Development and OAIF review providers | External tools require authorization |
| 23 | Declarative extension admission and inventory | Executable marketplace plugins are not admitted |
| 24 | Scenario and regression review | Requires completed comparable runs |
| 25 | Local reference tools and workspace export | External providers are unavailable offline |

## Work still required for the full specification

The native Studio retains its existing engineering tools. The guided center
does not implement all proposed commercial workspaces. In particular, full
graphical OAIF authoring and binding generation, a general supplier catalog
with independent interface semantics, a complete OTA lifecycle, validated
ADAS and co-simulation, executable extension isolation, and a production
multi-user IP permission model need additional implementation and qualification.
The existing local assistant and review tools retain their own documented
scope. Physical integration and independent safety or cybersecurity
qualification require authorized external evidence.

## Presentation procedure

Select Demo 05 and start a Genesis project. Follow the twenty steps in order.
Stop the reference simulation before applying a configuration change.
Use **Open workspace** to inspect the existing tool and **Record inspection**
or **Execute step** to retain the observed result. Export the report before
restoring. Reset configuration requests confirmation and uses the native
project transaction and undo mechanisms.

The v0 design informed the guided flow and supplier comparison. The native
application remains the single execution surface. The earlier standalone
Next.js prototype is retained on its source branch for reference.

## Genesis evaluator walkthrough (local synthetic candidate)

Use this first-use sequence to evaluate the product without a connected native
provider. The procedure is source-backed, not an executed acceptance record.

### 1. Start the workspace

Use a fresh checkout of the exact Studio revision listed by the coordinated
Genesis release candidate. Follow the [standalone installation guide](standalone-demo.md),
then start `node tools/serve.mjs` and open the local workspace at
`http://127.0.0.1:8760/`. The dependency installation is required; the browser
does not fetch an engine from a remote service. No native runtime, physical ECU
or hardware laboratory is required for this synthetic path.

The toolbar offers two different entry points:

- **New project → Create Genesis vehicle** creates a configuration named
  **Genesis Vehicle 01** using the editable six-node zonal template.
- **Demo Center → 05 Multi-vendor ECU replacement → Start demonstration**
  creates a separate **Genesis demonstration** project after confirmation.
  Use this second entry point for the complete guided comparison. It retains
  existing projects. Keep that demonstration project active throughout.

The six logical nodes are the central computer (`hpc`), front-left,
front-right, rear-left, rear-right and cabin/body zones. The five declared
network links connect the hub to the five zones. These are configuration
declarations, not observations of deployed hardware.

### 2. Follow the flagship route

Use **Open workspace** to inspect the named control where appropriate; reopen
**Demo Center** to return to the guide. Use **Execute step** to record its scoped
result, then **Next step**. Some steps record an inspection only, rather than
executing the underlying workspace control. Do not treat guide progress as a
test verdict. Stop any running reference simulation before modifying the
configuration.

| Guide steps | Expected action or observation |
| --- | --- |
| 1–3 | Inspect the virtual vehicle, topology and selected front-left ECU. |
| 4–7 | Inspect declared mappings and synthetic comparison; distinguish fictional supplier CPU budgets from measured resource consumption. |
| 8–9 | The insufficient candidate is refused for exceeding its CPU budget; the project must remain unchanged. |
| 10–12 | Review the alternative, declared resources, dependency impact and signal contracts. |
| 13 | Confirm application of the validated alternative to the demonstration project. |
| 14–16 | Execute the same 50-step reference input after the change, inspect available reference observations, and compare with the baseline. |
| 17–18 | Review synthetic verification scope and cross-repository reference pointers in Requirements; inspect illustrative CPU/cost declarations. |
| 19 | Export demonstration evidence before restoring the configuration. |
| 20 | Confirm restoration of the original project configuration and finish. |

The expected outcome in the unchanged reference fixture is that the
insufficient fictional controller (declared CPU budget 0) is refused, while
the alternative Delta virtual controller (declared CPU budget 48) is admitted.
The comparison of the baseline and alternative uses the same provider and
input sequence and is expected to report `match: true` over the reference
model. A different result is a finding, not grounds to revise the acceptance
threshold. This built-in comparison is not an OAIF verification campaign.

### 3. Retain the actual result

Use **Export report** or execute step 19 to download `zarc-demo-05.json`.
Record the Studio source revision, host operating system and architecture,
Node.js and browser versions, disposition (pass/fail/incomplete), and any
unexpected output separately. The report's `before`, `after` and `records`
fields retain the reference inputs and observations; the flagship classification is
**Synthetic demonstration candidate**. Other guides export **Operator inspection candidate**.
Every step records its workspace, control, declared workspace provenance and record type:
synthetic reference action, operator inspection, reference pointer review, or report export request.
Declared workspace provenance is not proof of the data or provider actually observed.
`stepsRecorded` and `totalSteps` expose progress; the pre-restore export intentionally omits
the final restore step, and an export after restore records that action. `acceptance` remains
`NOT RUN`. Inspection records do not substitute for the actual actions and evidence of the
corresponding tool.

Step 17 makes the cross-repository trace references visible and records them in `traceReferences`.
The report cites the exact master SRS requirements and Genesis classification registers, distinguishing
mandatory candidate requirements from hardware-dependent and independent-provider replacement objectives.
It also retains an OAIF Genesis declaration pointer, the different Studio consumer pin, a historical
OAIF-verification campaign, ZARC reference scenario source, and the separate Studio native-provider pin.
These are read-only reference pointers; the campaign and native execution were not run by this guide.
No candidate requirement is marked accepted, no pin is changed, and no normative cutover is implied.
Follow the pinned repository revision and path in the report to inspect the upstream source.

The guided reference runs are computed independently of the visible simulation
capture controls. If a separate Measurement replay is needed, follow the
[standalone demo sequence](standalone-demo.md#demo-sequence) to make and export
a capture explicitly. Export the portable project configuration separately
through the Project workspace if needed. A project configuration export does
not save measurements or all session working state; see
[project persistence scope](project-storage.md#session-state-and-restart).

Retain screenshots from the actual evaluated application, not illustrative
marketing artwork. Note any unavailable renderer or fallback in the evaluation
record. A screenshot is not an acceptance result by itself.

### 4. Reproduce the narrow implementation checks

From the same source revision, after installing the declared dependency:

```sh
node --test tests/genesis-zonal-reference.test.mjs tests/ecu-replacement.test.mjs
```

These existing tests cover the generated six-node configuration, topology,
portable round-trip, route binding, candidate refusal, replacement and matching
synthetic reference runs. See [verification](verification.md) for the evidence
ladder and browser qualification boundary. Full browser execution, clean-install
evidence for the eventual release artifact, interface authority approval and
physical or independent qualification remain separate gates. This walkthrough
does not assert that they passed.

Source anchors: [project template](../lab/project.mjs),
[guide definitions and reference comparison](../studio/ecu-replacement.mjs),
[guide controller](../studio/app.mjs),
[Genesis structural tests](../tests/genesis-zonal-reference.test.mjs) and
[replacement tests](../tests/ecu-replacement.test.mjs).

## Workspace coverage inventory

| Area | Demonstration path | Remaining boundary |
|---|---|---|
| Shell and perspectives | Native tabs, split views, project explorer, inspector, command search and layout settings | Review per-device layout and localization before a public event |
| Vehicle twin | Native viewport, scene tools and text fallback | Reference assets and virtual functions |
| Architecture | Native topology, allocation, snapshots, undo and trade-off review | Changes are validated against the declared model |
| Catalog and replacement | Local declarative ECU candidates and the guided Genesis flow | Supplier semantic contracts need upstream artifacts |
| OAIF and interoperability | Admitted artifact review and mapping inspection | Full graphical authoring and native protocol qualification remain open |
| Runtime and hardware | Synthetic reference and available native provider controls | Authorized host required for native execution |
| Network and measurement | Mapping, capture, replay, signal analysis | Protocol support is scoped to admitted records and providers |
| Software and updates | Source workbench, development provider and configuration history | Production OTA and physical rollback remain open |
| Simulation and ADAS | Fixed-step reference, scenario runner and diagnostics | Validated ADAS and co-simulation remain open |
| Calibration and artifacts | Offline calibration and local artifact inventory | Format conversion is limited to admitted profiles |
| Verification and requirements | Scenario results, regression packages and trace review | Independent qualification requires external evidence |
| Supplier and trust | Local declarative packages and review boundaries | Production access control and IP isolation remain open |
| Extensions and assistance | Local admitted tools and existing advisory workspace | Executable marketplace isolation and external AI require separate authorization |
| Executive reporting | Native trade-offs and integrated review | Estimates remain explicitly illustrative |

## Flagship contract evidence

The supplier comparison uses illustrative signal contracts derived from the
reference service model and fictional supplier declarations. It checks meaning,
type, unit, exact version and required range containment. The impact preview
includes transitive service dependencies and direct network links. The
reference comparison checks each timestamped signal sample and final state
using identical inputs. The report retains the input sequence and observations.

These checks establish compatibility within the synthetic model. They do not
establish normative OAIF conformance, vendor hardware interoperability or
physical qualification. The other guided routes remain operator-led.
