#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Linker-map (.map) parsing and analysis (BLD-026).

Parses the structure of GNU ld map files: the Memory Configuration block and
the Linker script and memory map block with per-input-section rows. Reads are
bounded (file size, entry count, output truncation); a file without a recognised
ld map marker, malformed rows, non-hex addresses or an oversized entry stream
is refused fail-closed with a stated reason. The summary is an observation of
the map text only; nothing here qualifies a binary or a build.

Schema: zarc-studio.linker-map-summary/1
"""
import re
from pathlib import Path

SCHEMA = "zarc-studio.linker-map-summary/1"
MAX_MAP_BYTES = 4 * 1024 * 1024
MAX_ENTRIES = 20_000
MAX_REGIONS = 64
MEMORY_MARKER = "Memory Configuration"
MAP_MARKER = "Linker script and memory map"
REGION_ROW = re.compile(r"^(?P<name>\S+)\s+(?P<origin>0x[0-9a-fA-F]+)\s+(?P<length>0x[0-9a-fA-F]+)\s*(?P<attrs>\S+)?\s*$")
ENTRY_ROW = re.compile(r"^\s*(?P<name>[\./]\S+)\s+(?P<addr>0x[0-9a-fA-F]+)\s+(?P<size>0x[0-9a-fA-F]+)\s*(?P<file>\S.*)?$")
VALUE_ROW = re.compile(r"^\s{8,}(?P<addr>0x[0-9a-fA-F]+)\s+(?P<size>0x[0-9a-fA-F]+)\s*(?P<file>\S.*)?$")
NAME_ROW = re.compile(r"^[\./]\S+$")


class MapError(RuntimeError):
    """Fail-closed map refusal carrying the stated reason."""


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
    regions, entries = [], []
    if memory_at is not None:
        end = map_at if map_at is not None and map_at > memory_at else len(lines)
        for line in lines[memory_at + 1:end]:
            stripped = line.strip()
            if not stripped or stripped.startswith("=") or stripped.startswith("*"):
                continue
            if stripped.split(None, 1)[0] == "Name":
                continue  # the "Name Origin Length Attributes" column header
            match = REGION_ROW.match(stripped)
            if not match:
                raise MapError("Malformed memory configuration row: " + stripped[:128])
            if len(regions) >= MAX_REGIONS:
                raise MapError("Memory configuration exceeds the bounded region ceiling")
            regions.append({"name": match.group("name"),
                            "origin": int(match.group("origin"), 16),
                            "bytes": int(match.group("length"), 16)})
    if map_at is not None:
        pending = None
        for line in lines[map_at + 1:]:
            stripped = line.strip()
            if pending is not None:
                # Wrapped rows: deeply indented address/size/file values continue
                # the previous name-only row on the next line.
                match = VALUE_ROW.match(line) if re.match(r"^\s{8,}", line) else None
                pending = None
                if match:
                    if len(entries) >= MAX_ENTRIES:
                        raise MapError("Memory map exceeds the bounded entry ceiling")
                    entries.append({"name": pending_name,
                                    "address": int(match.group("addr"), 16),
                                    "bytes": int(match.group("size"), 16),
                                    "file": (match.group("file") or "(unassigned)").strip()})
                    continue
            if not stripped or stripped.startswith("=") or stripped.startswith("*"):
                continue
            first = stripped.split(None, 1)[0]
            if not first.startswith(".") and not first.startswith("/") and "0x" not in stripped:
                continue  # commentary that cannot be a section row
            if first.startswith("0x"):
                continue  # symbol lines (address first) are not section entries
            if "=" in stripped:
                continue  # symbol assignments such as `__image_base__ = 0x...` are not section rows
            match = ENTRY_ROW.match(stripped)
            if match:
                if len(entries) >= MAX_ENTRIES:
                    raise MapError("Memory map exceeds the bounded entry ceiling")
                entries.append({"name": match.group("name"),
                                "address": int(match.group("addr"), 16),
                                "bytes": int(match.group("size"), 16),
                                "file": (match.group("file") or "(unassigned)").strip()})
                continue
            if NAME_ROW.match(stripped):
                pending_name = stripped  # section name whose values may wrap to the next line
                pending = True
                continue
            raise MapError("Malformed memory map row: " + stripped[:128])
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
            "entries": entries[:1000], "truncated": len(entries) > 1000,
            "acceptance": "NOT RUN"}


def analyze_map_file(path):
    target = Path(path)
    if not target.is_file():
        raise MapError("Linker map is not a regular file")
    if target.stat().st_size > MAX_MAP_BYTES:
        raise MapError("Linker map exceeds the bounded byte budget")
    return parse_map(target.read_text(encoding="utf-8", errors="replace"))