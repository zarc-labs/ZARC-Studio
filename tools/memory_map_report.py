#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Memory-map section reporting for build outputs (BLD-025).

Honest scope: this derives a per-section size summary (text/data/bss and every
other emitted section) from the already-installed binutils `size` tool over a
built binary. It is a section summary of a host-built binary, not a target
memory map, not a load-address analysis and not a physical memory layout.
Reads are bounded; a missing `size` tool, a non-regular or oversized input and
unparseable tool output are all refused. Nothing here qualifies a binary.
"""
import hashlib
from pathlib import Path
import re
import shutil
import subprocess

SCHEMA = 1
MAX_BINARY_BYTES = 64 * 1024 * 1024
MAX_OUTPUT_BYTES = 64 * 1024
MAX_SECTIONS = 256
ROW = re.compile(r"^(?P<name>\S+)\s+(?P<size>0x[0-9a-fA-F]+|\d+)\s*(?P<addr>0x[0-9a-fA-F]+|\d+)?\s*$")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def size_tool():
    executable = shutil.which("size")
    if not executable:
        raise RuntimeError("GNU size not installed; memory-map section report NOT RUN")
    return executable


def tool_version(executable):
    try:
        result = subprocess.run([executable, "--version"], stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=3, check=False)
        lines = result.stdout[:512].decode("utf-8", "replace").splitlines()
        return lines[0][:256] if lines else None
    except (OSError, subprocess.SubprocessError):
        return None


def parse_size_output(text):
    """Parse `size -A` rows; refuse output without any section row."""
    sections = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.endswith(":"):
            continue
        if " ".join(stripped.split()).startswith("section"):
            continue  # the "section size addr" column header
        match = ROW.match(stripped)
        if not match:
            raise RuntimeError("Unparseable size output line: " + stripped[:128])
        raw = match.group("size")
        value = int(raw, 16) if raw.lower().startswith("0x") else int(raw)
        sections.append({"name": match.group("name"), "bytes": value})
        if len(sections) > MAX_SECTIONS:
            raise RuntimeError("Size output exceeds the bounded section ceiling")
    if not sections:
        raise RuntimeError("Size output holds no section rows")
    return sections


def memory_map_report(binary_path):
    path = Path(binary_path)
    if not path.is_file():
        raise RuntimeError("Binary is not a regular file")
    size = path.stat().st_size
    if size > MAX_BINARY_BYTES:
        raise RuntimeError("Binary exceeds the bounded byte budget")
    executable = size_tool()
    result = subprocess.run([executable, "-A", str(path)], stdin=subprocess.DEVNULL,
                            capture_output=True, timeout=30, check=False)
    if result.returncode:
        raise RuntimeError("size -A failed: " + result.stderr[:2048].decode("utf-8", "replace"))
    output = result.stdout[:MAX_OUTPUT_BYTES]
    sections = parse_size_output(output.decode("utf-8", "replace"))
    totals = {"text": 0, "data": 0, "bss": 0}
    for section in sections:
        bare = section["name"].lstrip(".")
        if bare in totals:
            totals[bare] += section["bytes"]
    allocated = sum(section["bytes"] for section in sections
                    if section["name"] not in (".debug_info", ".comment", ".note.GNU-stack",
                                               ".rel.text", ".rel.data", ".debug_line",
                                               ".debug_abbrev", ".debug_str"))
    return {"schema": SCHEMA, "profile": "host-binary-section-summary",
            "tool": "GNU size -A", "toolVersion": tool_version(executable),
            "binarySha256": digest(path.read_bytes()[:MAX_BINARY_BYTES]),
            "binaryBytes": size, "sections": sections, "totals": totals,
            "allocatedBytes": allocated,
            "scope": "section size summary of a host-built binary via binutils size; "
                     "not a target memory map or physical memory layout",
            "acceptance": "NOT RUN", "physicalHardware": False}