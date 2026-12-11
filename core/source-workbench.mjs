// Environment-neutral, bounded text workbench primitives. No file or process access.
const MAX_BYTES = 2_000_000;
const MAX_ROWS = 10_000;
const MAX_QUERY = 4096;
function bounded(text, max = MAX_BYTES) {
  if (typeof text !== 'string' || text.length > max || new TextEncoder().encode(text).length > max)
    throw new TypeError('Invalid or oversized text');
  return text;
}
function query(text) {
  bounded(text, MAX_QUERY);
  if (!text.length) throw new TypeError('Empty search');
  return text;
}
const extensions = Object.freeze({
  c:'c', h:'c', cc:'cpp', cpp:'cpp', cxx:'cpp', hh:'cpp', hpp:'cpp',
  rs:'rust', py:'python', js:'javascript', mjs:'javascript', cjs:'javascript',
  ts:'typescript', tsx:'typescript', jsx:'javascript', s:'assembly', asm:'assembly',
  json:'json', yaml:'yaml', yml:'yaml', xml:'xml', cmake:'cmake',
  dts:'devicetree', dtsi:'devicetree', overlay:'devicetree'
});
export function sourceLanguage(name) {
  const leaf = bounded(name, MAX_QUERY).split(/[\\/]/).at(-1);
  if (leaf === 'CMakeLists.txt') return 'cmake';
  if (/^Kconfig(?:\..+)?$/.test(leaf)) return 'kconfig';
  const suffix = leaf.includes('.') ? leaf.split('.').at(-1).toLowerCase() : '';
  return Object.hasOwn(extensions, suffix) ? extensions[suffix] : 'text';
}
// UTF-16 offsets match JavaScript editor selections. Literal search only;
// no regex execution or implicit writes. Matches are non-overlapping.
export function findSource(text, needle) {
  bounded(text); query(needle);
  const matches = [];
  let from = 0, index;
  while ((index = text.indexOf(needle, from)) !== -1) {
    if (matches.length >= MAX_ROWS) throw new RangeError('Too many matches');
    matches.push(Object.freeze({start:index, end:index + needle.length}));
    from = index + needle.length;
  }
  return Object.freeze(matches);
}
export function previewReplacement(text, needle, replacement) {
  bounded(replacement, MAX_QUERY);
  const matches = findSource(text, needle);
  if (text.length + matches.length * (replacement.length - needle.length) > MAX_BYTES)
    throw new RangeError('Replacement exceeds text limit');
  const chunks = [];
  let cursor = 0;
  for (const match of matches) {
    chunks.push(text.slice(cursor, match.start), replacement);
    cursor = match.end;
  }
  chunks.push(text.slice(cursor));
  const result = bounded(chunks.join(''));
  return Object.freeze({count:matches.length, text:result});
}
function lines(text) {
  bounded(text);
  const result = text.split(/\r?\n/);
  if (result.length > MAX_ROWS) throw new RangeError('Too many lines');
  return result;
}
// GCC/Clang conventional text diagnostics; unrecognised lines stay in the
// caller's original log. No paths are opened or interpreted as grants.
export function parseCompilerDiagnostics(log) {
  const out = [];
  for (const [index, line] of lines(log).entries()) {
    const m = /^(.+?):([1-9]\d*)(?::([1-9]\d*))?: (fatal error|error|warning|note): (.*)$/.exec(line);
    if (!m) continue;
    const row = Number(m[2]), column = m[3] ? Number(m[3]) : null;
    if (!Number.isSafeInteger(row) || (column !== null && !Number.isSafeInteger(column)))
      throw new RangeError('Diagnostic location exceeds integer range');
    out.push(Object.freeze({file:m[1], line:row, column, severity:m[4], message:m[5], logLine:index+1}));
  }
  return Object.freeze(out);
}
// Recorded/synthetic timeline only. Each NDJSON row uses a single explicitly
// declared relative microsecond clock. Unknown fields and mixed clocks fail.
export function parseRecordedTrace(text, clock) {
  query(clock);
  const out = [];
  let previous = -1;
  for (const line of lines(text)) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    if (!e || typeof e !== 'object' || Array.isArray(e) ||
        Object.keys(e).sort().join(',') !== 'clock,kind,label,timeUs' ||
        e.clock !== clock || !Number.isSafeInteger(e.timeUs) ||
        e.timeUs < 0 || e.timeUs < previous)
      throw new TypeError('Invalid trace row or inconsistent clock/order');
    query(e.kind); bounded(e.label, MAX_QUERY);
    previous = e.timeUs;
    out.push(Object.freeze({clock:e.clock, kind:e.kind, label:e.label, timeUs:e.timeUs}));
  }
  return Object.freeze(out);
}
export function filterRecordedTrace(text, clock, options = {}) {
  const {startUs = 0, endUs = Number.MAX_SAFE_INTEGER, kind = null, contains = null} = options;
  if (![startUs,endUs].every(Number.isSafeInteger) || startUs < 0 || endUs < startUs)
    throw new TypeError('Invalid trace window');
  if (kind !== null) query(kind);
  if (contains !== null) query(contains);
  return Object.freeze(parseRecordedTrace(text, clock).filter(e =>
    e.timeUs >= startUs && e.timeUs <= endUs &&
    (kind === null || e.kind === kind) &&
    (contains === null || e.label.includes(contains))));
}
export function exportRecordedTrace(text, clock, options) {
  const rows = filterRecordedTrace(text, clock, options);
  return bounded(rows.map(e => JSON.stringify(e)).join('\n') + (rows.length ? '\n' : ''));
}

// Workspace operations act on an explicit in-memory snapshot, never a path
// on the host. A preview captures exact old content for stale-write refusal.
function documentSet(documents) {
  if (!Array.isArray(documents) || documents.length > 128) throw new RangeError('Invalid document set');
  const seen = new Set();
  let total = 0;
  return documents.map(d => {
    if (!d || typeof d.name !== 'string' || typeof d.text !== 'string' ||
        d.name.length > 255 || !d.name || seen.has(d.name)) throw new TypeError('Invalid document identity');
    seen.add(d.name);
    bounded(d.text);
    total += new TextEncoder().encode(d.text).length;
    if (total > MAX_BYTES) throw new RangeError('Workspace exceeds text limit');
    return {name:d.name,text:d.text};
  });
}
export function searchWorkspace(documents, needle) {
  const results = [];
  let count = 0;
  for (const d of documentSet(documents)) {
    const matches = findSource(d.text,needle);
    count += matches.length;
    if (count > MAX_ROWS) throw new RangeError('Too many workspace matches');
    if (matches.length) results.push(Object.freeze({name:d.name,matches}));
  }
  return Object.freeze(results);
}
export function previewWorkspaceReplacement(documents,needle,replacement) {
  const snapshot = documentSet(documents);
  query(needle); bounded(replacement,MAX_QUERY);
  const changes = snapshot.map(d => {
    const p = previewReplacement(d.text,needle,replacement);
    return Object.freeze({name:d.name,before:d.text,after:p.text,count:p.count});
  });
  documentSet(changes.map(d=>({name:d.name,text:d.after})));
  return Object.freeze(changes);
}
export function applyWorkspaceReplacement(documents,preview) {
  const snapshot = documentSet(documents);
  if (!Array.isArray(preview) || preview.length !== snapshot.length)
    throw new Error('Stale replacement preview');
  const updated = snapshot.map((d,i)=>{
    const p = preview[i];
    if (!p || p.name !== d.name || p.before !== d.text)
      throw new Error('Stale replacement preview');
    return {name:d.name,text:bounded(p.after)};
  });
  return Object.freeze(documentSet(updated).map(Object.freeze));
}
// A bounded, exact line-change window. It deliberately does not pretend to
// identify independent hunks or perform semantic merge conflict resolution.
export function lineChange(before,after) {
  const a=lines(before), b=lines(after);
  let start=0,end=0;
  while(start<a.length && start<b.length && a[start]===b[start]) start++;
  while(end<a.length-start && end<b.length-start && a[a.length-1-end]===b[b.length-1-end]) end++;
  return Object.freeze({startLine:start+1,removed:Object.freeze(a.slice(start,a.length-end)),
    added:Object.freeze(b.slice(start,b.length-end))});
}
const templates = Object.freeze({
  'c-component': name => ({[name+'.h']:'#ifndef '+name.toUpperCase()+'_H\n#define '+name.toUpperCase()+'_H\nint '+name+'_init(void);\n#endif\n',
    [name+'.c']:'#include "'+name+'.h"\nint '+name+'_init(void) { return 0; }\n'}),
  'python-test': name => ({['test_'+name+'.py']:'import unittest\n\nclass Test'+name+'_Example(unittest.TestCase):\n    def test_placeholder(self):\n        self.skipTest("Implement the requirement before acceptance")\n'}),
  'json-config': name => ({[name+'.json']:JSON.stringify({schema:1,name},null,2)+'\n'}),
  'markdown-doc': name => ({[name+'.md']:'# '+name+'\n\n## Purpose\n\n## Verification\n'})
});
export function generateSource(template,name) {
  if (!Object.hasOwn(templates,template) || typeof name!=='string' || !/^[a-z][a-z0-9_]{0,47}$/.test(name))
    throw new TypeError('Unknown template or invalid identifier');
  return Object.freeze({template,templateVersion:1,name,files:Object.freeze(templates[template](name))});
}
// Same declared relative clock only; not a claim of time synchronization.
export function compareRecordedTraces(left,right,clock) {
  const a=parseRecordedTrace(left,clock), b=parseRecordedTrace(right,clock);
  const count=Math.max(a.length,b.length), changes=[];
  for(let i=0;i<count;i++){
    const x=a[i]??null,y=b[i]??null;
    if(!x||!y||x.kind!==y.kind||x.label!==y.label||x.timeUs!==y.timeUs)
      changes.push(Object.freeze({index:i,left:x,right:y,deltaUs:x&&y?y.timeUs-x.timeUs:null}));
  }
  return Object.freeze({leftCount:a.length,rightCount:b.length,changes:Object.freeze(changes)});
}
