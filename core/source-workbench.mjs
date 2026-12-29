// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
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

// Candidate lexical assistance, not a parser or language server. Tokens are
// UTF-16 ranges, never HTML or executable expressions.
const languageWords = Object.freeze({
  c:'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while',
  cpp:'alignas auto bool break case char class const constexpr continue default delete double else enum explicit extern float for if inline int long namespace new nullptr private protected public return short signed sizeof static struct switch template this throw try typedef typename union unsigned using virtual void while',
  rust:'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self static struct super trait true type unsafe use where while',
  python:'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield',
  javascript:'async await break case catch class const continue default delete do else export extends false finally for function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield',
  typescript:'abstract any async await boolean class const declare enum export extends false function implements import infer interface let namespace never new null number private protected public readonly return string type undefined unknown void',
  json:'true false null', yaml:'true false null', xml:'', cmake:'add_executable add_library cmake_minimum_required project set target_link_libraries if endif foreach endforeach function endfunction', kconfig:'config menuconfig bool tristate string int default depends select imply help menu endmenu choice endchoice',
  devicetree:'compatible status reg interrupts', assembly:'section global extern text data'
});
export function sourceTokens(text,language) {
  bounded(text);query(language);
  const words=new Set((Object.hasOwn(languageWords,language)?languageWords[language]:'').split(' ').filter(Boolean));
  const result=[];
  // Whitespace is omitted, so offsets cover only emitted tokens. This is
  // intentionally approximate for raw strings and language-specific syntax.
  const scanner=/(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|[A-Za-z_$][\w$]*|[^\s])/g;
  for(const match of text.matchAll(scanner)){
    if(result.length>=MAX_ROWS)throw new RangeError('Too many source tokens');
    const value=match[0];
    const kind=value.startsWith('//')||value.startsWith('/*')||value.startsWith('#')?'comment':
      /^["']/.test(value)?'string':/^\d/.test(value)?'number':
      words.has(value)?'keyword':/^[A-Za-z_$]/.test(value)?'identifier':'punctuation';
    result.push(Object.freeze({start:match.index,end:match.index+value.length,kind,value}));
  }
  return Object.freeze(result);
}
export function sourceSymbols(text,language) {
  const tokens=sourceTokens(text,language);
  const names=[];
  const declarations=new Set(['class','struct','enum','interface','trait','fn','def','function','namespace','type','typedef','let','const','var']);
  // C/C++ function declarations: `<type or storage keyword> name(` is the
  // conventional lexical shape. Still approximate (macros, pointers and
  // multi-line signatures are not resolved); a language server owns truth.
  const callable=new Set(['auto','bool','char','const','double','extern','float','inline','int','long','register','short','signed','static','unsigned','void','volatile']);
  const callLanguages=new Set(['c','cpp']);
  for(let i=0;i<tokens.length-1;i++){
    const a=tokens[i],b=tokens[i+1];
    if(a.kind==='keyword'&&declarations.has(a.value)&&b.kind==='identifier')
      names.push(Object.freeze({name:b.value,kind:a.value,start:b.start,end:b.end}));
    const c=tokens[i+2];
    // The call shape needs three tokens, so it cannot begin at the final pair.
    // `tokens[i+2]` is undefined when the last two tokens of the file are a
    // type keyword and an identifier (a truncated source, a declaration whose
    // `(` continues past the captured text), and dereferencing it threw
    // `TypeError: Cannot read properties of undefined (reading 'kind')` out of
    // `source symbols`, which is a published CLI and packaged-SDK path.
    if(c!==undefined&&callLanguages.has(language)&&a.kind==='keyword'&&callable.has(a.value)&&b.kind==='identifier'&&
       c.kind==='punctuation'&&c.value==='(')
      names.push(Object.freeze({name:b.value,kind:'function',start:b.start,end:b.end}));
  }
  return Object.freeze(names);
}
export function sourceCompletions(text,language,prefix) {
  query(prefix);
  const words=new Set((Object.hasOwn(languageWords,language)?languageWords[language]:'').split(' ').filter(Boolean));
  for(const token of sourceTokens(text,language))if(token.kind==='identifier')words.add(token.value);
  return Object.freeze([...words].filter(w=>w.startsWith(prefix)&&w!==prefix).sort().slice(0,100));
}
export function formatSourceWhitespace(text) {
  bounded(text);
  // Only horizontal trailing whitespace. Does not alter indentation, line
  // endings or pretend to be a language-aware formatter.
  return bounded(text.replace(/[ \t]+(?=\r?$)/gm,''));
}
export function conflictMarkers(text) {
  const result=[];
  for(const [index,line] of lines(text).entries()){
    const match=/^(<{7}|={7}|>{7}|\|{7})(?: |$)/.exec(line);
    if(match)result.push(Object.freeze({line:index+1,marker:match[1],text:line}));
  }
  return Object.freeze(result);
}
export function summarizeRecordedTrace(text,clock) {
  const rows=parseRecordedTrace(text,clock);
  const counts=new Map();
  for(const row of rows)counts.set(row.kind,(counts.get(row.kind)??0)+1);
  const startUs=rows[0]?.timeUs??null,endUs=rows.at(-1)?.timeUs??null;
  return Object.freeze({clock,count:rows.length,startUs,endUs,
    durationUs:startUs===null?null:endUs-startUs,
    kinds:Object.freeze([...counts.entries()].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([kind,count])=>Object.freeze({kind,count}))),
    timestampAccuracy:'UNKNOWN',provenance:'recorded-input'});
}


// Resolve diagnostics only to exact imported document identities. No path
// access, basename guessing, compiler invocation or unverified column mapping.
export function bindCompilerDiagnostics(documents,log){
 const docs=documentSet(documents),byName=new Map(docs.map((d,i)=>[d.name,{...d,index:i}]));
 const spans=new Map();
 return Object.freeze(parseCompilerDiagnostics(log).map(d=>{
  const doc=byName.get(d.file);
  if(!doc)return Object.freeze({...d,binding:'unresolved',documentIndex:null,start:null,end:null});
  if(!spans.has(doc.name)){
   const rows=[];let offset=0;
   for(const row of lines(doc.text)){
    const end=offset+row.length;rows.push({start:offset,end});offset=end+(doc.text.slice(end,end+2)==='\r\n'?2:1);
   }
   spans.set(doc.name,rows);
  }
  const span=spans.get(doc.name)[d.line-1];
  return Object.freeze({...d,binding:span?'line-only':'out-of-range',documentIndex:doc.index,start:span?.start??null,end:span?.end??null});
 }));
}
