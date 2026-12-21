#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Load the distribution-supported bubblewrap AppArmor policy when the runner's default user
# namespace policy blocks unprivileged namespaces, then prove unshared PID/net execution
# works before any guest runs. One implementation for every Studio CI workflow that runs
# namespaced guests, so the probe-and-load recipe cannot drift between workflows; the recipe
# previously sat byte-identical in three workflows and one edit away from diverging.
# Usage: ci-provision-bubblewrap-policy.sh
set -euxo pipefail
# Ephemeral CI runner only; never disable global user namespace policy.
if ! bwrap --unshare-pid --unshare-net --die-with-parent --bind / / --dev /dev --proc /proc -- /usr/bin/true; then
  profile=/usr/share/apparmor/extra-profiles/bwrap-userns-restrict
  test -f "$profile"
  sudo apparmor_parser -r "$profile"
fi
bwrap --unshare-pid --unshare-net --die-with-parent --bind / / --dev /dev --proc /proc -- /usr/bin/true
