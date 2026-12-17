"""Trusted source-development actions for the exact upstream portable runtime."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import argparse
import json
import os
import re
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
SEMANTIC_ACTIONS = ("completion", "definition", "hover", "references", "diagnostics", "rename-preview", "formatting")
SOURCE_PATTERN = re.compile(r"src/runtime/core/(?:src/[A-Za-z0-9_]+\.c|include/zarc/[A-Za-z0-9_]+\.h)")


def source_inventory(runner, root):
    """Enumerate only tracked portable C runtime files; never follow browser paths."""
    raw = runner.run(["git", "ls-files", "-z", "--", "src/runtime/core/src",
                      "src/runtime/core/include/zarc"], root)
    paths = [name for name in raw.decode("utf-8").split("\0") if SOURCE_PATTERN.fullmatch(name)]
    require(1 <= len(paths) <= 256 and len(set(paths)) == len(paths), "Invalid source inventory")
    inventory = {}
    total = 0
    for name in sorted(paths):
        path = root / name
        require(path.resolve() == path and path.is_file() and path.stat().st_size <= 512 * 1024,
                "Invalid pinned source file")
        total += path.stat().st_size
        require(total <= LIMIT, "Portable runtime inventory exceeds bound")
        inventory[name] = file_hash(path)
    return inventory


def semantic_position(text, position):
    require(type(position) is dict and set(position) == {"line", "character"}
            and all(type(position[k]) is int and position[k] >= 0 for k in position),
            "Invalid semantic position")
    lines = text.split("\n")
    line, character = position["line"], position["character"]
    require(line < len(lines) and character <= len(lines[line].rstrip("\r").encode("utf-16-le")) // 2,
            "Semantic position outside source")
    return position


def apply_formatting_edits(text, edits):
    """Project clangd TextEdits into a bounded in-memory string.

    Pure function: no file is written and the pinned source never changes.
    Ranges are UTF-16 code-unit positions validated against the original
    text; edits must be ordered, non-overlapping and inside the document.
    Splicing happens on the UTF-16 unit buffer back-to-front, so adjacent
    edits cannot corrupt each other and surrogate pairs stay whole.
    """
    require(type(edits) is list and len(edits) <= 512, "Formatting edit inventory exceeded")
    original_lines = text.split("\n")
    units_per_line = [line.rstrip("\r").encode("utf-16-le") for line in original_lines]
    line_start = []
    total = 0
    for line in original_lines:
        line_start.append(total)
        # +1 accounts for the '\n' separator consumed by split("\n").
        total += len(line.encode("utf-16-le")) // 2 + 1

    def whole_unit(line, character):
        # LSP positions are UTF-16 code units; never split a surrogate pair.
        units = units_per_line[line]
        if character > 0 and 2 * character < len(units):
            previous = int.from_bytes(units[2 * character - 2:2 * character], "little")
            require(not (0xD800 <= previous <= 0xDBFF), "Formatting edit splits a surrogate pair")

    items = []
    for edit in edits:
        require(type(edit) is dict and set(edit) == {"range", "newText"}
                and type(edit["newText"]) is str, "Invalid formatting edit")
        start = semantic_position(text, edit["range"]["start"])
        end = semantic_position(text, edit["range"]["end"])
        require((start["line"], start["character"]) <= (end["line"], end["character"]),
                "Reversed formatting range")
        whole_unit(start["line"], start["character"])
        whole_unit(end["line"], end["character"])
        items.append((start["line"], start["character"], end["line"], end["character"], edit["newText"]))
    items.sort()
    for previous, current in zip(items, items[1:]):
        require(previous[2:4] <= current[:2], "Overlapping formatting edits")
    buffer = bytearray(text.encode("utf-16-le"))
    for sl, sc, el, ec, new in sorted(items, key=lambda e: (e[0], e[1]), reverse=True):
        start = 2 * (line_start[sl] + sc)
        end = 2 * (line_start[el] + ec)
        buffer[start:end] = new.encode("utf-16-le")
    result = bytes(buffer).decode("utf-16-le")
    require(len(result) <= LIMIT, "Formatted source exceeds bound")
    return result


def language_symbols(runner, root, output, source, text, *, action="symbols",
                     position=None, inventory=None, new_name=None):
    """Actual clangd request against an exact revision-bound portable C document."""
    clangd = shutil.which("clangd")
    require(clangd is not None, "clangd unavailable")
    files = [root / name for name in inventory if name.endswith(".c")] if inventory else [source]
    db = [{"directory": str(root), "file": str(path),
           "arguments": ["cc", "-std=c11", "-I", str(root / "src/runtime/core/include"),
                         "-c", str(path)]} for path in files]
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
        request(1, "initialize", {"processId": None, "rootUri": root.as_uri(),
                                  "capabilities": {"general": {"positionEncodings": ["utf-16"]}}})
        send({"method": "initialized", "params": {}})
        send({"method": "textDocument/didOpen", "params": {"textDocument": {
            "uri": source.as_uri(), "languageId": "c", "version": 1, "text": text}}})
        document = {"uri": source.as_uri()}
        if action == "symbols":
            symbols = request(2, "textDocument/documentSymbol", {"textDocument": document})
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
            projected = {"symbols": result, "totalSymbols": len(symbols)}
        else:
            require(action in SEMANTIC_ACTIONS and inventory is not None, "Unsupported semantic action")
            semantic_position(text, position)
            params = {"textDocument": document}
            # Formatting takes no cursor position per the LSP specification.
            if action != "formatting":
                params["position"] = position
            if action == "references":
                params["context"] = {"includeDeclaration": True}
            if action == "rename-preview":
                require(type(new_name) is str and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,63}", new_name),
                        "Invalid identifier for rename preview")
                params["newName"] = new_name
            actual = None
            if action == "diagnostics":
                for _ in range(256):
                    message = receive()
                    if message.get("method") == "textDocument/publishDiagnostics":
                        payload = message.get("params", {})
                        if payload.get("uri") == source.as_uri():
                            actual = payload.get("diagnostics")
                            break
                    if "id" in message and "method" in message:
                        send({"id": message["id"], "error": {"code": -32601, "message": "Unsupported client request"}})
                require(type(actual) is list, "No matching clangd diagnostics notification")
            else:
                actual = request(2, "textDocument/" + ("rename" if action == "rename-preview" else action), params)
            if action == "completion":
                items = actual.get("items") if type(actual) is dict else actual
                require(items is None or type(items) is list, "Invalid clangd completion result")
                items = items or []
                # Suggestions are displayed only; no server commands or edits are applied.
                projected = {"items": [{"label": item["label"][:200],
                                         "kind": item.get("kind") if type(item.get("kind")) is int else None,
                                         "detail": str(item.get("detail", ""))[:200]}
                                        for item in items[:80] if type(item) is dict and type(item.get("label")) is str],
                             "totalItems": len(items)}
            elif action in ("definition", "references"):
                locations = actual if type(actual) is list else ([] if actual is None else [actual])
                admitted = {(root / name).as_uri(): name for name in inventory}
                result = []
                for item in locations[:80]:
                    if type(item) is not dict:
                        continue
                    target = admitted.get(item.get("uri", item.get("targetUri")))
                    loc = item.get("range", item.get("targetSelectionRange"))
                    if target is None or type(loc) is not dict:
                        continue
                    start = loc.get("start")
                    if type(start) is not dict:
                        continue
                    target_text = (root / target).read_text(encoding="utf-8")
                    semantic_position(target_text, start)
                    result.append({"document": target, "sourceSha256": inventory[target],
                                   "line": start["line"], "character": start["character"]})
                projected = {"locations": result, "totalLocations": len(locations)}
            elif action == "diagnostics":
                rows = []
                for item in actual[:60]:
                    require(type(item) is dict and type(item.get("range")) is dict
                            and type(item.get("message")) is str, "Invalid clangd diagnostic")
                    start = semantic_position(text, item["range"]["start"])
                    end = semantic_position(text, item["range"]["end"])
                    rows.append({"document": str(source.relative_to(root)), "sourceSha256": inventory[str(source.relative_to(root))],
                                 "line": start["line"], "character": start["character"],
                                 "endLine": end["line"], "endCharacter": end["character"],
                                 "severity": item.get("severity", 1), "message": item["message"][:400]})
                projected = {"diagnostics": rows, "totalDiagnostics": len(actual)}
            elif action == "rename-preview":
                require(type(actual) is dict and set(actual) == {"changes"}
                        and type(actual["changes"]) is dict, "Unsupported or unavailable workspace rename edit")
                admitted = {(root / name).as_uri(): name for name in inventory}
                edits = []
                for uri, values in sorted(actual["changes"].items()):
                    require(uri in admitted and type(values) is list, "Rename crosses admitted source inventory")
                    target = admitted[uri]
                    target_text = (root / target).read_text(encoding="utf-8")
                    for edit in values:
                        require(len(edits) < 60 and type(edit) is dict and set(edit) == {"range", "newText"}
                                and edit["newText"] == new_name, "Unsupported or oversized rename edit")
                        start = semantic_position(target_text, edit["range"]["start"])
                        end = semantic_position(target_text, edit["range"]["end"])
                        require((start["line"], start["character"]) <= (end["line"], end["character"]),
                                "Reversed rename range")
                        edits.append({"document": target, "sourceSha256": inventory[target],
                                      "line": start["line"], "character": start["character"],
                                      "endLine": end["line"], "endCharacter": end["character"],
                                      "newText": new_name})
                require(edits, "No rename edits returned")
                projected = {"renamePreview": edits, "totalEdits": len(edits), "applied": False}
            elif action == "formatting":
                edits = actual if type(actual) is list else []
                projected = {"formatted": apply_formatting_edits(text, edits),
                             "totalEdits": len(edits), "applied": False}
            else:
                require(actual is None or type(actual) is dict, "Invalid clangd hover result")
                content = None if actual is None else actual.get("contents")
                # Plain text/JSON display only; never render Markdown HTML or follow links.
                projected = {"hover": "" if content is None else json.dumps(content, ensure_ascii=False)[:4000]}
        request(3, "shutdown", None)
        send({"method": "exit"})
        process.wait(timeout=3)
        return dict(projected, languageServer="clangd")
    finally:
        stop_group(process)
        process.stdin.close()
        process.stdout.close()


def execute(root, revision, action, query=None):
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
    inventory = source_inventory(runner, root) if action in (*SEMANTIC_ACTIONS, "documents") else None
    selected = SOURCE
    if action in SEMANTIC_ACTIONS:
        fields = {"document", "sourceSha256", "line", "character"} | ({"newName"} if action == "rename-preview" else set())
        require(type(query) is dict and set(query) == fields,
                "Exact semantic query required")
        selected = query["document"]
        require(type(selected) is str and selected in inventory
                and inventory[selected] == query["sourceSha256"], "Source identity mismatch")
    else:
        require(query is None, "Query belongs only to semantic actions")
    source = root / selected
    require(source.resolve() == source and source.stat().st_size <= 512 * 1024,
            "Invalid pinned source file")
    pin, header = file_hash(source), file_hash(root / HEADER)
    text = source.read_text(encoding="utf-8")
    report = {"version": 1, "action": action, "sourceRevision": revision,
              "studioRevision": studio_revision, "sourceFile": selected, "sourceSha256": pin,
              "headerSha256": header, "acceptance": "NOT RUN", "physicalHardware": False}
    with tempfile.TemporaryDirectory(prefix="studio-native-development-") as directory:
        output = Path(directory)
        if action == "documents":
            report.update(documents=[{"document": name, "sourceSha256": sha}
                                     for name, sha in inventory.items()], state="COMPLETED")
        elif action == "symbols" or action in SEMANTIC_ACTIONS:
            position = None if query is None else {k: query[k] for k in ("line", "character")}
            report.update(language_symbols(runner, root, output, source, text, action=action,
                                           position=position, inventory=inventory,
                                           new_name=None if query is None else query.get("newName")), state="COMPLETED")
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
        if inventory is not None:
            require(source_inventory(runner, root) == inventory, "Semantic source inventory changed")
        runner.check()
    return report


# --- Bounded in-repo LSP server (JSON-RPC over stdio) -----------------------
# Self-contained lexical subset: no external language server is spawned and no
# semantic analysis is claimed. Supported language ids are c, cpp and python.
LSP_MESSAGE_LIMIT = 256 * 1024
LSP_HEADER_LIMIT = 8192
LSP_MESSAGE_BUDGET = 1000
LSP_DOCUMENT_LIMIT = 512 * 1024
LSP_COMPLETION_LIMIT = 128
LSP_KEYWORDS = {
    "c": "struct enum union typedef int char float double void const static return if else for while".split(),
    "cpp": "class struct enum namespace template public private protected const static return if else for while auto".split(),
    "python": "def class return if else for while import from None True False pass lambda".split(),
}
LSP_DECLARATIONS = {
    "c": (("struct", "type"), ("enum", "type"), ("union", "type"), ("typedef", "type")),
    "cpp": (("class", "class"), ("struct", "type"), ("enum", "type"), ("namespace", "namespace")),
    "python": (("def", "function"), ("class", "class")),
}
LSP_SYMBOL_KINDS = {"type": 5, "class": 5, "namespace": 3, "function": 12}
LSP_SERVER_INFO = {"name": "zarc-bounded-lsp", "version": "1.0.0"}


class LspProtocolError(Exception):
    pass


class LspBudgetError(LspProtocolError):
    # Raised once when the message budget is exhausted; the server then
    # reports the refusal and terminates instead of looping on the dead client.
    pass


class LspClientClosed(Exception):
    # The client closed its pipe or stdin. The server terminates quietly.
    pass


def lsp_word_at(text, line, character):
    lines = text.split("\n")
    if not (0 <= line < len(lines)):
        raise LspProtocolError("Position outside document")
    row = lines[line]
    if not (0 <= character <= len(row)):
        raise LspProtocolError("Position outside document")
    end = character
    while end > 0 and (row[end - 1].isalnum() or row[end - 1] == "_"):
        end -= 1
    return row[:end], row[end:character], end  # before-word, prefix, prefix-end


def lsp_server():
    """Run the bounded stdio LSP server loop. Returns the process exit code."""
    documents = {}
    messages = 0

    def write(message):
        raw = json.dumps(dict(jsonrpc="2.0", **message), separators=(",", ":")).encode()
        require(len(raw) <= LSP_MESSAGE_LIMIT, "LSP response exceeds bound")
        try:
            sys.stdout.buffer.write(f"Content-Length: {len(raw)}\r\n\r\n".encode() + raw)
            sys.stdout.buffer.flush()
        except OSError as error:
            raise LspClientClosed("Client closed the output pipe") from error

    # Persistent stream buffer: clients may pipeline frames, so bytes beyond
    # the current message stay buffered for the next read instead of being
    # refused as trailing data.
    stream = bytearray()

    def read():
        nonlocal messages
        messages += 1
        if messages > LSP_MESSAGE_BUDGET:
            raise LspBudgetError("LSP message budget exhausted")
        while True:
            end = stream.find(b"\r\n\r\n")
            if end >= 0:
                header = bytes(stream[:end]).decode("ascii").split("\r\n")
                lengths = [x.split(":", 1)[1].strip() for x in header if x.lower().startswith("content-length:")]
                require(len(lengths) == 1 and lengths[0].isdigit(), "Invalid LSP framing")
                size = int(lengths[0])
                require(0 < size <= LSP_MESSAGE_LIMIT, "LSP message exceeds bound")
                start = end + 4
                while len(stream) < start + size:
                    chunk = sys.stdin.buffer.read1(min(65536, start + size - len(stream)))
                    if not chunk:
                        raise LspClientClosed("Client closed before message body")
                    stream.extend(chunk)
                value = json.loads(bytes(stream[start:start + size]))
                del stream[:start + size]
                require(type(value) is dict and value.get("jsonrpc") == "2.0", "Invalid LSP message")
                return value
            require(len(stream) <= LSP_HEADER_LIMIT, "LSP header exceeds bound")
            chunk = sys.stdin.buffer.read1(4096)
            if not chunk:
                raise LspClientClosed("Client closed before headers")
            stream.extend(chunk)

    def respond(message_id, result):
        write({"id": message_id, "result": result})

    def fail(message_id, code, text):
        write({"id": message_id, "error": {"code": code, "message": text}})

    def handle(message):
        method = message.get("method")
        params = message.get("params") or {}
        message_id = message.get("id")
        if method == "initialize":
            respond(message_id, {"capabilities": {
                "textDocumentSync": 1,
                "completionProvider": {},
                "definitionProvider": {},
                "documentSymbolProvider": {},
            }, "serverInfo": LSP_SERVER_INFO})
            return True
        if method == "initialized" or method == "note":
            return True
        if method == "textDocument/didOpen":
            doc = params.get("textDocument") or {}
            require(type(doc.get("uri")) is str and len(doc["uri"]) <= 512, "Invalid document uri")
            require(doc.get("languageId") in LSP_KEYWORDS, "Unsupported language id")
            text = doc.get("text")
            require(type(text) is str and len(text.encode("utf-8")) <= LSP_DOCUMENT_LIMIT, "Document exceeds bound")
            require(len(documents) < 16, "Document limit exceeded")
            documents[doc["uri"]] = (doc["languageId"], text)
            return True
        if method == "textDocument/didClose":
            documents.pop((params.get("textDocument") or {}).get("uri"), None)
            return True
        if method == "shutdown":
            respond(message_id, None)
            return True
        if method == "exit":
            return False
        # Text-document queries below.
        uri = ((params.get("textDocument") or {}).get("uri"))
        require(uri in documents, "Document is not open")
        language, text = documents[uri]
        if method == "textDocument/documentSymbol":
            # Document symbols are position-free; serve them before the
            # position requirement below.
            symbols = []
            for index, row in enumerate(text.split("\n")):
                for keyword, kind in LSP_DECLARATIONS[language]:
                    match = re.search(rf"\b{keyword}\s+([A-Za-z_][A-Za-z0-9_]*)", row)
                    if match:
                        symbols.append({"name": match.group(1), "kind": LSP_SYMBOL_KINDS[kind],
                                        "range": {"start": {"line": index, "character": match.start(1)},
                                                  "end": {"line": index, "character": match.end(1)}}})
            respond(message_id, symbols[:128])
            return True
        position = params.get("position") or {}
        line, character = position.get("line"), position.get("character")
        require(type(line) is int and type(character) is int, "Invalid position")
        if method == "textDocument/completion":
            before, prefix, _ = lsp_word_at(text, line, character)
            items, seen = [], set()
            for word in LSP_KEYWORDS[language]:
                if word.startswith(prefix) and word not in seen:
                    seen.add(word)
                    items.append({"label": word, "kind": 14})
            for match in re.finditer(r"[A-Za-z_][A-Za-z0-9_]*", text):
                word = match.group(0)
                if word.startswith(prefix) and word not in seen:
                    seen.add(word)
                    items.append({"label": word, "kind": 5})
                    if len(items) >= LSP_COMPLETION_LIMIT:
                        break
            respond(message_id, {"isIncomplete": len(items) >= LSP_COMPLETION_LIMIT, "items": items})
            return True
        if method == "textDocument/definition":
            _, name, _ = lsp_word_at(text, line, character)
            locations = []
            for index, row in enumerate(text.split("\n")):
                for keyword, _kind in LSP_DECLARATIONS[language]:
                    pattern = rf"\b{keyword}\s+({re.escape(name)})\b"
                    match = re.search(pattern, row)
                    if match:
                        locations.append({"uri": uri, "range": {
                            "start": {"line": index, "character": match.start(1)},
                            "end": {"line": index, "character": match.end(1)}}})
            respond(message_id, locations[:8])
            return True
        require(False, f"Unsupported LSP method: {method}")

    while True:
        current_id = None
        try:
            message = read()
            current_id = message.get("id")
            if not handle(message):
                return 0
        except LspClientClosed:
            # The client went away; terminate quietly instead of writing errors
            # into a closed pipe forever.
            return 0
        except (LspProtocolError, RuntimeError, ValueError, json.JSONDecodeError) as error:
            # Report the protocol error against the current request when one exists.
            try:
                write({"id": current_id, "error": {"code": -32603, "message": str(error)[:500]}})
            except LspClientClosed:
                return 0
            if isinstance(error, LspBudgetError):
                # The budget is a hard bound: refuse once more and terminate.
                return 1


def main():
    if "--lsp" in sys.argv[1:]:
        return lsp_server()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("symbols", "compile", "debug", "documents", *SEMANTIC_ACTIONS))
    parser.add_argument("--query", help="Bounded exact-document semantic query JSON")
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--authorize-local-development", action="store_true", required=True)
    parser.add_argument("--authorize-local-debug", action="store_true")
    args = parser.parse_args()
    if args.action == "debug" and not args.authorize_local_debug:
        parser.error("Explicit local debug authorization required")
    try:
        require(args.query is None or len(args.query) <= 1024, "Semantic query exceeds bound")
        query = None if args.query is None else json.loads(args.query)
        print(json.dumps(execute(args.source, args.commit, args.action, query), allow_nan=False))
        return 0
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError, Cancelled, Deadline) as error:
        print(json.dumps({"state": "FAILED", "error": str(error)[:2000], "acceptance": "NOT RUN"}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
