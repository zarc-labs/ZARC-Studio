/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * W3-DEVWS §33 Native development workspace: bounded, deterministic models for
 * the editor-facing workspace surface. Everything here is a validated data
 * model or a lexical/structural computation over text the caller already owns.
 * No files, no processes, no sockets, no wall clock: compilation, diagnostics
 * and shell execution stay delegated to the pinned native host (see
 * studio/development.mjs and tools/native_development.py) and are reported as
 * NOT RUN wherever a descriptor is produced instead of an execution. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const limit = m => expect(false, CODES.LIMIT_EXCEEDED, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const safeInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const limitIf = (cond, m) => { if (cond) limit(m); };
const boundedText = (v, max) => {
  check(typeof v === 'string' && v.length <= max, `Text must be a string of at most ${max} characters`);
  return v;
};
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));

export const WORKSPACE_LIMITS = Object.freeze({
  treeFiles: 512, treeDepth: 24, pathLength: 512,
  sourceBytes: 2_000_000, tokens: 20_000, symbols: 512, references: 512,
  completions: 24, diagnostics: 256, buildOutputLines: 4096, buildLineLength: 4096,
  terminalEvents: 256, terminalCommandLength: 256, gitFiles: 1024,
  diffLines: 2000, diffContext: 3, dependencies: 256, dependencyEdges: 512,
  breakpoints: 128, callStackFrames: 64, watchExpressionLength: 256, watchDepth: 16,
});

/* §33-24..30 language support. Highlighting/completion/symbols/references are
 * computed here from lexical structure only; real diagnostics and compilation
 * are delegated to the native toolchain and never claimed by this module. */
export const LANGUAGE_SUPPORT = Object.freeze({
  c: Object.freeze({id: 'c', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'delegated-to-native-host'}),
  cpp: Object.freeze({id: 'cpp', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'delegated-to-native-host'}),
  python: Object.freeze({id: 'python', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'delegated-to-native-host'}),
  rust: Object.freeze({id: 'rust', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'delegated-to-native-host'}),
  javascript: Object.freeze({id: 'javascript', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'delegated-to-native-host'}),
  typescript: Object.freeze({id: 'typescript', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'delegated-to-native-host'}),
  json: Object.freeze({id: 'json', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'not-applicable'}),
  yaml: Object.freeze({id: 'yaml', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'not-applicable'}),
  xml: Object.freeze({id: 'xml', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'not-applicable'}),
  cmake: Object.freeze({id: 'cmake', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'delegated-to-native-host'}),
  kconfig: Object.freeze({id: 'kconfig', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'not-applicable'}),
  devicetree: Object.freeze({id: 'devicetree', highlighting: true, completion: true, symbols: true, references: true, diagnostics: 'delegated-to-native-host', build: 'not-applicable'}),
  text: Object.freeze({id: 'text', highlighting: false, completion: false, symbols: false, references: false, diagnostics: 'not-applicable', build: 'not-applicable'}),
});
const KEYWORDS = Object.freeze({
  c: 'auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while'.split(' '),
  cpp: 'alignas bool break case catch class const constexpr continue default delete do else enum explicit extern for friend goto if inline namespace new nullptr operator private protected public return sizeof static struct switch template this throw try typedef union using virtual virtual'.split(' '),
  python: 'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '),
  rust: 'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while'.split(' '),
  javascript: 'async await break case catch class const continue debugger default delete do else export extends false finally for function if import in instanceof new null return super switch this throw true try typeof undefined var void while with yield'.split(' '),
  typescript: 'abstract any as asserts async await break case catch class const continue declare default delete do else enum export extends false finally for function get if implements import in infer instanceof interface is keyof let module namespace never new null of readonly return satisfies set static super switch this throw true try type typeof undefined unknown var while yield'.split(' '),
  json: 'true false null'.split(' '),
  yaml: 'true false null yes no on off'.split(' '),
  xml: [], cmake: 'add_library add_executable add_custom_target add_subdirectory target_link_libraries cmake_minimum_required project set if endif foreach endforeach option'.split(' '),
  kconfig: 'config menuconfig endmenu choice endchoice default help tristate bool depends on select range'.split(' '),
  devicetree: [], text: [],
});
const LINE_COMMENTS = Object.freeze({python: '#', yaml: '#', cmake: '#', kconfig: '#'});
const QUOTES = Object.freeze({"'": "'", '"': '"', '`': '`'});

/* §33-01 Project explorer: an ordered, bounded tree over caller-supplied paths. */
function validPathSegment(segment) {
  return typeof segment === 'string' && segment.length > 0 && segment.length <= 128 &&
    !/[\\/:*?"<>|\u0000-\u001f]/.test(segment) && segment !== '.' && segment !== '..' && segment.trim() === segment;
}
export function normalizeProjectTree(files) {
  if (!Array.isArray(files) || files.length > WORKSPACE_LIMITS.treeFiles) limit('Project tree file limit exceeded');
  const nodes = new Map();
  for (const f of files) {
    check(shape(f, ['path', 'bytes'], ['path']) && typeof f.path === 'string' && f.path.length <= WORKSPACE_LIMITS.pathLength, 'Invalid project file entry');
    const parts = f.path.split('/');
    check(parts.length <= WORKSPACE_LIMITS.treeDepth && parts.every(validPathSegment) && !f.path.startsWith('/'), 'Invalid project file path');
    if (f.bytes !== undefined) check(safeInt(f.bytes, 0, 2 ** 40), 'Invalid file size');
    let level = nodes;
    parts.forEach((part, i) => {
      if (!level.has(part)) level.set(part, i === parts.length - 1 ? {name: part, file: true, bytes: f.bytes ?? null} : {name: part, file: false, children: new Map()});
      const node = level.get(part);
      check(node.file === (i === parts.length - 1), `Conflicting project entries for ${f.path}`);
      level = node.file ? level : node.children;
    });
  }
  const build = map => [...map.values()].sort((a, b) => (a.file === b.file ? a.name.localeCompare(b.name) : a.file ? 1 : -1))
    .map(n => n.file ? Object.freeze({name: n.name, file: true, bytes: n.bytes}) : Object.freeze({name: n.name, file: false, children: build(n.children)}));
  return Object.freeze(build(nodes));
}

/* §33-02 Source editor buffers: bounded text with revision identity. */
export function normalizeEditorBuffer(buffer) {
  check(shape(buffer, ['name', 'text', 'revision'], ['name', 'text', 'revision']) && typeof buffer.name === 'string' && buffer.name.length <= WORKSPACE_LIMITS.pathLength, 'Invalid editor buffer');
  check(typeof buffer.text === 'string' && buffer.text.length <= WORKSPACE_LIMITS.sourceBytes, 'Editor buffer exceeds the source limit');
  check(safeInt(buffer.revision, 0, 2 ** 31), 'Invalid buffer revision');
  return Object.freeze({name: buffer.name, text: buffer.text, revision: buffer.revision, dirty: false});
}
export function editEditorBuffer(buffer, text, revision) {
  check(buffer.dirty === false || buffer.dirty === true, 'Invalid buffer state');
  check(typeof text === 'string' && text.length <= WORKSPACE_LIMITS.sourceBytes, 'Edited text exceeds the source limit');
  check(safeInt(revision, 0, 2 ** 31) && revision === buffer.revision + 1, 'Edited revision must advance by exactly one');
  return Object.freeze({name: buffer.name, text, revision, dirty: true});
}

/* §33-03 Lexical highlighting. Deterministic token spans; not a parser. */
function tokenize(source, language) {
  check(Object.hasOwn(LANGUAGE_SUPPORT, language) && language !== 'text', `No lexical model for ${language}`);
  boundedText(source, WORKSPACE_LIMITS.sourceBytes);
  const keywords = new Set(KEYWORDS[language]);
  const lineComment = LINE_COMMENTS[language] ?? (language === 'xml' ? null : '//');
  const tokens = [];
  let i = 0;
  const push = (kind, start) => tokens.push(Object.freeze({kind, start, end: i}));
  while (i < source.length) {
    if (tokens.length > WORKSPACE_LIMITS.tokens) limit('Token limit exceeded');
    const ch = source[i];
    if (ch === '\n' || ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (lineComment && source.startsWith(lineComment, i)) {
      const start = i; while (i < source.length && source[i] !== '\n') i++;
      push('comment', start); continue;
    }
    if (language === 'xml' && source.startsWith('<!--', i)) {
      const start = i; const end = source.indexOf('-->', i + 4);
      check(end !== -1, 'Unterminated XML comment'); i = end + 3; push('comment', start); continue;
    }
    if ((language === 'python' || language === 'yaml') && (source.startsWith("'''", i) || source.startsWith('"""', i))) {
      const quote = source.slice(i, i + 3); const start = i;
      const end = source.indexOf(quote, i + 3);
      check(end !== -1, 'Unterminated triple-quoted string'); i = end + 3; push('string', start); continue;
    }
    if (Object.hasOwn(QUOTES, ch)) {
      const start = i; i++;
      let closed = false;
      while (i < source.length) {
        if (source[i] === '\\' && language !== 'yaml' && language !== 'json') { i += 2; continue; }
        if (source[i] === QUOTES[ch]) { i++; closed = true; break; }
        if (source[i] === '\n' && (language === 'c' || language === 'cpp' || language === 'rust' || language === 'javascript' || language === 'typescript')) break;
        i++;
      }
      check(closed, 'Unterminated string literal'); push('string', start); continue;
    }
    if (/[0-9]/.test(ch)) {
      const start = i;
      while (i < source.length && /[0-9a-fA-FxXoObB._eE+\-]/.test(source[i]) && !(source[i] === '-' && !/[eE]/.test(source[i - 1]))) i++;
      push('number', start); continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) i++;
      const word = source.slice(start, i);
      push(keywords.has(word) ? 'keyword' : 'identifier', start); continue;
    }
    if ('+-*/%=<>!&|^~?:;,.()[]{}'.includes(ch)) {
      const start = i;
      while (i < source.length && '+-*/%=<>!&|^~?:;,.()[]{}'.includes(source[i])) i++;
      push('punctuation', start); continue;
    }
    i++; // unknown control characters are skipped, never executed
  }
  return Object.freeze(tokens);
}
export function highlight(source, language) {
  return tokenize(source, language);
}
export function sourceLineIndex(source) {
  boundedText(source, WORKSPACE_LIMITS.sourceBytes);
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') starts.push(i + 1);
  return Object.freeze(starts);
}
function positionOf(starts, offset) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; }
  return Object.freeze({line: lo, character: offset - starts[lo]});
}

/* §33-30 Config-language completion passes: bounded lexical candidate mining
 * (document keys, tag/node names). Lexical only — no schema or semantic
 * inference is claimed. */
function configCompletionCandidates(source, language) {
  const candidates = [];
  const add = (label, kind) => { if (typeof label === 'string' && label.length > 0 && label.length <= 128) candidates.push({label, kind}); };
  if (language === 'json') {
    const tokens = tokenize(source, 'json');
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.kind !== 'string') continue;
      const next = tokens[i + 1];
      if (!next || source.slice(next.start, next.end) !== ':') continue;
      add(source.slice(t.start + 1, t.end - 1), 'key');
    }
  } else if (language === 'yaml') {
    let offset = 0;
    for (const line of source.split('\n')) {
      const m = /^[ \t]*([A-Za-z_][A-Za-z0-9_-]*):/.exec(line);
      if (m) add(m[1], 'key');
      offset += line.length + 1;
    }
  } else if (language === 'xml') {
    for (const m of source.matchAll(/<\/?([A-Za-z_][A-Za-z0-9_.-]*)/g)) add(m[1], 'element');
  } else if (language === 'devicetree') {
    const stripped = stripComments(source);
    for (const m of stripped.matchAll(/(?:^|[\n;{}])\s*([A-Za-z_][A-Za-z0-9_.@\/-]*)\s*\{/g)) add(m[1], 'node');
  }
  const seen = new Set();
  return candidates.filter(c => !seen.has(c.label) && seen.add(c.label));
}
function stripComments(source) {
  return source
    .replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, m => ' '.repeat(m.length));
}

/* §33-05 Code completion: keywords plus document identifiers over the typed
 * prefix. Bounded, deterministic, sorted; no semantic inference is claimed. */
export function complete(source, language, offset) {
  const tokens = tokenize(source, language);
  check(safeInt(offset, 0, source.length), 'Completion offset outside source');
  let end = offset;
  while (end > 0 && /[A-Za-z0-9_]/.test(source[end - 1])) end--;
  const prefix = source.slice(end, offset);
  check(prefix.length <= 128, 'Completion prefix too long');
  const seen = new Set();
  const candidates = [];
  for (const word of KEYWORDS[language]) if (word.startsWith(prefix) && !seen.has(word)) { seen.add(word); candidates.push({label: word, kind: 'keyword'}); }
  // Config-language candidates are claimed before generic identifiers so that
  // keys/elements/nodes keep their structural kind instead of 'identifier'.
  for (const c of configCompletionCandidates(source, language)) {
    if (!c.label.startsWith(prefix) || seen.has(c.label)) continue;
    seen.add(c.label); candidates.push(c);
  }
  for (const t of tokens) if (t.kind === 'identifier') {
    const word = source.slice(t.start, t.end);
    if (word.startsWith(prefix) && word !== prefix && !seen.has(word)) { seen.add(word); candidates.push({label: word, kind: 'identifier'}); }
  }
  candidates.sort((a, b) => a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === 'keyword' ? -1 : 1);
  return Object.freeze(candidates.slice(0, WORKSPACE_LIMITS.completions));
}

/* §33-06 Symbol navigation: declaration-like keyword pairs, lexical only. */
const SYMBOL_RULES = Object.freeze({
  c: {struct: 'type', enum: 'type', union: 'type'},
  cpp: {struct: 'type', enum: 'type', union: 'type', class: 'class', namespace: 'namespace'},
  python: {def: 'function', class: 'class'},
  rust: {fn: 'function', struct: 'type', enum: 'type', trait: 'trait', mod: 'module'},
  javascript: {function: 'function', class: 'class'},
  typescript: {function: 'function', class: 'class', interface: 'type', enum: 'type', namespace: 'namespace'},
  cmake: {add_library: 'function', add_executable: 'function', add_custom_target: 'function', project: 'function', set: 'variable', option: 'variable'},
  kconfig: {config: 'config', menuconfig: 'config', choice: 'choice'},
});
/* §33-30 Config-language symbol extractors: keys, elements and nodes mined
 * lexically from the document. Bounded and deterministic; no schema parsing. */
const CONFIG_SYMBOL_LANGUAGES = Object.freeze(['json', 'yaml', 'xml', 'devicetree']);
function configSymbols(source, language) {
  const starts = sourceLineIndex(source);
  const found = [];
  const add = (name, kind, offset) => {
    if (found.length >= WORKSPACE_LIMITS.symbols) return;
    found.push(Object.freeze({name, kind, ...positionOf(starts, offset)}));
  };
  if (language === 'json') {
    const tokens = tokenize(source, 'json');
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.kind !== 'string') continue;
      const next = tokens[i + 1];
      if (!next || source.slice(next.start, next.end) !== ':') continue;
      add(source.slice(t.start + 1, t.end - 1), 'key', t.start);
    }
  } else if (language === 'yaml') {
    let offset = 0;
    for (const line of source.split('\n')) {
      const m = /^[ \t]*([A-Za-z_][A-Za-z0-9_-]*):/.exec(line);
      if (m) add(m[1], 'key', offset + m.index + m[0].indexOf(m[1]));
      offset += line.length + 1;
    }
  } else if (language === 'xml') {
    for (const m of stripComments(source).matchAll(/<([A-Za-z_][A-Za-z0-9_.-]*)/g)) add(m[1], 'element', m.index + 1);
  } else if (language === 'devicetree') {
    for (const m of stripComments(source).matchAll(/(?:^|[\n;{}])\s*([A-Za-z_][A-Za-z0-9_.@\/-]*)\s*\{/g)) {
      add(m[1], 'node', m.index + m[0].lastIndexOf(m[1]));
    }
  }
  return Object.freeze(found);
}
export function symbols(source, language) {
  check(Object.hasOwn(LANGUAGE_SUPPORT, language) && language !== 'text', `No symbol rules for ${language}`);
  if (CONFIG_SYMBOL_LANGUAGES.includes(language)) return configSymbols(source, language);
  check(Object.hasOwn(SYMBOL_RULES, language), `No symbol rules for ${language}`);
  const tokens = tokenize(source, language);
  const starts = sourceLineIndex(source);
  const found = [];
  for (let i = 0; i < tokens.length && found.length < WORKSPACE_LIMITS.symbols; i++) {
    const t = tokens[i];
    if (t.kind !== 'keyword') continue;
    const kind = SYMBOL_RULES[language][source.slice(t.start, t.end)];
    if (!kind) continue;
    // Command-style grammars (cmake) place the declared name behind '('; allow
    // exactly one punctuation token between the keyword and the identifier.
    let j = i + 1;
    if (language === 'cmake' && j < tokens.length && tokens[j].kind === 'punctuation') j++;
    const next = tokens[j];
    if (!next || next.kind !== 'identifier') continue;
    if (language === 'python' && kind === 'function' && i > 0 && tokens[i - 1].kind === 'keyword' && source.slice(tokens[i - 1].start, tokens[i - 1].end) === 'async') { /* async def is a function */ }
    const pos = positionOf(starts, next.start);
    found.push(Object.freeze({name: source.slice(next.start, next.end), kind, line: pos.line, character: pos.character}));
  }
  return Object.freeze(found);
}

/* §33-07 Reference search: whole-word identifier occurrences via the token
 * stream, so substrings of longer names are never counted. */
export function findReferences(source, name, language) {
  check(Object.hasOwn(LANGUAGE_SUPPORT, language) && language !== 'text', `No reference model for ${language}`);
  check(typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name), 'Invalid reference name');
  check(!(KEYWORDS[language] ?? []).includes(name), 'Reference name is a language keyword');
  const tokens = tokenize(source, language);
  const starts = sourceLineIndex(source);
  const found = [];
  for (const t of tokens) {
    if (t.kind !== 'identifier' || source.slice(t.start, t.end) !== name) continue;
    if (found.length >= WORKSPACE_LIMITS.references) limit('Reference limit exceeded');
    found.push(Object.freeze({start: t.start, end: t.end, ...positionOf(starts, t.start)}));
  }
  return Object.freeze(found);
}

/* §33-08 Diagnostics: validated host/toolchain results, bounded ranges. */
const SEVERITIES = Object.freeze(['error', 'warning', 'info', 'note']);
export function normalizeDiagnostics(list) {
  if (!Array.isArray(list) || list.length > WORKSPACE_LIMITS.diagnostics) limit('Diagnostic limit exceeded');
  return Object.freeze(list.map(d => {
    check(shape(d, ['severity', 'message', 'line', 'character', 'endLine', 'endCharacter', 'rule'], ['severity', 'message', 'line', 'character']), 'Invalid diagnostic shape');
    check(SEVERITIES.includes(d.severity), 'Unknown diagnostic severity');
    boundedText(d.message, 512); check(d.message.length > 0, 'Empty diagnostic message');
    check(safeInt(d.line, 0, 2 ** 20) && safeInt(d.character, 0, 2 ** 20), 'Diagnostic position out of range');
    if (d.endLine !== undefined) {
      check(safeInt(d.endLine, 0, 2 ** 20) && safeInt(d.endCharacter, 0, 2 ** 20), 'Invalid diagnostic end position');
      check(d.endLine > d.line || (d.endLine === d.line && d.endCharacter >= d.character), 'Diagnostic end precedes start');
    }
    if (d.rule !== undefined) boundedText(d.rule, 64);
    return Object.freeze({severity: d.severity, message: d.message, line: d.line, character: d.character, endLine: d.endLine ?? null, endCharacter: d.endCharacter ?? null, rule: d.rule ?? null});
  }));
}

/* §33-09/§33-22 Build tasks and profiles: descriptors only; execution stays
 * with the native host and is reported NOT RUN. */
export const BUILD_PROFILES = Object.freeze({
  debug: Object.freeze({id: 'debug', optimization: 'none', debugSymbols: true, description: 'Unoptimized build with debug symbols for the pinned native toolchain.'}),
  release: Object.freeze({id: 'release', optimization: 'maximum', debugSymbols: false, description: 'Optimized build without debug symbols.'}),
  test: Object.freeze({id: 'test', optimization: 'none', debugSymbols: true, description: 'Instrumented build for the repository test suites.'}),
});
export function normalizeBuildTask(task) {
  check(shape(task, ['profile', 'toolchain', 'arguments', 'workingDirectory'], ['profile', 'toolchain']), 'Invalid build task');
  check(Object.hasOwn(BUILD_PROFILES, task.profile), 'Unknown build profile');
  check(typeof task.toolchain === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/.test(task.toolchain), 'Invalid toolchain identifier');
  if (task.arguments !== undefined) {
    check(Array.isArray(task.arguments) && task.arguments.length <= 64 && task.arguments.every(a => typeof a === 'string' && a.length <= WORKSPACE_LIMITS.buildLineLength && !/[\u0000-\u001f]/.test(a)), 'Invalid build arguments');
  }
  if (task.workingDirectory !== undefined) check(typeof task.workingDirectory === 'string' && task.workingDirectory.length <= WORKSPACE_LIMITS.pathLength, 'Invalid working directory');
  return Object.freeze({profile: task.profile, toolchain: task.toolchain, arguments: Object.freeze([...(task.arguments ?? [])]), workingDirectory: task.workingDirectory ?? null, execution: 'NOT RUN', acceptance: 'NOT RUN'});
}
export function normalizeBuildOutput(output) {
  check(shape(output, ['exitCode', 'lines', 'startedTick', 'finishedTick'], ['exitCode', 'lines']), 'Invalid build output');
  check(safeInt(output.exitCode, -255, 255), 'Invalid build exit code');
  if (!Array.isArray(output.lines) || output.lines.length > WORKSPACE_LIMITS.buildOutputLines) limit('Build output line limit exceeded');
  const lines = Object.freeze(output.lines.map(l => {
    check(shape(l, ['stream', 'text'], ['stream', 'text']) && ['stdout', 'stderr'].includes(l.stream), 'Invalid build output line');
    boundedText(l.text, WORKSPACE_LIMITS.buildLineLength);
    return Object.freeze({stream: l.stream, text: l.text});
  }));
  if (output.startedTick !== undefined) check(safeInt(output.startedTick, 0, 2 ** 53), 'Invalid started tick');
  if (output.finishedTick !== undefined) {
    check(safeInt(output.finishedTick, 0, 2 ** 53) && output.startedTick !== undefined && output.finishedTick >= output.startedTick, 'Invalid finished tick');
  }
  return Object.freeze({exitCode: output.exitCode, lines, startedTick: output.startedTick ?? null, finishedTick: output.finishedTick ?? null, acceptance: 'NOT RUN'});
}

/* §33-11 Terminal: a synthetic command surface with a closed vocabulary. The
 * module holds no shell authority; unknown commands are refused, not faked. */
export const TERMINAL_COMMANDS = Object.freeze({
  help: 'Synthetic terminal. Fixed commands: help, status, version, clear. No shell authority is held.',
  status: 'terminal: simulated session; no process attached; quality=simulated.',
  version: 'ZARC Studio synthetic terminal 1 (simulated; not a shell).',
  clear: '',
});
export function createTerminalSession() {
  return {events: Object.freeze([]), history: Object.freeze([])};
}
export function submitTerminalCommand(session, command) {
  check(plain(session) && Array.isArray(session.events) && Array.isArray(session.history), 'Invalid terminal session');
  if (session.events.length >= WORKSPACE_LIMITS.terminalEvents) limit('Terminal history limit exceeded');
  boundedText(command, WORKSPACE_LIMITS.terminalCommandLength);
  const known = Object.hasOwn(TERMINAL_COMMANDS, command);
  check(known, 'Refused: the synthetic terminal has no shell authority; only the fixed command table is accepted.');
  const event = Object.freeze({command, output: TERMINAL_COMMANDS[command], quality: 'simulated'});
  return Object.freeze({
    events: Object.freeze([...session.events, event]),
    history: Object.freeze(command === 'clear' ? [] : [...session.history, command]),
    accepted: event,
  });
}

/* §33-19/§33-20 Git integration and diff visualization. Status/diff data are
 * validated host reports; diffLines is a real bounded LCS computation. */
const GIT_STATES = Object.freeze(['untracked', 'added', 'modified', 'deleted', 'renamed', 'copied', 'none']);
export function normalizeGitStatus(report) {
  check(shape(report, ['revision', 'branch', 'files'], ['revision', 'branch', 'files']), 'Invalid git status report');
  check(typeof report.revision === 'string' && /^[a-f0-9]{40}$/.test(report.revision), 'Invalid git revision');
  check(typeof report.branch === 'string' && /^[A-Za-z0-9][A-Za-z0-9./_-]{0,254}$/.test(report.branch), 'Invalid git branch');
  if (!Array.isArray(report.files) || report.files.length > WORKSPACE_LIMITS.gitFiles) limit('Git file limit exceeded');
  const seen = new Set();
  const files = Object.freeze(report.files.map(f => {
    check(shape(f, ['path', 'index', 'worktree'], ['path', 'index', 'worktree']) && typeof f.path === 'string' && f.path.length <= WORKSPACE_LIMITS.pathLength && !seen.has(f.path), 'Invalid or duplicate git file entry');
    seen.add(f.path);
    check(GIT_STATES.includes(f.index) && GIT_STATES.includes(f.worktree), 'Unknown git file state');
    return Object.freeze({path: f.path, index: f.index, worktree: f.worktree});
  }));
  return Object.freeze({revision: report.revision, branch: report.branch, files, acceptance: 'NOT RUN'});
}
export function diffLines(oldText, newText, context = WORKSPACE_LIMITS.diffContext) {
  const a = boundedText(oldText, WORKSPACE_LIMITS.sourceBytes).split(/\r?\n/);
  const b = boundedText(newText, WORKSPACE_LIMITS.sourceBytes).split(/\r?\n/);
  if (a.length > WORKSPACE_LIMITS.diffLines || b.length > WORKSPACE_LIMITS.diffLines) limit('Diff line limit exceeded');
  check(safeInt(context, 0, 16), 'Invalid diff context size');
  // Classic LCS dynamic program over bounded inputs.
  const n = a.length, m = b.length;
  const table = [];
  for (let i = 0; i <= n; i++) table.push(new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const changes = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { changes.push({kind: 'equal', text: a[i], oldLine: i, newLine: j}); i++; j++; }
    else if (table[i + 1][j] >= table[i][j + 1]) { changes.push({kind: 'del', text: a[i], oldLine: i}); i++; }
    else { changes.push({kind: 'add', text: b[j], newLine: j}); j++; }
  }
  while (i < n) { changes.push({kind: 'del', text: a[i], oldLine: i}); i++; }
  while (j < m) { changes.push({kind: 'add', text: b[j], newLine: j}); j++; }
  const hunks = [];
  let start = -1;
  const flush = end => {
    if (start < 0) return;
    const slice = changes.slice(Math.max(0, start - context), Math.min(changes.length, end + context));
    hunks.push(Object.freeze({changes: Object.freeze(slice.map(c => Object.freeze({...c})))}));
    start = -1;
  };
  changes.forEach((c, idx) => {
    if (c.kind !== 'equal') { if (start < 0) start = idx; }
    else if (start >= 0 && idx - start > context * 2) { flush(idx); }
  });
  flush(changes.length);
  return Object.freeze({hunks: Object.freeze(hunks), identical: hunks.length === 0});
}

/* §33-20 Diff-visualization panel model: ordered render rows over the LCS
 * diff engine, ready for a viewer. Bounded, deterministic; no VCS or host
 * source action is performed. */
export function buildDiffPanel(oldText, newText, context = WORKSPACE_LIMITS.diffContext) {
  const diff = diffLines(oldText, newText, context);
  const hunks = [];
  const counts = {added: 0, removed: 0, context: 0};
  for (const hunk of diff.hunks) {
    const rows = [];
    let oldStart = null, newStart = null;
    for (const c of hunk.changes) {
      if (c.oldLine !== undefined && oldStart === null) oldStart = c.oldLine;
      if (c.newLine !== undefined && newStart === null) newStart = c.newLine;
      if (c.kind === 'add') counts.added += 1; else if (c.kind === 'del') counts.removed += 1; else counts.context += 1;
      rows.push(Object.freeze({kind: c.kind, prefix: c.kind === 'add' ? '+' : c.kind === 'del' ? '-' : ' ',
        text: c.text, oldLine: c.oldLine ?? null, newLine: c.newLine ?? null}));
      if (hunks.reduce((n, h) => n + h.rows.length, 0) + rows.length > WORKSPACE_LIMITS.diffLines) limit('Diff panel row limit exceeded');
    }
    hunks.push(Object.freeze({oldStart, newStart, rows: Object.freeze(rows)}));
  }
  return Object.freeze({schema: 'zarc-studio.diff-panel/1',
    interpretation: 'workspace diff visualization model over the bounded LCS diff engine; local text only',
    identical: diff.identical, hunks: Object.freeze(hunks), counts: Object.freeze(counts)});
}

/* §33-21 Dependency management: validated manifests and real cycle detection. */
export function normalizeDependencyManifest(manifest) {
  check(shape(manifest, ['dependencies'], ['dependencies']) && Array.isArray(manifest.dependencies) && manifest.dependencies.length <= WORKSPACE_LIMITS.dependencies, 'Dependency limit exceeded');
  const seen = new Set();
  const dependencies = Object.freeze(manifest.dependencies.map(d => {
    check(shape(d, ['name', 'version', 'dev'], ['name', 'version']) && typeof d.name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(d.name) && !seen.has(d.name), 'Invalid or duplicate dependency');
    seen.add(d.name);
    check(typeof d.version === 'string' && /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(d.version), 'Invalid dependency version');
    if (d.dev !== undefined) check(typeof d.dev === 'boolean', 'Invalid dependency dev flag');
    return Object.freeze({name: d.name, version: d.version, dev: d.dev === true});
  }));
  return Object.freeze({dependencies});
}
export function detectDependencyCycles(graph) {
  check(shape(graph, ['nodes', 'edges'], ['nodes', 'edges']) && Array.isArray(graph.nodes), 'Invalid dependency graph'); limitIf(graph.nodes.length > WORKSPACE_LIMITS.dependencies, 'Dependency node limit exceeded');
  limitIf(graph.edges.length > WORKSPACE_LIMITS.dependencyEdges, 'Dependency edge limit exceeded');
  const names = new Set(graph.nodes.map(n => {
    check(typeof n === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(n), 'Invalid dependency node name');
    return n;
  }));
  check(names.size === graph.nodes.length, 'Duplicate dependency node');
  const adjacency = new Map(graph.nodes.map(n => [n, []]));
  for (const e of graph.edges) {
    check(shape(e, ['from', 'to'], ['from', 'to']) && names.has(e.from) && names.has(e.to), 'Dependency edge references an unknown node');
    adjacency.get(e.from).push(e.to);
  }
  const cycles = [];
  const state = new Map(graph.nodes.map(n => [n, 'white']));
  const stack = [];
  const visit = node => {
    state.set(node, 'grey'); stack.push(node);
    for (const next of adjacency.get(node).slice().sort()) {
      if (state.get(next) === 'grey') cycles.push(Object.freeze([...stack.slice(stack.indexOf(next)), next]));
      else if (state.get(next) === 'white') visit(next);
    }
    stack.pop(); state.set(node, 'black');
  };
  for (const node of [...graph.nodes].sort()) if (state.get(node) === 'white') visit(node);
  return Object.freeze({acyclic: cycles.length === 0, cycles: Object.freeze(cycles.map(c => Object.freeze([...c])))});
}

/* §33-12..16 Debugging surface: validated breakpoints (plain lines or lines
 * carrying a bounded break condition, DBG-008), call stacks and a real
 * bounded arithmetic evaluator for watch expressions over debug scope data. */
const BREAK_CONDITION_VOCABULARY = /^[A-Za-z0-9_ .+\-*/%()<>=!&|]+$/;
/** DBG-008: a break condition is a bounded, balanced, closed-vocabulary
 * expression fragment; anything else is refused (fail closed). */
function normalizeBreakCondition(condition) {
  check(typeof condition === 'string' && condition.trim().length > 0 && condition.length <= WORKSPACE_LIMITS.watchExpressionLength, 'Break condition must be a bounded non-empty string');
  check(BREAK_CONDITION_VOCABULARY.test(condition), 'Break condition contains characters outside the admitted vocabulary');
  let depth = 0;
  for (const ch of condition) {
    if (ch === '(') depth++;
    if (ch === ')') { check(depth > 0, 'Break condition has an unmatched closing parenthesis'); depth--; }
  }
  check(depth === 0, 'Break condition has an unmatched opening parenthesis');
  check(/==|!=|<=|>=|<|>/.test(condition), 'Break condition contains no comparison operator');
  return condition;
}
export function normalizeBreakpoints(report) {
  check(shape(report, ['document', 'lines'], ['document', 'lines']) && typeof report.document === 'string' && report.document.length <= WORKSPACE_LIMITS.pathLength, 'Invalid breakpoint report');
  if (!Array.isArray(report.lines) || report.lines.length > WORKSPACE_LIMITS.breakpoints) limit('Breakpoint limit exceeded');
  const seen = new Set();
  const entries = report.lines.map(l => {
    const line = safeInt(l, 1, 2 ** 20) ? l
      : shape(l, ['line', 'condition'], ['line']) && safeInt(l.line, 1, 2 ** 20) ? l.line
      : check(false, 'Invalid or duplicate breakpoint line');
    check(!seen.has(line), 'Invalid or duplicate breakpoint line');
    seen.add(line);
    return Object.freeze({line, condition: l && typeof l === 'object' && l.condition !== undefined ? normalizeBreakCondition(l.condition) : null});
  }).sort((a, b) => a.line - b.line);
  const lines = Object.freeze(entries.map(e => e.line));
  const conditions = Object.freeze(Object.fromEntries(entries.filter(e => e.condition !== null).map(e => [e.line, e.condition])));
  return Object.freeze({document: report.document, lines, conditions, acceptance: 'NOT RUN'});
}
export function normalizeCallStack(report) {
  check(shape(report, ['frames'], ['frames']) && Array.isArray(report.frames), 'Invalid call stack report'); limitIf(report.frames.length > WORKSPACE_LIMITS.callStackFrames, 'Call stack limit exceeded');
  const frames = Object.freeze(report.frames.map((f, i) => {
    check(shape(f, ['function', 'location', 'line'], ['function']) && typeof f.function === 'string' && /^[A-Za-z_][A-Za-z0-9_:.]{0,255}$/.test(f.function), `Invalid call stack frame ${i}`);
    if (f.location !== undefined) boundedText(f.location, WORKSPACE_LIMITS.pathLength);
    if (f.line !== undefined) check(safeInt(f.line, 0, 2 ** 20), 'Invalid frame line');
    return Object.freeze({depth: i, function: f.function, location: f.location ?? null, line: f.line ?? null});
  }));
  return Object.freeze({frames, acceptance: 'NOT RUN'});
}
export function evaluateWatchExpression(expression, scope) {
  boundedText(expression, WORKSPACE_LIMITS.watchExpressionLength);
  check(expression.trim().length > 0, 'Empty watch expression');
  check(plain(scope), 'Watch scope must be a plain object');
  const names = Object.keys(scope);
  check(names.length <= 128, 'Watch scope limit exceeded');
  for (const name of names) {
    const v = scope[name];
    check(typeof v === 'number' && Number.isFinite(v) || typeof v === 'boolean' || (plain(v) && Object.values(v).every(x => typeof x === 'number' && Number.isFinite(x))), `Non-finite watch scope value for ${name}`);
  }
  let pos = 0, depth = 0;
  const skipSpace = () => { while (pos < expression.length && expression[pos] === ' ') pos++; };
  const fail = m => { throw new Error(`Watch expression: ${m}`); };
  function primary() {
    if (++depth > WORKSPACE_LIMITS.watchDepth) { depth--; fail('expression too deeply nested'); }
    skipSpace();
    if (pos >= expression.length) { depth--; fail('unexpected end of expression'); }
    const ch = expression[pos];
    if (ch === '(') { pos++; const v = comparison(); skipSpace(); if (expression[pos] !== ')') fail('expected )'); pos++; depth--; return v; }
    if (/[0-9]/.test(ch)) {
      const start = pos;
      while (pos < expression.length && /[0-9.]/.test(expression[pos])) pos++;
      const text = expression.slice(start, pos);
      if (text.split('.').length > 2 || !Number.isFinite(Number(text))) fail('invalid number');
      depth--; return Number(text);
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = pos;
      while (pos < expression.length && /[A-Za-z0-9_.]/.test(expression[pos])) pos++;
      const path = expression.slice(start, pos).split('.');
      check(path.length <= 4, 'Watch path too deep');
      let value = scope;
      for (const part of path) {
        check(value !== null && typeof value === 'object' && Object.hasOwn(value, part), `Unknown watch variable ${path.join('.')}`);
        value = value[part];
      }
      check(typeof value === 'number' || typeof value === 'boolean', `Watch variable ${path.join('.')} is not a number or boolean`);
      depth--; return value;
    }
    depth--; fail(`unexpected character ${ch}`);
  }
  function unary() {
    skipSpace();
    if (expression[pos] === '-' || expression[pos] === '!') {
      const op = expression[pos]; pos++;
      const v = unary();
      if (op === '!') { check(typeof v === 'boolean', '! requires a boolean operand'); return !v; }
      check(typeof v === 'number', '- requires a numeric operand'); return -v;
    }
    return primary();
  }
  function term() {
    let left = unary();
    for (;;) {
      skipSpace();
      const op = expression[pos];
      if (op === '*' || op === '/' || op === '%') {
        pos++; const right = unary();
        if (typeof left !== 'number' || typeof right !== 'number') fail('arithmetic requires numbers');
        if ((op === '/' || op === '%') && right === 0) fail('division by zero');
        left = op === '*' ? left * right : op === '/' ? left / right : left % right;
      } else return left;
    }
  }
  function sum() {
    let left = term();
    for (;;) {
      skipSpace();
      const op = expression[pos];
      if (op === '+' || op === '-') {
        pos++; const right = term();
        if (typeof left === 'boolean' || typeof right === 'boolean') fail('arithmetic requires numbers');
        left = op === '+' ? left + right : left - right;
      } else return left;
    }
  }
  function comparison() {
    const left = sum();
    skipSpace();
    const twoChar = expression.slice(pos, pos + 2);
    const two = ['==', '!=', '<=', '>='].includes(twoChar) ? twoChar : expression[pos];
    if (['==', '!=', '<=', '>='].includes(two)) {
      pos += 2;
    } else if (['<', '>'].includes(two)) {
      pos += 1;
    } else return left;
    const right = sum();
    switch (two) {
      case '==': return left === right;
      case '!=': return left !== right;
      case '<': return left < right;
      case '<=': return left <= right;
      case '>': return left > right;
      default: return left >= right;
    }
  }
  function logical() {
    let left = comparison();
    for (;;) {
      skipSpace();
      if (expression.startsWith('&&', pos)) {
        pos += 2; const right = comparison();
        left = Boolean(left) && Boolean(right);
      } else if (expression.startsWith('||', pos)) {
        pos += 2; const right = comparison();
        left = Boolean(left) || Boolean(right);
      } else return left;
    }
  }
  const value = logical();
  skipSpace();
  if (pos !== expression.length) fail('trailing input');
  return Object.freeze({value, quality: 'simulated', expression});
}