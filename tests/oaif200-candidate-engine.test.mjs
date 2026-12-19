/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF 2.0.0 candidate engine tests (dependency-free candidate consumer).
// The engine under test is core/oaif200-{canonical,yaml,validate,pins}.mjs, as
// committed on branch feat/oaif-200-candidate-consumer.
//
// THE ORACLE, AND WHY IT IS NOT THIS ENGINE
// The 15 canonical digests below were transcribed from an external anchor set
// produced by OAIF's OWN reference implementation — `digest()` in
// `oaif/contract.py` at zarc-labs/OAIF revision
// 932cdee7d47ff94adbf844ca27daca90bb932a30, the frozen candidate revision
// pinned by docs/oaif-2.0.0-candidate-pin.json (asserted below). Each row is
// the SHA-256 of
//   json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
//              allow_nan=False).encode("utf-8")
// after `check_tree(doc)`, computed over the upstream bytes. They are not this
// engine's self-assertion, which is what makes the digest test a proof rather
// than a tautology. The anchor set lives outside the repository (scratch is not
// vendored), so the 15 rows are hardcoded here; their INPUT bytes are the
// vendored examples/oaif-2.0.0/ tree, whose per-file byte counts and SHA-256
// are pinned by docs/oaif-2.0.0-candidate-pin.json and re-verified below, so a
// mutated vendored file cannot masquerade as a passing digest.
//
// NO SIBLING CHECKOUT, NO NETWORK
// Every input is in-tree. This suite must not reach `../../OAIF` (from this
// worktree that literal resolves to C:\OAIF, which does not exist, and the
// known off-by-one path defect makes any such test silently vacuous); the last
// test asserts this file contains no such reference.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {parseControlledYaml,Oaif200YamlRefusal,MAX_BYTES} from '../core/oaif200-yaml.mjs';
import {canonicalBytes,digestBytes,verifyDigestHex,compareCodePoints,Oaif200Refusal,MAX_DEPTH,MAX_NODES} from '../core/oaif200-canonical.mjs';
import {validateContract,reportHasFinding,codesOf,MEMBER_KINDS,PRIMITIVES,TYPE_KINDS} from '../core/oaif200-validate.mjs';

const VENDORED='examples/oaif-2.0.0/';
const REPO=new URL('../',import.meta.url);
const read=originPath=>readFileSync(fileURLToPath(new URL(VENDORED+originPath,REPO)),'utf8');
const rawBytes=originPath=>readFileSync(fileURLToPath(new URL(VENDORED+originPath,REPO)));
const webcrypto=globalThis.crypto;
const sha256Hex=async bytes=>Buffer.from(await webcrypto.subtle.digest('SHA-256',new Uint8Array(bytes))).toString('hex');

/**
 * One contract row of the anchor set. `originPath` is the upstream path at
 * 932cdee7; the vendored copy is `examples/oaif-2.0.0/<originPath>`. `digest`
 * is the canonical digest that OAIF's own `digest()` produced for those bytes.
 */
const ANCHORS=[
 {originPath:'examples/adaptive_provider.yaml',digest:'9d84ef1d0d7418faf2f0026f938236ada83ff08a385ab4f22dd63dd8470762b4'},
 {originPath:'examples/agent_catalog.yaml',digest:'1341e6eef21db3c74463586f03fdf372c18947f1787a5178dc7359aa22adac66'},
 {originPath:'examples/ai_perception.yaml',digest:'c3b60578bdddcf7da0d78b103b3d6fec3f0f99947e339de5d98f3a7cf5cb0dd4'},
 {originPath:'examples/bindings/observation.yaml',digest:'4964737d97b5caaec665d6aae0b31da6e8339c22a0d124573c8409649ed23225'},
 {originPath:'examples/embedded_speed.yaml',digest:'b52e6c7563361118fbf346f2c8326c93e4cb4848a75152fe530dbae7aec8aefc'},
 {originPath:'examples/external_observation.yaml',digest:'f5754a2cdfb2caf75f5eeeace854ac036549872101019ce6d9c361839a25498b'},
 {originPath:'examples/fleet_events.yaml',digest:'997a402658ba4638b05189a1cb9d7af2a899a306e76a49fce9575d89b03dec14'},
 {originPath:'examples/iot_offline.yaml',digest:'3cc736b8ab98c726d1609f4de62d0b73f1386f2d3eb0c0c72332ddbfec56c65d'},
 {originPath:'examples/robot_observation.yaml',digest:'3bd714a6220d11819213f5b064b2c61e7536a2545529f71aaf83895869f23709'},
 {originPath:'examples/safety_observation.yaml',digest:'da7a7eb6802e4b9a7361186c78b9770da54517ab76fa614ed3e92e0c34fb3649'},
 {originPath:'examples/simulator.yaml',digest:'8d246962eff7947e599a64bc81fea9766bf73101daf45e2a98cda7c6fcc6ca9a'},
 {originPath:'examples/stateful_config.yaml',digest:'3347eae922d5b173f3507db27cded670fb70e39ae27500cdf06d2d4b9158a6a1'},
 {originPath:'examples/structured_data.yaml',digest:'7044d9989d2245357867628d2d27ba8e60e908d46bda30290adb78025d167848'},
 {originPath:'examples/temperature.json',digest:'aa8a6ea7aef95749215713ea8e322f894f0a59082eae647356cb52f6d09fad03'},
 {originPath:'examples/temperature.yaml',digest:'aa8a6ea7aef95749215713ea8e322f894f0a59082eae647356cb52f6d09fad03'},
];

assert.equal(ANCHORS.length,15,'the anchor set is the 15 contract rows of the frozen candidate');
assert.equal(ANCHORS.filter(row=>row.originPath.endsWith('.yaml')).length,14,'14 YAML plus 1 JSON');

/** Decode one vendored document the way the upstream reader would. */
const load=originPath=>originPath.endsWith('.json')
 ?JSON.parse(read(originPath))
 :parseControlledYaml(read(originPath));
const digestOf=async value=>digestBytes(canonicalBytes(value),webcrypto);

test('the harness can inject a real SHA-256 (the core layer holds none itself)',()=>{
 assert.ok(webcrypto&&webcrypto.subtle&&typeof webcrypto.subtle.digest==='function','WebCrypto SHA-256 is required to measure a digest');
 assert.equal(typeof canonicalBytes({}),'object','core stays environment-neutral: it returns bytes, not a hash');
});

// ---- 1. the load-bearing digest proof -------------------------------------
for(const row of ANCHORS){
 test('the canonical digest of '+row.originPath+' equals OAIF digest() at 932cdee7',async()=>{
  const document=load(row.originPath);
  const bytes=canonicalBytes(document);
  assert.ok(bytes instanceof Uint8Array,row.originPath+': canonicalBytes must return bytes');
  const got=await digestBytes(bytes,webcrypto);
  assert.ok(verifyDigestHex(got),row.originPath+': not 64 lower-case hex characters: '+got);
  assert.equal(got,row.digest,'canonical digest drift at '+row.originPath);
 });
}

test('the 15 rows are individually measured, and collapse only where upstream says so',async()=>{
 const byDigest=new Map();
 for(const row of ANCHORS){
  const got=await digestOf(load(row.originPath));
  if(!byDigest.has(got))byDigest.set(got,[]);
  byDigest.get(got).push(row.originPath);
 }
 // temperature.yaml and temperature.json are two spellings of one contract, so
 // exactly one digest is shared and 14 digests cover 15 rows. Anything else
 // would mean two different contracts collided, which is a real defect.
 assert.equal(byDigest.size,14,'expected 14 distinct digests over 15 anchor rows');
 const shared=[...byDigest.values()].filter(paths=>paths.length>1);
 assert.deepEqual(shared,[['examples/temperature.json','examples/temperature.yaml']],'an unintended digest collision: '+JSON.stringify(shared));
});

// ---- 2. canonicalisation rules --------------------------------------------
test('object key order does not change the canonical bytes',()=>{
 const left=[...canonicalBytes({z:1,m:{q:2,r:3},a:[{x:1,y:2}]})];
 const right=[...canonicalBytes({a:[{y:2,x:1}],m:{r:3,q:2},z:1})];
 assert.deepEqual(left,right,'key insertion order leaked into the canonical form');
 const document=load('examples/robot_observation.yaml');
 const reversed=JSON.parse(JSON.stringify(document,(key,value)=>value&&typeof value==='object'&&!Array.isArray(value)
  ?Object.fromEntries(Object.keys(value).reverse().map(inner=>[inner,value[inner]]))
  :value));
 assert.deepEqual([...canonicalBytes(reversed)],[...canonicalBytes(document)],'reversing every mapping of a real contract changed its canonical bytes');
});

test('array order does change the canonical bytes',()=>{
 const forward=canonicalBytes({v:[1,2]});
 const backward=canonicalBytes({v:[2,1]});
 assert.equal(new TextDecoder().decode(forward),'{"v":[1,2]}');
 assert.equal(new TextDecoder().decode(backward),'{"v":[2,1]}');
 assert.notDeepEqual([...forward],[...backward],'a sequence was treated as unordered, which it is not');
});

test('no canonical output ever ends in a newline',()=>{
 for(const value of [{},{a:1},{a:[]},{a:{}},{a:''},{a:'value ending in a newline\n'}]){
  const bytes=canonicalBytes(value);
  assert.notEqual(bytes[bytes.length-1],0x0a,'trailing newline emitted for a document with keys '+Object.keys(value).join(','));
 }
 for(const row of ANCHORS){
  const bytes=canonicalBytes(load(row.originPath));
  assert.notEqual(bytes[bytes.length-1],0x0a,row.originPath+': trailing newline in the canonical bytes');
  assert.notEqual(bytes[bytes.length-1],0x0d,row.originPath+': CR in the canonical bytes');
  // Every anchor is a mapping, so the canonical text must end at its closing brace.
  assert.equal(new TextDecoder().decode(bytes).slice(-1),'}',row.originPath+': canonical text does not end at the root mapping');
 }
 assert.equal(new TextDecoder().decode(canonicalBytes({a:1})),'{"a":1}','separators must carry no space');
});

test('keys sort by Unicode code point, which UTF-16 code unit order gets wrong',()=>{
 // U+E000 is one BMP code unit; U+10000 is the pair D800 DC00. Code-point
 // order (Python str ordering, what sort_keys implements) puts U+E000 first.
 // A code-unit sort puts U+10000 first, because its lead surrogate D800 is
 // below E000. JavaScript's default Array.prototype.sort is the wrong one.
 const text=new TextDecoder().decode(canonicalBytes({'\u{10000}':'supplementary','\uE000':'private'}));
 const privateIndex=text.indexOf('\uE000');
 const supplementaryIndex=text.indexOf('\u{10000}');
 assert.ok(privateIndex>0&&supplementaryIndex>0,'both keys must appear raw, since ensure_ascii is off');
 assert.ok(privateIndex<supplementaryIndex,'the canonical form sorted by code unit, not code point: '+JSON.stringify(text));
 assert.deepEqual(['\u{10000}','\uE000'].sort(),['\u{10000}','\uE000'],'this fixture is only meaningful because the code-unit sort really disagrees');
 assert.equal(compareCodePoints('\uE000','\u{10000}'),-1);
 assert.equal(compareCodePoints('\u{10000}','\uE000'),1);
 assert.equal(compareCodePoints('a','a'),0);
 assert.equal(compareCodePoints('a','ab'),-1,'a prefix sorts first, as Python str ordering does');
 assert.equal(compareCodePoints('\u{1F600}','\u{1F601}'),-1);
 assert.equal(compareCodePoints('\uFFFD','\u{10000}'),-1);
});

test('a non-finite or non-integer number is refused before a byte is written',()=>{
 for(const [label,value] of [['NaN',NaN],['Infinity',Infinity],['-Infinity',-Infinity]]){
  assert.throws(()=>canonicalBytes({n:value}),error=>error instanceof Oaif200Refusal&&error.code==='NUMBER_NON_FINITE',label+' reached the canonical form');
 }
 assert.throws(()=>canonicalBytes({n:1.5}),error=>error instanceof Oaif200Refusal&&error.code==='NUMBER_NON_INTEGER','a float reached the canonical form');
 assert.throws(()=>canonicalBytes({n:-0}),error=>error instanceof Oaif200Refusal&&error.code==='INTEGER_NEGATIVE_ZERO','-0 reached the canonical form');
 assert.throws(()=>canonicalBytes({n:2**53}),error=>error instanceof Oaif200Refusal&&error.code==='INTEGER_BEYOND_SAFE_RANGE');
 assert.equal(new TextDecoder().decode(canonicalBytes({n:2**53-1})),'{"n":9007199254740991}','the safe-integer boundary itself must still canonicalise');
});

test('the frozen examples keep exact quantities as strings, which is why they digest',()=>{
 const document=load('examples/temperature.yaml');
 assert.deepEqual(document.members.temperature.range,['-40','85'],'range endpoints must decode as text, not numbers');
 assert.equal(typeof document.version,'string','a version must stay text');
});

// ---- 3. fail-closed refusals ----------------------------------------------
/* The two reader layers refuse by THROWING a named code. The semantic layer
   refuses by RETURNING a finding with a named code and never by silently
   passing: `validateContract` is documented as "never throws for a semantic
   problem" (core/oaif200-validate.mjs:20-23, 236), so the code assertion there
   is on the finding rather than on an exception. Neither shape is tested as
   "returned falsy". */
test('a YAML construct outside the controlled subset throws with its own code',()=>{
 const cases=[
  ['an anchor','a: &id 1\n','INDICATOR_NOT_SUPPORTED'],
  ['an alias','a: 1\nb: *id\n','INDICATOR_NOT_SUPPORTED'],
  ['an explicit tag','a: !!str 1\n','INDICATOR_NOT_SUPPORTED'],
  ['a %YAML directive','%YAML 1.2\n---\na: 1\n','DIRECTIVE_NOT_SUPPORTED'],
  ['a second document','a: 1\n---\nb: 2\n','MULTIPLE_DOCUMENTS_NOT_SUPPORTED'],
  ['a document end marker','a: 1\n...\n','DOCUMENT_END_NOT_SUPPORTED'],
  ['a block scalar','a: |\n  text\n','BLOCK_SCALAR_NOT_SUPPORTED'],
  ['a tab indent','a:\n\tb: 1\n','TAB_CHARACTER_NOT_ADMITTED'],
  ['a duplicate key','a: 1\na: 2\n','KEY_DUPLICATE'],
  ['an empty plain scalar','a: 1\nb:\n','PLAIN_EMPTY'],
  ['a .nan token','a: .nan\n','NUMERIC_TOKEN_REFUSED'],
  ['a -.inf token','a: -.inf\n','NUMERIC_TOKEN_REFUSED'],
  ['a float token','a: 1.5\n','NUMERIC_TOKEN_REFUSED'],
  ['a -0 token','a: -0\n','INTEGER_NEGATIVE_ZERO'],
  ['an oversized integer','a: 123456789012345678901\n','INTEGER_NONCANONICAL'],
  ['a bare carriage return','a: 1\rb: 2\n','CARRIAGE_RETURN_NOT_ADMITTED'],
  ['an unterminated quote','a: "x\n','DOUBLE_QUOTE_UNTERMINATED'],
  ['a flow trailing comma','a: [1,]\n','FLOW_TRAILING_COMMA'],
  ['an explicit complex key','? complex\n: 1\n','EXPLICIT_KEY_NOT_SUPPORTED'],
  ['a sequence at the root','- 1\n','ROOT_NOT_A_MAPPING'],
  ['a flow collection at the root','{a: 1}\n','ROOT_NOT_A_MAPPING'],
  ['an empty document','\n# only a comment\n','DOCUMENT_EMPTY'],
 ];
 for(const [label,text,code] of cases){
  assert.throws(()=>parseControlledYaml(text),error=>error instanceof Oaif200YamlRefusal&&error.code===code,label+': not refused with code '+code);
 }
 // YAML 1.1 boolean spellings stay TEXT here, exactly as the upstream contract
 // reader resolves them; robot_observation.yaml uses a bare `y` as a field name
 // and its pinned digest depends on it not becoming a boolean.
 const robot=load('examples/robot_observation.yaml');
 const found=JSON.stringify(robot).includes('"y"');
 assert.ok(found,'the controlled reader must keep a bare `y` as text for the pinned digest to hold');
});

test('a structurally inadmissible document throws from the canonical layer',()=>{
 const deep=()=>{
  let leaf={};
  let node=leaf;
  for(let i=0;i<MAX_DEPTH+3;i+=1){node.n={};node=node.n}
  return canonicalBytes({a:leaf});
 };
 const crowded=()=>{
  const big={};
  for(let i=0;i<MAX_NODES+1;i+=1)big['k'+i]=1;
  return canonicalBytes(big);
 };
 const cases=[
  ['a lone high surrogate',()=>canonicalBytes({a:'\uD800'}),'SURROGATE_HIGH'],
  ['a lone low surrogate',()=>canonicalBytes({a:'\uDC00'}),'SURROGATE_LOW'],
  ['a sequence root',()=>canonicalBytes([1,2]),'ROOT_NOT_A_MAPPING'],
  ['a null root',()=>canonicalBytes(null),'ROOT_NOT_A_MAPPING'],
  ['a nested Map',()=>canonicalBytes({a:new Map([['x',1]])}),'STRUCTURE_UNSUPPORTED'],
  ['a nested non-plain object',()=>canonicalBytes({a:Object.assign(Object.create({}),{x:1})}),'STRUCTURE_UNSUPPORTED'],
  ['a non-plain root',()=>canonicalBytes(Object.assign(Object.create({}),{a:1})),'ROOT_NOT_A_MAPPING'],
  ['nesting past MAX_DEPTH',deep,'DEPTH_LIMIT'],
  ['more nodes than MAX_NODES',crowded,'NODE_LIMIT'],
 ];
 for(const [label,run,code] of cases){
  assert.throws(()=>run(),error=>error instanceof Oaif200Refusal&&error.code===code,label+': not refused with code '+code);
 }
 assert.ok(canonicalBytes({a:'\u{1F600}'}).length>0,'a valid astral character must canonicalise, not be refused');
 assert.ok(canonicalBytes({a:1}).length>0);
});

test('the digest path cannot be fed a non-Uint8Array or a missing SHA-256',async()=>{
 await assert.rejects(()=>digestBytes('{a:1}',webcrypto),error=>error instanceof Oaif200Refusal&&error.code==='BYTES_REQUIRED');
 await assert.rejects(()=>digestBytes(canonicalBytes({a:1}),{}),error=>error instanceof Oaif200Refusal&&error.code==='CRYPTO_UNAVAILABLE');
 assert.equal(verifyDigestHex('Z'.repeat(64)),false,'shape checking must reject a non-hex digest');
 assert.equal(verifyDigestHex((await digestOf({a:1}))),true);
});

test('unknown mandatory semantics are refused with a named finding, never passed',()=>{
 const profiles=JSON.parse(read('schemas/profiles.json'));
 const base=load('examples/temperature.yaml');
 const clean=validateContract({contract:base,profilesDocument:profiles});
 assert.equal(clean.ok,true,'the untouched vendored temperature contract must validate clean: '+JSON.stringify(codesOf(clean)));
 const clone=()=>JSON.parse(JSON.stringify(base));
 const cases=[
  /* A mandatory external extension is the sharpest fail-closed case: the
     candidate checker admits none, so its semantics are NOT_ASSESSED and every
     entry must be refused rather than assumed compatible. */
  ['a mandatory external extension',contract=>{contract.required_extensions={'org.example.thing':{specification:{uri:'urn:example:spec',version:'1.0.0',sha256:'a'.repeat(64)},scope:'all'}}},['UNSUPPORTED_REQUIRED_EXTENSION','REQUIRED_EXTENSION_HAS_NO_DATA']],
  ['an unknown profile',contract=>{contract.profiles=['org.example.not_declared']},['PROFILE_UNKNOWN']],
  ['an unknown member kind',contract=>{contract.members.temperature.kind='signal'},['MEMBER_KIND_UNKNOWN']],
  ['an unknown type kind',contract=>{contract.types={t:{kind:'blob'}}},['TYPE_KIND_UNKNOWN']],
  ['an unknown primitive base',contract=>{contract.types={t:{kind:'scalar',base:'float128'}};contract.members.temperature.type='t'},['TYPE_PRIMITIVE_UNKNOWN']],
  ['an unquoted range endpoint',contract=>{contract.members.temperature.range=[-40,85]},['RANGE_ENDPOINT_UNQUOTED']],
  ['a non-integer JSON number',contract=>{contract.members.temperature.gain=0.5},['QUANTITY_NON_INTEGER','MEMBER_UNKNOWN_KEY']],
  ['an unreduced rational',contract=>{contract.members.temperature.range=['2/4','85']},['QUANTITY_RATIONAL_NOT_REDUCED']],
  ['a redundant trailing zero',contract=>{contract.members.temperature.range=['-40.0','85']},['QUANTITY_TRAILING_ZERO']],
  ['the wrong format string',contract=>{contract.format='oaif/1.0.0'},['FORMAT_MISMATCH']],
  ['an unadmitted top-level key',contract=>{contract.authorisation='GRANTED'},['UNKNOWN_TOP_LEVEL_KEY']],
 ];
 for(const [label,mutate,codes] of cases){
  const contract=clone();
  mutate(contract);
  const report=validateContract({contract,profilesDocument:profiles});
  assert.equal(report.ok,false,label+': passed validation, which it must not');
  for(const code of codes)assert.ok(reportHasFinding(report,code),label+': no finding '+code+' in '+JSON.stringify(codesOf(report)));
 }
 assert.ok(!MEMBER_KINDS.includes('signal')&&!TYPE_KINDS.includes('blob')&&!PRIMITIVES.includes('float128'),'the refusal fixtures must use values the closed vocabularies really exclude');
});

test('the profiles authority is passed in, never duplicated in the engine',()=>{
 const base=load('examples/temperature.yaml');
 const missing=validateContract({contract:base});
 assert.equal(missing.ok,false,'a contract validated without a profiles document must not pass');
 assert.ok(reportHasFinding(missing,'PROFILES_DOCUMENT_INVALID'));
 const empty=validateContract({contract:base,profilesDocument:{profiles:{}}});
 assert.ok(reportHasFinding(empty,'PROFILES_DOCUMENT_INVALID'),'an empty profile registry must be refused, not read as "no profiles required"');
 assert.ok(!codesOf(validateContract({contract:base,profilesDocument:JSON.parse(read('schemas/profiles.json'))})).includes('PROFILES_DOCUMENT_INVALID'));
});

// ---- 4. roundtrip ---------------------------------------------------------
test('a YAML document round-trips through the canonical form to the pinned digest',async()=>{
 const text=read('examples/temperature.yaml');
 const document=parseControlledYaml(text);
 const bytes=canonicalBytes(document);
 const got=await digestBytes(bytes,webcrypto);
 assert.equal(got,'aa8a6ea7aef95749215713ea8e322f894f0a59082eae647356cb52f6d09fad03','YAML roundtrip digest drift for examples/temperature.yaml');
 assert.equal(await digestOf(load('examples/temperature.json')),got,'temperature.json and temperature.yaml are two identities for one contract');
 assert.deepEqual(Object.keys(document).filter(key=>key!=='members'),['format','id','version','description']);
 assert.match(text,/^format: oaif\/2\.0\.0$/m,'the fixture must really be a 2.0.0 contract');
});

test('the canonical form is a fixed point of itself',()=>{
 const first=canonicalBytes(load('examples/ai_perception.yaml'));
 const second=canonicalBytes(JSON.parse(new TextDecoder().decode(first)));
 assert.deepEqual([...first],[...second],'re-canonicalising canonical bytes changed them');
});

// ---- 5. the pin record and the vendored bytes it claims -------------------
const pin=JSON.parse(readFileSync(fileURLToPath(new URL('../docs/oaif-2.0.0-candidate-pin.json',import.meta.url)),'utf8'));

test('the candidate pin records the candidate as NOT authorized',()=>{
 assert.equal(pin.schema,'zarc-studio.oaif200-candidate-pin/1');
 assert.equal(pin.origin_repository,'zarc-labs/OAIF');
 assert.equal(pin.commit,'932cdee7d47ff94adbf844ca27daca90bb932a30','the digest oracle above is only valid at the pinned revision');
 assert.equal(pin.candidate_version,'2.0.0');
 assert.equal(pin.state,'FROZEN_REVIEW_CANDIDATE');
 assert.equal(pin.status,'CANDIDATE_NOT_AUTHORIZED','the pin must not report an authorized candidate');
 assert.equal(pin.normative_admission,false,'the pin must not claim normative admission');
 assert.equal(pin.consumer_cutover,'NOT_AUTHORIZED','the pin must not claim consumer cutover');
 assert.equal(pin.release_authorization,'NOT_GRANTED');
 assert.equal(pin.independent_review,'NOT_RUN');
 assert.equal(pin.rights_clearance,'NOT_RECORDED');
 assert.equal(pin.reviewer,'NOT_RECORDED','no reviewer may be invented');
 assert.equal(pin.review_date,'NOT_RECORDED','no review date may be invented');
 assert.match(pin.provenance,/^DELEGATED_AGENT_[A-Z_]+_\d{4}-\d{2}-\d{2}$/,'an agent record is not a human decision');
 assert.match(pin.limitations,/authorises nothing/i,'the record must state its own limits');
});

test('the candidate pin does not supersede or repin the live review pin',()=>{
 assert.equal(pin.supersedes,null,'the candidate pin claims to supersede a record');
 assert.ok(pin.additive_to.includes('docs/oaif-review-pin.json'),'the candidate pin must declare itself additive to the review pin');
 assert.equal(pin.live_authority_unchanged,true,'the candidate pin claims to change live authority');
 const reviewPin=JSON.parse(readFileSync(fileURLToPath(new URL('../docs/oaif-review-pin.json',import.meta.url)),'utf8'));
 assert.notEqual(pin.schema,reviewPin.schema,'the two pins must stay distinguishable records');
 assert.notEqual(pin.commit,reviewPin.candidate_commit,'the candidate must not quietly repin the live review revision');
 assert.equal(reviewPin.normative_admission,false,'the live review pin must still claim no admission');
});

test('every anchor file is present in the pin with the pinned byte count and SHA-256',async()=>{
 assert.equal(pin.file_count,pin.files.length,'file_count disagrees with the listed files');
 const rows=new Map(pin.files.map(row=>[row.path,row]));
 assert.equal(rows.size,pin.files.length,'the pin lists a path twice');
 for(const anchor of ANCHORS){
  const path=VENDORED+anchor.originPath;
  const recorded=rows.get(path);
  assert.ok(recorded,path+' is not covered by the candidate pin, so its bytes are unpinned');
  const bytes=rawBytes(anchor.originPath);
  assert.equal(bytes.length,recorded.bytes,path+' byte count drifted from the pin');
  assert.equal(await sha256Hex(bytes),recorded.sha256,path+' SHA-256 drifted from the pin: the digest proof would be measuring different bytes');
  assert.equal(await digestOf(load(anchor.originPath)),anchor.digest,path+' canonical digest drifted from the anchor set');
 }
 assert.ok(MAX_BYTES>rawBytes('examples/ai_perception.yaml').length,'a vendored document must stay inside the reader bound');
});

test('the pin records the canonicalisation rules this engine implements',()=>{
 assert.match(pin.canonicalization.recipe,/sort_keys=True/);
 assert.match(pin.canonicalization.recipe,/allow_nan=False/);
 assert.match(pin.canonicalization.recipe,/No trailing newline is produced/);
 assert.match(pin.canonicalization.recipe,/code point, not by UTF-16 code unit/);
 assert.match(pin.canonicalization.identity,/contract identity is the SHA-256 hex of the canonical bytes/);
 assert.match(pin.canonicalization.refusals.join(' '),/48 levels/);
 assert.match(pin.canonicalization.refusals.join(' '),/50000 nodes/);
 assert.equal(MAX_DEPTH,48);
 assert.equal(MAX_NODES,50000);
 for(const refusal of pin.canonicalization.refusals)assert.ok(refusal.length>20,'a documented refusal must name a rule');
});

// ---- 5b. gate parity: this pin against upstream's declared set -----------
//
// RI-10, the same defect ZARC found in its own consumer pin and Studio carried here in a
// sharper form: the flat gate keys summarised 5 of upstream's 13 declared gates and
// expressed normative_admission as a boolean. Nothing failed, because nothing compared the
// pin with the set upstream declares. These legs re-derive that comparison.
//
// SOURCE OF TRUTH, STATED: Studio's vendored subset (examples/oaif-2.0.0/, 43 files) holds
// bindings/, examples/, schemas/ and index.json and NO governance/ directory, so the gate
// document is not among the bytes this repository can re-measure offline. These legs therefore
// read (a) the literals below, measured at the pinned revision through the GitHub contents API
// with ref=932cdee7d47ff94adbf844ca27daca90bb932a30 and recorded nowhere else in this file,
// (b) the pin's release_gates block, and (c) the independently authored
// docs/oaif-2.0.0-candidate-reference.json release_gates_record, and require all three to
// agree. Re-measurement from the upstream object store is the job of
// tests/zarc-oaif-200-reference.test.mjs, which reports NOT_RUN instead of skipping.
const GATE_REVISION='932cdee7d47ff94adbf844ca27daca90bb932a30';
const GATE_BLOB='e0e4919c5bcda977ced5cfa8e557b786a84294bf';
const GATE_SHA256='b5a87fa3fc1c80c9a4412c52dffba7f6093b1389cad371038d3882900c1bcfda';
const GATE_SIZE=729;
const UPSTREAM_GATES={
 owner_design_direction:'RECORDED',
 normative_admission:'NOT_APPROVED',
 rights_clearance:'NOT_RECORDED',
 independent_review:'NOT_RUN',
 independent_implementations:'NOT_RUN',
 external_binding_qualification:'NOT_RUN',
 hardware_and_runtime_qualification:'NOT_RUN',
 production_qualification:'NOT_RUN',
 release_authorization:'NOT_GRANTED',
 consumer_cutover:'NOT_AUTHORIZED',
 binding_reference_slice_campaign:'LOCAL_PASS',
 global_binding_completion:'BLOCKED',
 design_baseline_freeze:'OWNER_DIRECTED_CANDIDATE_FREEZE'
};
// upstream's own positive values, written down so a friendly invented one cannot slip in.
const UPSTREAM_POSITIVE_STATES={owner_design_direction:'RECORDED',binding_reference_slice_campaign:'LOCAL_PASS',design_baseline_freeze:'OWNER_DIRECTED_CANDIDATE_FREEZE'};
const referenceRecord=()=>JSON.parse(readFileSync(fileURLToPath(new URL('../docs/oaif-2.0.0-candidate-reference.json',import.meta.url)),'utf8'));

test('Studio vendored bytes contain no gate document, and the pin says so rather than implying otherwise',()=>{
 assert.equal(existsSync(fileURLToPath(new URL(VENDORED+'governance',import.meta.url))),false,
  'governance/ bytes appeared in the vendored subset: the pin must then name the local copy it reads');
 assert.equal(pin.release_gates.vendored_copy.studio_has_gate_bytes,false,'the pin claims gate bytes Studio does not hold');
 assert.match(pin.release_gates.vendored_copy.reason,/duplication gate|cross-repository exact-blob/,'the refusal to vendor must be reasoned, not assumed');
 assert.match(pin.release_gates.vendored_copy.authority_copy,/zarc-labs\/ZARC docs\/upstream\/oaif-2\.0\.0\/governance\/release-gates\.json/);
});

test('the candidate pin carries every gate upstream declares, invents none, and paraphrases none',()=>{
 const carried=pin.release_gates.gates;
 const omitted=Object.keys(UPSTREAM_GATES).filter(key=>!(key in carried)).sort();
 const invented=Object.keys(carried).filter(key=>!(key in UPSTREAM_GATES)).sort();
 const paraphrased=Object.keys(UPSTREAM_GATES).filter(key=>key in carried&&carried[key]!==UPSTREAM_GATES[key])
  .map(key=>key+': pin='+JSON.stringify(carried[key])+' upstream='+JSON.stringify(UPSTREAM_GATES[key])).sort();
 assert.deepEqual([omitted,invented,paraphrased],[[],[],[]],
  'consumer pin disagrees with upstream\'s declared gates: omitted='+JSON.stringify(omitted)
  +' invented='+JSON.stringify(invented)+' paraphrased='+JSON.stringify(paraphrased));
 assert.deepEqual(carried,UPSTREAM_GATES,'the authorization summary is not upstream\'s verbatim set');
 assert.equal(pin.release_gates.declared_gate_count,Object.keys(UPSTREAM_GATES).length);
 assert.equal(pin.release_gates.carried_gate_count,Object.keys(carried).length);
 assert.equal(pin.release_gates.omitted_gate_count,omitted.length,'the pin miscounts its own omissions');
 assert.equal(pin.release_gates.omitted_gate_count,0,'the pin still omits a declared gate');
 assert.ok(pin.release_gates.key_names_are_upstream&&pin.release_gates.values_are_verbatim);
});

test('the pin names the revision and blob identity it read, and they are the measured ones',()=>{
 const source=pin.release_gates.source;
 assert.equal(source.repository,'zarc-labs/OAIF');
 assert.equal(source.revision,GATE_REVISION,'the gate set must be attributed to the pinned revision, never to a branch');
 assert.equal(source.revision,pin.commit,'the gate block and the pin disagree about the candidate');
 assert.equal(source.path,'governance/release-gates.json');
 assert.equal(source.git_blob,GATE_BLOB);
 assert.equal(source.sha256,GATE_SHA256);
 assert.equal(source.size,GATE_SIZE);
 assert.match(source.read_via,/ref=932cdee7d47ff94adbf844ca27daca90bb932a30/,'the read must name the 40-hex revision it used');
 assert.doesNotMatch(source.read_via,/refs\/heads|\?ref=main|\?ref=pre-main/,'reading a branch pins nothing');
});

test('Studio\'s two candidate records agree about upstream\'s gates without either grading the other',()=>{
 const reference=referenceRecord();
 assert.equal(reference.candidate_commit,GATE_REVISION,'the reference record pins a different revision than the candidate pin');
 assert.equal(reference.release_gates_record.git_blob,GATE_BLOB);
 assert.equal(reference.release_gates_record.sha256,GATE_SHA256);
 assert.equal(reference.release_gates_record.size,GATE_SIZE);
 assert.deepEqual(reference.release_gates_record.gates,UPSTREAM_GATES,'the reference record drifted from upstream\'s declared set');
 assert.deepEqual(pin.release_gates.gates,reference.release_gates_record.gates,'the pin and the reference record describe different gate sets');
 // consumer_disposition is a third surface in the same file; it must not contradict upstream.
 const disposition=reference.consumer_disposition;
 for(const key of ['consumer_cutover','normative_admission','rights_clearance','independent_review','release_authorization','global_binding_completion']){
  assert.equal(disposition[key],UPSTREAM_GATES[key],'consumer_disposition.'+key+' disagrees with upstream');
 }
});

test('closing the omission moved no gate, added no approval, and bought Studio no readiness',()=>{
 const carried=pin.release_gates.gates;
 assert.equal(carried.normative_admission,'NOT_APPROVED','normative admission was upgraded');
 assert.equal(carried.release_authorization,'NOT_GRANTED','release authorization was upgraded');
 assert.equal(carried.consumer_cutover,'NOT_AUTHORIZED','consumer cutover was upgraded');
 assert.equal(carried.rights_clearance,'NOT_RECORDED','rights clearance was upgraded');
 assert.equal(carried.independent_review,'NOT_RUN','independent review was upgraded');
 assert.equal(carried.global_binding_completion,'BLOCKED','binding completion was upgraded');
 assert.equal(pin.status,'CANDIDATE_NOT_AUTHORIZED');
 assert.equal(pin.state,'FROZEN_REVIEW_CANDIDATE');
 assert.equal(pin.reviewer,'NOT_RECORDED');
 assert.equal(pin.review_date,'NOT_RECORDED');
 assert.equal(pin.live_authority_unchanged,true,'a completeness fix may not claim an authority change');
 assert.equal(pin.normative_admission,false,'the flat summary key must stay false while upstream says NOT_APPROVED');
 assert.equal(referenceRecord().consumer_disposition.studio_adoption_claim,'FORBIDDEN');
 const positive=Object.fromEntries(Object.entries(carried).filter(([,value])=>!/^NOT_|^BLOCKED$/.test(value)));
 assert.deepEqual(positive,UPSTREAM_POSITIVE_STATES,'a positive state appeared that upstream does not publish');
});

test('the pin cannot be quoted as current upstream state',()=>{
 const stale=pin.staleness;
 assert.ok(stale,'the pin carries no staleness relationship to upstream');
 assert.match(stale.measured_utc,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/,'staleness must be dated to the second in UTC');
 assert.equal(stale.pinned_candidate_commit,pin.commit);
 assert.match(stale.upstream_main_commit,/^[0-9a-f]{40}$/);
 assert.match(stale.upstream_pre_main_commit,/^[0-9a-f]{40}$/);
 assert.notEqual(stale.upstream_main_commit,pin.commit,'a pin naming the candidate as current upstream proves nothing');
 assert.ok(Number.isInteger(stale.candidate_commits_behind_upstream_main)&&stale.candidate_commits_behind_upstream_main>0,
  'the behind-count must be a positive measured integer, not a placeholder');
 assert.equal(stale.candidate_is_ancestor_of_upstream_main,true);
 assert.match(stale.method,/gh api/,'how the staleness was measured has to be reproducible');
 assert.ok(stale.point_in_time_observation.includes(pin.commit),'the dated observation must name what it compared');
 assert.ok(stale.reading_rule.includes('must not be quoted')&&stale.reading_rule.includes('current upstream'));
 if(stale.gate_snapshot_unchanged_between_candidate_and_upstream_main){
  assert.equal(stale.gate_snapshot_blob_at_upstream_main,GATE_BLOB,'the gate object claimed unchanged at main is not the pinned one');
 }
});

// ---- 6. self-restraint: this suite must stay hermetic ---------------------
test('this suite depends on no sibling checkout and no network',()=>{
 const source=readFileSync(fileURLToPath(import.meta.url),'utf8');
 // Comments may name the forbidden paths (this file explains why they are
 // forbidden); executable lines may not.
 const code=source.split('\n')
  .filter(line=>!/^\s*(?:\/\/|\/?\*)/.test(line))
  .join('\n');
 // Built from parts so this check cannot match its own source text.
 const siblingPath=['..','..','OAIF'].join('/');
 const ambientRoot='OAIF_STUDIO_'+'ROOT';
 assert.ok(!code.includes(siblingPath),'the off-by-one sibling path must not be reachable from code: from this worktree it resolves outside the repository');
 assert.ok(!code.includes(ambientRoot),'no ambient upstream root may be consulted');
 assert.ok(!/from ['"]node:(?:https?|net|dns|tls|http)['"]/.test(code),'a suite that measures a pin must not reach the network');
 assert.ok(!/[A-Za-z]:[\\/]{1,2}(?:workspace|Users)/.test(code),'no absolute host path may be baked in');
 assert.ok(!/\bskip\b\s*:/.test(code)&&!/\.skip\(/.test(code)&&!/\.todo\(/.test(code),'no test here may be skipped: a skipped test is not a pass');
 assert.ok(source.includes('932cdee7d47ff94adbf844ca27daca90bb932a30'),'the oracle revision must be named in the header');
});
