/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* OAIF-200-VOCABULARY-PARITY: pins the hand-transcribed enumerations in core/oaif200-validate.mjs to
   the schema they were copied from.

   The validator restates five upstream enumerations as literals and names its sources in comments —
   the member kinds from `schemas/interface.schema.json` `$defs.member`, the 16 primitives from
   `PRIMITIVES` in `oaif/contract.py`, the named-type kinds from `$defs.namedType`, `NUMERIC` as a
   filter over the primitives, and regexes "copied verbatim from the candidate schema". Until this
   file, nothing compared those literals with anything: the pinned-upstream verifier hashes FILES, so
   a transcription error — a missing primitive, a relaxed pattern, a renamed kind — would be invisible
   while every digest still matched.

   What this suite does. It re-derives each enumeration from the vendored candidate schema at
   `examples/oaif-2.0.0/schemas/interface.schema.json` and refuses divergence in either direction: a
   literal the schema does not state fails as loudly as a schema entry the validator dropped. The
   regexes and the length bounds live in module-private consts, so they are compared from the source
   text, the same way tests/test-skip-disclosure.test.mjs reads the corpus it gates.

   Declared divergence (accepted 2026-12-24, PRD-243, agent-authored and therefore not a review):
   `oaif/contract.py` is NOT vendored into this repository, so the one primitive the candidate schema
   cannot source is `unit`. Every other primitive is derived below from the union of the scalar
   `base` enum and the tensor `element` enum. `unit` is asserted to be exactly the single element that
   the schema does not state, so a second hand-kept literal would fail this file. The upstream-side
   check that would close it needs a sibling OAIF checkout, which no CI leg provisions; that residual
   risk is recorded in docs/governance/ci-force-open-gates-2026-12-24.json.

   Nothing here admits an interface, certifies conformance, or approves a vocabulary. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MEMBER_KINDS,PRIMITIVES,TYPE_KINDS,NUMERIC} from '../core/oaif200-validate.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const SCHEMA=JSON.parse(readFileSync(resolve(ROOT,'examples/oaif-2.0.0/schemas/interface.schema.json'),'utf8'));
const SOURCE=readFileSync(resolve(ROOT,'core/oaif200-validate.mjs'),'utf8');

/* The schema's own anchors are `(?![\s\S])`; the validator writes the JS-equivalent `$`. Normalise the
   schema form to the code form so the comparison is about the language, not about the spelling. */
const anchor=pattern=>pattern.replace(/\(\?\!\[\\s\\S\]\)$/,'$');
const kindConsts=node=>node.oneOf.map(branch=>{
 const kind=branch?.properties?.kind?.const;
 assert.equal(typeof kind,'string','a schema branch must state its kind as a const');
 return kind;
});
const schemaMemberKinds=()=>kindConsts(SCHEMA.$defs.member);
const schemaTypeKinds=()=>kindConsts(SCHEMA.$defs.namedType);
const branchFor=(node,kind)=>node.oneOf.find(branch=>branch?.properties?.kind?.const===kind);
const schemaPrimitives=()=>{
 const scalar=branchFor(SCHEMA.$defs.namedType,'scalar').properties.base.enum;
 const tensor=branchFor(SCHEMA.$defs.namedType,'tensor').properties.element.enum;
 return [...new Set([...scalar,...tensor])].sort();
};

test('the five member kinds are the schema branches, in neither direction more nor less',()=>{
 const derived=schemaMemberKinds();
 assert.equal(MEMBER_KINDS.length,5,'the validator states five member kinds');
 assert.deepEqual([...MEMBER_KINDS].sort(),derived.sort(),
  'MEMBER_KINDS diverges from $defs.member in the vendored candidate schema');
 // Order is deliberately NOT pinned: `$defs.member.oneOf` is a set of branches, not a sequence with
 // meaning, and the validator iterates its own list. Set equality in both directions is the claim.
 assert.equal(new Set(MEMBER_KINDS).size,MEMBER_KINDS.length,'MEMBER_KINDS must not repeat a kind');
 for(const kind of MEMBER_KINDS)assert.ok(derived.includes(kind),kind+' is not a schema member kind');
});

test('the twelve named-type kinds are the schema branches, in neither direction more nor less',()=>{
 const derived=schemaTypeKinds();
 assert.equal(TYPE_KINDS.length,12,'the validator states twelve named-type kinds');
 assert.deepEqual([...TYPE_KINDS].sort(),derived.sort(),
  'TYPE_KINDS diverges from $defs.namedType in the vendored candidate schema');
 assert.equal(new Set(TYPE_KINDS).size,TYPE_KINDS.length,'TYPE_KINDS must not repeat a kind');
});

test('the primitives are derived from the schema except the one declared divergence',()=>{
 const derived=schemaPrimitives();
 // 15 names are derivable; `unit` is the single literal only oaif/contract.py states. Asserting the
 // size of the gap is what stops a second hand-kept primitive entering silently.
 assert.equal(derived.length,15,'the candidate schema states fifteen primitive names');
 assert.ok(!derived.includes('unit'),
  'the derivation is the point: `unit` must be absent from the schema so its presence in PRIMITIVES is '+
  'the declared divergence, not an accident of transcription');
 const undeclared=PRIMITIVES.filter(name=>!derived.includes(name));
 assert.deepEqual(undeclared,['unit'],
  'PRIMITIVES carries hand-transcribed names the candidate schema does not state; the accepted set is '+
  'exactly ["unit"] (oaif/contract.py is not vendored here), so this needs a dated reason if it grows');
 const missing=derived.filter(name=>!PRIMITIVES.includes(name));
 assert.deepEqual(missing,[],'PRIMITIVES omits names the candidate schema states: '+missing.join(', '));
 assert.equal(PRIMITIVES.length,16,'the validator states sixteen primitives');
});

test('NUMERIC is exactly PRIMITIVES minus bool and unit, as the validator documents',()=>{
 assert.deepEqual([...NUMERIC],[...PRIMITIVES].filter(name=>name!=='bool'&&name!=='unit'),
  'NUMERIC is defined as PRIMITIVES - {bool, unit} in oaif/contract.py; the copy must stay that filter');
 assert.ok(!NUMERIC.includes('bool')&&!NUMERIC.includes('unit'));
 // The numeric names must all be schema-stated, not only copied.
 const derived=schemaPrimitives();
 for(const name of NUMERIC)assert.ok(derived.includes(name),name+' is in NUMERIC but in no schema enum');
});

test('the copied patterns equal the schema patterns after anchor normalisation',()=>{
 const constSource=name=>{
  const match=new RegExp('const '+name+'=/(.+)/;').exec(SOURCE);
  assert.ok(match,'core/oaif200-validate.mjs must state '+name+' as a one-line regex literal');
  // A regex literal must escape a forward slash; the JSON schema has no such requirement. Undo the
  // spelling difference so the comparison is about the language the two patterns accept.
  return match[1].split('\\/').join('/');
 };
 const cases=[
  ['NAME_RX',SCHEMA.$defs.name.pattern],
  ['ID_RX',SCHEMA.properties.id.pattern],
  ['VERSION_RX',SCHEMA.properties.version.pattern],
  ['ENDPOINT_SHAPE',branchFor(SCHEMA.$defs.member,'property').properties.range.items.pattern],
 ];
 assert.equal(cases.length,4,'four patterns are transcribed from the candidate schema');
 for(const [name,pattern] of cases)
  assert.equal(constSource(name),anchor(pattern),
   name+' diverges from the vendored schema: code '+constSource(name)+' schema '+anchor(pattern));
 // The normalisation itself is asserted, not assumed: it must be a real change of spelling.
 assert.notEqual(SCHEMA.$defs.name.pattern,anchor(SCHEMA.$defs.name.pattern));
});

test('the stated length bounds are the schema maxLength values',()=>{
 const literal=/const BOUND=Object\.freeze\(\{([^}]*)\}\)/.exec(SOURCE);
 assert.ok(literal,'BOUND must stay a one-line frozen literal');
 const bound=Object.fromEntries(literal[1].split(',').map(pair=>{
  const [key,value]=pair.split(':');
  return [key.trim(),Number(value.trim())];
 }));
 const cases=[
  ['name',SCHEMA.$defs.name.maxLength],
  ['unit',branchFor(SCHEMA.$defs.member,'property').properties.unit.maxLength],
  ['id',SCHEMA.properties.id.maxLength],
  ['version',SCHEMA.properties.version.maxLength],
  ['description',branchFor(SCHEMA.$defs.member,'property').properties.description.maxLength],
 ];
 for(const [key,maxLength] of cases){
  assert.equal(typeof maxLength,'number',key+' has no maxLength in the vendored schema');
  assert.equal(bound[key],maxLength,key+' bound diverges from the schema maxLength');
 }
 // `ref` and `policy` are stated by the extension schema, not this one: they stay declared, not derived.
 assert.ok(bound.ref>0&&bound.policy>0,'ref and policy bounds must remain stated');
});

test('the parity gate is live: it refuses a vocabulary the schema does not state',()=>{
 // Positive control. A gate that cannot fail is the defect being fixed, so the same set comparison
 // used above is run against mutated derivations and must throw. Nothing in the repository changes.
 const requireSameSet=(left,right,label)=>{
  const a=[...left].sort(),b=[...right].sort();
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label);
 };
 requireSameSet(MEMBER_KINDS,schemaMemberKinds(),'baseline');
 assert.throws(()=>requireSameSet(MEMBER_KINDS,schemaMemberKinds().filter(kind=>kind!=='stream'),'baseline'));
 assert.throws(()=>requireSameSet(TYPE_KINDS,schemaTypeKinds().concat('quantum'),'baseline'));
 assert.throws(()=>requireSameSet(PRIMITIVES.filter(n=>n!=='unit'),schemaPrimitives().filter(n=>n!=='float64'),'baseline'));
 // A dropped quantifier in the schema must not read as parity after normalisation.
 const relaxed=SCHEMA.$defs.name.pattern.replace('[A-Za-z0-9_]*','[A-Za-z0-9_]');
 assert.notEqual(anchor(SCHEMA.$defs.name.pattern),anchor(relaxed),
  'the pattern comparison must be sensitive to a dropped quantifier');
 // And the mutations above must not have leaked into the module under test.
 assert.deepEqual([...MEMBER_KINDS].sort(),schemaMemberKinds().sort());
 assert.equal(PRIMITIVES.filter(name=>!schemaPrimitives().includes(name)).length,1);
});
