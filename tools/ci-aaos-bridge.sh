#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Run only on a disposable Linux runner with Android SDK command-line tools.
set -euo pipefail
: "${RUNNER_TEMP:?runner temporary directory required}"
: "${ANDROID_HOME:?Android SDK required}"
sdkmanager="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
avdmanager="$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager"
emulator="$ANDROID_HOME/emulator/emulator"
image='system-images;android-34;android-automotive;x86_64'
for tool in "$sdkmanager" "$avdmanager"; do test -x "$tool"; done
set +o pipefail
yes | "$sdkmanager" --licenses >/dev/null
yes | "$sdkmanager" "$image" 'platform-tools' 'emulator' >/dev/null
set -o pipefail
export PATH="$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_AVD_HOME="$RUNNER_TEMP/sdv-aaos-avds"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$avdmanager" create avd --name sdv-aaos --package "$image"
bridge_dir="$RUNNER_TEMP/sdv-aaos-bridge"
test ! -e "$bridge_dir"
emulator_pid=''
bridge_pid=''
cleanup() {
  if [ -n "$bridge_pid" ]; then kill -TERM "$bridge_pid" 2>/dev/null || true; wait "$bridge_pid" || true; fi
  if [ -n "$emulator_pid" ]; then kill "$emulator_pid" 2>/dev/null || true; wait "$emulator_pid" || true; fi
}
trap cleanup EXIT
"$emulator" -avd sdv-aaos -port 5554 -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect >"$RUNNER_TEMP/sdv-aaos-emulator.log" 2>&1 &
emulator_pid=$!
timeout 480 adb -s emulator-5554 wait-for-device
timeout 480 bash -c 'until [ "$(adb -s emulator-5554 shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 3; done'
node examples/aaos-central/bridge.mjs --serial emulator-5554 --dir "$bridge_dir" >"$RUNNER_TEMP/sdv-aaos-bridge.log" 2>&1 &
bridge_pid=$!
for i in $(seq 1 60); do
  kill -0 "$bridge_pid"
  if [ -s "$bridge_dir/telemetry.json" ]; then break; fi
  sleep 2
done
ZARC_AAOS_BRIDGE_DIR="$bridge_dir" node --test --test-reporter=tap tools/aaos-bridge-provisioned.mjs | tee "$RUNNER_TEMP/sdv-aaos-bridge.tap"
grep -Fx '# pass 1' "$RUNNER_TEMP/sdv-aaos-bridge.tap"
grep -Fx '# skipped 0' "$RUNNER_TEMP/sdv-aaos-bridge.tap"
cp "$bridge_dir/telemetry.json" "$RUNNER_TEMP/sdv-aaos-telemetry.json"
cp "$ANDROID_HOME/system-images/android-34/android-automotive/x86_64/source.properties" "$RUNNER_TEMP/sdv-aaos-image.properties"
