# Modeled incident assistance

The vehicle demonstration workbench offers a local engineering incident assistant.
Inspect modeled fault and dropped-frame events to obtain event references,
deterministic engineering-provider output and hypotheses. These are unverified
assistance. Event correlation does not establish a root cause.

Draft a bus restoration, review its evidence and explicitly approve it to
clear that modeled fault. The proposal is bound to the current mission and
fault event. A changed or reset fault invalidates it. The audit records
inspection, proposal and approval in the current panel session. Verify fresh
traffic independently after restoration.

The assistant never controls a native target or calls an external model.
Native deployment, safety approval and physical verification remain outside
this interface. The general engineering assistant retains its separate provider
and consent controls.

Run `node --test tests/incident-assistance.test.mjs` for the focused tests.
