# Agent 05 — architecture workbench candidate

Start the existing local server with `npm start` after the documented `npm ci --ignore-scripts`. Open **http://127.0.0.1:8760/lab/architecture-studio.html**. The existing lab remains unchanged. This workbench deliberately reuses the admitted version-1 project, transactional edits, existing geometry kernel and synthetic reference provider, rather than copying or altering evidence-pinned implementation files.

## Exercise

1. Load a vehicle and topology. Select an ECU in the diagram, accessible selector or 3D viewport. Change the declared metre position, add a controller or assign a service. Invalid capacity and unknown host edits are rejected by the existing project validator.
2. Connect or disconnect a declared network or power link. Observe the logical connectivity and service-dependency warnings, then undo or redo. Network components are undirected declarations among enabled ECUs; power does not establish a network path. The model's existing service availability is kept separate from declared connectivity.
3. Capture a comparison baseline, preview and confirm a virtual removal, inspect the change report and restore. Baselines are session-local; project exports contain configuration only. Export the architecture report for declared resource, topology, dependencies, template variants and current synthetic hardware observations.
4. Switch exterior, x-ray, exploded and network-only views. The authored EV, ICE, Hybrid and Commercial geometry is in metres; the 3D view is not OEM CAD. If WebGL fails, all engineering editing remains available through the graph and selector.
5. Step the existing synthetic provider in 100 ms increments. Inspect the 13-component reference plant, connection availability and signal provenance; optional declarative peripheral configuration is accepted through the same provider validation. Project edits start a fresh synthetic session; an incompatible hardware configuration is reset to the default fixture with an explicit notice.

## Verification and boundaries

Run `node --test tests/agent05-architecture.test.mjs`, `python tools/architecture.py` and the existing full verification suite. New test cases cover all 20 reference configurations, rollback and refusal, declared connectivity, variant estimates, authored geometry and actual synthetic-provider observations. A browser qualification result must be recorded separately; this document does not claim that a test has run.

Candidate coverage includes AST-001–009, AST-011–012, AST-016–019, AST-021, AST-024–027, AST-029–030 and AST-033 in a bounded version-1 virtual model. This is a contribution map, **not** task closure or requirement verdicts. Explicit interface/port modeling, sequence/state/control-flow models, timing and safety/security constraints, requirement trace links, UML/SysML and AUTOSAR interoperability, and generated production code/configuration remain outside this increment. Hardware remains the existing uncalibrated educational reference, not CPU emulation, real hardware or validated electrical behavior. No release, independent approval or product acceptance is claimed. Existing evidence records are not repinned or promoted.
