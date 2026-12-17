/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* MCL-033: an applicable CDF (Vector CAN Database Format) read/write surface
   following the lab/dbc-profile.mjs pattern: a strict, bounded, text-serialized
   subset of the CDF database structure (network -> CAN bus -> message ->
   signal) with round-trip fidelity. Format-coverage boundary, stated honestly:
   real Vector CDF binary files (the CDF2/FMI binary container) are NOT imported
   or exported here; this profile is the documented text subset only, with no
   Vector tooling dependency and no format-conformance claim. Every record the
   parser does not admit is refused, never silently skipped. */

export const CDF_PROFILE = 'zarc-studio.cdf-text/1';

const fail = (line, why) => { throw new TypeError(`CDF line ${line}: ${why}`); };
const ident = '[A-Za-z_][A-Za-z0-9_.]{0,63}';
const num = '[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?';
const norm = x => Object.is(x, -0) ? 0 : x;

/* Parse the bounded CDF text subset. Grammar (one record per line, two-space
   indentation levels):
     FORMAT "200 UTF8"
     PROGRAM "<name>"
     NETWORK "<name>"
       BUS CAN <baud>
       MESSAGE 0x<hex> "<name>" <dlc> "<sender>"
         SIGNAL "<name>" <startBit> <length> <little|big> <signed|unsigned> <factor> <offset> <min> <max> "<unit>" "<receiver>"[, "<receiver>"...]
   Bit numbering: positions count from the message LSB (bit 0). A little-endian
   signal occupies [startBit, startBit+length); a big-endian signal's startBit
   is its most-significant bit position, occupying [startBit-length+1, startBit].
   Overlaps within a message are refused. */
export function parseCdfProfile(text) {
  if (typeof text !== 'string' || text.length > 262144 || /[^\x09\x0a\x0d\x20-\x7e]/.test(text)) fail(0, 'expected bounded ASCII text');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines.length > 4096 || lines.some(line => line.length > 1024 || line.includes('\r'))) fail(0, 'line budget or invalid newline');
  const reFormat = /^FORMAT "([^"\\]{1,32})"$/;
  const reProgram = /^PROGRAM "([^"\\]{1,64})"$/;
  const reNetwork = /^NETWORK "([^"\\]{1,64})"$/;
  const reBus = /^ {2}BUS CAN ([0-9]{1,7})$/;
  const reMessage = /^ {2}MESSAGE 0x([0-9a-fA-F]{1,8}) "([^"\\]{1,64})" ([0-9]{1,2}) "([^"\\]{1,64})"$/;
  const reSignal = new RegExp(`^ {4}SIGNAL "([^"\\\\]{1,64})" ([0-9]{1,3}) ([0-9]{1,2}) (little|big) (signed|unsigned) \\((${num}), (${num})\\) \\[(${num})\\| (${num})\\| \\] "([^"\\\\]{0,32})" "([^"\\\\]{1,256})"$`);

  const out = { profile: CDF_PROFILE, format: '', program: '', networks: [] };
  let phase = 0, network = null, message = null, totalSignals = 0;
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1, line = lines[i];
    if (!line.trim()) continue;
    let m = reFormat.exec(line);
    if (m) {
      if (phase !== 0) fail(n, 'FORMAT must be the first record');
      if (m[1] !== '200 UTF8') fail(n, 'only FORMAT "200 UTF8" is admitted');
      out.format = m[1]; phase = 1; continue;
    }
    m = reProgram.exec(line);
    if (m) {
      if (phase !== 1) fail(n, 'PROGRAM must follow FORMAT');
      out.program = m[1]; phase = 2; continue;
    }
    m = reNetwork.exec(line);
    if (m) {
      if (phase < 2) fail(n, 'NETWORK requires a FORMAT and PROGRAM header');
      if (network && !message) fail(n, 'network without messages');
      if (out.networks.length >= 8) fail(n, 'network budget exceeded');
      if (out.networks.some(existing => existing.name === m[1])) fail(n, 'duplicate network name');
      network = { name: m[1], bus: null, messages: [] };
      out.networks.push(network);
      message = null; phase = 3; continue;
    }
    if (!network) fail(n, 'record outside a NETWORK');
    m = reBus.exec(line);
    if (m) {
      if (network.bus) fail(n, 'network already has a bus');
      const baud = Number(m[1]);
      if (baud < 1) fail(n, 'invalid CAN baud rate');
      network.bus = { kind: 'CAN', baudRate: baud };
      continue;
    }
    m = reMessage.exec(line);
    if (m) {
      if (!network.bus) fail(n, 'message before the network bus');
      const id = parseInt(m[1], 16), dlc = Number(m[3]);
      if (id > 0x1fffffff) fail(n, 'CAN identifier outside the admitted range');
      if (dlc < 1 || dlc > 8) fail(n, 'message DLC outside 1..8');
      if (network.messages.some(existing => existing.id === id)) fail(n, 'duplicate CAN identifier in the network');
      if (network.messages.length >= 128) fail(n, 'message budget exceeded');
      message = { id, name: m[2], dlc, sender: m[4], signals: [] };
      network.messages.push(message);
      continue;
    }
    m = reSignal.exec(line);
    if (m) {
      if (!message) fail(n, 'signal before message');
      if (message.signals.length >= 64) fail(n, 'signal budget exceeded per message');
      if (++totalSignals > 512) fail(n, 'total signal budget exceeded');
      const startBit = Number(m[2]), length = Number(m[3]);
      const factor = Number(m[6]), offset = Number(m[7]);
      const min = Number(m[8]), max = Number(m[9]);
      if (length < 1 || length > 64) fail(n, 'signal length outside 1..64 bits');
      if (m[4] === 'little') {
        if (startBit + length > message.dlc * 8) fail(n, 'little-endian signal exceeds the message length');
      } else if (startBit + 1 < length || startBit >= message.dlc * 8) fail(n, 'big-endian start bit (MSB position) outside the message');
      if (!Number.isFinite(factor) || factor === 0 || ![offset, min, max].every(Number.isFinite) || min > max) fail(n, 'invalid conversion or declared range');
      const receivers = m[11].split(', ');
      if (receivers.length > 16 || new Set(receivers).size !== receivers.length || receivers.some(receiver => !new RegExp(`^${ident}$`).test(receiver))) fail(n, 'invalid receiver inventory');
      const occupied = new Set();
      if (m[4] === 'little') for (let bit = startBit; bit < startBit + length; bit++) occupied.add(bit);
      else for (let bit = startBit - length + 1; bit <= startBit; bit++) occupied.add(bit);
      for (const existing of message.signals) {
        for (const used of existing.occupied) if (occupied.has(used)) fail(n, 'overlapping signal bits in message ' + message.name);
      }
      message.signals.push({
        name: m[1], startBit, length, byteOrder: m[4], signed: m[5] === 'signed',
        factor: norm(factor), offset: norm(offset), min: norm(min), max: norm(max),
        unit: m[10], receivers, occupied: [...occupied].sort((a, b) => a - b),
      });
      continue;
    }
    fail(n, 'unsupported CDF record (frames, fragments, environment variables, attributes, triggers and database configuration are outside the admitted subset)');
  }
  if (phase < 3 || !out.networks.length) fail(lines.length, 'incomplete CDF profile');
  if (out.networks.some(entry => !entry.bus || !entry.messages.length)) fail(lines.length, 'every network needs a bus and at least one message');
  if (out.networks.some(entry => entry.messages.some(msg => !msg.signals.length))) fail(lines.length, 'every message needs at least one signal');
  return out;
}

/* Export the admitted subset. The model must be exactly the canonical AST the
   parser returns — unknown or unsupported fields are refused, and the emitted
   text is re-parsed and compared so parse(export(model)) is the identity. */
export function exportCdfProfile(model) {
  const bad = why => { throw new TypeError('CDF write: ' + why); };
  if (!model || model.profile !== CDF_PROFILE || !Array.isArray(model.networks) || !model.networks.length || model.networks.length > 8) bad('expected a parsed CDF profile');
  if (model.format !== '200 UTF8') bad('only FORMAT "200 UTF8" is written');
  if (typeof model.program !== 'string' || model.program.length < 1 || model.program.length > 64 || /[^\x20-\x7e]/.test(model.program) || model.program.includes('"') || model.program.includes('\\')) bad('invalid program name');
  const lines = [`FORMAT "${model.format}"`, `PROGRAM "${model.program}"`];
  for (const network of model.networks) {
    if (!network || network.bus?.kind !== 'CAN' || !Number.isSafeInteger(network.bus.baudRate) || network.bus.baudRate < 1) bad('invalid network bus');
    if (!Array.isArray(network.messages) || !network.messages.length || network.messages.length > 128) bad('invalid message inventory');
    lines.push(`NETWORK "${network.name}"`);
    lines.push(`  BUS CAN ${network.bus.baudRate}`);
    for (const message of network.messages) {
      if (!Number.isSafeInteger(message.id) || message.id < 0 || message.id > 0x1fffffff) bad('invalid CAN identifier');
      if (!Number.isSafeInteger(message.dlc) || message.dlc < 1 || message.dlc > 8) bad('invalid DLC');
      if (!Array.isArray(message.signals) || !message.signals.length || message.signals.length > 64) bad('invalid signal inventory');
      lines.push(`  MESSAGE 0x${message.id.toString(16).toUpperCase()} "${message.name}" ${message.dlc} "${message.sender}"`);
      for (const signal of message.signals) {
        if (!Number.isSafeInteger(signal.startBit) || signal.startBit < 0 || !Number.isSafeInteger(signal.length) || signal.length < 1) bad('invalid signal geometry');
        if (!['little', 'big'].includes(signal.byteOrder)) bad('invalid byte order');
        if (signal.byteOrder === 'little' && signal.startBit + signal.length > message.dlc * 8) bad('signal exceeds the message length');
        lines.push(`    SIGNAL "${signal.name}" ${signal.startBit} ${signal.length} ${signal.byteOrder} ${signal.signed ? 'signed' : 'unsigned'} (${signal.factor}, ${signal.offset}) [${signal.min}| ${signal.max}| ] "${signal.unit}" "${signal.receivers.join(', ')}"`);
      }
    }
  }
  const text = lines.join('\n') + '\n';
  const checked = parseCdfProfile(text);
  // Accept the exact normalized AST returned by import; never discard fields.
  if (JSON.stringify(checked) !== JSON.stringify(model)) bad('model is not canonical or contains unsupported fields');
  return text;
}

/* Honest format-coverage boundary record. */
export function describeCdfCoverage() {
  return {
    profile: CDF_PROFILE,
    coverage: 'bounded text subset of the CDF database structure: one CAN bus, messages and signals per network',
    notCovered: [
      'CDF2/FMI binary containers are not read or written',
      'fragment messages (FIBRG_FRAG), multiplexing, environment variables, triggers, attributes and database configuration',
      'Vector tooling, licensing or format-conformance claims of any kind',
    ],
    roundTrip: 'parse(export(model)) === model — round-trip identity over the admitted subset',
    acceptance: 'NOT RUN',
  };
}