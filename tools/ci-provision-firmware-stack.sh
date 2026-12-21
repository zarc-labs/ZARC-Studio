#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Provision the pinned upstream firmware stack into runner-temporary directories: the exact
# Zephyr revision (verified on every path, cached or fresh), the toolchain SDK, and the
# checksum-verified Renode bundle, then publish the resolved paths and digests to later
# steps through GITHUB_PATH and GITHUB_ENV. One implementation for every Studio CI workflow
# that provisions native firmware, so the verified-revision check, the tarball digest check
# and the exported digests cannot drift apart between workflows; the recipe previously sat
# byte-identical in three workflows and one edit away from diverging.
# Usage: ci-provision-firmware-stack.sh
# Environment required: RUNNER_TEMP, ZARC_SOURCE (the pinned ZARC checkout), GITHUB_PATH,
# GITHUB_ENV; all are set by the GitHub runner and by the workflow's checkout step.
set -euxo pipefail
: "${RUNNER_TEMP:?runner temp directory required}"
: "${ZARC_SOURCE:?pinned ZARC source directory required}"
pip install west==1.4.0
# A restored tree is verified, never trusted: the exact-revision check below runs on
# every path, so the cache can only save the initial clone and the transfers.
if [ ! -d "$RUNNER_TEMP/zephyr-workspace/.west" ]; then
  west init -m https://github.com/zephyrproject-rtos/zephyr --mr v4.2.0 "$RUNNER_TEMP/zephyr-workspace"
fi
cd "$RUNNER_TEMP/zephyr-workspace"
bash "$ZARC_SOURCE/.github/scripts/verify-dependency-source.sh" zephyr 413b789deb391d3a37d06b463288a5fe765ee57e
west update
pip install -r zephyr/scripts/requirements.txt
cd zephyr
# The installer sha256-verifies each tarball whether it is cached or downloaded; the
# variable only decides where it looks first.
ZARC_SDK_DOWNLOAD_CACHE="$RUNNER_TEMP/zephyr-sdk-downloads" bash "$ZARC_SOURCE/simulation/renode/install-sdk.sh"
cd "$RUNNER_TEMP"
if [ ! -f "$RUNNER_TEMP/renode.tar.gz" ]; then
  curl --fail --location --retry 3 https://github.com/renode/renode/releases/download/v1.17.1/renode-1.17.1.linux-portable.tar.gz -o renode.tar.gz
fi
echo 'ac94177678f0ad8f76f0a95bb1b8ad666b448d9a71545b1a06c80b3a847f8d9c  renode.tar.gz' | sha256sum -c -
mkdir renode
tar xf renode.tar.gz -C renode --strip-components=1
pip install -r renode/tests/requirements.txt
echo "$RUNNER_TEMP/renode" >> "$GITHUB_PATH"
printf 'ZARC_FIRMWARE_WORKSPACE=%s\nZARC_FIRMWARE_SDK=%s\nZARC_NATIVE_FIRMWARE=1\n' "$RUNNER_TEMP/zephyr-workspace" "$RUNNER_TEMP/zephyr-sdk" >> "$GITHUB_ENV"
qemu=$(readlink -f "$(command -v qemu-system-arm)")
printf 'ZARC_QEMU_BINARY=%s\nZARC_NATIVE_QEMU_SHA256=%s\nZARC_RENODE_SHA256=%s\n' "$qemu" "$(sha256sum "$qemu" | cut -d' ' -f1)" "$(sha256sum "$(readlink -f "$RUNNER_TEMP/renode/renode")" | cut -d' ' -f1)" >> "$GITHUB_ENV"
