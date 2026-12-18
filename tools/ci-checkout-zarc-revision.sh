#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Clone a pinned ZARC revision into a runner-temporary directory outside the Studio
# checkout, and prove the checkout is exactly that revision. One implementation for
# every Studio CI job that needs upstream sources, so that the revision-shape check and
# the post-checkout assertion cannot be present in one workflow and missing in another
# (they were, before this script existed).
# Usage: ci-checkout-zarc-revision.sh TARGET_DIR REVISION
set -euo pipefail
target="${1:?target directory required}"
revision="${2:?ZARC revision required}"
if [[ ! "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  echo "ZARC revision must be a full 40-character commit SHA: $revision" >&2
  exit 1
fi
git clone --no-checkout https://github.com/zarc-labs/ZARC.git "$target"
git -C "$target" checkout --detach "$revision"
test "$(git -C "$target" rev-parse HEAD)" = "$revision"
