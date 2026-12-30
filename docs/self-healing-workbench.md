# Self-healing workbench
The recovery supervisor consumes identified, timestamped observations and requests
bounded actions through a host-supplied policy adapter. An accepted request enters
verification. Recovery requires distinct fresh observations after the request.
Denied requests and timeouts are recorded, and exhaustion produces FAILED.

`lab/vehicle-recovery-demo.mjs` uses only the existing synthetic VehicleLab.
It restores the modeled CAN fault and never controls a physical or native target.
Native integration requires a trusted adapter that authenticates observations,
checks service-specific permissions, enforces resource and safety constraints,
and returns actual request admission. A native recovery campaign must independently
measure detection, action and fresh-data verification. No physical safety claim is made.

Mount `mountRecoveryWorkbench(host)` from `studio/recovery-workbench.mjs` in the
vehicle workspace. Inject a CAN failure and advance the logical clock in 100 ms
increments. Disable the permission checkbox to exercise denial and terminal failure.
Export the evidence for the policy, state transitions and underlying synthetic log.

Run `node --test tests/recovery-supervisor.test.mjs`. Session IDs and monotonically
increasing source sequences are scoped to a trusted adapter. The supervisor rejects
mismatched and stale observations. Input clocks must share the session's logical
time base. This module is synchronous and does not authorize hardware access.
