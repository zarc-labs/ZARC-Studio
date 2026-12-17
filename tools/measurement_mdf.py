# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Optional offline MDF 4.10 measurement exchange. No runtime or device access.

The canonical Studio JSON is authoritative. Numeric channels are a projection,
not a replacement for the complete typed events, provenance and loss record.
Only operate on trusted local recordings and locally generated bundles.
"""
import argparse
from hashlib import sha256
from importlib.metadata import version
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
WRITER = "8.8.26"
READER = "4.5"
MAX_INPUT = 2_000_000
MAX_MDF = 32_000_000
MAX_MANIFEST = 2_000_000
MAX_SPAN_MS = 86_400_000
QUALITY = ["valid", "invalid", "stale", "missing", "unavailable", "disconnected", "unknown", "unverified"]
EVENT_KINDS = ["communication", "task", "service", "runtime"]
PROFILE = "zarc-studio.mdf-exchange/1"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_bounded(path, maximum):
    with Path(path).open("rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_size <= maximum, "Expected bounded regular file")
        data = stream.read(maximum + 1)
    require(0 < len(data) <= maximum, "Empty or oversized file")
    return data


def digest(data):
    return sha256(data).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=True, sort_keys=True, indent=2, allow_nan=False) + "\n").encode("utf-8")


def validated_record(path):
    """Reuse the existing strict Studio JSON/CSV validator, without a shell."""
    path = Path(path)
    suffix = path.suffix.lower()
    require(suffix in (".json", ".csv"), "Expected Studio JSON or canonical CSV")
    raw = read_bounded(path, MAX_INPUT)
    with tempfile.TemporaryDirectory() as directory:
        staged = Path(directory) / ("recording" + suffix)
        staged.write_bytes(raw)
        proc = subprocess.run(
            ["node", str(ROOT / "tools/measurement-inspect.mjs"), "convert", str(staged), "json"],
            cwd=ROOT, capture_output=True, timeout=30, check=False,
        )
    require(proc.returncode == 0, "Studio rejected recording: " + proc.stderr.decode("utf-8", "replace")[:400])
    require(0 < len(proc.stdout) <= MAX_INPUT, "Canonical JSON exceeds MDF profile limit")
    return proc.stdout, json.loads(proc.stdout)


def key(d):
    # The existing JS validator uses JSON.stringify on this exact identity.
    return json.dumps([d["namespace"], d["schemaVersion"], d["localId"], d["sourceId"], d["clockDomain"]],
                      ensure_ascii=False, separators=(",", ":"))


def project(record):
    """Project a validated record into bounded per-domain groups.

    All original events remain in JSON. Invalid and absent numeric observations
    never acquire placeholder measurement values in MDF.
    """
    events = record["events"]
    require(0 < len(events) <= 10000, "MDF projection requires a nonempty bounded recording")
    origins = {}
    for e in events:
        clock, t = e["timestamp"]["clockDomain"], e["timestamp"]["timeMs"]
        origins.setdefault(clock, t)
        require(0 <= t - origins[clock] <= MAX_SPAN_MS, "Clock domain exceeds 24-hour relative span")
    by_key = {key(d): [] for d in record["catalog"]}
    observed = {}
    for e in events:
        if e["type"] == "signal":
            by_key[e["payload"]["signalKey"]].append(e)
        else:
            observed.setdefault(e["timestamp"]["clockDomain"], []).append(e)
    groups = []
    def group(prefix, rows, clock, meaning, columns):
        times = [e["timestamp"]["timeMs"] for e in rows]
        fields = [
            ("sequence", "uint64", "1", [e["sequence"] for e in rows]),
            ("timestamp_ms", "uint64", "ms", times),
            ("quality", "uint8", "1", [QUALITY.index(e["payload"]["quality"]) for e in rows]),
        ] + columns
        groups.append({
            "prefix": prefix, "clockDomain": clock, "originMs": origins[clock],
            "meaning": meaning, "time": [(t - origins[clock]) / 1000 for t in times],
            "channels": [{"name": prefix + "_" + n, "dtype": dtype, "unit": unit, "values": values}
                         for n, dtype, unit, values in fields],
        })
    for i, d in enumerate(record["catalog"]):
        rows = by_key[key(d)]
        if not rows:
            continue
        prefix, clock = f"s{i:03}", d["clockDomain"]
        group(prefix, rows, clock, {"kind": "signal-observations", "signalKey": key(d)},
              [("present", "uint8", "1", [int(e["payload"]["value"] is not None) for e in rows])])
        dtype = {"number": "float64", "integer": "int64", "boolean": "uint8"}.get(d["type"])
        present = [e for e in rows if e["payload"]["value"] is not None]
        if dtype and present:
            values = [e["payload"]["value"] for e in present]
            if d["type"] == "boolean":
                values = [int(v) for v in values]
            group(prefix + "v", present, clock, {"kind": "present-numeric-values", "signalKey": key(d)},
                  [("value", dtype, d["unit"], values)])
    for i, (clock, rows) in enumerate(observed.items()):
        group(f"e{i:03}", rows, clock, {"kind": "observed-events"},
              [("kind", "uint8", "1", [EVENT_KINDS.index(e["payload"]["kind"]) for e in rows])])
    require(0 < len(groups) <= 576, "Invalid MDF group count")
    return groups


def manifest(record, canonical, mf4, groups):
    return {
        "schema": PROFILE, "format": "MDF 4.10", "writer": {"package": "asammdf", "version": WRITER},
        "recordingSha256": digest(canonical), "mf4Sha256": digest(mf4),
        "identity": record["identity"], "provenance": record["provenance"],
        "retention": {"capacity": record["capacity"], "retained": len(record["events"]),
                      "dropped": record["dropped"], "droppedSignals": record["droppedSignals"]},
        "qualityCodes": dict(enumerate(QUALITY)), "eventKindCodes": dict(enumerate(EVENT_KINDS)),
        "groups": [{k: v for k, v in g.items() if k not in ("channels", "time")} |
                   {"count": len(g["time"]),
                    "channels": [{k: v for k, v in c.items() if k != "values"} for c in g["channels"]]}
                   for g in groups],
        "limitations": ["Canonical JSON preserves the entire recording; MDF is a numeric projection.",
                        "String values and observed-event labels and identities remain in JSON.",
                        "Each clock domain has its own origin; no synchronization or interpolation.",
                        "Quality and presence channels must be considered when interpreting values."],
        "qualificationAsserted": False,
    }


def write_mdf(groups, output):
    require(version("asammdf") == WRITER, "Unsupported asammdf version; explicitly provision the pinned optional writer")
    import numpy as np
    from asammdf import MDF, Signal
    with MDF(version="4.10") as mdf:
        for g in groups:
            time = np.array(g["time"], dtype=np.float64)
            signals = [Signal(samples=np.array(c["values"], dtype=c["dtype"]), timestamps=time,
                              name=c["name"], unit=c["unit"],
                              comment=json.dumps({"clockDomain": g["clockDomain"], "originMs": g["originMs"],
                                                  "meaning": g["meaning"], "qualityCodes": QUALITY,
                                                  "qualificationAsserted": False}, ensure_ascii=True))
                       for c in g["channels"]]
            mdf.append(signals, common_timebase=True)
        mdf.save(output, overwrite=False)
    # Same-writer verification before publication; independent reader is separate.
    with MDF(output) as reread:
        for g in groups:
            for c in g["channels"]:
                s = reread.get(c["name"], raw=True)
                expected = np.array(c["values"], dtype=c["dtype"])
                require(s.unit == c["unit"] and s.samples.dtype.kind == expected.dtype.kind
                        and s.samples.dtype.itemsize == expected.dtype.itemsize
                        and np.array_equal(s.samples, expected)
                        and np.array_equal(s.timestamps, np.array(g["time"], dtype=np.float64)),
                        "Writer readback mismatch: " + c["name"])


def export_bundle(source, destination):
    destination = Path(destination)
    require(not destination.exists() and not destination.is_symlink(), "Destination must be a new directory")
    canonical, record = validated_record(source)
    groups = project(record)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        stage = Path(tmp)
        (stage / "recording.json").write_bytes(canonical)
        write_mdf(groups, stage / "measurement.mf4")
        raw = read_bounded(stage / "measurement.mf4", MAX_MDF)
        require(raw.startswith(b"MDF     4.10"), "Expected MDF 4.10 output")
        meta = manifest(record, canonical, raw, groups)
        (stage / "manifest.json").write_bytes(encoded(meta))
        # Reserve a new destination; publish the manifest last. Never replace.
        destination.mkdir()
        created = []
        try:
            for name in ("recording.json", "measurement.mf4", "manifest.json"):
                os.link(stage / name, destination / name)
                created.append(name)
        except Exception:
            for name in reversed(created):
                (destination / name).unlink()
            destination.rmdir()
            raise
    return {"schema": PROFILE, "bundle": str(destination), "groups": len(groups),
            "events": len(record["events"]), "recordingSha256": meta["recordingSha256"],
            "mf4Sha256": meta["mf4Sha256"], "sameWriterReadback": True, "qualificationAsserted": False}


def inspect_bundle(directory):
    directory = Path(directory)
    canonical, record = validated_record(directory / "recording.json")
    original = read_bounded(directory / "recording.json", MAX_INPUT)
    require(canonical == original, "Bundle recording must be canonical Studio JSON")
    raw = read_bounded(directory / "measurement.mf4", MAX_MDF)
    require(raw.startswith(b"MDF     4.10"), "Expected MDF 4.10")
    groups = project(record)
    meta = manifest(record, original, raw, groups)
    require(read_bounded(directory / "manifest.json", MAX_MANIFEST) == encoded(meta), "Bundle manifest or digest mismatch")
    return meta, groups, raw


def check_projection(source):
    """Dependency-free projection preflight; writes and reads no MDF file.

    Reuses the strict Studio validator and the exact export projection so a
    bundle can be sanity-checked where the pinned asammdf/mdfreader packages
    are not provisioned. It never claims a written or verified MDF file.
    """
    canonical, record = validated_record(source)
    groups = project(record)
    return {
        "schema": "zarc-studio.mdf-exchange-check/1",
        "source": str(source),
        "recordingSha256": digest(canonical),
        "identity": record["identity"],
        "provenance": record["provenance"],
        "retention": {"capacity": record["capacity"], "retained": len(record["events"]),
                      "dropped": record["dropped"], "droppedSignals": record["droppedSignals"]},
        "groups": [{
            "prefix": g["prefix"], "clockDomain": g["clockDomain"], "originMs": g["originMs"],
            "meaning": g["meaning"], "count": len(g["time"]),
            "channels": [{"name": c["name"], "dtype": c["dtype"], "unit": c["unit"],
                          "sampleCount": len(c["values"])} for c in g["channels"]],
        } for g in groups],
        "channelCount": sum(len(g["channels"]) for g in groups),
        "mf4Written": False,
        "writerDependency": "NOT RUN",
        "qualificationAsserted": False,
        "interpretation": "Projection preflight only; no MDF file was written or read. "
                          "export/verify require the pinned asammdf and mdfreader packages.",
    }


def verify_bundle(directory):
    """Independent consumer of a locally generated, trusted bundle only."""
    require(version("mdfreader") == READER, "Unsupported mdfreader version; explicitly provision pinned independent reader")
    import numpy as np
    from mdfreader import Mdf
    meta, groups, raw = inspect_bundle(directory)
    # Read a detached local copy of exactly the bytes whose digest was checked.
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "measurement.mf4"
        path.write_bytes(raw)
        data = Mdf(str(path))
        names, masters = set(), set()
        for g in groups:
            group_masters = set()
            for c in g["channels"]:
                name = c["name"]
                require(name in data, "Missing independent MDF channel: " + name)
                channel = data[name]
                samples = channel["data"]
                expected = np.array(c["values"], dtype=c["dtype"])
                actual = np.asarray(samples)
                require(not np.ma.is_masked(samples) and channel.get("unit", "") == c["unit"]
                        and actual.dtype.kind == expected.dtype.kind
                        and actual.dtype.itemsize == expected.dtype.itemsize
                        and np.array_equal(actual, expected), "Independent MDF data mismatch: " + name)
                master = channel["master"]
                require(master in data, "Missing time master: " + name)
                t = data[master]
                require(t.get("masterType") == 1 and t.get("unit") == "s" and not np.ma.is_masked(t["data"])
                        and np.array_equal(np.asarray(t["data"]), np.array(g["time"], dtype=np.float64)),
                        "Independent MDF time mismatch: " + name)
                names.add(name)
                group_masters.add(master)
            require(len(group_masters) == 1, "Group has inconsistent time masters")
            masters.update(group_masters)
        require(set(data) == names | masters, "Unexpected MDF channels")
        require(path.read_bytes() == raw, "MDF bytes changed during independent read")
    return {"schema": PROFILE, "reader": "mdfreader", "readerVersion": READER, "groups": len(groups),
            "channels": len(names), "recordingSha256": meta["recordingSha256"], "mf4Sha256": meta["mf4Sha256"],
            "identity": meta["identity"], "provenance": meta["provenance"], "retention": meta["retention"],
            "independentImplementationReadback": True, "qualificationAsserted": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    export = sub.add_parser("export")
    export.add_argument("source", type=Path)
    export.add_argument("destination", type=Path)
    verify = sub.add_parser("verify")
    verify.add_argument("directory", type=Path)
    check = sub.add_parser("check")
    check.add_argument("source", type=Path)
    args = parser.parse_args()
    try:
        result = (export_bundle(args.source, args.destination) if args.command == "export"
                  else verify_bundle(args.directory) if args.command == "verify"
                  else check_projection(args.source))
    except (OSError, ValueError, ImportError, KeyError, subprocess.SubprocessError) as error:
        parser.exit(1, "MDF exchange rejected: " + str(error) + "\n")
    print(json.dumps(result, indent=2, ensure_ascii=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
