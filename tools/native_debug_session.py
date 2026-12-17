"""Bounded GDB/MI debugger for the operator's own pinned portable-core harness."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import argparse
import json
import os
from pathlib import Path
import re
import select
import shutil
import signal
import subprocess
import sys
import tempfile

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from runtime.bridge import Runner, checkout, file_hash, require, stop_group, build_core_scenario

MAX_LINE = 65536
MAX_COMMANDS = 128
SOURCE = "src/runtime/core/src/core.c"


class MI:
    """One owned local inferior, bounded command and output population."""

    def __init__(self, process, runner):
        self.process, self.runner = process, runner
        self.buffer = bytearray()
        self.token = 0

    def line(self):
        while True:
            self.runner.check()
            at = self.buffer.find(b"\n")
            if at >= 0:
                require(at <= MAX_LINE, "GDB/MI line exceeds bound")
                result = bytes(self.buffer[:at]).decode("utf-8", "replace").rstrip("\r")
                del self.buffer[:at + 1]
                return result
            require(len(self.buffer) <= MAX_LINE, "GDB/MI output exceeds bound")
            if select.select([self.process.stdout.fileno()], [], [], .1)[0]:
                data = os.read(self.process.stdout.fileno(), 8192)
                require(data, "GDB closed before response")
                self.buffer.extend(data)

    def request(self, command, running=False, exiting=False):
        self.token += 1
        require(self.token <= MAX_COMMANDS + 8, "Debugger command inventory exhausted")
        token = str(self.token)
        self.process.stdin.write((token + command + "\n").encode())
        self.process.stdin.flush()
        result = stopped = None
        lines = []
        size = 0
        while result is None or running and stopped is None:
            line = self.line()
            size += len(line.encode("utf-8"))
            require(size <= MAX_LINE, "Debugger response exceeds bound")
            if line.startswith(token + "^"):
                result = line[len(token):]
                require(not result.startswith("^error"), "GDB refused command: " + result[:1024])
                require(result.startswith("^exit" if exiting else "^running" if running else "^done"), "Unexpected GDB/MI result")
            elif line.startswith("*stopped,"):
                stopped = line
            if len(lines) < 80:
                lines.append(line[:512])
        return result, stopped, lines


def stop_state(record):
    require(type(record) is str and record.startswith("*stopped,"), "Missing GDB stop event")
    return "EXITED" if re.match(r'\*stopped,reason="exited(?:-normally|-signalled)?"', record) else "STOPPED"


BREAK_CONDITION = re.compile(r'[A-Za-z0-9_ .+\-*/%()<>=!&|]+')
BREAK_COMPARISONS = ("==", "!=", "<=", ">=", "<", ">")


def validate_break_condition(condition):
    """DBG-008: a break condition is a bounded, balanced expression fragment
    over a closed vocabulary and must contain a comparison. Fail closed."""
    require(type(condition) is str and 1 <= len(condition) <= 256,
            "Break condition must be a bounded non-empty string")
    require(BREAK_CONDITION.fullmatch(condition) is not None,
            "Break condition contains characters outside the admitted vocabulary")
    depth = 0
    for ch in condition:
        if ch == "(":
            depth += 1
        elif ch == ")":
            require(depth > 0, "Break condition has an unmatched closing parenthesis")
            depth -= 1
    require(depth == 0, "Break condition has an unmatched opening parenthesis")
    require(any(op in condition for op in BREAK_COMPARISONS),
            "Break condition contains no comparison operator")
    return condition


def command_for(action, request, line_count, breakpoints):
    """Only bounded owned-source operations; no arbitrary MI commands or paths."""
    if action == "break":
        line = request.get("line")
        require(type(line) is int and 1 <= line <= line_count, "Breakpoint outside pinned core source")
        hardware = request.get("hardware", False)
        require(type(hardware) is bool, "Hardware break flag must be a boolean")
        condition = request.get("condition")
        parts = ["-break-insert"]
        if hardware:
            parts.append("-h")
        if condition is not None:
            # GDB/MI parses long-style "--condition" as the unknown option
            # "-condition" (verified against GDB 18.1); the admitted form is
            # the quoted "-c" condition option.
            parts.append('-c "%s"' % validate_break_condition(condition))
        parts.append('"core.c:%d"' % line)
        return " ".join(parts), False
    if action == "delete":
        number = request.get("number")
        require(type(number) is int and number in breakpoints, "Unknown owned breakpoint")
        return "-break-delete %d" % number, False
    if action == "frame":
        frame = request.get("frame")
        require(type(frame) is int and 0 <= frame <= 15, "Invalid stack frame index")
        return "-stack-select-frame %d" % frame, False
    if action == "watch":
        expression = request.get("expression")
        require(type(expression) is str and len(expression) <= 256, "Invalid watch expression")
        require(re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[[0-9]+\])*', expression)
                is not None, "Watch expression contains invalid characters")
        return '-break-watch %s' % expression, False
    table = {"next": ("-exec-next", True), "step": ("-exec-step", True),
             "stack": ("-stack-list-frames 0 15", False),
             "continue": ("-exec-continue", True),
             "variables": ("-stack-list-variables --simple-values", False)}
    require(action in table, "Unsupported debugger action")
    return table[action]


def input_line(runner, buffer):
    while True:
        runner.check()
        at = buffer.find(b"\n")
        if at >= 0:
            raw = bytes(buffer[:at])
            del buffer[:at + 1]
            require(len(raw) <= 1024, "Debugger request exceeds bound")
            return json.loads(raw)
        require(len(buffer) <= 1024, "Debugger request exceeds bound")
        if select.select([sys.stdin.fileno()], [], [], .1)[0]:
            data = os.read(sys.stdin.fileno(), 1024)
            if not data:
                return None
            buffer.extend(data)


def serve(source, commit):
    cancelled = False
    def on_signal(*_):
        nonlocal cancelled
        cancelled = True
    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)
    runner = Runner(300, lambda: cancelled)
    source = Path(source).resolve(strict=True)
    checkout(runner, source, commit)
    studio_revision = checkout(runner, STUDIO)
    gdb = shutil.which("gdb")
    require(gdb is not None, "GDB unavailable")
    line_count = len((source / SOURCE).read_text(encoding="utf-8").splitlines())
    with tempfile.TemporaryDirectory(prefix="studio-core-debug-") as directory:
        output = Path(directory)
        binary, inputs, cc, pins, compiler_pin, version, binary_pin = build_core_scenario(
            runner, source, output, debug=True)
        process = subprocess.Popen([gdb, "--interpreter=mi2", "--nx", "--nh",
                                    "-iex", "set auto-load off",
                                    "-iex", "set startup-with-shell off",
                                    "-iex", "set debuginfod enabled off",
                                    "--args", str(binary), "50"],
                                   cwd=output, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.DEVNULL, start_new_session=True)
        mi = MI(process, runner)
        buffer = bytearray()
        ids = set()
        state = "STARTING"

        def emit(id_, action, result=None, stopped=None, lines=None, error=None):
            value = {"version": 1, "id": id_, "action": action, "state": state,
                     "sourceRevision": commit, "studioRevision": studio_revision,
                     "sourceSha256": pins["core.c"], "artifactSha256": binary_pin,
                     "result": None if result is None else result[:4096],
                     "stop": None if stopped is None else stopped[:2048],
                     "log": lines or [], "breakpoints": sorted(ids),
                     "error": error, "acceptance": "NOT RUN"}
            print(json.dumps(value, allow_nan=False), flush=True)

        def breakpoint(record, watch=False):
            key = "wpt" if watch else "bkpt"
            found = re.search(r'(?:^|,)' + key + r'=\{number="([0-9]+)"', record)
            require(found is not None, "GDB did not report an owned breakpoint or watchpoint")
            number = int(found.group(1))
            require(number > 0 and number not in ids, "Invalid or duplicate debugger identifier")
            ids.add(number)

        try:
            mi.request("-gdb-set pagination off")
            mi.request("-gdb-set confirm off")
            result, _, _ = mi.request("-break-insert zarc_admit")
            breakpoint(result)
            result, stopped, lines = mi.request("-exec-run", running=True)
            state = stop_state(stopped)
            require(state == "STOPPED" and 'reason="breakpoint-hit"' in stopped,
                    "Initial native breakpoint was not observed")
            emit(0, "start", result, stopped, lines)
            expected = 1
            while expected <= MAX_COMMANDS:
                request = input_line(runner, buffer)
                if request is None:
                    return
                require(type(request) is dict and type(request.get("id")) is int
                        and request["id"] == expected and type(request.get("action")) is str,
                        "Invalid debugger request identity")
                action = request["action"]
                extra = {"line", "condition", "hardware"} if action == "break" else {"number"} if action == "delete" else {"frame"} if action == "frame" else {"expression"} if action == "watch" else set()
                require(set(request) == {"id", "action"} | extra, "Unexpected debugger request fields")
                if action == "stop":
                    state = "CLOSED"
                    break
                require(state == "STOPPED", "Inferior is not stopped")
                try:
                    command, running = command_for(action, request, line_count, ids)
                    result, stopped, lines = mi.request(command, running)
                    if action == "break":
                        breakpoint(result)
                    elif action == "watch":
                        breakpoint(result, watch=True)
                    elif action == "delete":
                        ids.remove(request["number"])
                    if running:
                        state = stop_state(stopped)
                    emit(expected, action, result, stopped, lines)
                except ValueError as error:
                    # Fail closed on MI transport errors rather than guessing
                    # whether a partially executed command changed the inferior.
                    state = "FAILED"
                    emit(expected, action, error=str(error)[:1024])
                    return
                expected += 1
            else:
                raise ValueError("Debugger command inventory exhausted")
            # Ask GDB to close its owned inferior and verify debugger exit.
            mi.request("-gdb-exit", exiting=True)
            require(process.wait(timeout=5) == 0, "GDB did not exit cleanly")
            checkout(runner, source, commit)
            checkout(runner, STUDIO, studio_revision)
            require(pins == {p.name: file_hash(p) for p in inputs}
                    and file_hash(binary) == binary_pin and file_hash(cc) == compiler_pin,
                    "Debug build identity changed")
            emit(expected, "stop")
        finally:
            stop_group(process)
            process.stdin.close()
            process.stdout.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--authorize-local-debug", action="store_true", required=True)
    args = parser.parse_args()
    try:
        serve(args.source, args.commit)
        return 0
    except Exception as error:
        print(json.dumps({"state": "FAILED", "error": str(error)[:1024], "acceptance": "NOT RUN"}), flush=True)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
