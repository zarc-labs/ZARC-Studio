# Phase F — Vehicle Physics and Dynamics Review

**Date:** 2026-12-12
**Branch:** phase-f/vehicle-physics-20261212
**Scope:** ZARC-Studio (`lab/`) and ZARC (`src/engineering/simulation/`) physics models
**Status:** Review only — no physics models modified

---

## 1. Executive Summary

ZARC-Studio currently provides two **educational-grade** longitudinal vehicle motion models and a kinematic bicycle extension. Neither model claims physical qualification, calibration against measured data, or scientific defensibility beyond illustrative behavioural fidelity. The ZARC upstream repository contributes a longitudinal integer point-mass fixture for closed-loop controller testing, but no tire, suspension, powertrain, or multi-body dynamics.

**Current declared fidelity (from code metadata):**
- Legacy model: *"Educational longitudinal + kinematic yaw"*
- SI model: *"Uncalibrated SI point-mass and grip-limited kinematic bicycle"*
- ZARC closed-loop: *"integer longitudinal point model; no tire, road geometry or traffic dynamics"*

**Key finding:** The directive (Phase 16, STU-SIM-003) requires that *"Advanced dynamics SHALL support admitted tire, suspension, powertrain, energy and thermal models"* — this requirement is **DRAFT / NOT RUN** and no implementation exists. The currently modeled physics are appropriate for an educational behavioural fixture but are not scientifically defensible as vehicle dynamics simulation.

---

## 2. Model Inventory

### 2.1 Legacy ReferenceProvider (`lab/domain.mjs`)

**Physical quantities modeled:**
| Quantity | Symbol | Unit | Range |
|----------|--------|------|-------|
| Speed | `speed` | m/s | [0, 90] |
| Acceleration | `acceleration` | m/s² | derived |
| Position | `position` | m | unbounded |
| Heading | `heading` | illustrative angular quantity | unbounded |
| Energy | `energy` | kWh | cumulative |

**Vehicle type parameters:**
| Type | Mass (kg) | Drag (dimensionless) | Traction (m/s²) |
|------|-----------|----------------------|------------------|
| EV | 1850 | 0.29 | 4.1 |
| ICE | 1450 | 0.34 | 3.2 |
| Hybrid | 1700 | 0.31 | 3.6 |
| Commercial | 5500 | 0.55 | 1.9 |

**Equations of motion (forward Euler, dt = 0.1 s):**
```
acceleration = throttle × traction × friction − brake × 7 × friction
             − 0.008 × drag × speed² − 0.1 × (speed > 0)
speed' = clamp(speed + acceleration × dt, 0, 90)
heading' = heading + steering × speed × 0.006
energy' = energy + max(0, throttle × speed × mass × 0.001) × dt / 3600
```

**Assumptions:**
- Point mass; no spatial extent, no weight distribution
- Drag parameter is dimensionless coefficient, not measured CdA
- Constant traction limit (not speed-dependent torque curve)
- Fixed braking deceleration of 7 m/s² at full brake
- Rolling resistance lumped into the 0.1 constant drag term
- No road gradient, no wind, no load transfer
- Steering affects heading only; no lateral position, no yaw dynamics
- Energy is a rough illustrative proxy, not battery/fuel consumption

**Validity range:** Educational demonstration only. No calibrated physical correspondence.

### 2.2 SI Motion Provider (`lab/si-motion.mjs`)

**Physical quantities modeled:**
| Quantity | Symbol | Unit | Range |
|----------|--------|------|-------|
| Speed | `speed` | m/s | [0, 15] |
| Position (scalar) | `position` | m | cumulative arc length |
| Planar position | `x`, `y` | m | Cartesian |
| Heading | `heading` | rad | unbounded |
| Yaw rate | `yawRate` | rad/s | derived |
| Energy | `energy` | kWh (mechanical traction work) | cumulative |

**Constants:**
| Constant | Value | Unit |
|----------|-------|------|
| G | 9.80665 | m/s² |
| DT | 0.1 | s |
| WHEELBASE | 2.7 | m |
| MAX_STEERING | 0.42 | rad |
| ROLLING | 0.012 | dimensionless coefficient |
| AIR_DENSITY | 1.225 | kg/m³ |
| MAX_SPEED | 15 | m/s (54 km/h) |

**Equations of motion (forward Euler, dt = 0.1 s):**
```
grip = friction × G
resistance = ROLLING × G + 0.5 × AIR_DENSITY × drag × speed² / mass
drive = min(throttle × traction, grip, max(0, (MAX_SPEED − speed)/DT + resistance))
braking = min(brake × 7, grip)
tire = drive − braking
acceleration = tire − resistance

// Kinematic bicycle:
curvature = clamp(tan(steering_angle) / WHEELBASE, −curvatureLimit, curvatureLimit)
curvatureLimit = sqrt(max(0, grip² − tire²)) / peak_speed²
delta = distance × curvature
heading' = heading + delta
x' = x + (sin(heading') − sin(heading)) / curvature   // exact arc
y' = y + (cos(heading) − cos(heading')) / curvature    // exact arc
energy' = energy + mass × drive × distance / 3600000
```

**Assumptions:**
- Point mass with fixed 2.7 m wheelbase (kinematic bicycle)
- Drag parameter interpreted as effective area in m² (not dimensionless Cd)
- No tire relaxation or slip-angle dynamics; combined grip allocation is algebraic
- Braking gets priority over drive in the grip budget

> **Note:** The SI motion model applies braking priority — when brake is applied, throttle is suppressed (`si-motion.mjs:27`). The equations above assume non-braking conditions.

- No suspension, no roll, no pitch, no vertical dynamics
- No powertrain model (torque curve, gearbox, efficiency map)
- Energy is positive mechanical traction work only
- Constant-curvature arc integration for position (exact for constant curvature)
- Speed capped at 15 m/s; no high-speed behaviour claimed

**Validity range:** Low-speed (≤54 km/h) educational manoeuvres. Not calibrated. No tire-force dynamics, suspension, or validated handling.

### 2.3 ZARC Closed-Loop Scenario (`src/engineering/simulation/closed_loop_scenario.py`)

**Physical quantities modeled:**
| Quantity | Unit | Range |
|----------|------|-------|
| Speed | mm/s | [0, 40000] |
| Position | mm | cumulative |
| Acceleration command | mm/s² | [−2000, 2000] |

**Equations of motion (integer arithmetic, dt = 0.1 s):**
```
sensed = speed + noise (±10 mm/s, deterministic PRNG)
command = clamp((target − sensed) × 2, −2000, 2000)   // P-controller
speed' = clamp(speed + command × dt / 1000, 0, 40000)
position' = position + (old_speed + speed') × dt / 2000
```

**Assumptions:**
- Purely longitudinal integer point-mass
- No physical force model — P-controller drives speed toward target
- No drag, rolling resistance, gravity, tire or suspension
- Sensor noise is additive uniform ±10 mm/s
- All units in mm and mm/s (not SI base units)
- Logical clock only; no native firmware or independent solver

**Validity range:** Functional controller testing fixture. Not a vehicle dynamics model.

### 2.4 Virtual Hardware Fixture (`lab/virtual-hardware.mjs`)

The virtual hardware model computes logical peripheral signals (GPIO, ADC, DAC, PWM, sensors) but **does not model vehicle physics**. The battery SOC, voltage, temperature and motor RPM are behavioural approximations:
- Battery: simple coulomb counting with fixed load currents
- Motor: first-order lag toward throttle-proportional target RPM
- Temperature: first-order lag toward ambient with throttle heating
- Speed sensor: vehicle speed + small deterministic noise

These are peripheral/ECU simulation signals, not physical vehicle dynamics.

### 2.5 Vehicle Geometry (`lab/vehicle-geometry.mjs`)

Procedural 3D mesh generation for four vehicle silhouettes (EV, ICE, Hybrid, Commercial). Provides:
- Body shell, cabin, glazing, wheels, chassis, powertrain visual shapes
- Right-handed Y-up coordinate system, units in metres
- Material definitions (paint, glass, rubber, metal, etc.)

**No physics content** — purely visual/geometry. Mass, dimensions and wheel placements are authored for visual appearance, not physical correspondence.

---

## 3. Integration Method Assessment

### 3.1 Time Step

| Model | Step (ms) | Integration method |
|-------|-----------|--------------------|
| Legacy ReferenceProvider | 100 | Forward Euler |
| SI Motion Provider | 100 | Forward Euler (speed); exact arc (position) |
| ZARC Closed-Loop | 100 | Forward Euler (integer arithmetic) |

### 3.2 Numerical Stability Concerns

1. **Forward Euler at 100 ms is coarse** for vehicle dynamics. Typical real-time simulators use 1–10 ms for chassis dynamics. At 100 ms:
   - Speed integration can overshoot at high acceleration (legacy: up to 4.1 m/s² × 0.1 s = 0.41 m/s per step)
   - Brake-to-stop events have up to 100 ms of uncertainty in stopping position
   - The SI model partially mitigates this with the `movingDt` correction for stop events

2. **Legacy model acceleration formula** uses `speed²` drag evaluated at the start of the step (explicit Euler). At 90 m/s (324 km/h), the drag term is `0.008 × 0.55 × 90² = 35.6 m/s²`, which dominates and could cause instability if the step were larger.

3. **SI model** uses start-of-step speed for drag, which is consistent with explicit Euler. The speed cap at 15 m/s keeps drag forces modest (`0.5 × 1.225 × 2 × 15² / 1000 = 0.276 m/s²` for a 1000 kg vehicle).

4. **No sub-stepping, no implicit integration, no adaptive step.** The fixed 100 ms grant is a deliberate design choice for determinism and reproducibility, not for numerical accuracy.

5. **ZARC closed-loop** uses integer arithmetic exclusively, which avoids floating-point non-determinism but limits resolution to 1 mm/s and 1 mm position increments.

---

## 4. Dimensional Consistency Check

### 4.1 Legacy Model

| Term | Expression | Dimension | Consistent? |
|------|-----------|-----------|-------------|
| Traction force | `throttle × traction` | m/s² (traction is m/s²) | ✓ acceleration |
| Brake force | `brake × 7` | m/s² (7 is m/s²) | ✓ acceleration |
| Drag | `0.008 × drag × speed²` | drag is dimensionless × (m/s)² → m²/s² | **✗ Not acceleration** |
| Rolling | `0.1 × (speed > 0)` | implicit m/s² | **✗ Not acceleration** |

**Finding:** The legacy model has **dimensional inconsistencies**. The drag coefficient 0.008 has implicit units of 1/m, and the rolling resistance 0.1 has implicit units of m/s². These are not documented. The equation works numerically but is not dimensionally transparent.

### 4.2 SI Motion Model

| Term | Expression | Dimension | Consistent? |
|------|-----------|-----------|-------------|
| Grip | `friction × G` | dimensionless × m/s² = m/s² | ✓ |
| Rolling resistance | `ROLLING × G` | dimensionless × m/s² = m/s² | ✓ |
| Air drag | `0.5 × ρ × A × v² / m` | kg/m³ × m² × (m/s)² / kg = m/s² | ✓ |
| Drive limit | `throttle × traction` | traction bounded to m/s² | ✓ |
| Energy | `mass × drive × distance / 3600000` | kg × m/s² × m / 3.6e6 = kWh | ✓ |

**Finding:** The SI model is **dimensionally consistent** in SI units. The drag parameter is explicitly documented as effective area in m². Energy conversion to kWh uses the correct factor (3.6e6 J/kWh).

### 4.3 ZARC Closed-Loop

All quantities in mm, mm/s, mm/s². Integer arithmetic. Internally consistent within its own unit system, but **not SI** and not convertible to physical forces without additional assumptions about mass.

---

## 5. Gap Analysis

### 5.1 Directive Tasks vs. Current Implementation

The Phase 16 directive defines task IDs (SIM-001 through SIM-038) that are distinct from the formal requirement IDs in `requirements/register.json` (STU-SIM-001 through STU-SIM-007). The table below references directive task IDs where no corresponding register requirement exists.

| Directive Task (Phase 16) | Status | Current Coverage |
|-----------------------------------|--------|------------------|
| SIM-002: Reference dynamics with documented assumptions | TESTED | ✓ Legacy + SI models with documented limits (see STU-SIM-002) |
| SIM-003: Tire, suspension, powertrain, energy, thermal models | DRAFT / NOT RUN | **✗ None implemented** (see STU-SIM-003) |
| SIM-006: Roads, traffic, weather, friction, sensor models | DRAFT / NOT RUN | Partial: friction input exists; no road, traffic, weather (see STU-SIM-006) |
| Directive task SIM-010: Environmental model interfaces | NOT RUN | **✗ Not implemented** (no corresponding register requirement) |
| Directive task SIM-027: FMI/FMU interoperability | NOT RUN | **✗ Not implemented** (no corresponding register requirement) |
| Directive task SIM-028: OpenDRIVE interoperability | NOT RUN | **✗ Not implemented** (no corresponding register requirement) |
| Directive task SIM-029: OpenSCENARIO interoperability | NOT RUN | **✗ Not implemented** (no corresponding register requirement) |
| Directive task SIM-030: ASAM OSI interoperability | NOT RUN | **✗ Not implemented** (no corresponding register requirement) |
| Directive task SIM-032: CARLA integration evaluation | NOT RUN | **✗ Not evaluated** (no corresponding register requirement) |
| Directive task SIM-038: Model validity and fidelity documentation | NOT RUN | Partial: metadata limitations exist (no corresponding register requirement) |

### 5.2 Physics Domain Gap Matrix

| Physics Domain | Modeled? | Detail |
|----------------|----------|--------|
| **Vehicle mass** | Partial | Single scalar; no payload, no CG, no mass distribution |
| **Longitudinal dynamics** | Partial | Point-mass Euler integration; no force decomposition beyond drag + rolling |
| **Lateral dynamics** | Minimal | Kinematic bicycle (SI only); no slip angles, no lateral force |
| **Vertical dynamics** | **Not modeled** | No suspension, no heave, no road profile |
| **Roll** | **Not modeled** | 3D renderer uses illustrative visual roll only |
| **Pitch** | **Not modeled** | 3D renderer uses illustrative visual pitch only |
| **Yaw** | Minimal | Kinematic yaw from bicycle geometry; no yaw inertia |
| **Tire-road interaction** | Minimal | Combined grip budget (SI); no slip ratio, no slip angle, no Pacejka |
| **Load transfer** | **Not modeled** | No longitudinal or lateral load transfer |
| **Suspension** | **Not modeled** | No spring, damper, or anti-roll bar |
| **Aerodynamic drag** | Partial | Quadratic speed drag; no lift, no side force, no moment |
| **Rolling resistance** | Partial | Constant coefficient (SI: 0.012) |
| **Road gradient** | **Not modeled** | No incline/decline forces |
| **Braking** | Minimal | Fixed deceleration limit; no ABS, no brake bias, no fade |
| **Traction** | Minimal | Fixed acceleration limit; no torque vectoring, no limited-slip |
| **Stability control** | **Not modeled** | No ESC, no yaw rate control |
| **Powertrain (EV)** | **Not modeled** | No motor map, no battery model, no regen |
| **Powertrain (ICE)** | **Not modeled** | No engine map, no transmission, no fuel consumption |
| **Powertrain (Hybrid)** | **Not modeled** | No blending strategy, no charge-depletion |
| **Environmental conditions** | **Not modeled** | No temperature effect, no altitude, no wind |
| **Road surface** | **Not modeled** | Friction coefficient is a scalar input, not a surface property |

---

## 6. Verification Test Assessment

### 6.1 Existing Physics Tests

| Test File | What It Tests | Physics Coverage |
|-----------|---------------|------------------|
| `tests/si-motion.test.mjs` | Constant-force integration, stop distance, curvature, combined grip, speed bound, checkpoint restore | Analytic reference cases for the SI model's own equations |
| `tests/simulation-engine.test.mjs` | Lifecycle, determinism, fault injection, hardware gating, checkpoint, renderer cadence | Engine infrastructure, not physics accuracy |

### 6.2 What the SI Motion Tests Verify

1. **Constant force integration:** With mass=1000, drag=0, traction=2, verifies that after 10 steps (1 s) at full throttle, speed = 2 − 0.012×G ≈ 1.8824 m/s, and position matches analytic uniform-acceleration formula.
2. **Braking to stop:** Verifies stopping distance matches `v²/(2×(brake_decel + rolling))`.
3. **Curvature and grip:** Verifies that the kinematic bicycle follows a constant-radius arc, and that the combined grip limit reduces curvature.
4. **Determinism:** Two runs with same seed and inputs produce byte-identical output.
5. **Checkpoint restore:** State can be saved and restored transactionally.

### 6.3 What Is NOT Tested

- **Physical accuracy against real-world data:** No comparison to measured vehicle performance
- **Energy conservation:** No test that kinetic energy matches work done
- **High-speed stability:** No test of numerical behaviour near the speed limit
- **Edge cases:** No test of zero-friction, maximum gradient, or conflicting inputs
- **Cross-model consistency:** No test that legacy and SI models agree in their overlapping domain
- **Multi-vehicle interaction:** Not applicable — single vehicle only
- **Publication-grade validation:** No uncertainty quantification, no comparison to published benchmarks

---

## 7. Recommended Implementation Priorities

Ordered by engineering importance for progressing toward the directive's requirements:

### Priority 1 — Foundation (prerequisite for all advanced dynamics)

1. **Declare modeling scope formally.** Document what fidelity levels are supported, what is explicitly excluded, and what the validity boundaries are. Tag each model with a fidelity classification.
2. **Add center of gravity and mass distribution.** Even a simple two-axle static load distribution is needed before load transfer can be computed.
3. **Implement a proper numerical integrator.** Move from 100 ms forward Euler to a sub-stepped RK4 or semi-implicit method for the dynamics solver, while retaining the 100 ms logical step for the simulation clock.

### Priority 2 — Core Vehicle Dynamics (STU-SIM-003 partial)

4. **Longitudinal tire model.** Implement a basic slip-ratio model (e.g., linear or simple Pacejka) separating drive/brake slip from lateral slip.
5. **Lateral tire model.** Implement slip-angle-based lateral force for at least two axles.
6. **Load transfer.** Compute static + dynamic load transfer (longitudinal under accel/brake, lateral in corners) to update per-wheel normal forces.
7. **Suspension model.** At minimum, a single-degree-of-freedom spring-damper per corner for vertical load computation.

### Priority 3 — Powertrain and Energy (STU-SIM-003 partial)

8. **EV powertrain model.** Motor torque-speed map, battery state-of-charge, regenerative braking.
9. **ICE powertrain model.** Engine torque map, transmission gears, fuel consumption map.
10. **Thermal model.** At minimum, battery/electrical thermal limits affecting power availability.

### Priority 4 — Environment and Scenario (STU-SIM-006)

11. **Road model.** Gradient, surface friction coefficient as a spatially varying property.
12. **Environmental conditions.** Air density variation with altitude and temperature, wind.
13. **Road and traffic scenario interfaces.** Align with OpenSCENARIO or a compatible scenario description.

### Priority 5 — Interoperability (STU-SIM-027 through 032)

14. **FMI/FMU adapter.** Allow external models to be coupled as co-simulation partners.
15. **OpenDRIVE road description.** Import road geometry from standard format.
16. **CARLA or equivalent 3D simulator bridge.** For high-fidelity visualization and sensor simulation.

---

## 8. Declared Modeling Scope

Based on the current implementation, the following fidelity level is achievable and honestly declared:

### Current Capability Statement

> ZARC-Studio provides an **educational behavioural fixture** for vehicle motion simulation. The models are:
>
> - **Longitudinal:** Point-mass Euler integration with quadratic drag and rolling resistance. Speed range 0–15 m/s (SI model) or 0–90 m/s (legacy, uncalibrated). The 0–90 m/s range is a velocity clamp, not a reachable equilibrium — actual top speed depends on powertrain and drag parameters.
> - **Lateral:** Kinematic bicycle model with fixed wheelbase (2.7 m) and combined-grip curvature limiting. No slip-angle dynamics.
> - **Vertical:** Not modeled. 3D renderer pitch/roll are visual only.
> - **Powertrain:** Not modeled. Energy is illustrative mechanical work.
> - **Tire:** No tire-force model. Grip is a scalar friction coefficient.
> - **Suspension:** Not modeled.
> - **Environment:** Not modeled beyond a scalar friction input and constant air density.
>
> **The simulation is deterministic, fixed-step (100 ms), and reproducible.** It is suitable for ECU architecture exploration, peripheral fault injection, and educational demonstration. It is **not suitable** for:
> - Predicting real vehicle performance, handling, or safety
> - Calibrating controllers against physical vehicle behaviour
> - Certifying or validating any physical system
> - Any engineering decision requiring physical accuracy

### Fidelity Classification

| Aspect | Level | Description |
|--------|-------|-------------|
| Longitudinal | **Behavioural** | Correct sign and monotonicity; not quantitatively accurate |
| Lateral | **Kinematic** | Geometry-only; no force computation |
| Vertical | **Absent** | No model exists |
| Tire | **Friction circle** | Scalar grip budget; no slip dynamics |
| Powertrain | **Absent** | No torque/speed/efficiency model |
| Energy | **Illustrative** | Mechanical work only; not consumption |
| Thermal | **Absent** | No thermal model |
| Environment | **Minimal** | Constant density, scalar friction |

---

## Appendix A: File Reference

| File | Repository | Role |
|------|-----------|------|
| `lab/domain.mjs` | ZARC-Studio | Legacy vehicle types, ReferenceProvider, parameters |
| `lab/si-motion.mjs` | ZARC-Studio | SI point-mass + kinematic bicycle |
| `lab/simulation-engine.mjs` | ZARC-Studio | Provider-independent simulation loop |
| `lab/simulation-reference.mjs` | ZARC-Studio | BehaviouralReferenceProvider, metadata |
| `lab/virtual-hardware.mjs` | ZARC-Studio | Peripheral and ECU behavioural model |
| `lab/vehicle-geometry.mjs` | ZARC-Studio | Procedural 3D mesh (visual only) |
| `lab/measurement.mjs` | ZARC-Studio | Signal observation and recording |
| `core/clock.mjs` | ZARC-Studio | Deterministic fixed-step logical clock |
| `src/engineering/simulation/closed_loop_scenario.py` | ZARC | Integer longitudinal point-mass |
| `src/engineering/simulation/vehicle_scene.py` | ZARC | glTF scene export (visual only) |
| `src/engineering/simulation/vehicle_presentation.py` | ZARC | Evidence replay presentation (visual only) |

## Appendix B: Requirements Cross-Reference

| ID | Statement | Status | Evidence |
|----|-----------|--------|----------|
| STU-SIM-001 | Replaceable provider contract | DRAFT | NOT RUN |
| STU-SIM-002 | Reference dynamics with documented assumptions | TESTED | INTERNAL TEST |
| STU-SIM-003 | Tire, suspension, powertrain, energy, thermal models | DRAFT | NOT RUN |
| STU-SIM-004 | Scenario controls, replay, deterministic execution | TESTED | INTERNAL TEST |
| STU-SIM-005 | Co-simulation and clock synchronization | DRAFT | NOT RUN |
| STU-SIM-006 | Roads, traffic, weather, friction, sensor models | DRAFT | NOT RUN |
| STU-SIM-007 | Failure injection confined to virtual simulation | DRAFT | NOT RUN |
