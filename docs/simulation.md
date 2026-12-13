# Simulation

## Reference model
Legacy educational longitudinal point-mass approximation: acceleration = t*T*f - 7*b*f - 0.008*D*v*v - 0.1*(v>0), where T and D are vehicle parameters and f is road friction. Semi-implicit Euler integration uses a 100 ms step, clamps speed to [0,90] m/s, reports acceleration as speed difference divided by the step, advances position using the new speed, and changes heading by turn*speed*0.006. Positive mechanical traction work is mass*t*T*f*distance/3600000 kWh. No validated tires, ABS, steering geometry, battery, thermal, crash or safety model. Reset must reproduce the same starting state; wall time and renderer are irrelevant to fixed-step output. See ReferenceProvider.step in lab/domain.mjs and its analytic fixture in tests/evidence.test.mjs.
## Future provider contract
Describe fidelity and units; initialize(config, seed), reset(), step(dt, inputs), snapshot(), close(). Coordinator owns logical time; providers expose deterministic capability and failure/timeout. Co-simulation selects explicit solver, ordering, interpolation and rollback policy. Advanced fidelity requires calibration, independent reference datasets, uncertainty and model-domain evidence.
## ECU architecture
Virtual ECU availability and service allocation are explicit graph state. Removal preview lists hosted services and owned signals. Commit is simulation-only. The prototype does not automatically migrate services, assess safety or imply a physical vehicle can continue driving. Future migrations require capacity, interface, timing and safety constraints. Demonstration scenarios use fictional ECUs only.

## Selectable SI motion candidate

The existing synthetic provider supports `vehicleModel: 'si-motion/1'` and the
Motion model selector in the browser. The legacy default and checkpoint identity
are retained. The candidate uses a 100 ms fixed grant, declared mass, effective
drag area, rolling resistance, bounded drive/brake forces, 2.7 m wheelbase and
constant-curvature integration. The speed cap is 15 m/s; the grip budget reduces
requested curvature and gives braking priority. It reports planar position and
yaw rate; positive mechanical work is not battery/fuel energy. The 3D renderer
still uses illustrative visual pitch/roll and is not suspension simulation.
Hardware gating and selected logical faults remain synthetic. No native bus,
tire-force, suspension, calibration or physical qualification is inferred.
Run `node --test tests/si-motion.test.mjs` for the scoped source test suite.
