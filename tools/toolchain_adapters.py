#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Optional toolchain adapter surface (BLD-012).

Owner decision 2026-12-17 (#7): the adapter interface is adopted, but no
proprietary vendor toolchain is admitted. Adapters refuse by default with a
stated reason; vendor-specific qualification remains open. This module defines
the adapter interface contract, a registry that only admits open (free)
toolchains, and an explicit refusal path for anything proprietary.

No vendor toolchain is probed, installed or executed here beyond bounded
`--version` discovery of already-installed open tools. Nothing in this module
qualifies a toolchain for safety or production use.
"""
import hashlib
import re
import shutil
import subprocess

ADAPTER_SCHEMA = 1
NAME = re.compile(r"^[A-Za-z][A-Za-z0-9-]{1,31}$")
PROPRIETARY_REFUSAL = (
    "Proprietary vendor toolchain not admitted: owner decision 2026-12-17 (#7) "
    "adopts the adapter interface surface only; vendor-specific qualification remains open."
)


class AdapterRefused(RuntimeError):
    """Fail-closed refusal carrying the stated reason."""

    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason


def _tool_version(executable):
    if not executable:
        return None
    try:
        result = subprocess.run([executable, "--version"], stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=3, check=False)
        lines = result.stdout[:512].decode("utf-8", "replace").splitlines()
        return lines[0][:256] if lines else None
    except (OSError, subprocess.SubprocessError):
        return None


class ToolchainAdapter:
    """Interface contract every adapter must implement.

    `vendor` is None for an open toolchain and a vendor identifier for a
    proprietary one. A proprietary adapter can never be admitted into the
    registry; it refuses at registration and at every use with a stated reason.
    """

    vendor = None
    executable = None

    @property
    def name(self):
        return self.__class__.__name__

    def probe(self):
        """Bounded availability probe. Never fails; reports what was observed."""
        executable = shutil.which(self.executable) if self.executable else None
        return {"available": bool(executable), "executable": executable,
                "version": _tool_version(executable)}

    def build(self, request):
        raise NotImplementedError("Adapter build path is not implemented; NOT RUN")

    def admits(self):
        return self.vendor is None


class OpenAdapter(ToolchainAdapter):
    vendor = None


class GccAdapter(OpenAdapter):
    executable = "gcc"


class ClangAdapter(OpenAdapter):
    executable = "clang"


class CmakeAdapter(OpenAdapter):
    executable = "cmake"


class NinjaAdapter(OpenAdapter):
    executable = "ninja"


class CargoAdapter(OpenAdapter):
    executable = "cargo"


class RustcAdapter(OpenAdapter):
    executable = "rustc"


class ProprietaryAdapter(ToolchainAdapter):
    """Refuses by default with a stated reason (owner decision 2026-12-17 #7)."""

    def __init__(self, vendor, executable=None):
        if not isinstance(vendor, str) or not vendor:
            raise AdapterRefused("Proprietary adapter requires a stated vendor identifier")
        self.vendor = vendor
        self.executable = executable

    def probe(self):
        raise AdapterRefused(PROPRIETARY_REFUSAL)

    def build(self, request):
        raise AdapterRefused(PROPRIETARY_REFUSAL)

    def admits(self):
        return False


class ToolchainRegistry:
    """Admits open adapters only; refuses proprietary registration and lookup."""

    def __init__(self):
        self._adapters = {}

    def register(self, adapter):
        if not isinstance(adapter, ToolchainAdapter):
            raise AdapterRefused("Registry accepts ToolchainAdapter instances only")
        if not adapter.admits():
            raise AdapterRefused(PROPRIETARY_REFUSAL)
        name = adapter.name
        if not NAME.match(name):
            raise AdapterRefused("Adapter name %r is not a valid identifier" % name)
        if name in self._adapters:
            raise AdapterRefused("Adapter %r is already registered" % name)
        self._adapters[name] = adapter
        return adapter

    def get(self, name):
        if not isinstance(name, str) or not NAME.match(name):
            raise AdapterRefused("Unknown toolchain adapter %r" % (name,))
        adapter = self._adapters.get(name)
        if adapter is None:
            raise AdapterRefused("No adapter registered for %r" % name)
        return adapter

    def build(self, name, request):
        """Dispatch a build request; proprietary and unknown adapters refuse."""
        adapter = self._adapters.get(name) if isinstance(name, str) else None
        if adapter is None:
            # Unknown names that look like a known proprietary vendor refuse with
            # the proprietary reason; anything else is a plain unknown-adapter refusal.
            if isinstance(name, str) and name.lower() in PROPRIETARY_VENDORS:
                raise AdapterRefused(PROPRIETARY_REFUSAL)
            raise AdapterRefused("No adapter registered for %r" % (name,))
        return adapter.build(request)

    def catalog(self):
        return {name: {"probe": adapter.probe(), "admitted": adapter.admits()}
                for name, adapter in sorted(self._adapters.items())}


PROPRIETARY_VENDORS = frozenset({
    "iar", "tasking", "keil", "armcc", "xc32", "xc8", "xc16", "xc32-c32",
    "codecomposer", "ghs", "windriver", "tasking-compiler",
})


def default_registry():
    registry = ToolchainRegistry()
    for adapter in (GccAdapter(), ClangAdapter(), CmakeAdapter(), NinjaAdapter(),
                    CargoAdapter(), RustcAdapter()):
        registry.register(adapter)
    return registry


def adapter_fingerprint(adapter):
    return hashlib.sha256(repr((adapter.name, adapter.vendor, adapter.executable))
                          .encode("utf-8")).hexdigest()