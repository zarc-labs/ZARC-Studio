#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Bound the apt transport so a stalled mirror cannot silently eat a job's whole timeout.
#
# The class was measured in the sibling ZARC repository at consolidated run 52682245390, job
# "verify-renode-peripherals / peripheral (io, gpio integrated watchdog)": the step began
# printing `Ign:2 http://azure.archive.ubuntu.com/ubuntu noble InRelease` for every index on
# the runner's mirrored host between 04:59:14Z and 04:59:16Z, then produced nothing for 19m49s
# until "##[error]The operation was canceled." at 05:19:05Z - the leg's declared 20-minute job
# bound. The eleven other legs that ran the same step took 17-33 s (median 23 s). One runner's
# mirror list was stalling, and the verdict of the whole consolidated tree was lost with it.
#
# No Studio stall of that shape is recorded here. What is measured is that every Studio apt
# call site had the same exposure as the ZARC one did: bare `sudo apt-get` carries no
# Acquire::http::Timeout, no per-attempt wall and no cumulative deadline, so the transport has
# no ceiling below the runner's own job bound, and the job bound is what a stall consumes.
#
# This is the same repair Studio already applied to its duplicated provisioning recipes by
# moving them into tools/ (see tests/ci-provision-shared.test.mjs): one implementation, so a
# digest check or a timeout cannot quietly exist in one workflow and not another. ZARC keeps
# its own copy at .github/scripts/apt-run.sh because a Studio workflow cannot reach it before
# the ZARC revision is checked out, and three of these sites provision before that checkout.
#
# Only the transport is bounded. Every caller keeps its own assertions, and no verification
# claim is made softer: a leg that still cannot install its packages fails, with the last
# attempt's output and the reason printed rather than swallowed. A definitive answer is never
# retried - apt's "Unable to locate package" is a real result about the request, exactly as
# `git ls-remote` exit 2 is for a missing ref.
#
# Usage: ci-apt-run.sh <apt-get subcommand> [args...]
# Env:   APT_RUN_ATTEMPTS, APT_RUN_RETRY_DELAY, APT_RUN_ATTEMPT_TIMEOUT, APT_RUN_DEADLINE,
#        APT_RUN_HTTP_TIMEOUT, APT_RUN_HTTP_RETRIES, APT_RUN_TRANSPORT
set -euxo pipefail

attempts="${APT_RUN_ATTEMPTS:-3}"
delay="${APT_RUN_RETRY_DELAY:-10}"
attempt_timeout="${APT_RUN_ATTEMPT_TIMEOUT:-240}"
deadline="${APT_RUN_DEADLINE:-420}"
http_timeout="${APT_RUN_HTTP_TIMEOUT:-20}"
http_retries="${APT_RUN_HTTP_RETRIES:-3}"
# "-" not ":-": an explicitly empty value means "run apt-get without a prefix", which is what
# a caller that is already root needs (the container-build case in ZARC's recipe). ":-" would
# silently restore sudo for it.
runner="${APT_RUN_TRANSPORT-sudo}"

if [ "$#" -eq 0 ]; then
  echo "usage: ci-apt-run.sh <apt-get subcommand> [args...]" >&2
  exit 2
fi

start=$(date +%s)
prefix=()
if [ -n "$runner" ]; then
  prefix=("$runner")
fi
attempt=1
while [ "$attempt" -le "$attempts" ]; do
  elapsed=$(( $(date +%s) - start ))
  left=$(( deadline - elapsed ))
  if [ "$left" -le 0 ]; then
    echo "apt-get $* stopped after $((attempt - 1)) attempt(s): the ${deadline}s cumulative" \
      "wall for this step was reached, so the leg keeps its remaining budget" >&2
    exit 1
  fi
  ceiling=$attempt_timeout
  if [ "$left" -lt "$ceiling" ]; then
    ceiling=$left
  fi
  log=$(mktemp)
  rc=0
  set +e
  timeout --preserve-status --kill-after=10 "$ceiling" \
    ${prefix[@]+"${prefix[@]}"} apt-get \
    -o "Acquire::http::Timeout=${http_timeout}" \
    -o "Acquire::https::Timeout=${http_timeout}" \
    -o "Acquire::Retries=${http_retries}" \
    "$@" 2>&1 | tee "$log"
  rc=${PIPESTATUS[0]}
  set -e
  if [ "$rc" -eq 0 ]; then
    rm -f "$log"
    if [ "$attempt" -gt 1 ]; then
      echo "apt-get $* succeeded on attempt $attempt of $attempts" >&2
    fi
    exit 0
  fi
  if grep -q "Unable to locate package" "$log"; then
    rm -f "$log"
    echo "apt-get $* reports an unresolvable package name (exit $rc); that is an answer" \
      "about the request, not a transport failure, so it is not retried" >&2
    exit "$rc"
  fi
  echo "apt-get $* attempt $attempt of $attempts failed (exit $rc) within a ${ceiling}s ceiling" >&2
  rm -f "$log"
  if [ "$attempt" -lt "$attempts" ]; then
    sleep "$delay"
  fi
  attempt=$((attempt + 1))
done

echo "apt-get $* failed after $attempts attempts bounded by a ${attempt_timeout}s per-attempt" \
  "ceiling and a ${deadline}s cumulative wall; the archive is unreachable from this runner" >&2
exit 1
