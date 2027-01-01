#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Run only on a disposable Linux runner with Android SDK command-line tools.
set -euo pipefail
: "${RUNNER_TEMP:?runner temporary directory required}"
: "${ANDROID_HOME:?Android SDK required}"
sdkmanager="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
avdmanager="$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager"
emulator="$ANDROID_HOME/emulator/emulator"
for tool in "$sdkmanager" "$avdmanager"; do test -x "$tool"; done
set +o pipefail
yes | "$sdkmanager" --licenses >/dev/null
set -o pipefail
"$sdkmanager" --list --channel=3 >"$RUNNER_TEMP/sdv-aaos-packages.txt"
# Android publishes Automotive images under extension-level package names.
image=$(python3 - "$RUNNER_TEMP/sdv-aaos-packages.txt" <<'PY'
import re, sys
text = open(sys.argv[1], encoding="utf-8").read()
matches = set(re.findall(r"system-images;android-(\d+)(?:-ext(\d+))?;android-automotive;x86_64(?=\s|\|)", text))
if not matches:
    raise SystemExit("No Android Automotive x86_64 image is available")
api, extension = max(matches, key=lambda x: (int(x[0]), int(x[1] or 0)))
print("system-images;android-"+api+("-ext"+extension if extension else "")+";android-automotive;x86_64")
PY
)
set +o pipefail
yes | "$sdkmanager" "$image" 'platform-tools' 'emulator' >/dev/null
set -o pipefail
export PATH="$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_AVD_HOME="$RUNNER_TEMP/sdv-aaos-avds"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$avdmanager" create avd --name sdv-aaos --package "$image" --device automotive_1024p_landscape
bridge_dir="$RUNNER_TEMP/sdv-aaos-bridge"
test ! -e "$bridge_dir"
emulator_pid=''
bridge_pid=''
cleanup() {
  result=$?
  if [ "$result" -ne 0 ]; then
    for log in "$RUNNER_TEMP/sdv-aaos-bridge.log" "$RUNNER_TEMP/sdv-aaos-emulator.log"; do
      if [ -f "$log" ]; then echo "=== $log ==="; tail -n 100 "$log"; fi
    done
  fi
  if [ -n "$bridge_pid" ]; then kill -TERM "$bridge_pid" 2>/dev/null || true; wait "$bridge_pid" || true; fi
  if [ -n "$emulator_pid" ]; then kill "$emulator_pid" 2>/dev/null || true; wait "$emulator_pid" || true; fi
}
trap cleanup EXIT
"$emulator" -avd sdv-aaos -port 5554 -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect >"$RUNNER_TEMP/sdv-aaos-emulator.log" 2>&1 &
emulator_pid=$!
timeout 480 adb -s emulator-5554 wait-for-device
timeout 480 bash -c 'until [ "$(adb -s emulator-5554 shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 3; done'
# AOSP VHAL debug commands require root on a disposable reference emulator.
# Measured 2027-01-01: a bare `adb root` here died with an adb transport close after
# boot_completed had already reported 1, while the three consolidated runs before it passed
# from the same image — an adb transport race, not a product failure. Retry it a bounded
# number of times with short sleeps. The failure stays loud: each failed attempt prints its
# number and adb's own output, and the last failure exits non-zero so the leg turns red
# instead of continuing without root. Nothing here swallows an error (`set -e` stays on,
# no `|| true`), and a root that never answers cannot produce telemetry.
adb_root_attempts=4
for attempt in $(seq 1 "$adb_root_attempts"); do
  if adb_root_output=$(adb -s emulator-5554 root 2>&1); then
    echo "adb root answered on attempt $attempt/$adb_root_attempts: ${adb_root_output:-no output}"
    break
  fi
  echo "adb root FAILED on attempt $attempt/$adb_root_attempts: ${adb_root_output:-no output}" >&2
  if [ "$attempt" -eq "$adb_root_attempts" ]; then
    echo "AAOS REFERENCE BRIDGE REFUSED: adb -s emulator-5554 root failed on all $adb_root_attempts attempts; the emulator booted but adbd never accepted root." >&2
    exit 1
  fi
  sleep 5
done
timeout 120 adb -s emulator-5554 wait-for-device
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
image_path=${image//;/\/}
cp "$ANDROID_HOME/${image_path/system-images/system-images}/source.properties" "$RUNNER_TEMP/sdv-aaos-image.properties"
