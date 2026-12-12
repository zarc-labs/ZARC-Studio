"""Trusted source-development actions for the exact upstream portable runtime."""
# SPDX-License-Identifier: MIT
import argparse
import json
import os
from pathlib import Path
import select
import shutil
import signal
import subprocess
import sys
import tempfile
import time

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from runtime.bridge import Runner, checkout, file_hash, require, stop_group, build_core_scenario, CommandFailed, Cancelled, Deadline

SOURCE = "src/runtime/core/src/core.c"
HEADER = "src/runtime/core/include/zarc/core.h"
LIMIT = 2 * 1024 * 1024


def language_symbols(runner, root, output, source, text):
    """Actual clangd JSON-RPC documentSymbol for one operator-pinned source."""
    clangd = shutil.which("clangd")
    require(clangd is not None, "clangd unavailable")
    db = [{"directory": str(root), "file": str(source),
           "arguments": ["cc", "-std=c11", "-I", str(root / "src/runtime/core/include"),
                         "-c", str(source)]}]
    (output / "compile_commands.json").write_text(json.dumps(db), encoding="utf-8")
    process = subprocess.Popen([clangd, "--background-index=false", "--clang-tidy=false",
                                "--enable-config=false", "--compile-commands-dir=" + str(output)],
                               cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                               stderr=subprocess.DEVNULL, start_new_session=True)
    buffer = bytearray()
    sent = 0

    def send(message):
        nonlocal sent
        raw = json.dumps(dict(jsonrpc="2.0", **message), separators=(",", ":")).encode()
        packet = f"Content-Length: {len(raw)}\r\n\r\n".encode() + raw
        sent += len(packet)
        require(sent <= LIMIT, "LSP request limit exceeded")
        fd = process.stdin.fileno()
        offset = 0
        while offset < len(packet):
            runner.check()
            if select.select([], [fd], [], .1)[1]:
                offset += os.write(fd, packet[offset:offset + 4096])

    def receive():
        while True:
            runner.check()
            end = buffer.find(b"\r\n\r\n")
            if end >= 0:
                header = bytes(buffer[:end]).decode("ascii").split("\r\n")
                lengths = [x.split(":", 1)[1].strip() for x in header if x.lower().startswith("content-length:")]
                require(len(lengths) == 1 and lengths[0].isdigit(), "Invalid LSP framing")
                size = int(lengths[0])
                require(0 < size <= LIMIT, "LSP message exceeds bound")
                start = end + 4
                if len(buffer) >= start + size:
                    value = json.loads(bytes(buffer[start:start + size]))
                    del buffer[:start + size]
                    require(type(value) is dict and value.get("jsonrpc") == "2.0", "Invalid LSP message")
                    return value
            else:
                require(len(buffer) <= 8192, "LSP header exceeds bound")
            if select.select([process.stdout.fileno()], [], [], .1)[0]:
                data = os.read(process.stdout.fileno(), 65536)
                require(data, "clangd closed before response")
                buffer.extend(data)
                require(len(buffer) <= LIMIT + 8192, "LSP buffer exceeds bound")

    def request(id_, method, params):
        send({"id": id_, "method": method, "params": params})
        for _ in range(256):
            result = receive()
            if result.get("id") == id_ and "method" not in result:
                require("error" not in result and "result" in result, "clangd request refused")
                return result["result"]
            if "id" in result and "method" in result:
                send({"id": result["id"], "error": {"code": -32601, "message": "Unsupported client request"}})
        raise ValueError("LSP response inventory exceeded")

    try:
        os.set_blocking(process.stdin.fileno(), False)
        request(1, "initialize", {"processId": None, "rootUri": root.as_uri(), "capabilities": {}})
        send({"method": "initialized", "params": {}})
        send({"method": "textDocument/didOpen", "params": {"textDocument": {
            "uri": source.as_uri(), "languageId": "c", "version": 1, "text": text}}})
        symbols = request(2, "textDocument/documentSymbol", {"textDocument": {"uri": source.as_uri()}})
        require(type(symbols) is list, "No clangd document symbol result")
        result = []
        for symbol in symbols[:100]:
            if "location" in symbol and symbol["location"].get("uri") != source.as_uri():
                continue
            loc = symbol.get("selectionRange", symbol.get("location", {}).get("range"))
            require(type(loc) is dict and type(loc.get("start")) is dict, "Invalid symbol range")
            start = loc["start"]
            require(type(symbol.get("name")) is str and type(start.get("line")) is int
                    and 0 <= start["line"] < len(text.splitlines()), "Invalid symbol location")
            result.append({"name": symbol["name"][:200], "line": start["line"] + 1})
        request(3, "shutdown", None)
        send({"method": "exit"})
        process.wait(timeout=3)
        return {"symbols": result, "totalSymbols": len(symbols), "languageServer": "clangd"}
    finally:
        stop_group(process)
        process.stdin.close()
        process.stdout.close()


def execute(root, revision, action):
    cancelled = False
    def on_signal(*_):
        nonlocal cancelled
        cancelled = True
    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)
    runner = Runner(75, lambda: cancelled)
    root = Path(root).resolve(strict=True)
    checkout(runner, root, revision)
    studio_revision = checkout(runner, STUDIO)
    source = root / SOURCE
    require(source.resolve() == source and source.stat().st_size <= 512 * 1024,
            "Invalid pinned source file")
    pin, header = file_hash(source), file_hash(root / HEADER)
    text = source.read_text(encoding="utf-8")
    report = {"version": 1, "action": action, "sourceRevision": revision,
              "studioRevision": studio_revision, "sourceFile": SOURCE, "sourceSha256": pin,
              "headerSha256": header, "acceptance": "NOT RUN", "physicalHardware": False}
    with tempfile.TemporaryDirectory(prefix="studio-native-development-") as directory:
        output = Path(directory)
        if action == "symbols":
            report.update(language_symbols(runner, root, output, source, text), state="COMPLETED")
        else:
            require(action in ("compile", "debug"), "Unsupported development action")
            try:
                binary, inputs, cc, pins, compiler_pin, version, binary_pin = build_core_scenario(
                    runner, root, output, debug=action == "debug")
            except (ValueError, RuntimeError) as error:
                # The actual diagnostic is retained; no success or fallback is invented.
                log = error.stderr.decode("utf-8", "replace") if isinstance(error, CommandFailed) else str(error)
                report.update(state="FAILED", log=log.replace(str(source), "core.c")[:4000])
            else:
                report.update(state="COMPLETED", compilerVersion=version[:200],
                              compilerSha256=compiler_pin, artifactSha256=binary_pin,
                              fixtureSha256=pins["native_core_scenario.c"])
                if action == "debug":
                    gdb = shutil.which("gdb")
                    require(gdb is not None, "GDB unavailable")
                    log = runner.run([gdb, "--batch", "--nx", "--nh", "-iex", "set auto-load off",
                                      "-ex", "set startup-with-shell off",
                                      "-ex", "set debuginfod enabled off",
                                      "-ex", "break zarc_admit", "-ex", "run 50",
                                      "-ex", "print now", "-ex", "backtrace",
                                      "-ex", "disable 1", "-ex", "continue", str(binary)], root)
                    decoded = log.decode("utf-8", "replace")
                    require("Breakpoint 1" in decoded and "zarc_admit" in decoded
                            and "$1 = 10" in decoded and "exited normally" in decoded,
                            "GDB breakpoint or normal exit not observed")
                    report.update(breakpoint="zarc_admit", observedNow=10, normalExit=True,
                                  log=decoded.replace(str(source), "core.c")[:4000])
                require(binary_pin == file_hash(binary) and compiler_pin == file_hash(cc)
                        and pins == {p.name: file_hash(p) for p in inputs}, "Build identity changed")
        checkout(runner, root, revision)
        checkout(runner, STUDIO, studio_revision)
        require(pin == file_hash(source) and header == file_hash(root / HEADER), "Source identity changed")
        runner.check()
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("symbols", "compile", "debug"))
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--authorize-local-development", action="store_true", required=True)
    parser.add_argument("--authorize-local-debug", action="store_true")
    args = parser.parse_args()
    if args.action == "debug" and not args.authorize_local_debug:
        parser.error("Explicit local debug authorization required")
    try:
        print(json.dumps(execute(args.source, args.commit, args.action), allow_nan=False))
        return 0
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError, Cancelled, Deadline) as error:
        print(json.dumps({"state": "FAILED", "error": str(error)[:2000], "acceptance": "NOT RUN"}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
