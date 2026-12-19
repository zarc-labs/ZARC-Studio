// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* Semantic validation of an OAIF 2.0.0 interface contract.

   WHY THIS DOES NOT INTERPRET JSON SCHEMA
   The candidate's structure is published as JSON Schema 2020-12
   (`schemas/interface.schema.json`), but Studio's contract dialect
   (`contracts/schema-subset.mjs`) refuses the keywords that schema needs:
   `maxProperties`, `minProperties`, `propertyNames`, `if`, `then` and `else`
   all appear in it. Extending that dialect is an owner-gated change to
   `contracts/`, so a schema-interpreting consumer cannot be built here at all.
   Instead the rules the schema states are implemented directly, which is also
   what the frozen candidate's own reference implementation does: `validate()` in
   `oaif/contract.py` calls a schema validator for structure and then hand-writes
   every semantic rule; this module covers both halves in one pass and names each
   refusal with the clause it comes from. See docs/oaif-2.0.0-candidate-consumer.md.

   FAIL CLOSED, NEVER THROW FOR A SEMANTIC PROBLEM
   `validateContract` returns `{ok, findings}`. A semantic problem is a finding,
   never an exception, and never a silent pass. Inputs that are not a decodable
   document at all are a caller error and do throw.

   NO INVENTED AUTHORITY
   The profile list and each profile's `required_facets` arrive as an argument.
   They are never duplicated here, because a second copy would be a second
   authority the moment upstream adds a profile. `extensions` is kept as canonical
   data and given no policy effect; a non-empty `required_extensions` is refused,
   because OAIF's candidate checker "admits no external mandatory extension". */

/** The five member kinds, from `schemas/interface.schema.json` `$defs.member`. */
export const MEMBER_KINDS=Object.freeze(['property','operation','action','event','stream']);
/** The 16 primitives, from `PRIMITIVES` in `oaif/contract.py`. */
export const PRIMITIVES=Object.freeze(['bool','unit','decimal','rational','float16','float32','float64','bfloat16',
 'int8','int16','int32','int64','uint8','uint16','uint32','uint64']);
/** The 12 named-type kinds, from `$defs.namedType`. */
export const TYPE_KINDS=Object.freeze(['scalar','text','bytes','record','enum','union','sequence','array','map','nullable','tensor','external']);
/** `NUMERIC = PRIMITIVES - {bool, unit}` in `oaif/contract.py`. */
export const NUMERIC=Object.freeze(PRIMITIVES.filter(name=>name!=='bool'&&name!=='unit'));

const SET=list=>{const s=new Set(list);return s};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const isList=x=>Array.isArray(x);

/* Patterns copied verbatim from the candidate schema. The `(?![\s\S])` tails are
   how that schema anchors a `pattern`; JS `$` is equivalent here and clearer. */
const NAME_RX=/^[A-Za-z][A-Za-z0-9_]*$/;
const ID_RX=/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/;
const VERSION_RX=/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/;
const ENDPOINT_SHAPE=/^-?(0|[1-9][0-9]*)(\.[0-9]+|\/[1-9][0-9]*)?$/;
const INT_RX=/^-?(0|[1-9][0-9]*)$/;
const RAT_RX=/^(-?(0|[1-9][0-9]*))\/([1-9][0-9]*)$/;
const DEC_RX=/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/;
const NS_POSITIVE=/^[1-9][0-9]{0,24}$/;
const NS_ALLOW_ZERO=/^(0|[1-9][0-9]{0,24})$/;
const MEDIA_TYPE=/^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/;
const ARTIFACT_URI=/^[A-Za-z][A-Za-z0-9+.-]*:\S+$/;
const HEX64=/^[0-9a-f]{64}$/;

/** Bound like `maxLength: 80` on names and units. */
const BOUND=Object.freeze({name:80,unit:80,id:240,version:32,description:4096,ref:128,policy:4096});
/** `MAX_TYPES`, `MAX_MEMBERS` and the 64-level type-graph bound. */
export const MAX_TYPE_GRAPH_DEPTH=64;

const MEMBER_KEYS=Object.freeze({
 property:['kind','description','type','unit','range','access','effect','availability'],
 operation:['kind','description','input','output','execution','effect','errors','availability'],
 action:['kind','description','input','output','feedback','effect','errors','availability'],
 event:['kind','description','type','unit','range','availability'],
 stream:['kind','description','type','unit','range','availability'],
});
const MEMBER_REQUIRED=Object.freeze({
 property:['kind','type','access'],
 operation:['kind','input','output','execution','effect','errors'],
 action:['kind','input','output','feedback','effect','errors'],
 event:['kind','type'],
 stream:['kind','type'],
});
const TYPE_KEYS=Object.freeze({
 scalar:['kind','base','unit','range'],
 text:['kind','max_bytes'],
 bytes:['kind','max_bytes'],
 record:['kind','fields'],
 enum:['kind','values'],
 union:['kind','variants'],
 sequence:['kind','items','max_items'],
 array:['kind','items','length'],
 map:['kind','values','max_items','max_key_bytes'],
 nullable:['kind','value'],
 tensor:['kind','element','shape','layout'],
 external:['kind','artifact','selector','media_type','max_bytes'],
});
const TYPE_REQUIRED=Object.freeze({
 scalar:['kind','base'],text:['kind','max_bytes'],bytes:['kind','max_bytes'],
 record:['kind','fields'],enum:['kind','values'],union:['kind','variants'],
 sequence:['kind','items','max_items'],array:['kind','items','length'],
 map:['kind','values','max_items','max_key_bytes'],nullable:['kind','value'],
 tensor:['kind','element','shape','layout'],external:['kind','artifact','selector','media_type','max_bytes'],
});
/* `$defs.namedType`: a scalar `base` is 14 primitives, `unit` excluded because a
   unitless domain is not a numeric domain. A tensor `element` adds `bool`. */
const SCALAR_BASES=Object.freeze(NUMERIC);
const TENSOR_ELEMENTS=Object.freeze([...NUMERIC,'bool']);
/* `$defs.facets`: closed key set per facet, with the required keys. */
const FACETS=Object.freeze({
 resource:{keys:['max_payload_bytes','max_memory_bytes','max_concurrency','allocation'],required:['max_payload_bytes','max_memory_bytes','max_concurrency','allocation']},
 timing:{keys:['class','clock','deadline_ns','freshness_ns','jitter_ns','period_ns','on_miss'],required:['class','clock','deadline_ns','freshness_ns','jitter_ns','on_miss']},
 delivery:{keys:['reliability','ordering','queue_depth','history','overflow','deduplication'],required:['reliability','ordering','queue_depth','history','overflow','deduplication']},
 trust:{keys:['identity','policy_ref','integrity','confidentiality','audit','revocation'],required:['identity','policy_ref','integrity','confidentiality','audit','revocation']},
 safety:{keys:['context','assumptions','failure_response','evidence_ref'],required:['context','assumptions','failure_response','evidence_ref']},
 distribution:{keys:['scope','connectivity','discovery','partition'],required:['scope','connectivity','discovery','partition']},
 adaptation:{keys:['mode','allowed_changes','fallback','evidence_ref'],required:['mode','allowed_changes','fallback','evidence_ref']},
 ai:{keys:['model_format','model_ref','model_version','artifact_sha256','intended_use','uncertainty','fallback'],required:['model_format','model_ref','model_version','artifact_sha256','intended_use','uncertainty','fallback']},
 agent:{keys:['exposed_members','approval','policy_ref'],required:['exposed_members','approval','policy_ref']},
 compute:{keys:['devices','transfer','synchronization','lifetime','max_inflight','fallback'],required:['devices','transfer','synchronization','lifetime','max_inflight','fallback']},
 robotics:{keys:['frames','reference_frame','convention','time_semantics'],required:['frames','reference_frame','convention','time_semantics']},
 simulation:{keys:['time_mode','seed','replay','scenario_ref'],required:['time_mode','seed','replay','scenario_ref']},
 diagnostics:{keys:['health_semantics','correlation','redaction_policy'],required:['health_semantics','correlation','redaction_policy']},
});
const FACET_NAMES=SET([...Object.keys(FACETS),'state']);
const ENUMS=Object.freeze({
 access:SET(['read','write','readwrite']),
 effect:SET(['read_only','logical_write','physical']),
 availability:SET(['required','optional']),
 execution:SET(['sync','async']),
 allocation:SET(['static','bounded','dynamic']),
 timingClass:SET(['hard','firm','soft','best_effort']),
 clockKind:SET(['monotonic','utc','simulation','external']),
 onMiss:SET(['reject','discard','degrade','fail_safe']),
 reliability:SET(['best_effort','reliable']),
 ordering:SET(['none','per_source','total']),
 overflow:SET(['reject','drop_oldest','drop_newest','block_bounded']),
 deduplication:SET(['none','idempotent','window']),
 identity:SET(['local','mutual','federated']),
 revocation:SET(['required','not_applicable']),
 scope:SET(['local','vehicle','edge','cloud','federated']),
 connectivity:SET(['connected','intermittent','offline']),
 discovery:SET(['static','startup','dynamic']),
 partition:SET(['reject','local_fallback','store_forward']),
 adaptationMode:SET(['static','approved_only']),
 allowedChange:SET(['provider','binding','resource','mode']),
 approval:SET(['read_only','explicit_for_effects','always']),
 device:SET(['cpu','gpu','npu','fpga','dsp','other']),
 transfer:SET(['copied','borrowed','shared']),
 synchronization:SET(['none','explicit','fence','event']),
 lifetime:SET(['copied','owner_retained','transferred']),
 timeMode:SET(['virtual','real']),
 replay:SET(['deterministic_required','best_effort']),
 persistence:SET(['volatile','durable']),
 recovery:SET(['reset','restore','reconcile']),
 layout:SET(['row_major','column_major','opaque']),
});

/** A structured report. `findings` rows are `{code, where, message}`. */
function report(){
 const findings=[];
 return {
  findings,
  get ok(){return !findings.some(finding=>finding.severity!=='note')},
  add(code,where,message){findings.push(Object.freeze({code,where,message}))},
  has(code){return findings.some(finding=>finding.code===code)},
  build(){return {ok:this.ok,findings:Object.freeze(findings.map(finding=>Object.freeze({code:finding.code,where:finding.where,message:finding.message})))}},
 };
}

/* `strict_int` from `oaif/contract.py`: bounded, canonical, interoperable. */
const boundedInteger=(value,max)=>{
 if(typeof value!=='number')return 'an integer is required';
 if(!Number.isFinite(value))return 'a non-finite number is not admissible';
 if(!Number.isInteger(value))return 'a non-integer JSON number is not an exact quantity';
 if(Object.is(value,-0))return '-0 is not a canonical integer';
 if(!Number.isSafeInteger(value))return 'an integer beyond 2^53-1 is not interoperable; use a string for exact quantities';
 if(value<(max?.min??1)||(max?.max!==undefined&&value>max.max))return 'an integer outside the admissible bound';
 return null;
};

/* Fraction-free exactness, mirroring `exact()`. Returns a comparable pair or a
   `{code, reason}`, so ordering is checked without floating point and each
   refusal names its own class rather than hiding behind one generic code. */
function exactEndpoint(value){
 if(typeof value!=='string')return {code:'RANGE_ENDPOINT_UNQUOTED',reason:'a range endpoint must be a quoted exact string, not '+(value===null?'null':typeof value)};
 if(!ENDPOINT_SHAPE.test(value)||(!DEC_RX.test(value)&&!RAT_RX.test(value)))return {code:'QUANTITY_NOT_CANONICAL',reason:'not a canonical decimal or reduced rational string'};
 if(value==='-0')return {code:'QUANTITY_NEGATIVE_ZERO',reason:'-0 is not a canonical exact value'};
 const ratio=RAT_RX.exec(value);
 if(ratio){
  /* A rational is admitted only reduced, with a denominator above one. That is
     what stops `1/1` being a second spelling of `1` and `2/4` of `1/2`. */
  const numerator=BigInt(ratio[1]),denominator=BigInt(ratio[3]);
  const gcd=(a,b)=>{a=a<0n?-a:a;while(b){const t=a%b;a=b;b=t}return a};
  if(denominator<=1n)return {code:'QUANTITY_RATIONAL_UNIT_DENOMINATOR',reason:'a rational denominator must be greater than one: '+value};
  if(gcd(numerator,denominator)!==1n)return {code:'QUANTITY_RATIONAL_NOT_REDUCED',reason:'a rational must be reduced: '+value};
  return {value:{numerator,denominator}};
 }
 if(value.includes('.')){
  /* No redundant trailing fractional zero: `1.50` and `1.5` would be two
     identities for one limit. */
  if(value.endsWith('0'))return {code:'QUANTITY_TRAILING_ZERO',reason:'a decimal with a redundant trailing zero is not canonical: '+value};
  const [whole,fraction]=value.split('.');
  const digits=(whole.replace('-','')+fraction).replace(/^0+(?=\d)/,'');
  const sign=value.startsWith('-')?-1n:1n;
  return {value:{numerator:sign*BigInt(digits),denominator:10n**BigInt(fraction.length)}};
 }
 return {value:{numerator:BigInt(value),denominator:1n}};
}

const less=(a,b)=>a.numerator*b.denominator<b.numerator*a.denominator;
const greater=(a,b)=>a.numerator*b.denominator>b.numerator*a.denominator;

/* `check_range`: two ordered exact endpoints inside the primitive domain. */
function checkRange(out,where,list,base){
 if(!isList(list)||list.length!==2){out.add('RANGE_NOT_PAIR',where,'a range is exactly two endpoints');return null}
 const pairs=[];
 for(const [index,endpoint] of list.entries()){
  const exact=exactEndpoint(endpoint);
  if(exact.code){out.add(exact.code,where+'['+index+']',exact.reason);return null}
  pairs.push(exact.value);
 }
 if(!NUMERIC.includes(base)){out.add('RANGE_BASE_NOT_NUMERIC',where,'a range requires a numeric scalar base, not '+JSON.stringify(base));return null}
 if(greater(pairs[0],pairs[1])){out.add('RANGE_REVERSED',where,'range endpoints are reversed');return null}
 const integer=/^(u?)int(8|16|32|64)$/.exec(base);
 if(integer){
  const bits=Number(integer[2]);
  const low=integer[1]==='u'?0n:-(2n**BigInt(bits-1));
  const high=(2n**BigInt(bits))-1n-(integer[1]==='u'?0n:2n**BigInt(bits-1));
  for(const pair of pairs){
   if(pair.denominator!==1n||pair.numerator<low||pair.numerator>high){out.add('RANGE_NOT_REPRESENTABLE',where,`the range is not representable by ${base}`);return null}
  }
 }
 return pairs;
}

/**
 * Validate one decoded contract.
 * @param {object} contract a decoded interface-contract document
 * @param {object} profilesDocument the `schemas/profiles.json` document, passed in
 * @returns {{ok:boolean,findings:Array}} never throws for a semantic problem
 */
export function validateContract({contract,profilesDocument}={}){
 const out=report();
 if(!plain(contract)){out.add('DOCUMENT_NOT_AN_OBJECT','$','a contract is a mapping');return out.build()}
 if(!plain(profilesDocument)){out.add('PROFILES_DOCUMENT_INVALID','$','the profiles document must be a mapping passed in by the caller');return out.build()}
 const registry=plain(profilesDocument.profiles)?profilesDocument.profiles:null;
 if(!registry||!Object.keys(registry).length){out.add('PROFILES_DOCUMENT_INVALID','$','the profiles document declares no profiles');return out.build()}
 const profileNames=SET(Object.keys(registry));

 /* ---- root: closed key set and the five required entries ---- */
 const ROOT_KEYS=SET(['format','id','version','description','types','members','profiles','facets','extensions','required_extensions']);
 for(const key of Object.keys(contract))if(!ROOT_KEYS.has(key))out.add('UNKNOWN_TOP_LEVEL_KEY',key,'is not an admitted top-level key of oaif/2.0.0');
 for(const key of ['format','id','version','description','members'])if(!Object.hasOwn(contract,key))out.add('MISSING_REQUIRED_KEY',key,'oaif/2.0.0 requires '+key);

 if(contract.format!=='oaif/2.0.0')out.add('FORMAT_MISMATCH','format','must be exactly "oaif/2.0.0", found '+JSON.stringify(contract.format));
 if(typeof contract.id!=='string'||!ID_RX.test(contract.id)||contract.id.length>BOUND.id)out.add('ID_INVALID','id','must be a reverse-domain name of at least three lower-case labels, 1..240 characters');
 if(typeof contract.version!=='string'||!VERSION_RX.test(contract.version)||contract.version.length>BOUND.version)out.add('VERSION_INVALID','version','must be MAJOR.MINOR.PATCH with no leading zeros, as a string');
 if(typeof contract.description!=='string'||contract.description.length<1||contract.description.length>BOUND.description)out.add('DESCRIPTION_INVALID','description','must be a non-empty string of at most 4096 characters');

 /* ---- types ---- */
 const types=Object.hasOwn(contract,'types')?contract.types:{};
 if(!plain(types))out.add('TYPES_INVALID','types','must be a mapping of name to named type');
 else{
  if(Object.keys(types).length>128)out.add('TYPES_TOO_MANY','types','at most 128 named types are admitted');
  const primitiveNames=SET(PRIMITIVES);
  for(const [name,spec] of Object.entries(types)){
   const where='types.'+name;
   if(!NAME_RX.test(name)||name.length>BOUND.name){out.add('TYPE_NAME_INVALID',where,'a type name must be 1..80 characters of [A-Za-z][A-Za-z0-9_]*');continue}
   if(primitiveNames.has(name)){out.add('TYPE_NAME_RESERVED',where,'a primitive name may not be redeclared');continue}
   if(!plain(spec)){out.add('TYPE_NOT_AN_OBJECT',where,'a named type must be a mapping');continue}
   const kind=spec.kind;
   if(!TYPE_KINDS.includes(kind)){out.add('TYPE_KIND_UNKNOWN',where,'kind '+JSON.stringify(kind)+' is not one of the 12 named-type kinds');continue}
   for(const key of Object.keys(spec))if(!TYPE_KEYS[kind].includes(key))out.add('TYPE_UNKNOWN_KEY',where+'.'+key,`${kind} admits no such key`);
   for(const key of TYPE_REQUIRED[kind])if(!Object.hasOwn(spec,key))out.add('TYPE_MISSING_KEY',where+'.'+key,`${kind} requires ${key}`);
   if(kind==='scalar'){
    if(!SCALAR_BASES.includes(spec.base))out.add('TYPE_PRIMITIVE_UNKNOWN',where+'.base',JSON.stringify(spec.base)+' is not one of the 16 primitives admitted as a numeric base');
    if(Object.hasOwn(spec,'unit')&&(typeof spec.unit!=='string'||spec.unit.length<1||spec.unit.length>BOUND.unit))out.add('UNIT_INVALID',where+'.unit','a unit is 1..80 characters');
    if(Object.hasOwn(spec,'range'))checkRange(out,where+'.range',spec.range,spec.base);
   }
   if((kind==='text'||kind==='bytes'||kind==='external')&&Object.hasOwn(spec,'max_bytes')){
    const reason=boundedInteger(spec.max_bytes,{min:1});
    if(reason)out.add('QUANTITY_INVALID',where+'.max_bytes',reason);
   }
   if((kind==='sequence'||kind==='map')&&Object.hasOwn(spec,'max_items')){const reason=boundedInteger(spec.max_items,{min:1});if(reason)out.add('QUANTITY_INVALID',where+'.max_items',reason)}
   if(kind==='map'&&Object.hasOwn(spec,'max_key_bytes')){const reason=boundedInteger(spec.max_key_bytes,{min:1});if(reason)out.add('QUANTITY_INVALID',where+'.max_key_bytes',reason)}
   if(kind==='array'&&Object.hasOwn(spec,'length')){const reason=boundedInteger(spec.length,{min:1});if(reason)out.add('QUANTITY_INVALID',where+'.length',reason)}
   if(kind==='record'){
    if(!plain(spec.fields)||!Object.keys(spec.fields).length){out.add('RECORD_FIELDS_INVALID',where+'.fields','a record needs 1..128 fields');continue}
    if(Object.keys(spec.fields).length>128)out.add('RECORD_FIELDS_INVALID',where+'.fields','a record admits at most 128 fields');
    for(const [field,nested] of Object.entries(spec.fields)){
     const fieldWhere=where+'.fields.'+field;
     if(!NAME_RX.test(field)||field.length>BOUND.name)out.add('FIELD_NAME_INVALID',fieldWhere,'a field name must be [A-Za-z][A-Za-z0-9_]* within 80 characters');
     if(!plain(nested)){out.add('FIELD_NOT_AN_OBJECT',fieldWhere,'a field must be a mapping');continue}
     for(const key of Object.keys(nested))if(!['type','required','description'].includes(key))out.add('FIELD_UNKNOWN_KEY',fieldWhere+'.'+key,'a field admits no such key');
     for(const key of ['type','required'])if(!Object.hasOwn(nested,key))out.add('FIELD_MISSING_KEY',fieldWhere+'.'+key,'a field requires '+key);
     if(typeof nested.required!=='boolean')out.add('FIELD_REQUIRED_NOT_BOOLEAN',fieldWhere+'.required','required must be a boolean');
     if(typeof nested.type!=='string'||!NAME_RX.test(nested.type)||nested.type.length>BOUND.name)out.add('TYPE_REFERENCE_INVALID',fieldWhere+'.type','a type reference must be [A-Za-z][A-Za-z0-9_]* within 80 characters');
    }
   }
   if(kind==='enum'){
    if(!plain(spec.values)||!Object.keys(spec.values).length){out.add('ENUM_VALUES_INVALID',where+'.values','an enum needs 1..128 codes');continue}
    const codes=[];
    for(const [label,code] of Object.entries(spec.values)){
     const labelWhere=where+'.values.'+label;
     if(!NAME_RX.test(label)||label.length>BOUND.name)out.add('ENUM_LABEL_INVALID',labelWhere,'an enum label must be [A-Za-z][A-Za-z0-9_]* within 80 characters');
     const reason=boundedInteger(code,{min:-Number.MAX_SAFE_INTEGER,max:Number.MAX_SAFE_INTEGER});
     if(reason)out.add('QUANTITY_INVALID',labelWhere,reason);
     else codes.push(code);
    }
    /* `validate()`: "duplicate enum code". Two labels on one code make the wire
       value ambiguous, so it is refused here rather than at projection time. */
    if(new Set(codes).size!==codes.length)out.add('ENUM_CODE_DUPLICATE',where+'.values','two enum labels share one code');
   }
   if(kind==='union'){
    if(!plain(spec.variants)||!Object.keys(spec.variants).length){out.add('UNION_VARIANTS_INVALID',where+'.variants','a union needs 1..128 variants');continue}
    for(const [label,reference] of Object.entries(spec.variants)){
     const variantWhere=where+'.variants.'+label;
     if(!NAME_RX.test(label)||label.length>BOUND.name)out.add('UNION_LABEL_INVALID',variantWhere,'a variant label must be [A-Za-z][A-Za-z0-9_]* within 80 characters');
     if(typeof reference!=='string'||!NAME_RX.test(reference)||reference.length>BOUND.name)out.add('TYPE_REFERENCE_INVALID',variantWhere,'a variant must name a type');
    }
   }
   if(kind==='tensor'){
    if(!TENSOR_ELEMENTS.includes(spec.element))out.add('TYPE_PRIMITIVE_UNKNOWN',where+'.element',JSON.stringify(spec.element)+' is not an admitted tensor element type');
    if(!isList(spec.shape)||!spec.shape.length||spec.shape.length>16)out.add('TENSOR_SHAPE_INVALID',where+'.shape','a tensor shape has 1..16 dimensions');
    else for(const [index,extent] of spec.shape.entries()){
     if(plain(extent)){const reason=boundedInteger(extent.max,{min:1});if(reason)out.add('QUANTITY_INVALID',where+'.shape['+index+'].max',reason);continue}
     const reason=boundedInteger(extent,{min:1});
     if(reason)out.add('QUANTITY_INVALID',where+'.shape['+index+']',reason);
    }
    if(!ENUMS.layout.has(spec.layout))out.add('FACET_ENUM_INVALID',where+'.layout','a tensor layout must be row_major, column_major or opaque');
   }
   if(kind==='external'){
    const artifact=spec.artifact;
    if(!plain(artifact)){out.add('ARTIFACT_INVALID',where+'.artifact','an external type needs an artifact reference');continue}
    for(const key of Object.keys(artifact))if(!['uri','version','sha256'].includes(key))out.add('ARTIFACT_UNKNOWN_KEY',where+'.artifact.'+key,'an artifact reference admits no such key');
    for(const key of ['uri','version','sha256'])if(!Object.hasOwn(artifact,key))out.add('ARTIFACT_MISSING_KEY',where+'.artifact.'+key,'an artifact reference requires '+key);
    if(typeof artifact.uri!=='string'||!ARTIFACT_URI.test(artifact.uri)||artifact.uri.length>4096)out.add('ARTIFACT_URI_INVALID',where+'.artifact.uri','an artifact URI is a scheme-qualified reference of at most 4096 characters');
    if(typeof artifact.version!=='string'||!artifact.version.length||artifact.version.length>BOUND.ref)out.add('ARTIFACT_VERSION_INVALID',where+'.artifact.version','an artifact version is 1..128 characters');
    /* `verifyDigestHex` is the same 64-character lower-case hex shape rule the
       canonical module publishes, reused rather than restated. */
    if(typeof artifact.sha256!=='string'||!HEX64.test(artifact.sha256))out.add('ARTIFACT_DIGEST_INVALID',where+'.artifact.sha256','an artifact digest must be 64 lower-case hexadecimal characters');
    if(typeof spec.selector!=='string'||!spec.selector.length||spec.selector.length>BOUND.description)out.add('EXTERNAL_SELECTOR_INVALID',where+'.selector','a selector is 1..4096 characters');
    if(typeof spec.media_type!=='string'||spec.media_type.length<3||spec.media_type.length>255||!MEDIA_TYPE.test(spec.media_type))out.add('MEDIA_TYPE_INVALID',where+'.media_type','a media type is a bounded type/subtype token');
   }
   if((kind==='sequence'||kind==='array')&&Object.hasOwn(spec,'items')&&(typeof spec.items!=='string'||!NAME_RX.test(spec.items)||spec.items.length>BOUND.name))out.add('TYPE_REFERENCE_INVALID',where+'.items','a container must name its element type');
   if(kind==='map'&&Object.hasOwn(spec,'values')&&(typeof spec.values!=='string'||!NAME_RX.test(spec.values)||spec.values.length>BOUND.name))out.add('TYPE_REFERENCE_INVALID',where+'.values','a map must name its value type');
   if(kind==='nullable'&&Object.hasOwn(spec,'value')&&(typeof spec.value!=='string'||!NAME_RX.test(spec.value)||spec.value.length>BOUND.name))out.add('TYPE_REFERENCE_INVALID',where+'.value','a nullable must name its inner type');
  }
 }

 /* ---- the type graph: every reference resolves, no cycle, bounded depth ---- */
 const references=spec=>{
  if(!plain(spec))return [];
  switch(spec.kind){
   case 'scalar':return [spec.base];
   case 'record':return plain(spec.fields)?Object.values(spec.fields).map(field=>plain(field)?field.type:undefined):[];
   case 'union':return plain(spec.variants)?Object.values(spec.variants):[];
   case 'array':case 'sequence':return [spec.items];
   case 'map':return [spec.values];
   case 'nullable':return [spec.value];
   case 'tensor':return [];
   default:return [];
  }
 };
 if(plain(types)){
  const heights=new Map();
  const visiting=new Set();
  const walk=(name,where,depth)=>{
   if(PRIMITIVES.includes(name))return 0;
   if(typeof name!=='string'||!Object.hasOwn(types,name)){out.add('TYPE_UNRESOLVED',where,'unresolved type '+JSON.stringify(name));return 0}
   if(visiting.has(name)){out.add('TYPE_GRAPH_CYCLE',where,'recursive type '+name);return 0}
   if(depth>MAX_TYPE_GRAPH_DEPTH){out.add('TYPE_GRAPH_TOO_DEEP',where,'the type graph exceeds '+MAX_TYPE_GRAPH_DEPTH+' levels');return 0}
   if(heights.has(name)){
    if(depth+heights.get(name)>MAX_TYPE_GRAPH_DEPTH)out.add('TYPE_GRAPH_TOO_DEEP',where,'the type graph exceeds '+MAX_TYPE_GRAPH_DEPTH+' levels');
    return heights.get(name);
   }
   visiting.add(name);
   let height=0;
   for(const child of references(types[name]))height=Math.max(height,walk(child,'types.'+name,depth+1));
   visiting.delete(name);
   height+=1;
   if(depth+height>MAX_TYPE_GRAPH_DEPTH)out.add('TYPE_GRAPH_TOO_DEEP',where,'the type graph exceeds '+MAX_TYPE_GRAPH_DEPTH+' levels');
   heights.set(name,height);
   return height;
  };
  for(const name of Object.keys(types))walk(name,'types.'+name,0);
 }

 /* ---- members ---- */
 const members=contract.members;
 if(!plain(members)||!Object.keys(members).length){out.add('MEMBERS_INVALID','members','a contract declares 1..128 members')}
 else{
  if(Object.keys(members).length>128)out.add('MEMBERS_TOO_MANY','members','at most 128 members are admitted');
  for(const [name,member] of Object.entries(members)){
   const where='members.'+name;
   if(!NAME_RX.test(name)||name.length>BOUND.name){out.add('MEMBER_NAME_INVALID',where,'a member name must be 1..80 characters of [A-Za-z][A-Za-z0-9_]*');continue}
   if(!plain(member)){out.add('MEMBER_NOT_AN_OBJECT',where,'a member must be a mapping');continue}
   const kind=member.kind;
   if(!MEMBER_KINDS.includes(kind)){out.add('MEMBER_KIND_UNKNOWN',where+'.kind',JSON.stringify(kind)+' is not one of the five member kinds: '+MEMBER_KINDS.join(', '));continue}
   for(const key of Object.keys(member))if(!MEMBER_KEYS[kind].includes(key))out.add('MEMBER_UNKNOWN_KEY',where+'.'+key,`${kind} admits no such key`);
   for(const key of MEMBER_REQUIRED[kind])if(!Object.hasOwn(member,key))out.add('MEMBER_MISSING_KEY',where+'.'+key,`${kind} requires ${key}`);
   if(Object.hasOwn(member,'description')&&(typeof member.description!=='string'||!member.description.length||member.description.length>BOUND.description))out.add('DESCRIPTION_INVALID',where+'.description','a member description is 1..4096 characters');
   if(Object.hasOwn(member,'availability')&&!ENUMS.availability.has(member.availability))out.add('MEMBER_ENUM_INVALID',where+'.availability','availability must be required or optional');
   if(Object.hasOwn(member,'effect')&&!ENUMS.effect.has(member.effect))out.add('MEMBER_ENUM_INVALID',where+'.effect','effect must be read_only, logical_write or physical');
   if(kind==='property'){
    if(!ENUMS.access.has(member.access))out.add('MEMBER_ENUM_INVALID',where+'.access','access must be read, write or readwrite');
   }
   if(kind==='operation'||kind==='action'){
    if(Object.hasOwn(member,'execution')&&!ENUMS.execution.has(member.execution))out.add('MEMBER_ENUM_INVALID',where+'.execution','execution must be sync or async');
    if(Object.hasOwn(member,'errors')){
     if(!plain(member.errors)||Object.keys(member.errors).length>128)out.add('ERRORS_INVALID',where+'.errors','errors is a mapping of 0..128 name to type');
     else for(const [label,reference] of Object.entries(member.errors)){
      if(!NAME_RX.test(label)||label.length>BOUND.name)out.add('ERROR_NAME_INVALID',where+'.errors.'+label,'an error name must be [A-Za-z][A-Za-z0-9_]* within 80 characters');
      if(typeof reference!=='string'||!NAME_RX.test(reference)||reference.length>BOUND.name)out.add('TYPE_REFERENCE_INVALID',where+'.errors.'+label,'an error must name a type');
      else if(!PRIMITIVES.includes(reference)&&!Object.hasOwn(plain(types)?types:{},reference))out.add('TYPE_UNRESOLVED',where+'.errors.'+label,'unresolved type '+JSON.stringify(reference));
     }
    }
   }
   /* The scalar domain of a member comes from its own `type`/`input` position:
      either a primitive name directly, or a named scalar alias. */
   const referenced=(kind==='property'||kind==='event'||kind==='stream')?member.type:member.input;
   const namedType=plain(types)&&plain(types[referenced])?types[referenced]:null;
   /* `validate()` visits every type position, so an unresolved reference is a
      finding whatever the member kind. */
   for(const key of kind==='property'||kind==='event'||kind==='stream'?['type']:kind==='action'?['input','output','feedback']:['input','output']){
    const reference=member[key];
    if(typeof reference!=='string'||!NAME_RX.test(reference)||reference.length>BOUND.name)out.add('TYPE_REFERENCE_INVALID',where+'.'+key,key+' must name a type');
    else if(!PRIMITIVES.includes(reference)&&!plain(namedType)&&!Object.hasOwn(plain(types)?types:{},reference))out.add('TYPE_UNRESOLVED',where+'.'+key,'unresolved type '+JSON.stringify(reference));
   }
   const numericBase=namedType&&namedType.kind==='scalar'?namedType.base:referenced;
   if(Object.hasOwn(member,'unit')||Object.hasOwn(member,'range')){
    if(!NUMERIC.includes(numericBase)){out.add('UNIT_REQUIRES_NUMERIC',where,'unit/range requires a numeric scalar, and '+JSON.stringify(numericBase)+' is not one');continue}
    if(Object.hasOwn(member,'unit')&&(typeof member.unit!=='string'||!member.unit.length||member.unit.length>BOUND.unit))out.add('UNIT_INVALID',where+'.unit','a unit is a UCUM code of 1..80 characters');
    else if(Object.hasOwn(member,'unit')&&namedType&&Object.hasOwn(namedType,'unit')&&member.unit!==namedType.unit)out.add('UNIT_CONFLICT',where+'.unit','the member unit conflicts with the named type unit');
    if(Object.hasOwn(member,'range')){
     const pairs=checkRange(out,where+'.range',member.range,numericBase);
     if(pairs&&namedType&&Object.hasOwn(namedType,'range')){
      const inner=checkRange(out,where+'.type_range',namedType.range,namedType.base);
      /* A member may narrow but never widen what its named type promises. */
      if(inner&&(less(pairs[0],inner[0])||greater(pairs[1],inner[1])))out.add('RANGE_WIDENS_NAMED_TYPE',where,'the member range widens the named type range');
     }
    }
   }
   /* `specification/core.md`: the reference validator checks lexical unit
      presence, not UCUM dimensional equivalence. Neither does this one, and it
      says so rather than implying a unit database it does not have. */
  }
 }

 /* ---- facets ---- */
 const facets=Object.hasOwn(contract,'facets')?contract.facets:{};
 if(!plain(facets))out.add('FACETS_INVALID','facets','facets must be a mapping');
 else{
  for(const key of Object.keys(facets))if(!FACET_NAMES.has(key))out.add('FACET_UNKNOWN_KEY','facets.'+key,'is not one of the '+FACET_NAMES.size+' declared facets');
  for(const [key,spec] of Object.entries(FACETS)){
   if(!Object.hasOwn(facets,key))continue;
   const facet=facets[key];
   const where='facets.'+key;
   if(!plain(facet)){out.add('FACET_NOT_AN_OBJECT',where,'a facet must be a mapping');continue}
   for(const name of Object.keys(facet))if(!spec.keys.includes(name))out.add('FACET_UNKNOWN_KEY',where+'.'+name,`${key} admits no such key`);
   for(const name of spec.required)if(!Object.hasOwn(facet,name))out.add('FACET_MISSING_KEY',where+'.'+name,`${key} requires ${name}`);
  }
  if(Object.hasOwn(facets,'resource')){
   const facet=facets.resource;
   for(const key of ['max_payload_bytes','max_memory_bytes','max_concurrency']){const reason=boundedInteger(facet[key],{min:1});if(reason)out.add('QUANTITY_INVALID','facets.resource.'+key,reason)}
   if(Object.hasOwn(facet,'allocation')&&!ENUMS.allocation.has(facet.allocation))out.add('FACET_ENUM_INVALID','facets.resource.allocation','allocation must be static, bounded or dynamic');
  }
  if(Object.hasOwn(facets,'timing')){
   const facet=facets.timing;
   if(Object.hasOwn(facet,'class')&&!ENUMS.timingClass.has(facet.class))out.add('FACET_ENUM_INVALID','facets.timing.class','class must be hard, firm, soft or best_effort');
   if(Object.hasOwn(facet,'on_miss')&&!ENUMS.onMiss.has(facet.on_miss))out.add('FACET_ENUM_INVALID','facets.timing.on_miss','on_miss must be reject, discard, degrade or fail_safe');
   if(Object.hasOwn(facet,'clock')){
    const clock=facet.clock;
    if(!plain(clock)){out.add('FACET_NOT_AN_OBJECT','facets.timing.clock','a clock must be a mapping')}
    else{
     for(const key of Object.keys(clock))if(!['id','kind'].includes(key))out.add('FACET_UNKNOWN_KEY','facets.timing.clock.'+key,'a clock admits no such key');
     for(const key of ['id','kind'])if(!Object.hasOwn(clock,key))out.add('FACET_MISSING_KEY','facets.timing.clock.'+key,'a clock requires '+key);
     if(typeof clock.id!=='string'||!clock.id.length||clock.id.length>BOUND.ref)out.add('FACET_STRING_INVALID','facets.timing.clock.id','a clock id is 1..128 characters');
     if(!ENUMS.clockKind.has(clock.kind))out.add('FACET_ENUM_INVALID','facets.timing.clock.kind','a clock kind must be monotonic, utc, simulation or external');
    }
   }
   for(const key of ['deadline_ns','freshness_ns','period_ns'])if(Object.hasOwn(facet,key)&&!(typeof facet[key]==='string'&&NS_POSITIVE.test(facet[key])))out.add('QUANTITY_NOT_CANONICAL','facets.timing.'+key,key+' must be an unquoted-free positive integer STRING of at most 25 digits');
   if(Object.hasOwn(facet,'jitter_ns')&&!(typeof facet.jitter_ns==='string'&&NS_ALLOW_ZERO.test(facet.jitter_ns)))out.add('QUANTITY_NOT_CANONICAL','facets.timing.jitter_ns','jitter_ns must be a non-negative integer STRING');
   /* `validate()`: jitter cannot exceed the period. Both are strings, so the
      comparison is exact and integer. */
   if(typeof facet.period_ns==='string'&&typeof facet.jitter_ns==='string'&&NS_POSITIVE.test(facet.period_ns)&&NS_ALLOW_ZERO.test(facet.jitter_ns)&&BigInt(facet.jitter_ns)>BigInt(facet.period_ns))out.add('TIMING_JITTER_EXCEEDS_PERIOD','facets.timing.jitter_ns','jitter cannot exceed the period');
  }
  if(Object.hasOwn(facets,'delivery')){
   const facet=facets.delivery;
   if(Object.hasOwn(facet,'reliability')&&!ENUMS.reliability.has(facet.reliability))out.add('FACET_ENUM_INVALID','facets.delivery.reliability','reliability must be best_effort or reliable');
   if(Object.hasOwn(facet,'ordering')&&!ENUMS.ordering.has(facet.ordering))out.add('FACET_ENUM_INVALID','facets.delivery.ordering','ordering is not an admitted value');
   if(Object.hasOwn(facet,'overflow')&&!ENUMS.overflow.has(facet.overflow))out.add('FACET_ENUM_INVALID','facets.delivery.overflow','overflow is not an admitted value');
   if(Object.hasOwn(facet,'deduplication')&&!ENUMS.deduplication.has(facet.deduplication))out.add('FACET_ENUM_INVALID','facets.delivery.deduplication','deduplication is not an admitted value');
   const queue=boundedInteger(facet.queue_depth,{min:1}),history=boundedInteger(facet.history,{min:0});
   if(queue)out.add('QUANTITY_INVALID','facets.delivery.queue_depth',queue);
   if(history)out.add('QUANTITY_INVALID','facets.delivery.history',history);
   if(!queue&&!history&&facet.history>facet.queue_depth)out.add('DELIVERY_HISTORY_EXCEEDS_QUEUE','facets.delivery.history','history cannot exceed queue_depth');
  }
  if(Object.hasOwn(facets,'trust')){
   const facet=facets.trust;
   if(Object.hasOwn(facet,'identity')&&!ENUMS.identity.has(facet.identity))out.add('FACET_ENUM_INVALID','facets.trust.identity','identity must be local, mutual or federated');
   if(Object.hasOwn(facet,'revocation')&&!ENUMS.revocation.has(facet.revocation))out.add('FACET_ENUM_INVALID','facets.trust.revocation','revocation must be required or not_applicable');
   for(const key of ['integrity','confidentiality','audit'])if(Object.hasOwn(facet,key)&&typeof facet[key]!=='boolean')out.add('FACET_BOOLEAN_INVALID','facets.trust.'+key,key+' must be a boolean');
   if(Object.hasOwn(facet,'policy_ref')&&(typeof facet.policy_ref!=='string'||!facet.policy_ref.length||facet.policy_ref.length>BOUND.description))out.add('FACET_STRING_INVALID','facets.trust.policy_ref','a policy reference is 1..4096 characters');
  }
  if(Object.hasOwn(facets,'safety')){
   const facet=facets.safety;
   if(Object.hasOwn(facet,'assumptions')){
    if(!isList(facet.assumptions)||!facet.assumptions.length||facet.assumptions.length>128)out.add('FACET_LIST_INVALID','facets.safety.assumptions','assumptions is 1..128 strings');
    else facet.assumptions.forEach((item,index)=>{if(typeof item!=='string'||!item.length||item.length>BOUND.description)out.add('FACET_LIST_INVALID','facets.safety.assumptions['+index+']','an assumption is 1..4096 characters')});
   }
   for(const key of ['context','failure_response','evidence_ref'])if(Object.hasOwn(facet,key)&&!(typeof facet[key]==='string'&&facet[key].length&&facet[key].length<=BOUND.description))out.add('FACET_STRING_INVALID','facets.safety.'+key,key+' is 1..4096 characters');
  }
  if(Object.hasOwn(facets,'distribution')){
   const facet=facets.distribution;
   if(Object.hasOwn(facet,'scope')&&!ENUMS.scope.has(facet.scope))out.add('FACET_ENUM_INVALID','facets.distribution.scope','scope is not an admitted value');
   if(Object.hasOwn(facet,'connectivity')&&!ENUMS.connectivity.has(facet.connectivity))out.add('FACET_ENUM_INVALID','facets.distribution.connectivity','connectivity is not an admitted value');
   if(Object.hasOwn(facet,'discovery')&&!ENUMS.discovery.has(facet.discovery))out.add('FACET_ENUM_INVALID','facets.distribution.discovery','discovery is not an admitted value');
   if(Object.hasOwn(facet,'partition')&&!ENUMS.partition.has(facet.partition))out.add('FACET_ENUM_INVALID','facets.distribution.partition','partition is not an admitted value');
  }
  if(Object.hasOwn(facets,'adaptation')){
   const facet=facets.adaptation;
   if(Object.hasOwn(facet,'mode')&&!ENUMS.adaptationMode.has(facet.mode))out.add('FACET_ENUM_INVALID','facets.adaptation.mode','mode must be static or approved_only');
   if(Object.hasOwn(facet,'allowed_changes')){
    if(!isList(facet.allowed_changes)||facet.allowed_changes.length>4)out.add('FACET_LIST_INVALID','facets.adaptation.allowed_changes','allowed_changes is 0..4 tokens');
    else facet.allowed_changes.forEach((item,index)=>{if(!ENUMS.allowedChange.has(item))out.add('FACET_ENUM_INVALID','facets.adaptation.allowed_changes['+index+']','an allowed change must be provider, binding, resource or mode')});
    /* `validate()`: static means no changes, approved_only means at least one. */
    if(isList(facet.allowed_changes)&&typeof facet.mode==='string'&&ENUMS.adaptationMode.has(facet.mode)&&(facet.mode==='static')!==(facet.allowed_changes.length===0))out.add('ADAPTATION_MODE_CONFLICT','facets.adaptation','static must declare no change; approved_only must declare a permitted change');
   }
  }
  if(Object.hasOwn(facets,'agent')){
   const facet=facets.agent;
   if(Object.hasOwn(facet,'approval')&&!ENUMS.approval.has(facet.approval))out.add('FACET_ENUM_INVALID','facets.agent.approval','approval is not an admitted value');
   if(Object.hasOwn(facet,'exposed_members')){
    if(!isList(facet.exposed_members)||!facet.exposed_members.length||facet.exposed_members.length>128)out.add('FACET_LIST_INVALID','facets.agent.exposed_members','exposed_members is 1..128 names');
    else for(const name of facet.exposed_members){
     if(typeof name!=='string'||!NAME_RX.test(name))out.add('MEMBER_NAME_INVALID','facets.agent.exposed_members',JSON.stringify(name)+' is not a member name');
     else if(plain(members)&&!Object.hasOwn(members,name))out.add('AGENT_MEMBER_UNKNOWN','facets.agent.exposed_members','unknown member '+name);
     /* A read-only agent may not be handed a member that writes. */
     else if(facet.approval==='read_only'&&plain(members[name])&&String(members[name].effect??'read_only')!=='read_only')out.add('AGENT_EFFECTFUL_MEMBER_EXPOSED','facets.agent.approval','a read-only agent cannot expose an effectful member');
    }
   }
  }
  if(Object.hasOwn(facets,'compute')){
   const facet=facets.compute;
   if(Object.hasOwn(facet,'transfer')&&!ENUMS.transfer.has(facet.transfer))out.add('FACET_ENUM_INVALID','facets.compute.transfer','transfer is not an admitted value');
   if(Object.hasOwn(facet,'synchronization')&&!ENUMS.synchronization.has(facet.synchronization))out.add('FACET_ENUM_INVALID','facets.compute.synchronization','synchronization is not an admitted value');
   if(Object.hasOwn(facet,'lifetime')&&!ENUMS.lifetime.has(facet.lifetime))out.add('FACET_ENUM_INVALID','facets.compute.lifetime','lifetime is not an admitted value');
   if(Object.hasOwn(facet,'devices')){
    if(!isList(facet.devices)||!facet.devices.length||facet.devices.length>6)out.add('FACET_LIST_INVALID','facets.compute.devices','devices is 1..6 tokens');
    else facet.devices.forEach((item,index)=>{if(!ENUMS.device.has(item))out.add('FACET_ENUM_INVALID','facets.compute.devices['+index+']','a device must be cpu, gpu, npu, fpga, dsp or other')});
   }
   const reason=boundedInteger(facet.max_inflight,{min:1});
   if(Object.hasOwn(facet,'max_inflight')&&reason)out.add('QUANTITY_INVALID','facets.compute.max_inflight',reason);
   if(facet.transfer==='copied'&&facet.lifetime!=='copied')out.add('COMPUTE_TRANSFER_CONFLICT','facets.compute','a copied buffer requires a copied lifetime');
   if(facet.transfer!=='copied'&&(facet.synchronization==='none'||facet.lifetime==='copied'))out.add('COMPUTE_TRANSFER_CONFLICT','facets.compute','a borrowed or shared buffer requires explicit synchronisation and lifetime');
  }
  if(Object.hasOwn(facets,'robotics')){
   const facet=facets.robotics;
   if(Object.hasOwn(facet,'frames')){
    if(!isList(facet.frames)||!facet.frames.length||facet.frames.length>128)out.add('FACET_LIST_INVALID','facets.robotics.frames','frames is 1..128 names');
    else facet.frames.forEach((item,index)=>{if(typeof item!=='string'||!NAME_RX.test(item))out.add('FACET_LIST_INVALID','facets.robotics.frames['+index+']','a frame must be [A-Za-z][A-Za-z0-9_]*')});
    if(typeof facet.reference_frame==='string'&&isList(facet.frames)&&!facet.frames.includes(facet.reference_frame))out.add('ROBOTICS_FRAME_UNDECLARED','facets.robotics.reference_frame','the reference frame is undeclared');
   }
  }
  if(Object.hasOwn(facets,'simulation')){
   const facet=facets.simulation;
   if(Object.hasOwn(facet,'time_mode')&&!ENUMS.timeMode.has(facet.time_mode))out.add('FACET_ENUM_INVALID','facets.simulation.time_mode','time_mode must be virtual or real');
   if(Object.hasOwn(facet,'replay')&&!ENUMS.replay.has(facet.replay))out.add('FACET_ENUM_INVALID','facets.simulation.replay','replay is not an admitted value');
   /* `validate()`: a simulation facet needs a timing facet, and virtual time
      and a simulation clock must agree in BOTH directions. */
   if(typeof facet.time_mode==='string'&&ENUMS.timeMode.has(facet.time_mode)){
    if(!plain(facets.timing))out.add('SIMULATION_CLOCK_CONFLICT','facets.simulation.time_mode','a simulation facet requires a timing facet');
    else{
     const clock=plain(facets.timing.clock)?facets.timing.clock:null;
     const virtual=facet.time_mode==='virtual';
     const simulationClock=plain(clock)&&clock.kind==='simulation';
     if(virtual!==simulationClock)out.add('SIMULATION_CLOCK_CONFLICT','facets.simulation.time_mode','the simulation time mode and the timing clock must agree');
    }
   }
  }
  if(Object.hasOwn(facets,'ai')){
   const facet=facets.ai;
   if(Object.hasOwn(facet,'artifact_sha256')&&(typeof facet.artifact_sha256!=='string'||!HEX64.test(facet.artifact_sha256)))out.add('ARTIFACT_DIGEST_INVALID','facets.ai.artifact_sha256','an artifact digest must be 64 lower-case hexadecimal characters');
   for(const key of ['model_format','model_ref','model_version','intended_use','uncertainty','fallback'])if(Object.hasOwn(facet,key)&&!(typeof facet[key]==='string'&&facet[key].length&&facet[key].length<=BOUND.description))out.add('FACET_STRING_INVALID','facets.ai.'+key,key+' is 1..4096 characters');
  }
  if(Object.hasOwn(facets,'diagnostics'))for(const key of ['health_semantics','correlation','redaction_policy'])if(Object.hasOwn(facets.diagnostics,key)&&!(typeof facets.diagnostics[key]==='string'&&facets.diagnostics[key].length&&facets.diagnostics[key].length<=BOUND.description))out.add('FACET_STRING_INVALID','facets.diagnostics.'+key,key+' is 1..4096 characters');

  /* `state` is the one two-variant facet: stateless carries only a mode. */
  if(Object.hasOwn(facets,'state')){
   const facet=facets.state;
   if(!plain(facet))out.add('FACET_NOT_AN_OBJECT','facets.state','the state facet must be a mapping');
   else if(facet.mode==='stateless'){
    for(const key of Object.keys(facet))if(key!=='mode')out.add('FACET_UNKNOWN_KEY','facets.state.'+key,'a stateless facet admits only mode');
   }else if(facet.mode==='stateful'){
    const required=['mode','states','initial','system_events','transitions','persistence','recovery'];
    for(const key of Object.keys(facet))if(!required.includes(key))out.add('FACET_UNKNOWN_KEY','facets.state.'+key,'a stateful facet admits no such key');
    for(const key of required)if(!Object.hasOwn(facet,key))out.add('FACET_MISSING_KEY','facets.state.'+key,'a stateful facet requires '+key);
    if(Object.hasOwn(facet,'persistence')&&!ENUMS.persistence.has(facet.persistence))out.add('FACET_ENUM_INVALID','facets.state.persistence','persistence must be volatile or durable');
    if(Object.hasOwn(facet,'recovery')&&!ENUMS.recovery.has(facet.recovery))out.add('FACET_ENUM_INVALID','facets.state.recovery','recovery must be reset, restore or reconcile');
    const names=list=>isList(list)&&list.every(item=>typeof item==='string'&&NAME_RX.test(item)&&item.length<=BOUND.name);
    if(!names(facet.states)||!facet.states.length||facet.states.length>128)out.add('STATE_LIST_INVALID','facets.state.states','states is 1..128 unique names');
    else if(new Set(facet.states).size!==facet.states.length)out.add('STATE_DUPLICATE','facets.state.states','two states share a name');
    if(!names(facet.system_events)||facet.system_events.length>128)out.add('STATE_LIST_INVALID','facets.state.system_events','system_events is 0..128 unique names');
    if(!names([facet.initial].filter(value=>value!==undefined)))out.add('STATE_LIST_INVALID','facets.state.initial','an initial state must be a name');
    if(isList(facet.transitions)&&facet.transitions.length>512)out.add('STATE_LIST_INVALID','facets.state.transitions','at most 512 transitions are admitted');
    /* `validate()` resolves the machine against the members it can trigger. */
    if(isList(facet.states)&&names(facet.states)){
     const states=SET(facet.states);
     if(!states.has(facet.initial))out.add('STATE_INITIAL_UNKNOWN','facets.state.initial','the initial state is unknown');
     const memberNames=plain(members)?SET(Object.keys(members)):SET([]);
     if(isList(facet.system_events)&&names(facet.system_events)&&[...memberNames].some(name=>facet.system_events.includes(name)))out.add('STATE_EVENT_SHADOWS_MEMBER','facets.state.system_events','a system event shadows a member');
     const triggers=new Set([...memberNames,...(isList(facet.system_events)?facet.system_events:[])]);
     const seen=SET([]);
     for(const [index,transition] of (isList(facet.transitions)?facet.transitions:[]).entries()){
      const where='facets.state.transitions['+index+']';
      if(!plain(transition)){out.add('STATE_TRANSITION_INVALID',where,'a transition must be a mapping');continue}
      for(const key of Object.keys(transition))if(!['from','trigger','to'].includes(key))out.add('STATE_TRANSITION_UNKNOWN_KEY',where+'.'+key,'a transition admits no such key');
      for(const key of ['from','trigger','to'])if(!Object.hasOwn(transition,key))out.add('STATE_TRANSITION_MISSING_KEY',where+'.'+key,'a transition requires '+key);
      if(!states.has(transition.from)||!states.has(transition.to)||!triggers.has(transition.trigger))out.add('STATE_TRANSITION_UNKNOWN',where,'the transition names an unknown state or trigger');
      /* An optional member cannot be the only way a required transition fires. */
      else if(memberNames.has(transition.trigger)&&members[transition.trigger]?.availability==='optional')out.add('STATE_TRANSITION_OPTIONAL_TRIGGER',where,'an optional member cannot trigger a required state transition');
      const key=[transition.from,transition.trigger].join('\0');
      if(seen.has(key))out.add('STATE_TRANSITION_AMBIGUOUS',where,'two transitions share a source and trigger');
      seen.add(key);
     }
    }
   }else out.add('FACET_ENUM_INVALID','facets.state.mode','mode must be stateful or stateless');
  }
 }

 /* ---- member/facet obligations from `validate()` ---- */
 const effectOf=member=>String(member.effect??'read_only');
 const facetKeys=plain(facets)?SET(Object.keys(facets)):SET([]);
 if(plain(members))for(const [name,member] of Object.entries(members)){
  if(!plain(member))continue;
  const where='members.'+name;
  const effect=effectOf(member);
  if(member.kind==='property'){
   if(member.access==='read'&&Object.hasOwn(member,'effect')&&effect!=='read_only')out.add('PROPERTY_ACCESS_EFFECT_CONFLICT',where,'a read-only property cannot declare a write effect');
   if(member.access!=='read'&&effect==='read_only')out.add('PROPERTY_ACCESS_EFFECT_CONFLICT',where,'a writable property requires logical_write or a physical effect');
  }
  if(effect!=='read_only'&&!facetKeys.has('trust'))out.add('EFFECTFUL_MEMBER_REQUIRES_TRUST',where,'an effectful member requires an explicit trust facet');
  if(effect==='physical'&&(!facetKeys.has('safety')||!facetKeys.has('timing')))out.add('PHYSICAL_EFFECT_REQUIRES_FACETS',where,'a physical effect requires safety and timing facets');
  if((member.kind==='action'||member.execution==='async')&&!facetKeys.has('delivery'))out.add('ASYNC_MEMBER_REQUIRES_DELIVERY',where,'an asynchronous member requires a delivery facet');
  if(effect!=='read_only'&&plain(facets.trust)&&facets.trust.integrity!==true)out.add('EFFECTFUL_MEMBER_REQUIRES_INTEGRITY','facets.trust.integrity','an effectful member requires integrity');
 }

 /* ---- profiles, resolved against the passed-in document ---- */
 const declared=Object.hasOwn(contract,'profiles')?contract.profiles:[];
 if(!isList(declared)||declared.length>registry.size){out.add('PROFILES_INVALID','profiles','profiles must be a list of at most '+Object.keys(registry).length+' names')}
 else{
  if(new Set(declared).size!==declared.length)out.add('PROFILE_DUPLICATE','profiles','a profile may not be declared twice');
  for(const name of declared){
   if(!profileNames.has(name)){out.add('PROFILE_UNKNOWN','profiles',JSON.stringify(name)+' is not a profile of the supplied profiles document');continue}
   /* `profiles.<name>.required_facets` satisfaction, exactly as `validate()`
      computes it against the registry rather than against a local copy. */
   const spec=registry[name];
   const required=plain(spec)&&isList(spec.required_facets)?spec.required_facets:[];
   for(const facet of required)if(!facetKeys.has(facet))out.add('PROFILE_FACET_MISSING','profiles.'+name,'the '+name+' profile requires the '+facet+' facet, which is absent');
  }
  const names=SET(declared);
  if(names.has('stateful')&&names.has('stateless'))out.add('PROFILE_CONFLICT','profiles','stateful and stateless conflict');
  for(const [profile,mode] of [['stateful','stateful'],['stateless','stateless']])if(names.has(profile)&&plain(facets.state)&&facets.state.mode!==mode)out.add('PROFILE_STATE_CONFLICT','facets.state.mode','the '+profile+' profile requires mode '+mode);
  if(names.has('streaming')&&plain(members)&&!Object.values(members).some(member=>plain(member)&&member.kind==='stream'))out.add('PROFILE_MEMBER_KIND_MISSING','profiles.streaming','streaming requires a stream member');
  if(names.has('embedded')&&plain(facets.resource)&&facets.resource.allocation==='dynamic')out.add('EMBEDDED_ALLOCATION_CONFLICT','facets.resource.allocation','embedded requires static or bounded allocation');
  if(names.has('secure')&&plain(facets.trust)&&(facets.trust.integrity!==true||facets.trust.revocation!=='required'))out.add('SECURE_TRUST_CONFLICT','facets.trust','the secure profile requires integrity and required revocation');
  const timing=plain(facets.timing)?facets.timing:null;
  if(timing&&timing.class==='best_effort'&&(names.has('realtime')||names.has('safety')||(plain(members)&&Object.values(members).some(member=>plain(member)&&effectOf(member)==='physical'))))out.add('TIMING_CLASS_CONFLICT','facets.timing.class','best effort is not admissible for realtime, safety or a physical effect');
  if(timing&&timing.class==='hard'&&plain(facets.distribution)){
   const distribution=facets.distribution;
   if(distribution.discovery==='dynamic')out.add('HARD_REALTIME_DISCOVERY_CONFLICT','facets.distribution.discovery','dynamic discovery is forbidden on a hard real-time contract');
   if((distribution.connectivity==='intermittent'||distribution.connectivity==='offline')&&distribution.partition!=='local_fallback')out.add('HARD_REALTIME_PARTITION_CONFLICT','facets.distribution.partition','hard real-time intermittent or offline connectivity requires local fallback');
  }
 }

 /* ---- extensions: information is data, a mandate is a refusal ---- */
 const extensions=Object.hasOwn(contract,'extensions')?contract.extensions:{};
 if(!plain(extensions)||Object.keys(extensions).length>32)out.add('EXTENSIONS_INVALID','extensions','extensions must be a mapping of at most 32 entries');
 else for(const name of Object.keys(extensions)){
  if(!ID_RX.test(name)||name.length>BOUND.id)out.add('EXTENSION_NAME_INVALID','extensions.'+name,'an extension namespace must be a reverse-domain name');
 }
 const requiredExtensions=Object.hasOwn(contract,'required_extensions')?contract.required_extensions:{};
 if(!plain(requiredExtensions)||Object.keys(requiredExtensions).length>32)out.add('REQUIRED_EXTENSIONS_INVALID','required_extensions','required_extensions must be a mapping of at most 32 entries');
 else{
  for(const [name,entry] of Object.entries(requiredExtensions)){
   const where='required_extensions.'+name;
   if(!ID_RX.test(name)||name.length>BOUND.id)out.add('EXTENSION_NAME_INVALID',where,'a mandatory extension namespace must be a reverse-domain name');
   if(!plain(entry)){out.add('REQUIRED_EXTENSION_ENTRY_INVALID',where,'a mandatory extension needs a specification and a scope');continue}
   for(const key of Object.keys(entry))if(!['specification','scope'].includes(key))out.add('REQUIRED_EXTENSION_UNKNOWN_KEY',where+'.'+key,'a mandatory extension entry admits no such key');
   for(const key of ['specification','scope'])if(!Object.hasOwn(entry,key))out.add('REQUIRED_EXTENSION_MISSING_KEY',where+'.'+key,'a mandatory extension entry requires '+key);
   if(typeof entry.scope!=='string'||!entry.scope.length||entry.scope.length>BOUND.description)out.add('REQUIRED_EXTENSION_SCOPE_INVALID',where+'.scope','a scope is 1..4096 characters');
   if(plain(entry.specification)){
    for(const key of Object.keys(entry.specification))if(!['uri','version','sha256'].includes(key))out.add('ARTIFACT_UNKNOWN_KEY',where+'.specification.'+key,'an artifact reference admits no such key');
    for(const key of ['uri','version','sha256'])if(!Object.hasOwn(entry.specification,key))out.add('ARTIFACT_MISSING_KEY',where+'.specification.'+key,'an artifact reference requires '+key);
   }else if(Object.hasOwn(entry,'specification'))out.add('ARTIFACT_INVALID',where+'.specification','a specification must be an artifact reference');
   /* The candidate checker admits no external mandatory extension: OAIF's own
      rule, verbatim. Unknown mandatory semantics must fail closed, so every
      entry is refused and nothing about it is assumed. */
   out.add('UNSUPPORTED_REQUIRED_EXTENSION',where,'the candidate admits no mandatory external extension; semantics are NOT_ASSESSED');
  }
  if(plain(extensions)&&Object.keys(requiredExtensions).some(name=>!Object.hasOwn(extensions,name)))out.add('REQUIRED_EXTENSION_HAS_NO_DATA','required_extensions','a mandatory extension must have corresponding extension data');
 }

 /* One pass over the whole tree for the rule that is really about the canonical
    form: a non-integer JSON number cannot be an exact quantity anywhere. */
 (function exactness(value,path){
  if(typeof value==='number'&&!Number.isInteger(value))out.add('QUANTITY_NON_INTEGER',path,'a non-integer JSON number is never an exact quantity; OAIF spells exact values as strings');
  else if(typeof value==='number'&&Object.is(value,-0))out.add('QUANTITY_NON_CANONICAL',path,'-0 is not a canonical exact value');
  else if(isList(value))value.forEach((item,index)=>exactness(item,path+'['+index+']'));
  else if(plain(value))for(const [key,nested] of Object.entries(value))exactness(nested,path+'.'+key);
 })(contract,'$');

 return out.build();
}

/** True when `code` appears in a report. Kept for tests and for the model. */
export const reportHasFinding=(report,code)=>Array.isArray(report?.findings)&&report.findings.some(finding=>finding.code===code);
/** The findings that decide `ok`, which is all of them: there are no notes. */
export const codesOf=report=>report.findings.map(finding=>finding.code);
