# Software-defined feature activation

The demonstration workbench provides a behavioural feature controller connected to the existing vehicle Mission and virtual board models. It is an educational simulation. No native firmware is installed or qualified by this controller.

## Use

1. Open the vehicle demonstration workbench and start the vehicle.
2. Open **Software-defined feature activation** and activate cabin comfort, welcome lighting or the combined comfort package.
3. Apply a cabin target between 16 and 30 °C and observe the modeled fan output.
4. Disable a dependency to remove its dependent package. Disconnect a required sensor to exercise health failure and recovery to disabled.
5. Export the feature evidence JSON. The report identifies the simulation origin, manifest versions, resource accounting, output values and retained events.

## Contracts and boundaries

The catalog declares versioned features, dependencies, required installed devices, ECU assignment, modeled CPU and memory costs, and supported board programs. Dependency cycles and unknown features are rejected. Activation checks the complete dependency closure, resource budget, device availability and output ownership. Board programs execute through the existing behavioural board functions. Feature outputs are recorded as Mission commands, allowing the vehicle command history to reproduce their effects.

Feature health checks require the assigned ECU and devices to remain available. On a failed check the controller releases its outputs and disables the active features, recording the reason. Feature disabling cascades to dependants. The feature controller uses illustrative budgets and does not measure native CPU or memory consumption. Native deployment and qualification require separate trusted runtime evidence.

## Verification

Run `node --test tests/feature-runtime.test.mjs` for dependency, resource, configuration, output, recovery and replay checks. Browser interaction and native target execution require separate verification.

