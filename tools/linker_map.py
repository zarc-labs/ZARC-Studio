#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Linker-map (.map) parsing and analysis (BLD-026).

Parses the structure of GNU ld map files: the Memory Configuration block and
the Linker script and memory map block with per-input-section rows. Reads are
bounded (file size, entry count, output truncation); a file without a recognised
ld map marker, malformed rows, non-hex addresses or an oversized entry stream
is refused fail-closed with a stated reason. A section row printed with its name
only keeps one explicit pending state: the next line must supply that row's
address and size. If it does, the values attach to the section exactly once; if
the next line is structure instead (a linker-script input range, a symbol line,
a separator, a blank), the name is disclosed as a value-less section header; if
the next line is another section row, or the file ends, the unfinished row is
refused with a MapError that names the section and the line. No line inside the
two recognised blocks is dropped silently: every line that is not turned into a
region or an entry is counted in `unparsedLines`, grouped by `unparsedReasons`
and sampled by text in `unparsedSamples`, so format drift is visible in the
result instead of understating `mappedBytes`. Blank lines are structural and are
not counted. The summary is an observation of the map text only; nothing here
qualifies a binary or a build.

Schema: zarc-studio.linker-map-summary/1
"""
import re
from pathlib import Path

SCHEMA = "zarc-studio.linker-map-summary/1"
MAX_MAP_BYTES = 4 * 1024 * 1024
MAX_ENTRIES = 20_000
MAX_REGIONS = 64
MAX_UNPARSED_SAMPLES = 5
MAX_SAMPLE_TEXT = 128
MEMORY_MARKER = "Memory Configuration"
MAP_MARKER = "Linker script and memory map"
REGION_ROW = re.compile(r"^(?P<name>\S+)\s+(?P<origin>0x[0-9a-fA-F]+)\s+(?P<length>0x[0-9a-fA-F]+)\s*(?P<attrs>\S+)?\s*$")
ENTRY_ROW = re.compile(r"^\s*(?P<name>[\./]\S+)\s+(?P<addr>0x[0-9a-fA-F]+)\s+(?P<size>0x[0-9a-fA-F]+)\s*(?P<file>\S.*)?$")
# A wrapped row continues on the following line, which carries the address, the
# size and the object file. ld indents that continuation; it never starts at column 0.
VALUE_ROW = re.compile(r"^\s+(?P<addr>0x[0-9a-fA-F]+)\s+(?P<size>0x[0-9a-fA-F]+)\s*(?P<file>\S.*)?$")
NAME_ROW = re.compile(r"^[\./]\S+$")
# Two leading hex tokens are the shape of a value row. While a wrapped row is pending,
# such a line that VALUE_ROW still rejects is a malformed continuation, not a symbol line.
VALUE_ROW_SHAPE = re.compile(r"^0x\S*\s+0x")


class MapError(RuntimeError):
    """Fail-closed map refusal carrying the stated reason."""


def _sample(text):
    return text if len(text) <= MAX_SAMPLE_TEXT else text[:MAX_SAMPLE_TEXT]


def _discard(discarded, line, reason, text):
    """Record a line that was read but not turned into a region or an entry."""
    discarded["count"] += 1
    discarded["reasons"][reason] = discarded["reasons"].get(reason, 0) + 1
    if len(discarded["samples"]) < MAX_UNPARSED_SAMPLES:
        discarded["samples"].append({"line": line, "reason": reason, "text": _sample(text)})


def _append_entry(entries, name, match):
    """Turn a matched address/size pair into one entry; the numeric reading is shared."""
    if len(entries) >= MAX_ENTRIES:
        raise MapError("Memory map exceeds the bounded entry ceiling")
    entries.append({"name": name,
                    "address": int(match.group("addr"), 16),
                    "bytes": int(match.group("size"), 16),
                    "file": (match.group("file") or "(unassigned)").strip()})


def _classify_non_row(stripped):
    """Reason a memory-map line is not a section row, or None when it must parse as one.

    The accept/skip outcome matches the classifier this module has always used; the
    reason is recorded so the caller can disclose what it did not read as a row.
    """
    if stripped.startswith("="):
        return "separator"
    if stripped.startswith("*fill*"):
        return "fill_row"
    if stripped.startswith("*"):
        return "script_input_range_or_decoration"
    first = stripped.split(None, 1)[0]
    named = first.startswith((".", "/"))
    if not named and "0x" not in stripped:
        if first == "LOAD":
            return "load_directive"
        if first.startswith("OUTPUT("):
            return "output_directive"
        if "*(" in stripped:
            return "script_input_range_or_decoration"
        return "commentary"
    if first.startswith("0x"):
        return "symbol_line"
    if "=" in stripped:
        return "assignment"
    return None


def parse_map(text):
    if not isinstance(text, str):
        raise MapError("Linker map text required")
    if len(text.encode("utf-8")) > MAX_MAP_BYTES:
        raise MapError("Linker map exceeds the bounded byte budget")
    lines = text.splitlines()
    memory_at = map_at = None
    for index, line in enumerate(lines):
        if memory_at is None and line.strip() == MEMORY_MARKER:
            memory_at = index
        elif map_at is None and line.strip() == MAP_MARKER:
            map_at = index
    if memory_at is None and map_at is None:
        raise MapError("Not a recognised GNU ld map: neither marker found")
    regions, entries, discarded = [], [], {"count": 0, "reasons": {}, "samples": []}
    wrapped = 0
    pending = None  # single explicit state: {"name": str, "line": int} or None
    if memory_at is not None:
        end = map_at if map_at is not None and map_at > memory_at else len(lines)
        for index, line in enumerate(lines[memory_at + 1:end], start=memory_at + 2):
            stripped = line.strip()
            if not stripped:
                continue
            if stripped.startswith(("=", "*")):
                _discard(discarded, index, "region_decoration", stripped)
                continue
            if stripped.split(None, 1)[0] == "Name":
                _discard(discarded, index, "column_header", stripped)
                continue  # the "Name Origin Length Attributes" column header
            match = REGION_ROW.match(stripped)
            if not match:
                raise MapError(f"Malformed memory configuration row at line {index}: {_sample(stripped)}")
            if len(regions) >= MAX_REGIONS:
                raise MapError("Memory configuration exceeds the bounded region ceiling")
            regions.append({"name": match.group("name"),
                            "origin": int(match.group("origin"), 16),
                            "bytes": int(match.group("length"), 16)})
    if map_at is not None:
        for index, line in enumerate(lines[map_at + 1:], start=map_at + 2):
            stripped = line.strip()
            if pending is not None:
                continuation = VALUE_ROW.match(line) if line[:1].isspace() else None
                if continuation is not None:
                    _append_entry(entries, pending["name"], continuation)
                    wrapped += 1
                    pending = None
                    continue
                if line[:1].isspace() and VALUE_ROW_SHAPE.match(stripped):
                    raise MapError("Malformed address/size continuation for the wrapped section row "
                                   f"{pending['name']} at line {pending['line']}: "
                                   f"{_sample(stripped)} at line {index}")
                if not stripped or _classify_non_row(stripped) is not None:
                    # The name carried no values at all: an empty output section or a
                    # linker-script echo, disclosed rather than dropped.
                    _discard(discarded, pending["line"], "section_header_without_values", pending["name"])
                    pending = None
                else:
                    raise MapError("Unfinished wrapped section row: "
                                   f"{pending['name']} at line {pending['line']} is not followed by its "
                                   f"address/size continuation, found {_sample(stripped)} at line {index}")
            if not stripped:
                continue  # blank separators are structural, not unparsed content
            reason = _classify_non_row(stripped)
            if reason is not None:
                _discard(discarded, index, reason, stripped)
                continue
            match = ENTRY_ROW.match(stripped)
            if match:
                _append_entry(entries, match.group("name"), match)
                continue
            if NAME_ROW.match(stripped):
                pending = {"name": stripped, "line": index}
                continue
            raise MapError(f"Malformed memory map row at line {index}: {_sample(stripped)}")
    if pending is not None:
        raise MapError("Unfinished wrapped section row: "
                       f"{pending['name']} at line {pending['line']} ends the map without its "
                       "address/size continuation")
    if not entries:
        raise MapError("Linker map holds no section entries")
    per_file = {}
    for entry in entries:
        bucket = per_file.setdefault(entry["file"], {"file": entry["file"], "entries": 0, "bytes": 0})
        bucket["entries"] += 1
        bucket["bytes"] += entry["bytes"]
    return {"schema": SCHEMA, "profile": "gnu-ld-map-summary",
            "memoryRegions": regions,
            "inputs": sorted(per_file.values(), key=lambda item: item["file"]),
            "entryCount": len(entries),
            "mappedBytes": sum(entry["bytes"] for entry in entries),
            "sourceLines": len(lines),
            "wrappedRows": wrapped,
            "unparsedLines": discarded["count"],
            "unparsedReasons": dict(sorted(discarded["reasons"].items())),
            "unparsedSamples": discarded["samples"],
            "entries": entries[:1000], "truncated": len(entries) > 1000,
            "acceptance": "NOT RUN"}


def analyze_map_file(path):
    target = Path(path)
    if not target.is_file():
        raise MapError("Linker map is not a regular file")
    if target.stat().st_size > MAX_MAP_BYTES:
        raise MapError("Linker map exceeds the bounded byte budget")
    return parse_map(target.read_text(encoding="utf-8", errors="replace"))
