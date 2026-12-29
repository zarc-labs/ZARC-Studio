# Vehicle demonstration workbench

Open the vehicle workspace, expand Virtual vehicle lab and select Vehicle
demonstration workbench. The demonstration session is separate from the
existing vehicle lab session. Its summary is projected into the other workspaces.

1. Install a selected set of use cases with ignition off.
2. Optionally attach a lighting or climate board model with compatible pins.
3. Start ignition, set a target speed, change the road and inject a sensor fault.
4. Delay or fail a bus, capture diagnostics, restore it and observe recovery.
5. Park, wait for the modeled idle timeout, then replace or wake a suspended ECU.
6. Send a burst of IPC messages and inspect queue depth and overflow.
7. Stage, validate and activate an OTA slot, then simulate a failed health check.
8. Pause and seek through recorded command boundaries. Export the session or run
   the verification suite and export its evidence.

The simulator uses deterministic 100 ms logical steps. Bus delays and power
values are modeled. SOME/IP is represented as a service message over the
synthetic Ethernet model. IPC is a bounded behavioral queue. DTCs and OTA
validation are simulated and do not authenticate images. Verification IDs are
demonstration assertions, not a safety qualification or formal requirements
approval.

Board firmware models are fixed behavioral programs. The native reference
profile selector hands off to the existing trusted runtime workspace after a
host has connected and advertised the selected QEMU or Renode profile. Run it
there to obtain admitted native evidence. Custom firmware compilation,
emulator peripherals and live native-to-vehicle attachment are not provided by
this behavioral workbench. No physical timing, electrical fidelity or
production safety claim is made.
