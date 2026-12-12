#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Exact-source dependency install followed by an npm-offline install in a new directory.
# Invoke from repository root with a new evidence directory; requires Bash and GNU tools.
set -euo pipefail
if [[ $# -ne 1 ]]; then
  echo "Usage: bash tools/verify-offline-install.sh NEW_EVIDENCE_DIRECTORY" >&2
  exit 2
fi
root=$(pwd -P)
mkdir -p "$(dirname "$1")"
mkdir "$1"
evidence=$(cd "$1" && pwd -P)
stage=setup
scratch=
finish() {
  local status=$?
  printf '%s\n' "$stage" > "$evidence/final-stage.txt"
  printf '%s\n' "$status" > "$evidence/exit-code.txt"
  if [[ -n "$scratch" ]]; then rm -rf -- "$scratch"; fi
  exit "$status"
}
trap finish EXIT
scratch=$(mktemp -d)
cache="$scratch/cache"
restored="$scratch/restored"
mkdir "$cache" "$restored"
stage=source-identity
git rev-parse HEAD > "$evidence/studio-revision.txt"
git diff --exit-code HEAD -- package.json package-lock.json tools/verify-offline-install.sh
node --version > "$evidence/node-version.txt"
npm --version > "$evidence/npm-version.txt"
printf '%s\n' "${GITHUB_RUN_ID:-local}" > "$evidence/workflow-run-id.txt"
sha256sum package.json package-lock.json tools/verify-offline-install.sh > "$evidence/source-sha256.txt"
cp package.json package-lock.json "$restored/"
stage=seed-cache
# Preserve the ordinary Foundation install, with a new dedicated cache.
npm ci --ignore-scripts --cache "$cache" 2>&1 | tee "$evidence/seed-install.log"
npm ls --all --json > "$evidence/seed-inventory.json"
stage=cache-verification
npm cache verify --cache "$cache" 2>&1 | tee "$evidence/cache-verify.log"
stage=offline-install
(
  cd "$restored"
  # npm offline mode uses the retained cache; no audit/fund requests or scripts.
  npm ci --offline --ignore-scripts --no-audit --no-fund --cache "$cache" 2>&1 | tee "$evidence/offline-install.log"
  npm ls --all --json > "$evidence/offline-inventory.json"
)
stage=compare
cd "$root"
sha256sum -c "$evidence/source-sha256.txt" > "$evidence/source-recheck.txt"
cmp package.json "$restored/package.json"
cmp package-lock.json "$restored/package-lock.json"
# Compare the actual installed trees, including npm's local lock metadata.
# Current dependency inventory is one locked package; no platform-specific binary.
diff -qr node_modules "$restored/node_modules" > "$evidence/install-differences.txt" 2>&1
stage=complete
printf '%s\n' 'Scoped npm offline restoration completed; no product acceptance or network-isolation claim.'
