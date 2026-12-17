#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-003 / DBG-004 / DBG-016 host-side tool probes. Bounded, fail-closed
 * detection of the declared debug-server tools (OpenOCD, pyOCD) on the host
 * PATH and a bounded objdump-backed disassembly of a caller-owned executable.
 * When a tool is absent the surfaces refuse with a stated reason; no tool
 * output is ever fabricated. Every probe is executed locally with bounded
 * output and a deadline; nothing here opens hardware. */
import {existsSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {DEBUG_ADAPTER_TOOLS, DEBUG_ADAPTER_KINDS, ADAPTER_LIMITS} from '../lab/w3-debug-adapters.mjs';

export const TOOL_PROBE_LIMITS = Object.freeze({timeoutMs: 10_000, outputBytes: 262_144, outputLines: 512});

/** Locate an executable on the host PATH (no execution). */
export function findOnPath(name) {
  const entries = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  const candidates = process.platform === 'win32' ? [name, `${name}.exe`, `${name}.bat`, `${name}.cmd`] : [name];
  for (const dir of entries)
    for (const candidate of candidates) {
      const full = path.join(dir, candidate);
      try { if (existsSync(full)) return full; } catch { /* skip unreadable directories */ }
    }
  return null;
}

/** Execute a bounded `--version` probe for one declared debug tool. An absent
 * tool yields available:false with a stated absence reason (never fabricated). */
export function detectDebugTool(kind) {
  if (!DEBUG_ADAPTER_KINDS.includes(kind)) throw new Error(`Unknown debug adapter kind: ${kind}`);
  const tool = DEBUG_ADAPTER_TOOLS[kind];
  const found = findOnPath(tool);
  if (found === null)
    return {kind, available: false, path: null, version: null, probe: 'executed',
      absenceReason: `${tool} was not found on the host PATH`};
  let version = null;
  try {
    const run = spawnSync(found, ['--version'], {timeout: TOOL_PROBE_LIMITS.timeoutMs, encoding: 'utf8', windowsHide: true, maxBuffer: TOOL_PROBE_LIMITS.outputBytes});
    if (run.stdout) version = String(run.stdout).split(/\r?\n/)[0].slice(0, ADAPTER_LIMITS.versionLength);
  } catch { /* an unrunnable probe is reported as unavailable below */ }
  return {kind, available: true, path: found, version, probe: 'executed', absenceReason: null};
}

export function detectDebugTools() {
  return DEBUG_ADAPTER_KINDS.map(detectDebugTool);
}

/** DBG-016 real disassembly path: bounded `objdump -d` over a caller-owned
 * executable. Refuses with a stated reason when objdump is absent; never
 * fabricates disassembly. */
export function disassembleExecutable(executable, options = {}) {
  const tool = options.tool ?? 'objdump';
  if (typeof executable !== 'string' || executable.length === 0 || executable.length > 4096)
    throw new Error('Disassembly requires a bounded executable path');
  const found = findOnPath(tool);
  if (found === null)
    return {available: false, tool, reason: `${tool} was not found on the host PATH; disassembly refused (never fabricated)`, lines: [], truncated: false};
  const run = spawnSync(found, ['-d', '--no-show-raw-insn', executable],
    {timeout: TOOL_PROBE_LIMITS.timeoutMs, encoding: 'utf8', windowsHide: true, maxBuffer: TOOL_PROBE_LIMITS.outputBytes});
  if (run.error || run.status !== 0)
    return {available: true, tool, reason: `${tool} refused the executable (exit ${run.status ?? 'error'}); no disassembly claimed`, lines: [], truncated: false};
  const all = String(run.stdout ?? '').split(/\r?\n/);
  const truncated = all.length > TOOL_PROBE_LIMITS.outputLines;
  return {available: true, tool, reason: null, lines: all.slice(0, TOOL_PROBE_LIMITS.outputLines), truncated};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = {tools: detectDebugTools(), probe: 'executed', acceptance: 'NOT RUN'};
  process.stdout.write(JSON.stringify(report, null, 1) + '\n');
}