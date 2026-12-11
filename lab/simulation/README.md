# Synthetic virtual hardware simulation — candidate

The simulation is an educational behavioural fixture, **not actual ZARC execution, firmware, physical accuracy, safety evidence or real hardware qualification**. It does not create a native-runtime bridge or depend on a renderer. Existing `lab/domain.mjs`, `Project`, `ReferenceProvider`, `availability`, `samples`, `Recorder` and `scenario` APIs remain unchanged. The new provider composes the existing longitudinal and yaw model, not a second vehicle model.

## Run

Node 22 or later, from repository root:

```sh
node --test tests/simulation-engine.test.mjs tests/lab.test.mjs
node tools/simulation-headless.mjs examples/simulation-scenario.json
```

Version-1 scenario JSON accepts `version`, `inputs` (required), `seed` (uint32, default 1), `project` (existing version-1 project, optional), and `captureLimit` (0–256, default 64). Optional `hardware`, `checkpoint` and `emitCheckpoint` configure, resume and export the replay journal. Files must be regular UTF-8 JSON files of at most 2 MB. Input is a complete per-tick stimulus: omitted fields return to their documented defaults. Replay always resets before running and captures only a bounded suffix of frames; `dropped` records omitted frames. An error exits nonzero; no successful replay result is emitted for incomplete execution.

Programmatic example:

```js
import {Project} from './lab/domain.mjs';
import {createReferenceSimulation} from './lab/simulation-reference.mjs';
import {replayScenario} from './lab/simulation-engine.mjs';
const engine = createReferenceSimulation(new Project(), {seed: 42});
engine.start();
const frame = engine.step({throttle: .6, switch: 1, pwm: 6000});
engine.pause();
engine.singleStep({throttle: .6});
engine.resume();
engine.stop();
const result = replayScenario(engine, [{switch: 1}, {switch: 0}]);
engine.close();
```

## Execution semantics

`SimulationEngine` uses the existing `core/clock.mjs` and `runSteps`, with a whole-number fixed step of 1–250 ms, one logical tick per admitted step. The reference provider requires 100 ms to match the legacy plant. No wall-time accumulation, animation callback or renderer measurement enters the model. The caller chooses when to request the next logical step. A renderer may skip observations, but it must not skip or duplicate logical inputs if it wants the same outcome. Comparison assumes the same supported numeric execution environment and model version; cross-runtime floating-point equivalence is not qualified.

The synchronous trusted in-process model interface follows the execution contract described in `docs/simulation.md`: `initialize(config, seed)`, `reset()`, `step(dtMs, input)`, `snapshot()`, `close()`. Optional `validateInput` rejects bad stimuli before advancing logical time. `REFERENCE_DESCRIPTOR` matches the existing host provider record fields; it is not an IPC endpoint or an external runtime. An execution error marks the session `failed`; reset is required, and no failed-state observation is presented as valid. Providers must be trusted, bounded and exclusively owned by an engine; generic third-party model code is not sandboxed. The reference factory uses the existing project validation and snapshots the needed configuration fields. Edits to the project require a fresh session; no live migration is implied.

| State | Admitted operations |
|---|---|
| ready | start, singleStep, reset, snapshot, close |
| running | step, pause, stop, snapshot, close |
| paused | resume, singleStep, stop, reset, snapshot, close |
| stopped | start, reset, snapshot, close |
| failed | reset, close |
| closed | close (idempotent) |

Stop retains state; start from stopped continues it. Reset restores the original project snapshot, seed, zero vehicle speed/position/time, 80% battery SOC, 20 °C thermal state, zero counters, faults, motor and fan speed. A detached snapshot remains observational. Explicit checkpoint()/restore() provide deterministic replay restoration; restore is admitted only outside a running session and enters paused state. The original seed, projected project configuration, provider version and hardware configuration must match. Replay is staged and rejected without replacing the current model on incompatible or invalid input. The seeded PRNG draws in fixed order at each tick. To reproduce a run, use the same project, seed and complete ordered input sequence. `projectSamples` and `hardwareSamples` are separate existing `Recorder`-compatible arrays (do not mix if combined frame would exceed Recorder limits). Samples have simulation provenance, logical timestamps, units and explicit quality; metadata describes limitations. Hardware signal values with `stale` or `unavailable` quality are null, never presented as valid data.

## Models and connections

The default 13-component fixture contains body, drive, sensor and power ECU roles; relay, lamp, motor, fan, battery, supply, and speed/temperature/voltage sensors. The fixture roles may be mapped to project ECUs; additional typed declarative ports may be allocated to any project ECU. The plant still reuses existing project service availability. The five declared connections represent logical GPIO, power, PWM and sensor dependencies, not physical wiring or network emulation. The speed sensor sees previous-tick plant speed; speed invalidity interrupts fixture traction, not a qualified fail-safe controller. Project brake and steering retain their existing legacy service semantics; the fixture battery is not a physical energy balance with the plant. Motor and fan lag, voltage, current, battery SOC and temperature are uncalibrated examples. PWM is duty ratio only, timer is logical milliseconds while body ECU is available, button counter counts rising edges observed when powered. GPIO values are 0/1, analog volts 0–5, ADC/DAC values 0–65535 and PWM duty 0–10000 basis points, matching upstream logical ranges where applicable. Counts/timers saturate at 2147483647. Every model is marked `synthetic-behavioural` in the snapshot metadata.

Input fields and defaults: throttle/brake 0 (0–1), steering 0 (-1–1), friction 1 (0.1–1), switch/button 0 (0/1), analogV 0 (0–5 V), pwm 0 (integer 0–10000), charge 0 (0–1), ambientC 20 (-40–85 °C), powerEnabled 1 (0/1), faults empty. Faults are closed declarative objects `{target, kind, durationTicks}`; kinds `shutdown` (fixture component), `stale` (sensor only), `interruption` (declared connection only). Duration includes the tick on which the fault was applied. A new fault for the same target replaces the existing one, and expiry automatically restores normal logical behaviour. At most eight new fault actions per tick, 1000 ticks per fault, 18 distinct active targets. All fault actions are local to the synthetic model; no host, network or real peripheral is addressed.

## Resource limits

1,000,000 ticks per session, 10,000 inputs per scenario, at most 256 captured snapshots, bounded projected project inventory (128 ECUs, 256 services, 64 capabilities per ECU, 256 dependencies per service), 64 additional ports, 64 additional links and no unbounded event queue. A zero capture limit retains no intermediate frames. Limits apply to the built-in candidate; external provider resource enforcement, cancellation of arbitrary code, worker isolation and physical real-time guarantees are not implemented.

## Integration boundary

Agent 01 owns the shared execution contract evolution; this module uses the existing published execution-method proposal and the current shared clock rather than introducing a second core protocol. Agents 04 and 06 can consume `createReferenceSimulation` after reviewing the data and lifecycle semantics; no shared `lab/domain.mjs` edits are included. The browser now consumes the same engine, with separate peripheral inspection and project-service capture. Agent 02 owns actual ZARC execution. No TODO acceptance status, requirements baseline or evidence register is changed by this increment. Local tests are candidate evidence only. Cross-host numerical qualification and formal requirements acceptance remain open.

## Configurable hardware and checkpoints (provider 1.1.0)

Import the hardware configuration object into the Studio hardware panel or supply it as the scenario's `hardware` field. See [the example](../../examples/simulation-hardware.json) (ECU IDs must exist in the active project). The closed schema admits up to 64 ports and 64 links, optional fixture role mapping and initial SOC, temperature and speed. Ports specify id, ecu, kind, direction and initial integer value; supported kinds are gpio, adc, dac, pwm, timer and counter. Connect output to compatible input of the same kind or DAC to ADC; each destination has one driver and each link has exactly one logical tick of latency. Unconnected GPIO/ADC/DAC/PWM ports hold their last admitted stimulus; timers advance in logical milliseconds and counters increment on rising-edge input pulses. Only declarative integer values and connections are executed. Inputs to the additional ports are supplied in `ports`, isolated failures in `peripheralFaults`; the GUI exposes standard fixture stimuli, dynamically generated controls for unconnected additional ports, and a bounded isolated-fault action queued for the next tick. Headless and programmatic execution accept the complete ordered stimulus sequence. A disabled project ECU makes its mapped ports and fixture roles unavailable; invalid signals are null. No firmware, bus arbitration, physical wiring, electrical accuracy or safety qualification is implied.

Checkpoint export retains normalized input history (at most 10,000 ticks AND 1,000,000 UTF-8 bytes), with a configuration identity limited to 250,000 UTF-8 bytes. Exceeding history capacity disables checkpointing until reset but does not stop logical execution. Restore replays the journal into detached models, including PRNG, active fault durations, peripheral connections and plant state. The format is not a trusted signature, archival state dump or arbitrary native runtime checkpoint. Headless output includes a checkpoint only when `emitCheckpoint:true` is requested. Browser checkpoint import requires an existing matching project/hardware configuration; capture and trends restart on restore or a physics-relevant project edit. Unassigned ECUs, geometry, package metadata and view selection do not invalidate simulation state; checkpoint identity includes only simulation-relevant ECUs and services. Cancelled or rejected project replacements retain the current session. Rendering only observes snapshots.

