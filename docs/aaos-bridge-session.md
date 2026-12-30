# AAOS bridge session

The vehicle workbench connects to an operator-selected local directory published
by the reference AAOS bridge. The session controller checks telemetry freshness
and identity, bounds file sizes, serializes writes, validates property ranges,
and tracks matching acknowledgements. A changed identity requires reconnection.
An interrupted or timed-out command has an unknown outcome and must be checked
on the emulator before retrying. The directory is a local trust boundary and
does not authenticate its contents.

The existing workbench can forward explicitly enabled ZARC lamp observations to
the AAOS headlights property. The operator must start the bridge with
`--allow-writes` and enable forwarding in the workbench. Recorded ZARC captures
remain labeled as recorded. The bridge restores saved properties on orderly
shutdown. An abrupt termination may require manual restoration.

Run the unit tests with `node --test tests/aaos-bridge-session.test.mjs`.
For an actual read-only telemetry check, provision an AAOS reference emulator,
start `node examples/aaos-central/bridge.mjs --serial emulator-5554 --dir PATH`
in a new dedicated directory, and set `ZARC_AAOS_BRIDGE_DIR` to that directory
before running `node --test tools/aaos-bridge-provisioned.mjs`. The explicitly
invoked suite fails if the directory is absent. The consolidated native evidence
workflow provisions an Android 34 Automotive emulator and runs this read-only
check. Its image metadata and telemetry are retained with the test output.
The check does not verify writes, physical vehicle behavior, or AAOS qualification.
