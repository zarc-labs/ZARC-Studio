# Android Automotive central ECU reference demonstration

Open Architecture and expand **Android Automotive central ECU demonstration**.
Select lighting, climate control, braking monitoring and infotainment and choose
ZARC reference or independent firmware for each domain ECU. Generate the
architecture to inspect the logical network, sensors and contract checks.

Advance boot three times, drive with a speed and temperature, park, open the
door, disconnect and recover a sensor, and replace a supplier ECU. Resume
driving when parked. The event slider replays retained snapshots. Export the
JSON test report for the architecture, events and reference regression results.

The central Android Automotive guest represents an HMI and service-discovery
role. Domain controllers can have different firmware providers. This is a
deterministic synthetic reference model. It does not boot Android, execute
ZARC or vendor firmware, connect to hardware, or provide physical control
authority. Contract compatibility checks cover the declared reference
interfaces only.

Run the model checks with `node --test tests/android-central-demo.test.mjs`.
With the Studio server and Playwright Chromium provisioned, run
`node tools/android-central-browser.mjs`. Set `PW_CHANNEL` or
`STUDIO_ORIGIN` to select an installed browser channel or local server origin.
