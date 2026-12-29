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

## Android Automotive + Linux + Zephyr preset

Load **Android Automotive + Linux + Zephyr · predefined configuration** in the
vehicle demonstration workbench while ignition is off. The intended deployment
is AAOS cockpit, Linux gateway, and Zephyr body and powertrain. Select ZARC or
vendor firmware per role. The default gateway and body use ZARC in the model;
the supplied Zephyr body example is vendor firmware. Platform labels describe
deployment intent. The preset does not boot operating systems.

### Capture actual logs

Run the collector on a host with Node.js. Install Android platform-tools and
start a disposable AAOS emulator for logcat. Supply Linux and Zephyr log files
from their actual processes or serial consoles. Files must contain newline-
terminated UTF-8. Create a dedicated local output directory, separate from the
input files.

```sh
node examples/mixed-ecu/collector.mjs --dir ./capture --aaos-serial emulator-5554 --linux-file ./linux.log --zephyr-file ./zephyr.log
```

On Linux, `--linux-journal` can replace `--linux-file`. Sources can be
enabled individually. In Studio choose **Connect live ECU logs** and select
the output directory. The source filter, source status, recent messages and
Zephyr body signals update while the collector runs. Each source is labeled.
The collector writes a full session NDJSON archive and publishes a rolling
2,000-row snapshot. Studio retains up to 10,000 observed rows per session.
The evidence export includes observed rows and modeled evidence separately.
The archive is the authoritative full capture. A browser that misses the
snapshot window reports omitted rows. The collector orders rows by host receipt
time, which does not establish synchronized ECU clocks. Logcat can contain
sensitive data. Keep the directory local and review it before sharing.

### Runnable Linux gateway and Zephyr body example

The example uses a real Linux Node process and a Zephyr UART application.
Build the Zephyr application using an installed Zephyr SDK and west:

```sh
west build -b qemu_cortex_m3 examples/mixed-ecu/zephyr -d build/mixed-body
```

Connect the emulator console UART bidirectionally to a Linux PTY. Configure
the PTY in raw mode at the board's baud rate. QEMU serial socket and PTY
bridging depend on your Zephyr board runner and host setup. Do not connect
two readers to the same UART. Start the gateway with that PTY:

```sh
node examples/mixed-ecu/linux-gateway.mjs /dev/pts/NUMBER ./capture --controls
node examples/mixed-ecu/collector.mjs --dir ./capture --aaos-serial emulator-5554 --linux-file ./capture/linux.log --zephyr-file ./capture/zephyr.log
```

The gateway also accepts `SPEED 12`, `DOOR 1` and `FAULT 1` on stdin.
In Studio select **Connect logs and enable gateway controls**, then choose the
collector directory. The gateway must have `--controls` enabled and the
collector and gateway must share the same local directory. Send speed, door
and fault commands from the preset. The gateway validates commands and writes
a queued acknowledgment. Confirm the resulting Zephyr body-state log. The
example models the lamp and sleep label in firmware. It does not physically
power down the MCU. Gateway commands use UART. AAOS logcat is observed
independently. Use the existing AAOS VHAL bridge for supported vehicle
properties. The example does not automatically route VHAL properties or CAN,
Ethernet and SOME/IP frames to the native Zephyr application.

The supplied native example has no ZARC firmware embedded. Use the trusted
native p01 profile and attach its output for the separate ZARC reference
path. Porting ZARC to the example board and implementing a production VHAL
or native bus adapter remain integration tasks. Verify the actual emulator
and board configuration before presenting native operation.

For an optional live AAOS-to-Zephyr speed path, start the existing reference
VHAL bridge in a fresh capture directory before starting the gateway:

```sh
node examples/aaos-central/bridge.mjs --serial emulator-5554 --dir ./capture --allow-writes
node examples/mixed-ecu/linux-gateway.mjs /dev/pts/NUMBER ./capture --controls --follow-aaos
```

Connect the same directory in the Android Automotive central ECU view and
enable the VHAL source. Use its explicit send-speed control to write the
reference VHAL. The gateway forwards fresh, changed VHAL speed readbacks over
UART to the Zephyr example. The reference bridge attempts to restore modified
properties at exit. The gateway stops forwarding stale feeds. The modeled
vehicle and the native example remain separate state machines. Command
acknowledgments mean queued to UART, and the Zephyr state log supplies the
observed result. The bridge requires a compatible AAOS reference VHAL image.

## Portable live virtual ECU network

The portable network runs four separate Node processes with a loopback TCP
broker and UDP SOME/IP notifications. The powertrain uses a worker thread for
bounded request/response IPC. CAN payloads and UART bytes are encoded and
validated over the virtual TCP transport. The processes are example firmware
models. They do not execute AAOS, Zephyr or ZARC binaries and do not provide
physical CAN timing, electrical behavior, SOME/IP service discovery or
hardware power management.

Start the lab in a dedicated local directory:

```sh
node examples/mixed-ecu/virtual-network.mjs --dir ./network-capture
```

Open **Live virtual ECU network** in the vehicle workbench and choose
**Connect and control virtual network**. Select the same directory. The live
view shows broker traffic, source-tagged logs, lifecycle transitions, modeled
power, IPC latency and queue depth. Set a speed, inject a fault, park and open
the door, then replace the powertrain with the alternate example. Replacement
requires parking first. Inspect the acknowledgment and subsequent ECU events.
Controls use a local file exchange and are limited to the running session.
The browser requires directory picker support.

The session's `.network.ndjson` file contains the full received event archive.
The live snapshot holds 1,500 events and the Studio export retains up to 10,000
observed events. Any missed snapshot window is reported. The archive orders
events by host receipt time. Stop the process with Ctrl+C to drain the archive.

Run the live transport regression without Studio:

```sh
node examples/mixed-ecu/virtual-network.mjs --self-test ./network-test
```

The check starts real processes and verifies CAN and UART virtual forwarding,
SOME/IP UDP reception, thread IPC, fault delivery, safe demand, suspend,
door wake, supplier replacement and traffic from the replacement. It writes
its own evidence archive. A passing result covers the portable lab only.
For actual AAOS and Zephyr execution use the emulator setup above. Connecting
those native firmware images to this portable broker requires platform-specific
adapters and remains unverified.
