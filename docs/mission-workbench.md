# Vehicle demonstration workbench

Open the vehicle workspace, expand Virtual vehicle lab and select Vehicle
demonstration workbench. The demonstration session is separate from the
existing vehicle lab session. Its summary is projected into the other workspaces.

1. Select lighting, climate, braking monitoring and infotainment. Assign device roles, set suppliers and tuning,
   preview the proposed architecture, then install it with ignition off.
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

Board models include lighting, climate and a bounded configurable gain/offset
program. Select compatible input and output pins and install the model with
ignition off. The output is clamped to the device range.

For provisional native output, start an advertised p01-native run in the trusted
runtime workspace, return to the workbench, and attach the live output while
ignition is off. The most recent admitted lamp indication is held until the
next observation. A lost or completed stream marks the attachment disconnected
and clears its output. Updates are recorded in the mission command history.

For native capture playback, connect the trusted runtime host and select its
advertised p01-native profile. Run the profile to completion, return to the
workbench and attach the completed capture as a lamp output while ignition is
off. The capture retains its provider and source revision identifiers. Each
recorded output is held for one simulated second. Output becomes unavailable
after the last sample. Starting another native run or disconnecting clears
the retained capture. A mission export preserves the attached samples for
deterministic replay.

The native handoff replays completed host observations. It does not execute
user-supplied firmware, configure emulator peripherals, or provide a live
bidirectional connection to a running emulator. The existing trusted host
controls native execution and its supported profiles. No physical timing,
electrical fidelity or production safety claim is made.

## Demonstration views

- Vehicle cockpit shows lifecycle events, ECU electrical estimates and actuator values.
- Architecture canvas supports dragging ECU nodes and selecting a node to edit
  its supplier or tuning. Device role controls change connections. Preview
  changes before installing the plan.
- Signal oscilloscope plots received bus samples on a shared five-second time
  axis. Select a bus or signal to inspect its traffic. Each signal uses its own
  vertical scale, shown in the legend.
- Energy monitor compares modeled cumulative consumption with the always-on
  baseline. The power controls include door open and close events for selective
  body-domain wake and subsequent sleep.
- Disconnect a sensor to suppress its signal and observe the diagnostic code.
  A disconnected speed sensor forces the modeled throttle command to zero.
  Reconnect it to recover.
- Replacing a suspended supplier ECU runs the installed-architecture
  compatibility and communication regression. The scenario runner can also
  execute the full demonstration suite.
- Evidence timeline links recorded events to command-boundary replay. Export
  the session or verification results from the workbench.

All vehicle signals, electrical estimates and lifecycle transitions are
simulated unless explicitly identified as admitted native output.

## Android Automotive central ECU architecture

The separate **Android Automotive central ECU** view models AAOS as the central
infotainment computer. Gateway, body and powertrain firmware may be ZARC or
vendor-only. The AAOS ZARC adapter is optional. Modeled VHAL properties map
vehicle speed, HVAC target temperature, fan speed and headlights to the vehicle model.
Received bus events identify the firmware at each endpoint. The model runs
without Android or a ZARC binary.

### Optional reference-emulator bridge

Use a local Android Automotive AVD with an AIDL reference VHAL and Android
platform-tools on PATH. The bridge accepts only `emulator-N` serials and checks
the automotive build characteristic. It requires the VHAL debug interface;
some images restrict access. See the AOSP VHAL debug documentation for the
supported emulator setup. Use a disposable development AVD.

1. Identify the emulator with `adb devices`. Check the VHAL debug help with
   `adb -s emulator-5554 shell dumpsys android.hardware.automotive.vehicle.IVehicle/default --help`.
2. Choose a new dedicated directory. Start the bridge with
   `node examples/aaos-central/bridge.mjs --serial emulator-5554 --dir PATH`.
   The default is read-only. Add `--allow-writes` to permit the three allowlisted
   property writes. Set `--temp-area N` to an area supported by your image.
3. In Studio open **Android Automotive central ECU**, connect the dedicated
   directory, and choose the AAOS VHAL bridge as the property source. The
   browser must support the File System Access directory picker.
4. Start and drive the modeled vehicle. VHAL speed and HVAC target readbacks
   appear alongside modeled traffic. The explicit send controls write modeled
   speed, the selected target or a native ZARC lamp output to the emulator when writes are enabled.
   Inspect the acknowledgment and subsequent readback.
5. Stop the bridge with Ctrl+C. It attempts to restore each modified property.
   Verify restoration if the process or emulator terminated unexpectedly.

The bridge uses the reference VHAL debug interface and a local file exchange.
It does not install an AAOS image, run ZARC firmware inside Android, or provide
production VHAL integration. Property availability and supported areas depend
on the AVD. A missing or stale feed stops external-source simulation.

Reference documentation
- https://source.android.com/docs/automotive/vhal
- https://source.android.com/docs/automotive/vhal/vhal_debug
- https://source.android.com/docs/automotive/virtualization/architecture

To demonstrate ZARC alongside AAOS, run the trusted p01 native profile and
attach its live or recorded output while the modeled vehicle is off. Select
ZARC for the body ECU. The lamp output is projected to HEADLIGHTS_STATE.
With a writable bridge connected, explicitly enable native lamp forwarding to
send changes to the reference VHAL. Check acknowledgments and readback. The
optional AAOS adapter is modeled; no ZARC Android service is installed.
