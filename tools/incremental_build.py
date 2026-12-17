#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Digest-keyed incremental build support (BLD-016).

Units declare source bytes and dependencies on other units. A persisted state
file records the source digest and output digest of every built unit. On a new
run:

  * a unit whose aggregated source digest is unchanged, whose recorded output
    still exists, and whose dependencies were not rebuilt, is skipped;
  * a unit whose sources changed, whose output is missing, or which depends on
    a rebuilt unit, is rebuilt (dependents rebuild transitively).

Determinism: outputs are derived only from recorded source digests; the report
verifies that a rebuild of unchanged inputs reproduces the recorded output
digest. The default compiler is a deterministic in-process synthesis so tests
are hermetic; `compile_with_gcc` offers a real bounded host compilation for
recorded observations. Nothing here qualifies a build for acceptance.
"""
import hashlib
import json
import re
from pathlib import Path
import shutil
import subprocess
import tempfile

SCHEMA = 1
MAX_UNITS = 128
MAX_SOURCE_BYTES = 4 * 1024 * 1024
UNIT_ID = re.compile(r"^[a-z][a-z0-9-]{1,63}$")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def source_digest(unit):
    """Order-stable aggregate digest over a unit's named source files."""
    sources = unit.get("sources")
    if not isinstance(sources, dict) or not sources:
        raise ValueError("Unit %r declares no sources" % unit.get("id"))
    stream = hashlib.sha256()
    for name in sorted(sources):
        content = sources[name]
        if not isinstance(content, bytes) or len(content) > MAX_SOURCE_BYTES:
            raise ValueError("Unit %r source %r is not bounded bytes" % (unit["id"], name))
        stream.update(name.encode("utf-8"))
        stream.update(b"\0")
        stream.update(hashlib.sha256(content).digest())
    return stream.hexdigest()


def deterministic_compile(unit):
    """Deterministic synthesis: output digest binds every source digest.
    Used for hermetic incremental-graph tests; no toolchain is executed."""
    return json.dumps({"schema": SCHEMA, "unit": unit["id"],
                       "sources": source_digest(unit)},
                      sort_keys=True, separators=(",", ":")).encode("utf-8")


def compile_with_gcc(sources, variant="release"):
    """Bounded real host compilation of one unit's C sources through gcc."""
    gcc = shutil.which("gcc")
    if not gcc:
        raise RuntimeError("gcc not installed; incremental host compile NOT RUN")
    if variant not in ("debug", "release"):
        raise ValueError("Unsupported fixture profile")
    with tempfile.TemporaryDirectory(prefix="zarc-incremental-") as directory:
        root = Path(directory)
        names = []
        for name in sorted(sources):
            if not name.endswith(".c"):
                raise ValueError("gcc incremental compile accepts .c sources only")
            path = root / name
            path.write_bytes(sources[name])
            names.append(str(path))
        command = [gcc, "-std=c11", "-O0" if variant == "debug" else "-O2",
                   "-c", *names]
        result = subprocess.run(command, cwd=root, stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=60, check=False)
        if result.returncode:
            raise RuntimeError("Incremental unit compile failed: " +
                               result.stderr[:4096].decode("utf-8", "replace"))
        return {name: digest((root / name).read_bytes()) for name in sorted(sources)}


class IncrementalBuilder:
    def __init__(self, output_dir, state_path, compile=deterministic_compile):
        self.output_dir = Path(output_dir)
        self.state_path = Path(state_path)
        self.compile = compile
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def _load_state(self):
        if not self.state_path.exists():
            return {"schema": SCHEMA, "units": {}}
        state = json.loads(self.state_path.read_text(encoding="utf-8"))
        if state.get("schema") != SCHEMA or not isinstance(state.get("units"), dict):
            raise ValueError("Incremental state file is not a supported schema")
        return state

    def plan_and_build(self, units):
        if not isinstance(units, list) or not 1 <= len(units) <= MAX_UNITS:
            raise ValueError("Unit list must contain 1..%d units" % MAX_UNITS)
        by_id = {}
        for unit in units:
            ident = unit.get("id")
            if not isinstance(ident, str) or not UNIT_ID.match(ident):
                raise ValueError("Malformed unit identifier %r" % (ident,))
            if ident in by_id:
                raise ValueError("Duplicate unit identifier %r" % ident)
            by_id[ident] = unit
        for unit in units:
            for dependency in unit.get("depends_on", []):
                if dependency not in by_id:
                    raise ValueError("Unit %r depends on unknown unit %r"
                                     % (unit["id"], dependency))
                if dependency == unit["id"]:
                    raise ValueError("Unit %r depends on itself" % unit["id"])
        # Topological order; a cycle is refused (fail-closed).
        order, resolved = [], set()
        pending = list(by_id)
        while pending:
            progressed = False
            for ident in list(pending):
                if all(d in resolved for d in by_id[ident].get("depends_on", [])):
                    order.append(ident)
                    resolved.add(ident)
                    pending.remove(ident)
                    progressed = True
            if not progressed:
                raise ValueError("Dependency cycle among %s" % sorted(pending))

        state = self._load_state()
        previous = state["units"]
        rebuilt, skipped, rebuilt_set = [], [], set()
        deterministic = True
        for ident in order:
            unit = by_id[ident]
            current = source_digest(unit)
            record = previous.get(ident)
            output = self.output_dir / (ident + ".out")
            dependency_changed = any(dep in rebuilt_set
                                     for dep in unit.get("depends_on", []))
            if (record and record.get("sourcesSha256") == current and output.exists()
                    and not dependency_changed):
                skipped.append(ident)
                continue
            produced = self.compile(unit)
            if not isinstance(produced, bytes) or not produced:
                raise ValueError("Unit %r produced no output" % ident)
            output.write_bytes(produced)
            produced_digest = digest(produced)
            if record and record.get("sourcesSha256") == current and \
                    record.get("outputSha256") not in (None, produced_digest):
                deterministic = False
            previous[ident] = {"sourcesSha256": current, "outputSha256": produced_digest}
            rebuilt.append(ident)
            rebuilt_set.add(ident)
        self.state_path.write_text(json.dumps({"schema": SCHEMA, "units": previous},
                                              indent=2, sort_keys=True) + "\n",
                                   encoding="utf-8", newline="\n")
        return {"schema": SCHEMA, "profile": "digest-keyed-incremental-build",
                "rebuilt": rebuilt, "skipped": skipped, "deterministic": deterministic,
                "unitCount": len(order), "acceptance": "NOT RUN"}