/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-003 / DBG-004 OpenOCD and pyOCD integration: bounded adapter surfaces
 * over the two declared debug-server tools. Tool detection is executed by the
 * host-side probe (tools/w3-debug-tools.mjs) and supplied here as a validated
 * tool report. When the tool is absent, hardware-mode opens are refused with a
 * stated reason and no tool output is ever fabricated. Virtual-target
 * operation paths work against the synthetic virtual ECU surface regardless of
 * tool presence, and every result is tagged simulated with acceptance NOT RUN.
 * No files, no processes, no sockets, no wall clock in this module. */
import {CODES, expect} from '../core/errors.mjs';
import {initialVirtualEcuState, deployApplication, lifecycleAction, inspectVirtualEcu,
  readCallStack, debugStep, normalizeVirtualEcuConfig, MODEL_KIND} from './w3-devws-virtual-ecu.mjs';
import {readVirtualRegisters} from './w3-debug-registers.mjs';
import {readVirtualMemory, virtualMemoryMap} from './w3-debug-memory.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

export const DEBUG_ADAPTER_KINDS = Object.freeze(['openocd', 'pyocd']);
export const DEBUG_ADAPTER_TOOLS = Object.freeze({openocd: 'openocd', pyocd: 'pyocd'});
export const ADAPTER_LIMITS = Object.freeze({versionLength: 120, pathLength: 512});

/** Validate a host-executed tool probe report:
 * {kind, available, path, version, probe, absenceReason}. */
export function normalizeDebugToolReport(report) {
  check(plain(report), 'Invalid debug tool report');
  check(DEBUG_ADAPTER_KINDS.includes(report.kind), 'Unknown debug adapter kind');
  check(typeof report.available === 'boolean', 'Tool availability must be an explicit boolean');
  check(report.probe === 'executed' || report.probe === 'NOT RUN', 'Tool probe must state how availability was determined');
  if (report.path !== undefined && report.path !== null)
    check(typeof report.path === 'string' && report.path.length > 0 && report.path.length <= ADAPTER_LIMITS.pathLength, 'Invalid tool path');
  if (report.version !== undefined && report.version !== null)
    check(typeof report.version === 'string' && report.version.length <= ADAPTER_LIMITS.versionLength, 'Invalid tool version');
  if (!report.available)
    check(typeof report.absenceReason === 'string' && report.absenceReason.length > 0 && report.absenceReason.length <= 256,
      'An unavailable tool report must carry a stated absence reason');
  return Object.freeze({
    kind: report.kind, tool: DEBUG_ADAPTER_TOOLS[report.kind],
    available: report.available, path: report.path ?? null, version: report.version ?? null,
    probe: report.probe, absenceReason: report.absenceReason ?? null,
  });
}

/** Bounded command set routed to the virtual debug surface. Any command
 * outside this closed set is refused (fail closed). */
export const ADAPTER_COMMANDS = Object.freeze(['inspect', 'step', 'read-registers', 'read-memory', 'memory-map', 'stack']);

export function createDebugToolAdapter(kind, toolReport) {
  check(DEBUG_ADAPTER_KINDS.includes(kind), 'Unknown debug adapter kind');
  const tool = normalizeDebugToolReport(toolReport);
  check(tool.kind === kind, 'Tool report kind does not match the adapter kind');
  return Object.freeze({
    kind,
    tool,
    describe: () => Object.freeze({
      kind, tool: tool.tool, available: tool.available, probe: tool.probe,
      hardwareMode: tool.available ? 'bounded adapter surface declared' : 'REFUSED — tool absent',
      virtualMode: 'supported against the synthetic virtual ECU surface',
      quality: 'simulated', acceptance: 'NOT RUN',
    }),
    /** Open an adapter session. mode 'hardware' requires an executed probe
     * that found the tool; otherwise the open is refused with the stated
     * reason and nothing is fabricated. mode 'virtual' always operates
     * against the synthetic virtual ECU surface. */
    open: request => {
      check(plain(request), 'Invalid adapter open request');
      check(request.mode === 'virtual' || request.mode === 'hardware', 'Unknown adapter mode');
      if (request.mode === 'hardware' && !tool.available)
        expect(false, CODES.INVALID_INPUT,
          `${tool.tool} is not available (${tool.absenceReason ?? 'tool not detected'}); hardware adapter open refused — tool output is never fabricated`);
      check(request.config && Array.isArray(request.config.ecus), 'Invalid virtual ECU configuration');
      const config = normalizeVirtualEcuConfig(request.config);
      const ecuId = request.ecuId;
      check(typeof ecuId === 'string' && config.ecus.some(e => e.id === ecuId), 'Unknown ECU');
      let state = initialVirtualEcuState(config);
      const application = config.applications.find(a => a.ecuId === ecuId);
      if (application) state = deployApplication(state, config, application.id);
      state = lifecycleAction(state, config, 'start', ecuId);
      return Object.freeze({
        kind, mode: request.mode, toolUsed: request.mode === 'hardware',
        ecuId, config, state, quality: 'simulated',
        scope: 'Virtual-target operation path over the synthetic virtual ECU surface; no hardware session is opened by this module',
        acceptance: 'NOT RUN',
      });
    },
    /** Execute one bounded command over an opened virtual adapter session. */
    command: (session, name, args = {}) => {
      check(ADAPTER_COMMANDS.includes(name), `Unsupported adapter command: ${String(name)} (refused)`);
      check(session && plain(session.state), 'Invalid adapter session');
      const {state, config, ecuId} = session;
      switch (name) {
        case 'inspect': return inspectVirtualEcu(state, ecuId);
        case 'step': return debugStep(state, config, args.stimuli ?? {});
        case 'read-registers': return readVirtualRegisters(state, config, ecuId);
        case 'read-memory': return readVirtualMemory(state, config, ecuId, args);
        case 'memory-map': return virtualMemoryMap(config, ecuId);
        case 'stack': return readCallStack(state, config, ecuId);
        default: expect(false, CODES.INVALID_INPUT, 'Unsupported adapter command');
      }
    },
    modelKind: MODEL_KIND,
  });
}

export const createOpenOcdAdapter = toolReport => createDebugToolAdapter('openocd', toolReport);
export const createPyOcdAdapter = toolReport => createDebugToolAdapter('pyocd', toolReport);