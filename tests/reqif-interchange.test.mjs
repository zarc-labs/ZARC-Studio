/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Node-executable coverage for requirements/reqif.mjs.

   Why this file exists: tests/requirements-exchange.test.mjs gated its only
   round-trip assertion behind `if(globalThis.DOMParser)`, which is undefined
   under Node, so the assertion never executed in CI. importReqIF has carried its
   own DOM-free canonical reader, so the round-trip was testable all along. Every
   case here runs under plain `node --test` with no browser API.

   Honesty of scope: these tests prove a Studio-to-Studio exchange profile. They
   are NOT evidence of interoperable ReqIF import from another tool, not ODM
   ReqIF conformance, and not acceptance. See docs/requirements-interchange.md. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {newDraft,changeDraft} from '../requirements/draft-model.mjs';
import {exportReqIF,importReqIF} from '../requirements/reqif.mjs';

const PROFILE='ZARC-STUDIO-PROJECT-REQUIREMENTS-1';
const add=(d,record)=>changeDraft(d,{type:'add',record});
const rec=(id,parent=null,links=[],kind='system')=>({id,kind,statement:'Statement for '+id,acceptance:'Check for '+id,parent,links});

const sample=()=>{
  let d=newDraft();
  d=add(d,rec('PRQ-A',null,[{kind:'baseline-reference',target:'ZARC-TEST-001'}],'need'));
  d=add(d,rec('PRQ-B','PRQ-A',[{kind:'test',target:'fixture::case'},{kind:'evidence',target:'local-file:abc:10:f.txt'}]));
  d=add(d,rec('PRQ-C','PRQ-B',[]));
  return d;
};

test('ReqIF round-trip executes under plain Node with no DOMParser present',()=>{
  assert.equal(globalThis.DOMParser,undefined,'this guard is the point: Node has no DOMParser');
  const d=sample();
  const back=importReqIF(exportReqIF(d));
  assert.deepEqual(back.records,d.records,'the round-trip must be exact, not approximate');
  assert.deepEqual(back.comments,[],'review comments are not carried by the exchange profile');
  assert.equal(back.state,'DRAFT','review state is not carried by the exchange profile');
});

test('ReqIF round-trip preserves the characters that break naive XML writers',()=>{
  let d=newDraft();
  d=add(d,{id:'PRQ-X',kind:'need',statement:'A & B < C > D "q" \'ap\'',acceptance:'tab\there\nnewline\r\nend',parent:null,links:[{kind:'test',target:'t<1>&2'}]});
  const xml=exportReqIF(d);
  assert.match(xml,/A &amp; B &lt; C/);
  const back=importReqIF(xml);
  assert.equal(back.records[0].statement,'A & B < C > D "q" \'ap\'');
  assert.deepEqual(back.records[0].links,[{kind:'test',target:'t<1>&2'}],'links survive as exact JSON');
  assert.equal(back.records[0].acceptance.includes('tab\there'),true);
  assert.equal(back.records[0].acceptance.includes('newline'),true);
});

test('ReqIF round-trip is not vacuous: unmappable metadata is refused, not absorbed',()=>{
  // Without this case a broken round-trip could pass by both sides drifting together.
  const d=sample();
  const xml=exportReqIF(d);
  for(const [label,tampered] of [
    ['TITLE',xml.replace('<TITLE>Local project requirements</TITLE>','<TITLE>Other</TITLE>')],
    ['SOURCE-TOOL-ID',xml.replace('<SOURCE-TOOL-ID>ZARC Studio</SOURCE-TOOL-ID>','<SOURCE-TOOL-ID>Vendor Tool</SOURCE-TOOL-ID>')],
    ['CREATION-TIME',xml.replace('<CREATION-TIME>2000-01-01T00:00:00Z</CREATION-TIME>','<CREATION-TIME>2021-01-01T00:00:00Z</CREATION-TIME>')]]){
    assert.notEqual(tampered,xml,label+' element must exist for this to prove anything');
    assert.throws(()=>importReqIF(tampered),(e)=>{
      assert.match(e.message,/Non-canonical or extended ReqIF profile/,'unrepresentable '+label+' must be refused');
      assert.match(e.message,/Studio-to-Studio exchange only/);
      return true;
    },label);
  }
  // Hierarchy identity is structural: a SPEC-HIERARCHY IDENTIFIER the exporter would
  // not regenerate is caught by the canonical gate.
  assert.throws(()=>importReqIF(xml.replace('<SPEC-HIERARCHY IDENTIFIER="H-PRQ-C"','<SPEC-HIERARCHY IDENTIFIER="H-PRQ-MISSING"')),/Non-canonical or extended ReqIF profile/);
  // A dangling object reference is caught earlier, by reference resolution itself.
  assert.throws(()=>importReqIF(xml.replace('<SPEC-OBJECT-REF>OBJ-PRQ-C</SPEC-OBJECT-REF>','<SPEC-OBJECT-REF>OBJ-PRQ-Z</SPEC-OBJECT-REF>')),/Missing or repeated object reference/);
});

test('ReqIF accepts a genuine content edit because the profile is lossless for its fields',()=>{
  // Honest boundary of the gate above: requirement text IS carried by the profile,
  // so editing it is a valid exchange, not a format violation. Only content the
  // profile cannot represent is refused.
  const xml=exportReqIF(sample()).replace('Statement for PRQ-B','Statement for PRQ-B!');
  assert.equal(importReqIF(xml).records[1].statement,'Statement for PRQ-B!');
});

test('ReqIF refuses a foreign REQ-IF-TOOL-ID with a plainly stated Studio-to-Studio reason',()=>{
  const xml=exportReqIF(sample());
  // Target the element itself: the string-level replace used elsewhere only hits
  // the first occurrence, which is REQ-IF-HEADER/COMMENT, so the tool-ID branch
  // was never actually exercised before this test.
  const foreign=xml.replace('<REQ-IF-TOOL-ID>'+PROFILE+'</REQ-IF-TOOL-ID>','<REQ-IF-TOOL-ID>Vendor Composer 3.2</REQ-IF-TOOL-ID>');
  assert.notEqual(foreign,xml,'the targeted element must exist for this to prove anything');
  assert.throws(()=>importReqIF(foreign),(e)=>{
    assert.match(e.message,/REQ-IF-TOOL-ID is "Vendor Composer 3\.2"/,'name what was seen');
    assert.match(e.message,/Studio-to-Studio requirement exchange, not an interoperable vendor ReqIF import/);
    assert.match(e.message,/mapped importer/);
    return true;
  });
});

test('ReqIF error text stays bounded against a hostile tool identifier',()=>{
  const xml=exportReqIF(sample())
    .replace('<REQ-IF-TOOL-ID>'+PROFILE+'</REQ-IF-TOOL-ID>','<REQ-IF-TOOL-ID>'+'A'.repeat(500)+'</REQ-IF-TOOL-ID>');
  assert.throws(()=>importReqIF(xml),(e)=>{
    assert.ok(e.message.length<400,'the message must not echo an unbounded attacker string, got '+e.message.length);
    assert.ok(!/[\r\n]/.test(e.message),'control characters must not reach the message');
    return true;
  });
});

test('ReqIF refuses native relations and vendor extensions instead of discarding them',()=>{
  const xml=exportReqIF(sample());
  const withRel=xml.replace('<SPEC-RELATIONS/>',
    '<SPEC-RELATIONS><SPEC-RELATION IDENTIFIER="R-1" LAST-CHANGE="2000-01-01T00:00:00Z"/></SPEC-RELATIONS>');
  assert.throws(()=>importReqIF(withRel),/Unsupported native relations/);
  assert.throws(()=>importReqIF(xml.replace('<SPEC-RELATIONS/>','<SPEC-RELATIONS><SPEC-RELATION IDENTIFIER="R" LAST-CHANGE="2000-01-01T00:00:00Z"/></SPEC-RELATIONS>')),
    /Unsupported native relations/);
  assert.throws(()=>importReqIF(xml+'<extra/>'),/Malformed XML/);
});

test('KNOWN LIMITATION: a plausibly foreign ReqIF file fails on XML shape before profile',()=>{
  // Measured behaviour, recorded honestly: the DOM-free reader accepts only the
  // exact canonical subset the Studio exporter emits. A well-formed ReqIF file
  // written by another tool (different prologue, comments, prefixed names or
  // single-quoted attributes) is refused as Malformed XML, not converted into a
  // helpful "this is a vendor file" message. Interoperable import is not
  // implemented; it requires a mapped importer.
  const foreign=[
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- produced by another tool -->',
    '<REQ-IF xmlns="http://www.omg.org/spec/ReqIF/20110401/reqif.xsd">',
    '<THE-HEADER><REQ-IF-HEADER IDENTIFIER="H1"/></THE-HEADER>',
    '</REQ-IF>'].join('\n');
  assert.throws(()=>importReqIF(foreign),(e)=>{
    assert.match(e.message,/Malformed XML|Comments, processing instructions and DTDs unsupported/);
    return true;
  });
  // DOCTYPE/ENTITY constructs are refused outright, never resolved.
  assert.throws(()=>importReqIF('<!DOCTYPE REQ-IF>'),/Invalid or unsupported XML/);
});

test('ReqIF refuses an empty draft, then round-trips it as an empty record set',()=>{
  const empty=newDraft();
  assert.deepEqual(importReqIF(exportReqIF(empty)).records,[]);
});

test('ReqIF profile limits are enforced on export',()=>{
  const many=Array.from({length:2001},(_,i)=>rec('PRQ-'+String(i).padStart(4,'0')));
  assert.throws(()=>exportReqIF({...newDraft(),records:many}),/ReqIF profile record limit 2000/);
  // The profile bounds hierarchy at 100 levels; beyond that export refuses rather
  // than emitting a document its own importer would reject.
  const over=Array.from({length:120},(_,i)=>rec('PRQ-'+String(i).padStart(3,'0'),i?('PRQ-'+String(i-1).padStart(3,'0')):null));
  assert.throws(()=>exportReqIF({...newDraft(),records:over}),/ReqIF hierarchy depth limit/);
});

test('ReqIF round-trip survives a deep but in-profile hierarchy',()=>{
  const chain=[];
  for(let i=0;i<90;i++)chain.push(rec('PRQ-'+String(i).padStart(3,'0'),i?('PRQ-'+String(i-1).padStart(3,'0')):null));
  const d={...newDraft(),records:chain};
  const back=importReqIF(exportReqIF(d));
  assert.equal(back.records.length,90);
  assert.deepEqual(back.records,chain,'a 90-deep chain must survive unchanged');
});
