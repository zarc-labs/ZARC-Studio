/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Offline admission of an OAIF declaration the user selected locally.

   WHY THIS MODULE EXISTS. The review panel has to tell a normative declaration apart from a review
   record and then show what the declaration states. Telling them apart is a dialect decision, and a
   dialect decision belongs to the release, not to a Studio-side paraphrase of one. So every rule
   below is READ from `studio/oaif5-authority.mjs`: the format token, the ingress ceilings, the
   member-kind, member-availability, member-access, profile, element, primitive and named-type
   vocabularies, the reference-graph path limit, and the two grammar documents themselves — which the
   carrier carries as PINNED UPSTREAM BYTES, so the rules the panel enforces are the release's own
   text rather than a subset someone found convenient. `tools/oaif5-authority.mjs` is the only writer
   of that carrier; nothing here reads a filesystem, a checkout or a network, because the `studio`
   layer is refused all three (architecture/boundaries.json).

   WHAT A REFUSAL DOES. Each refusal names the field it refused, the expectation it refused against,
   and a stable `type` a test or a panel can branch on without matching prose. The prose is carried
   too: the message the release's own engine produces for a read failure is reproduced verbatim
   inside the refusal's reason, because that text is part of the read contract.

   WHAT IS NOT CLAIMED HERE, stated where a reader would otherwise assume it:
     * This is admission of a DECLARATION, not execution of a contract. No value document is scored,
       no range endpoint is compared, no unit is converted, no binding is resolved, no provider runs.
       `specification/core.md` §3 makes the endpoint arithmetic a property of the reference tool, and
       `schemas/value.schema.json` says of itself that it "resolves no type reference and applies no
       range or size rule declared by a contract". Studio repeats that limit instead of crossing it.
     * A structural check is not a rights clearance, a review, or an authorization: `consumer_cutover`
       and `qualification` are the carrier's own standing statuses, imported rather than restated.
     * The closed keyword set below is enforced, not tolerated: a grammar document that starts using a
       keyword this evaluator does not implement is refused as `GRAMMAR_KEYWORD` instead of having
       that constraint silently ignored. */
import {
  CARRIER_CONSUMER_CUTOVER, CARRIER_QUALIFICATION, CARRIER_REFUSALS, OAIF_AUTHORITY, OAIF_CARRIER_PINS, payload,
} from './oaif5-authority.mjs';
import {
  OaifRefusal, canonicalBytes, decodeSourceBytes, encodeCanonical, parseStrictJson, sha256Hex,
} from '../core/oaif-canonical.mjs';

/** The one dialect this module admits, read from the carrier's copy of the release's own grammar. */
export const OAIF_FORMAT = OAIF_AUTHORITY.interface_format;
/** What a successful pass here does and does not establish. */
export const ADMISSION_SCOPE = 'OFFLINE_DECLARATION_ADMISSION_ONLY';
/** The pointer this module uses to find the primitive-or-local type-name position in the grammar. */
const TYPE_REF_POINTER = '#/$defs/typeRef';

/** A declaration this module will not admit. `type` is the machine-readable class, `field` the
    document position that earned it, `reason` the expectation plus any carried upstream text. */
export class Oaif5Refusal extends Error {
  constructor(type, field, reason) {
    super((field ? field + ': ' : '') + reason);
    this.name = 'Oaif5Refusal';
    this.type = type;
    this.field = field ?? null;
    this.stage = 'declaration-admission';
  }
}

function refuse(type, field, reason) {
  throw new Oaif5Refusal(type, field, reason);
}

const messageOf = (error) => (error instanceof Error ? error.message : String(error));
const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The document position a refusal names: the grammar's own path form, without its root marker. */
const fieldOf = (path) => (path.startsWith('$.') ? path.slice(2) : path === '$' ? 'document' : path);

/* ------------------------------------------------------------------ carried grammar */

/** The keywords this evaluator implements. A keyword outside this list and outside the annotation set
    below is a refusal, never an ignored constraint. */
const ENFORCED_KEYWORDS = Object.freeze([
  'type', 'enum', 'const', 'properties', 'required', 'additionalProperties', 'propertyNames',
  'minProperties', 'maxProperties', 'items', 'minItems', 'maxItems', 'uniqueItems',
  'minLength', 'maxLength', 'pattern', 'minimum', 'maximum', 'oneOf', 'allOf', 'if', 'then', '$ref',
]);
/** Keywords that document a schema without constraining an instance, so dropping them is honest. */
const ANNOTATION_KEYWORDS = Object.freeze([
  '$schema', '$id', '$comment', '$defs', 'title', 'description', 'default', 'examples', 'deprecated',
  'x-oaif-grammar-identity', 'x-oaif-normative-status',
]);
/** The schema positions a subschema can appear at, so a PROPERTY NAMED `items` is never mistaken for
    the keyword — the same distinction `contracts/schema-subset.mjs` draws for the ZARC package. */
const DIRECT_SUBSCHEMAS = Object.freeze(['additionalProperties', 'items', 'propertyNames', 'if', 'then']);
const SUBSCHEMA_MAPS = Object.freeze(['properties', '$defs']);
const SUBSCHEMA_ARRAYS = Object.freeze(['oneOf', 'allOf']);

const GRAMMAR_KEYWORDS = new Set([...ENFORCED_KEYWORDS, ...ANNOTATION_KEYWORDS]);

/** Walk a grammar document once and refuse any keyword outside the closed set, plus any subschema
    position the walk would otherwise not reach. Runs before validation, so a grammar this evaluator
    could only partly honour never produces a confident pass. */
function checkGrammar(node, where, root) {
  if (typeof node === 'boolean') return;
  if (!isPlainObject(node)) refuse('GRAMMAR_SHAPE', where, 'a grammar position is neither an object nor a boolean');
  const foreign = Object.keys(node).filter((key) => !GRAMMAR_KEYWORDS.has(key)).sort();
  if (foreign.length) {
    refuse('GRAMMAR_KEYWORD', where, 'the grammar uses ' + foreign.join(', ') + ', which this admission does not enforce; '
      + 'refusing rather than ignoring an unsupported constraint');
  }
  if (Object.hasOwn(node, '$ref')) {
    const ref = node.$ref;
    if (typeof ref !== 'string' || !ref.startsWith('#/')) {
      refuse('GRAMMAR_REF', where, 'only a local #/ pointer is supported, got ' + String(ref));
    }
    if (resolvePointer(root, ref) === undefined) refuse('GRAMMAR_REF', where, 'the grammar points at a position it does not define: ' + ref);
    return;
  }
  for (const key of DIRECT_SUBSCHEMAS) if (Object.hasOwn(node, key)) checkGrammar(node[key], where + '/' + key, root);
  for (const key of SUBSCHEMA_MAPS) {
    if (!Object.hasOwn(node, key)) continue;
    for (const [name, child] of Object.entries(node[key])) checkGrammar(child, where + '/' + key + '/' + name, root);
  }
  for (const key of SUBSCHEMA_ARRAYS) {
    if (!Object.hasOwn(node, key)) continue;
    if (!Array.isArray(node[key]) || !node[key].length) {
      refuse('GRAMMAR_SHAPE', where + '/' + key, 'expected a non-empty array of subschemas');
    }
    node[key].forEach((child, index) => checkGrammar(child, where + '/' + key + '/' + index, root));
  }
}

/** Resolve a local JSON pointer inside one grammar document. Returns undefined when absent. */
function resolvePointer(root, ref) {
  let node = root;
  for (let token of ref.slice(2).split('/')) {
    token = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!(isPlainObject(node) && Object.hasOwn(node, token))) return undefined;
    node = node[token];
  }
  return node;
}

/* The grammars are parsed once per page load and cached: they are pinned bytes, so re-parsing them
   for every document a reader drags in would cost a parse and prove nothing extra — the carrier's own
   digest check (`checkCarrierPins`) is what proves the bytes, and tests/oaif5-conformance.test.mjs
   runs it against every payload. */
const GRAMMAR_CACHE = new Map();

function carriedGrammar(payloadName) {
  if (GRAMMAR_CACHE.has(payloadName)) return GRAMMAR_CACHE.get(payloadName);
  const pin = Object.hasOwn(OAIF_CARRIER_PINS, payloadName) ? OAIF_CARRIER_PINS[payloadName] : null;
  const body = payload(payloadName);
  if (typeof body !== 'string' || !pin) {
    refuse('GRAMMAR_UNAVAILABLE', payloadName, 'the carrier ships no payload with this name, so no rule can be read');
  }
  let schema;
  try {
    schema = JSON.parse(body);
  } catch (error) {
    refuse('GRAMMAR_UNPARSEABLE', payloadName, 'the carried grammar bytes do not parse: ' + messageOf(error));
  }
  if (!isPlainObject(schema)) refuse('GRAMMAR_SHAPE', payloadName, 'the carried grammar is not an object');
  checkGrammar(schema, payloadName, schema);
  const held = Object.freeze({schema, pin});
  GRAMMAR_CACHE.set(payloadName, held);
  return held;
}

/** The payload id of one carried grammar, looked up in the authority's own list by the vendored file
    it came from, so this module types a document name rather than a payload id or a digest. */
function grammarPayload(suffix, label) {
  const row = (OAIF_AUTHORITY.declaration_grammars ?? []).find((entry) => String(entry.origin_path).endsWith(suffix));
  if (!row) refuse('GRAMMAR_UNAVAILABLE', 'declaration_grammars', 'the carrier declares no ' + label + ' grammar ending ' + suffix);
  return row.payload;
}

const INTERFACE_GRAMMAR = grammarPayload('interface.schema.json', 'declaration');
const VALUE_GRAMMAR = grammarPayload('value.schema.json', 'value-envelope');

/* ------------------------------------------------------------------ instance validation */

const PATTERN_CACHE = new Map();
function patternOf(source) {
  if (PATTERN_CACHE.has(source)) return PATTERN_CACHE.get(source);
  let compiled;
  try {
    compiled = new RegExp(source);
  } catch (error) {
    refuse('GRAMMAR_PATTERN', 'pattern', 'the grammar declares a pattern this runtime cannot compile: ' + messageOf(error));
  }
  PATTERN_CACHE.set(source, compiled);
  return compiled;
}

/** The JSON type name a `type` keyword tests for. An integral number is `integer`, and `number`
    accepts both, which is what the grammar's `type: ["integer"]` positions rely on. */
function jsonType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'string') return 'string';
  return typeof value;
}

function matchesType(value, expected) {
  const actual = jsonType(value);
  if (expected === 'number') return actual === 'integer' || actual === 'number';
  return actual === expected;
}

/** Structural identity for `const`, `enum` and `uniqueItems`. An OBJECT compares through the
    release's own canonicaliser — imported from the single canonicaliser, never paraphrased — so two
    spellings of one key set cannot look different. A scalar or an array has no key order to settle,
    so its JSON form is the identity; `encodeCanonical` refuses both of those as top-level documents,
    which is a statement about documents, not about values. */
function identityOf(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(identityOf).join(',') + ']';
  return encodeCanonical(value);
}

/**
 * Validate one instance position against one grammar node.
 *
 * Failures are collected as structured records — the path, the keyword that bound it, the `$defs`
 * entry the position came from — because a refusal has to name a field, and a list of prose errors
 * cannot be mapped back to a rule. `typeRefs` accumulates every string the grammar places at a
 * type-reference position, which is how the reference pass below learns where the references are
 * without this module keeping its own list of which fields hold one.
 */
function validateNode(value, schema, context, path, errors, typeRefs) {
  if (schema === true) return;
  if (schema === false) return void errors.push({path, keyword: 'false', ref: context.ref, message: 'the grammar permits nothing at this position'});
  if (Object.hasOwn(schema, '$ref')) {
    const ref = schema.$ref;
    if (ref === TYPE_REF_POINTER && typeof value === 'string') typeRefs.push({path, value});
    return void validateNode(value, resolvePointer(context.root, ref),
      {root: context.root, ref: ref.startsWith('#/$defs/') ? ref.slice(8) : context.ref}, path, errors, typeRefs);
  }
  if (Object.hasOwn(schema, 'type')) {
    const expected = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!expected.some((item) => matchesType(value, item))) {
      errors.push({path, keyword: 'type', ref: context.ref, message: 'expected ' + expected.join(' or ') + ', got ' + jsonType(value)});
    }
  }
  if (Object.hasOwn(schema, 'const') && identityOf(value) !== identityOf(schema.const)) {
    errors.push({path, keyword: 'const', ref: context.ref, message: 'expected the one value the grammar declares: ' + identityOf(schema.const)});
  }
  if (Object.hasOwn(schema, 'enum')) {
    const taken = identityOf(value);
    if (!schema.enum.some((item) => identityOf(item) === taken)) {
      errors.push({path, keyword: 'enum', ref: context.ref, message: 'not one of the ' + schema.enum.length
        + ' values the grammar declares [' + schema.enum.map((item) => JSON.stringify(item)).join(', ') + ']'});
    }
  }
  if (typeof value === 'string') {
    if (Object.hasOwn(schema, 'minLength') && value.length < schema.minLength) {
      errors.push({path, keyword: 'minLength', ref: context.ref, message: 'shorter than the declared ' + schema.minLength + ' characters'});
    }
    if (Object.hasOwn(schema, 'maxLength') && value.length > schema.maxLength) {
      errors.push({path, keyword: 'maxLength', ref: context.ref, message: 'longer than the declared ' + schema.maxLength + ' characters'});
    }
    if (Object.hasOwn(schema, 'pattern') && !patternOf(schema.pattern).test(value)) {
      errors.push({path, keyword: 'pattern', ref: context.ref, message: 'does not match the declared syntax ' + schema.pattern});
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Object.hasOwn(schema, 'minimum') && value < schema.minimum) {
      errors.push({path, keyword: 'minimum', ref: context.ref, message: 'below the declared floor ' + schema.minimum});
    }
    if (Object.hasOwn(schema, 'maximum') && value > schema.maximum) {
      errors.push({path, keyword: 'maximum', ref: context.ref, message: 'above the declared ceiling ' + schema.maximum});
    }
  }
  if (Array.isArray(value)) {
    if (Object.hasOwn(schema, 'minItems') && value.length < schema.minItems) {
      errors.push({path, keyword: 'minItems', ref: context.ref, message: 'fewer than the declared ' + schema.minItems + ' items'});
    }
    if (Object.hasOwn(schema, 'maxItems') && value.length > schema.maxItems) {
      errors.push({path, keyword: 'maxItems', ref: context.ref, message: 'more than the declared ' + schema.maxItems + ' items'});
    }
    if (schema.uniqueItems) {
      const seen = value.map(identityOf);
      if (new Set(seen).size !== seen.length) errors.push({path, keyword: 'uniqueItems', ref: context.ref, message: 'items are not unique'});
    }
    if (Object.hasOwn(schema, 'items')) {
      value.forEach((item, index) => validateNode(item, schema.items, context, path + '[' + index + ']', errors, typeRefs));
    }
  }
  if (isPlainObject(value)) {
    const declaredProperties = isPlainObject(schema.properties) ? schema.properties : {};
    if (Object.hasOwn(schema, 'minProperties') && Object.keys(value).length < schema.minProperties) {
      errors.push({path, keyword: 'minProperties', ref: context.ref, message: 'fewer than the declared ' + schema.minProperties + ' entries'});
    }
    if (Object.hasOwn(schema, 'maxProperties') && Object.keys(value).length > schema.maxProperties) {
      errors.push({path, keyword: 'maxProperties', ref: context.ref, message: 'more than the declared ' + schema.maxProperties + ' entries'});
    }
    for (const name of schema.required ?? []) {
      if (!Object.hasOwn(value, name)) {
        errors.push({path: path + '.' + name, keyword: 'required', ref: context.ref,
          message: 'the grammar declares this field required'});
      }
    }
    if (Object.hasOwn(schema, 'propertyNames')) {
      for (const name of Object.keys(value)) {
        validateNode(name, schema.propertyNames, context, path + '.' + name, errors, []);
      }
    }
    const additional = Object.hasOwn(schema, 'additionalProperties') ? schema.additionalProperties : true;
    for (const [name, item] of Object.entries(value)) {
      if (Object.hasOwn(declaredProperties, name)) {
        validateNode(item, declaredProperties[name], context, path + '.' + name, errors, typeRefs);
      } else if (additional === false) {
        errors.push({path: path + '.' + name, keyword: 'additionalProperties', ref: context.ref,
          message: 'the grammar declares no field ' + JSON.stringify(name) + ' here; it declares '
            + (Object.keys(declaredProperties).join(', ') || 'no fields at all')});
      } else if (isPlainObject(additional) || typeof additional === 'boolean') {
        validateNode(item, additional, context, path + '.' + name, errors, typeRefs);
      }
    }
  }
  /* A branch of allOf/oneOf and the two halves of if/then describe the SAME position, so they are
     validated at the same path: a refusal has to name `members.pump.range`, not the branch index it
     was discovered under. */
  for (const key of SUBSCHEMA_ARRAYS) {
    if (!Object.hasOwn(schema, key)) continue;
    if (key === 'allOf') {
      for (const branch of schema.allOf) validateNode(value, branch, context, path, errors, typeRefs);
      continue;
    }
    const matched = [];
    for (const branch of schema.oneOf) {
      const local = [];
      const refs = [];
      validateNode(value, branch, context, path, local, refs);
      if (!local.length) matched.push(refs);
    }
    if (matched.length !== 1) {
      errors.push({path, keyword: 'oneOf', ref: context.ref, message: 'the grammar declares ' + schema.oneOf.length
        + ' alternatives here and ' + matched.length + ' matched'});
    }
    for (const refs of matched) typeRefs.push(...refs);
  }
  if (Object.hasOwn(schema, 'if')) {
    const probe = [];
    validateNode(value, schema.if, {root: context.root, ref: 'if'}, path, probe, []);
    if (!probe.length && Object.hasOwn(schema, 'then')) validateNode(value, schema.then, {root: context.root, ref: 'then'}, path, errors, typeRefs);
  }
}

/* ------------------------------------------------------------------ refusal classes */

/** The refusal a grammar failure earns. Most classes come from the KEYWORD that bound the position,
    because that is the honest name of what went wrong: a missing field, an unexpected field, an
    out-of-bounds count. A few positions carry a rule the keyword alone cannot express — a unit code
    that fails a pattern is not "invalid syntax", it is not a unit — and those are named by the
    `$defs` entry the position was reached through, which is what the validator threads along. */
const KEYWORD_REFUSALS = Object.freeze({
  type: 'WRONG_JSON_TYPE',
  required: 'MISSING_REQUIRED_FIELD',
  propertyNames: 'INVALID_IDENTIFIER',
  additionalProperties: 'UNKNOWN_FIELD',
  enum: 'OUTSIDE_DECLARED_VOCABULARY',
  const: 'UNDECLARED_CONSTANT',
  pattern: 'INVALID_SYNTAX',
  minLength: 'OUT_OF_DECLARED_BOUNDS',
  maxLength: 'OUT_OF_DECLARED_BOUNDS',
  minItems: 'OUT_OF_DECLARED_BOUNDS',
  maxItems: 'OUT_OF_DECLARED_BOUNDS',
  minProperties: 'OUT_OF_DECLARED_BOUNDS',
  maxProperties: 'OUT_OF_DECLARED_BOUNDS',
  minimum: 'OUT_OF_DECLARED_BOUNDS',
  maximum: 'OUT_OF_DECLARED_BOUNDS',
  uniqueItems: 'DUPLICATE_ENTRY',
  oneOf: 'NO_DECLARED_FORM',
  allOf: 'UNSATISFIED_CONDITION',
  then: 'MISSING_REQUIRED_FIELD',
  false: 'GRAMMAR_REFUSAL',
});
/** `<def the position was reached through>/<keyword>` pairs where the release is naming a thing, not
    just a shape. Every entry here is a rule the carried grammar states, not one this module infers. */
const NAMED_REFUSALS = Object.freeze({
  'name/pattern': 'INVALID_IDENTIFIER',
  'name/type': 'INVALID_IDENTIFIER',
  'name/minLength': 'INVALID_IDENTIFIER',
  'name/maxLength': 'INVALID_IDENTIFIER',
  'typeRef/pattern': 'INVALID_TYPE_SYNTAX',
  'typeRef/type': 'INVALID_TYPE_SYNTAX',
  'typeRef/minLength': 'INVALID_TYPE_SYNTAX',
  'typeRef/maxLength': 'INVALID_TYPE_SYNTAX',
  'unit/pattern': 'INVALID_UNIT',
  'unit/type': 'INVALID_UNIT',
  'exactEndpoint/pattern': 'INVALID_RANGE_ENDPOINT',
  'outcome/enum': 'UNKNOWN_OUTCOME',
  'namedType/oneOf': 'INVALID_TYPE_FORM',
  /* Not UNKNOWN_MEMBER_KIND: the vocabulary gate above refuses a kind the release does not declare
     before any grammar position is read, so a member that reaches this alternative set with a known
     kind and still matches none of them has a bad SHAPE, and naming the kind would mispoint it. */
  'member/oneOf': 'INVALID_MEMBER_SHAPE',
  'facets/type': 'INVALID_FACET',
});

function refusalClass(error) {
  const path = error.path;
  if (path === '$.format' && (error.keyword === 'const' || error.keyword === 'enum')) return 'UNSUPPORTED_FORMAT';
  if (path.endsWith('.kind') && (error.keyword === 'const' || error.keyword === 'oneOf')) return 'UNKNOWN_MEMBER_KIND';
  if (path.endsWith('.access') && error.keyword === 'const') return 'UNKNOWN_MEMBER_ACCESS';
  if (path.startsWith('$.profiles') && error.keyword === 'enum') return 'UNKNOWN_PROFILE';
  const named = error.ref ? NAMED_REFUSALS[error.ref + '/' + error.keyword] : undefined;
  if (named) return named;
  return KEYWORD_REFUSALS[error.keyword] ?? 'DECLARATION_STRUCTURE';
}

/* ------------------------------------------------------------------ vocabulary pre-gates */

/** Five rules the carrier holds as VOCABULARIES rather than only as grammar nodes. Checking them
    before the structural pass costs nothing and buys the precise refusal: an unknown member kind
    reports the declared kind list, where the grammar alone would report that no alternative matched.
    The structural pass enforces the same rules again afterwards, so nothing depends on the order. */
function vocabularyGates(doc) {
  if (!Object.hasOwn(doc, 'format')) {
    refuse('MISSING_REQUIRED_FIELD', 'format', 'a declaration must state the dialect it is written in; this release states '
      + OAIF_FORMAT);
  }
  if (doc.format !== OAIF_FORMAT) {
    refuse('UNSUPPORTED_FORMAT', 'format', 'the declaration states format ' + JSON.stringify(doc.format)
      + ', which this release does not admit; the pinned grammar declares ' + OAIF_FORMAT
      + ' and no other dialect is read, converted or downgraded');
  }
  const kinds = OAIF_AUTHORITY.member_kinds;
  for (const [name, member] of Object.entries(isPlainObject(doc.members) ? doc.members : {})) {
    if (!isPlainObject(member)) continue;
    if (typeof member.kind === 'string' && !kinds.includes(member.kind)) {
      refuse('UNKNOWN_MEMBER_KIND', 'members.' + name + '.kind', JSON.stringify(member.kind)
        + ' is not a member kind this release declares; it declares ' + kinds.join(', '));
    }
    if (typeof member.access === 'string' && !OAIF_AUTHORITY.member_access.includes(member.access)) {
      refuse('UNKNOWN_MEMBER_ACCESS', 'members.' + name + '.access', JSON.stringify(member.access)
        + ' is not an access this release declares; it declares ' + OAIF_AUTHORITY.member_access.join(', ')
        + ' (a runtime may offer writes; that is the runtime\'s claim, not this document\'s)');
    }
    if (member.availability !== undefined && !OAIF_AUTHORITY.member_availability.includes(member.availability)) {
      refuse('UNKNOWN_MEMBER_AVAILABILITY', 'members.' + name + '.availability', JSON.stringify(member.availability)
        + ' is not an availability this release declares; it declares ' + OAIF_AUTHORITY.member_availability.join(', '));
    }
  }
  if (Array.isArray(doc.profiles)) {
    const declared = new Set(OAIF_AUTHORITY.profiles);
    for (const [index, profile] of doc.profiles.entries()) {
      if (typeof profile === 'string' && !declared.has(profile)) {
        refuse('UNKNOWN_PROFILE', 'profiles[' + index + ']', JSON.stringify(profile)
          + ' is not a profile this release declares; it declares ' + OAIF_AUTHORITY.profiles.join(', '));
      }
    }
  }
}

/* ------------------------------------------------------------------ reference pass */

/**
 * The rules `specification/core.md` §3 states in prose that no structural grammar can express:
 * a reference is a primitive name or a local name in `types`, primitive names are reserved, and the
 * named-type graph is acyclic and bounded. Which positions hold a reference is NOT listed here — the
 * grammar pass collected them by resolving `$defs/typeRef`, so a release that moves a reference
 * changes what is checked instead of leaving a stale field list behind.
 */
function referencePass(doc, typeRefs) {
  const primitives = new Set(OAIF_AUTHORITY.primitive_types);
  const declared = new Set(Object.keys(isPlainObject(doc.types) ? doc.types : {}));
  for (const name of declared) {
    if (primitives.has(name)) {
      refuse('RESERVED_TYPE_NAME', 'types.' + name, 'core.md §3 reserves the primitive names, and this declaration re-declares '
        + name + ' as a named type');
    }
  }
  const dangling = [];
  const children = new Map();
  for (const entry of typeRefs) {
    if (primitives.has(entry.value) || declared.has(entry.value)) {
      const local = /^types\.([^.]+)\./.exec(fieldOf(entry.path));
      if (local && declared.has(entry.value)) {
        if (!children.has(local[1])) children.set(local[1], new Set());
        children.get(local[1]).add(entry.value);
      }
      continue;
    }
    if (!dangling.some((seen) => seen.path === entry.path && seen.value === entry.value)) dangling.push(entry);
  }
  if (dangling.length) {
    const first = dangling[0];
    refuse('DANGLING_TYPE_REFERENCE', fieldOf(first.path), JSON.stringify(first.value)
      + ' resolves to nothing: it is neither a primitive this release declares nor a name in types, and core.md §3 refuses a dangling reference');
  }
  const limit = OAIF_AUTHORITY.named_type_path_limit.nodes;
  const limitSource = OAIF_AUTHORITY.named_type_path_limit.source;
  const heights = new Map();
  const visit = (name, active) => {
    if (active.has(name)) {
      refuse('RECURSIVE_TYPE_REFERENCE', 'types.' + name, 'core.md §3 requires an acyclic type graph; '
        + [...active, name].join(' -> ') + ' closes a cycle');
    }
    if (heights.has(name)) return heights.get(name);
    const deeper = new Set(active).add(name);
    let height = 0;
    for (const child of children.get(name) ?? []) height = Math.max(height, visit(child, deeper));
    if (height + 1 > limit) {
      refuse('TYPE_GRAPH_TOO_DEEP', 'types.' + name, 'the named-type path through ' + name + ' is ' + (height + 1)
        + ' nodes; ' + limitSource + ' limits it to ' + limit);
    }
    heights.set(name, height + 1);
    return height + 1;
  };
  for (const name of declared) visit(name, new Set());
}

/* ------------------------------------------------------------------ member projection */

/** The typed roles one member declares, as the grammar says which fields carry a type: a field whose
    schema is `$defs/typeRef` is a typed position, and an object whose `additionalProperties` is one
    is a MAP of typed positions (the release's `errors`). No role name is typed into this file. */
function rolesOf(schema, member) {
  const variant = (schema.$defs?.member?.oneOf ?? []).find((row) => row?.properties?.kind?.const === member.kind);
  if (!variant) return {};
  const roles = {};
  for (const [field, sub] of Object.entries(isPlainObject(variant.properties) ? variant.properties : {})) {
    if (!isPlainObject(sub)) continue;
    if (sub.$ref === TYPE_REF_POINTER) {
      if (typeof member[field] === 'string') roles[field] = member[field];
      continue;
    }
    if (sub.type === 'object' && isPlainObject(sub.additionalProperties) && sub.additionalProperties.$ref === TYPE_REF_POINTER) {
      for (const [key, value] of Object.entries(isPlainObject(member[field]) ? member[field] : {})) {
        if (typeof value === 'string') roles[field + ':' + key] = value;
      }
    }
  }
  return roles;
}

/** `availability` is optional in this grammar and the release declares no default for it, so an
    absent one stays absent: core.md §3 says absence implies neither a default nor null. */
const availabilityOf = (member) => (Object.hasOwn(member, 'availability') ? member.availability : 'UNDECLARED');

/* ------------------------------------------------------------------ admission entry point */

/**
 * Admit a user-supplied declaration: bytes in, projection out.
 *
 * The `sourceSha256` option is the pin the reader was handed separately. When it is present the
 * bytes MUST hash to it, exactly and in lowercase hex, before the document is read as anything; a
 * pin that is absent skips the check and the result says so, because "verified against the supplied
 * digest" and "not supplied" are different statements and the panel must not conflate them.
 */
export async function openOaifContract(source, {sourceSha256 = null} = {}) {
  const limit = OAIF_AUTHORITY.limits.maxSourceBytes;
  if (!(source instanceof Uint8Array)) {
    refuse('SOURCE_NOT_BYTES', 'source', 'the admission takes the selected bytes, got ' + typeof source);
  }
  const bytes = source.slice();
  if (bytes.length === 0) refuse('SOURCE_EMPTY', 'source', 'the selected file holds no bytes to admit');
  if (bytes.length > limit) {
    refuse('SOURCE_OVERSIZE', 'source', 'the read dialect this release declares admits at most ' + limit
      + ' encoded bytes; the selection is ' + bytes.length);
  }
  let text;
  try {
    text = decodeSourceBytes(bytes, {where: 'OAIF declaration'});
  } catch (error) {
    /* The ceilings, the BOM refusal and the UTF-8 validation are the release engine's, so the reason
       keeps its wording; the class is chosen from what this module already measured. */
    const classFor = error instanceof OaifRefusal
      && /BOM/.test(error.message) ? 'SOURCE_BOM'
      : /exceeds 1 MiB|empty source/.test(error.message) ? 'SOURCE_OVERSIZE'
      : /UTF-8|surrogate|decode/.test(error.message) ? 'SOURCE_NOT_UTF8' : 'SOURCE_UNREADABLE';
    refuse(classFor, 'source', messageOf(error));
  }
  const sourceSha256Computed = await sha256Hex(bytes);
  if (sourceSha256 !== null && sourceSha256 !== undefined) {
    if (typeof sourceSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sourceSha256)) {
      refuse('SOURCE_PIN_UNUSABLE', 'source_sha256', 'the supplied pin is not a 64-character lowercase hex SHA-256, got '
        + String(sourceSha256).slice(0, 80));
    }
    if (sourceSha256 !== sourceSha256Computed) {
      refuse('SOURCE_DIGEST_MISMATCH', 'source_sha256', 'the bytes hash to ' + sourceSha256Computed
        + ', not the supplied pin: digest mismatch');
    }
  }
  let doc;
  try {
    doc = parseStrictJson(text);
  } catch (error) {
    const reason = messageOf(error);
    refuse(/duplicate key/.test(reason) ? 'DUPLICATE_MEMBER' : 'SOURCE_NOT_JSON', 'source', reason);
  }
  vocabularyGates(doc);
  const grammar = carriedGrammar(INTERFACE_GRAMMAR);
  const errors = [];
  const typeRefs = [];
  validateNode(doc, grammar.schema, {root: grammar.schema, ref: null}, '$', errors, typeRefs);
  if (errors.length) {
    const first = errors[0];
    refuse(refusalClass(first), fieldOf(first.path), first.message
      + (errors.length > 1 ? ' (' + (errors.length - 1) + ' further failure(s) in the same document)' : ''));
  }
  referencePass(doc, typeRefs);
  const members = isPlainObject(doc.members) ? doc.members : {};
  const interactions = {};
  for (const [name, member] of Object.entries(members)) {
    interactions[name] = {
      kind: member.kind,
      availability: availabilityOf(member),
      roles: rolesOf(grammar.schema, member),
    };
  }
  const canonicalDocument = canonicalBytes(doc);
  const declarationSha256 = await sha256Hex(canonicalDocument);
  const info = {
    status: 'ACCEPTED',
    scope: ADMISSION_SCOPE,
    format: OAIF_FORMAT,
    release: OAIF_AUTHORITY.release,
    oaif_commit: OAIF_AUTHORITY.commit,
    identity: doc.id,
    revision: doc.version,
    source_sha256: sourceSha256Computed,
    source_pin_verified: sourceSha256 !== null && sourceSha256 !== undefined,
    declaration_sha256: declarationSha256,
    grammar_origin_path: grammar.pin.originPath,
    grammar_sha256: grammar.pin.sha256,
    /* Imported from the carrier, never restated: carrying released bytes is not clearance, review or
       a consumer cutover, and the panel has to say so on every successful load. */
    consumer_cutover: CARRIER_CONSUMER_CUTOVER,
    qualification: CARRIER_QUALIFICATION,
    refusals: {...CARRIER_REFUSALS},
  };
  /* The canonical text is the same bytes the digest above covers, from the single canonicaliser:
     keys by code point, no insignificant space, no trailing newline. */
  const canonicalText = encodeCanonical(doc);
  return Object.freeze({
    declarationSha256,
    declaration: () => structuredClone(doc),
    canonical: () => canonicalText,
    inspect: () => ({...info, refusals: {...CARRIER_REFUSALS}, interactions: {...interactions}}),
    /** Admit one member of an already-admitted declaration: its declared shape, the typed positions
        the grammar found on it, and the envelope a value for it would have to declare itself as.
        The envelope is reported, never evaluated — see the header. */
    admit(memberName) {
      if (!Object.hasOwn(members, memberName)) {
        refuse('UNKNOWN_MEMBER', 'members.' + String(memberName), 'the admitted declaration states no member with this name; it states '
          + (Object.keys(members).join(', ') || 'no members at all'));
      }
      const value = carriedGrammar(VALUE_GRAMMAR);
      const envelope = value.schema.properties?.format?.const;
      if (typeof envelope !== 'string') {
        refuse('GRAMMAR_SHAPE', value.pin.originPath, 'the carried value grammar declares no format constant');
      }
      return {
        ...info,
        status: 'ADMITTED_DECLARATION_MEMBER',
        member: memberName,
        declared: structuredClone(members[memberName]),
        ...interactions[memberName],
        value_envelope: {
          format: envelope,
          grammar_sha256: value.pin.sha256,
          type_resolution: 'NOT_PERFORMED_IN_STUDIO',
          note: 'the carried value grammar resolves no type reference and applies no range or size rule of its own; '
            + 'the release names its reference tool for that, and Studio neither ships nor executes one',
        },
      };
    },
  });
}
