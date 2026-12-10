# Simulation

## Reference model
Educational longitudinal point-mass approximation: acceleration = 3*throttle - 6*brake - 0.02*speed; Euler integration, speed clamped at zero. Steering changes heading with simple speed-scaled rate. No validated tires, ABS, steering geometry, battery, thermal, crash or safety model. Model time fixed at 100 ms for prototype. Reset must reproduce the same starting state; wall time and renderer are irrelevant to fixed-step output.
## Future provider contract
Describe fidelity and units; initialize(config, seed), reset(), step(dt, inputs), snapshot(), close(). Coordinator owns logical time; providers expose deterministic capability and failure/timeout. Co-simulation selects explicit solver, ordering, interpolation and rollback policy. Advanced fidelity requires calibration, independent reference datasets, uncertainty and model-domain evidence.
## ECU architecture
Virtual ECU availability and service allocation are explicit graph state. Removal preview lists hosted services and owned signals. Commit is simulation-only. The prototype does not automatically migrate services, assess safety or imply a physical vehicle can continue driving. Future migrations require capacity, interface, timing and safety constraints. Demonstration scenarios use fictional ECUs only.
