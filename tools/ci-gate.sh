#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
# Record the outcome of one declared CI gate without ending the job, so a failing
# gate cannot hide whether the gates after it passed. Run one gate with
# `bash tools/ci-gate.sh <gate-id> <command> [...]`, then reconcile every declared
# gate with `bash tools/ci-gate.sh --summary <gate-id> [...]`.
set -uo pipefail

if [ "${1:-}" = "--self-test" ]; then
  tmp=$(mktemp -d)
  ZARC_GATE_DIR="$tmp" bash tools/ci-gate.sh passing true
  ZARC_GATE_DIR="$tmp" bash tools/ci-gate.sh failing false
  if ZARC_GATE_DIR="$tmp" bash tools/ci-gate.sh --summary passing failing absent 2>/dev/null; then
    echo 'self-test: an absent gate was accepted' >&2
    exit 1
  fi
  if ZARC_GATE_DIR="$tmp" bash tools/ci-gate.sh --summary passing failing 2>/dev/null; then
    echo 'self-test: a failed gate was accepted' >&2
    exit 1
  fi
  rm -rf "$tmp"
  echo 'self-test: absent and failed gates both refused'
  exit 0
fi

: "${ZARC_GATE_DIR:?ZARC_GATE_DIR must name the directory holding gate results}"

if [ "${1:-}" = "--summary" ]; then
  shift
  if [ "$#" -eq 0 ]; then
    echo 'summary: no gates declared' >&2
    exit 1
  fi
  missing=0
  failed=0
  for gate in "$@"; do
    if [ -f "$ZARC_GATE_DIR/$gate" ]; then
      outcome=$(cat "$ZARC_GATE_DIR/$gate")
    else
      outcome='NOT RUN'
      missing=$((missing + 1))
    fi
    printf '%s: %s\n' "$gate" "$outcome"
    if [ "$outcome" != 'pass' ]; then
      failed=$((failed + 1))
    fi
  done
  if [ "$missing" -ne 0 ]; then
    echo "$missing declared gate(s) produced no result; a removed or skipped step cannot pass the job" >&2
    exit 1
  fi
  if [ "$failed" -ne 0 ]; then
    echo "$failed declared gate(s) did not pass" >&2
    exit 1
  fi
  echo "all $# declared gates reported pass"
  exit 0
fi

if [ "$#" -lt 2 ]; then
  echo 'usage: ci-gate.sh <gate-id> <command> [args...]' >&2
  exit 2
fi

gate=$1
shift
mkdir -p "$ZARC_GATE_DIR"
if "$@"; then
  printf 'pass\n' > "$ZARC_GATE_DIR/$gate"
else
  printf 'fail\n' > "$ZARC_GATE_DIR/$gate"
fi
exit 0
