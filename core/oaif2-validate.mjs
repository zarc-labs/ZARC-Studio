/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// JSON Schema validator for exactly the keyword subset used by the OAIF 2.0.0
// pinned review candidate's schemas, implemented independently in JavaScript.
//
// This is a second implementation for cross-implementation agreement against
// the Python reference checker (jsonschema Draft202012Validator) at the pinned
// revision; agreement is review evidence and implies no consumer-cutover
// authorization. Unknown or newly introduced applicator keywords are refused
// with a SchemaDefinitionError instead of being silently ignored, so schema
// drift fails closed. Semantic rules layered on top of the schema by the
// reference (facet interactions, type-graph acyclicity, profile requirements)
// are NOT implemented here; a schema-valid document is not a semantically
// admitted contract.

import { InvalidContract } from './oaif2-canonical.mjs';

export class SchemaDefinitionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SchemaDefinitionError';
  }
}

// Keywords this validator applies. Annotation keywords are recognized and
// ignored (they carry no assertion); anything else inside a schema position is
// refused.
export const APPLICABLE_KEYWORDS = Object.freeze([
  '$ref', 'type', 'enum', 'const', 'properties', 'required',
  'additionalProperties', 'propertyNames', 'minProperties', 'maxProperties',
  'items', 'minItems', 'maxItems', 'uniqueItems',
  'minLength', 'maxLength', 'pattern', 'minimum', 'maximum',
  'allOf', 'anyOf', 'oneOf', 'if', 'then', 'else',
]);

export const ANNOTATION_KEYWORDS = Object.freeze([
  '$schema', '$id', '$defs', 'title', 'description', 'default', 'examples',
  'deprecated', 'readOnly', 'writeOnly', 'contentEncoding', 'contentMediaType',
]);

const KNOWN_KEYWORDS = new Set([...APPLICABLE_KEYWORDS, ...ANNOTATION_KEYWORDS]);

// Keywords whose value is a schema (or, marked below, an array or map of
// schemas). Used by the survey walker and by definition validation.
const SUBSCHEMA = {
  items: 'schema-or-array', additionalProperties: 'schema',
  contains: 'schema', propertyNames: 'schema', not: 'schema',
  if: 'schema', then: 'schema', else: 'schema',
  allOf: 'array', anyOf: 'array', oneOf: 'array', prefixItems: 'array',
  properties: 'map', patternProperties: 'map', $defs: 'map',
  dependencies: 'map-or-array',
};

// Walks schema-node positions only (never property-name positions), so the
// keyword survey distinguishes the keyword "format" from a property called
// "format". Returns the set of keywords seen at schema level.
export function collectSchemaKeywords(schema) {
  const found = new Set();
  const walk = node => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      found.add(key);
      if (key === 'properties' || key === '$defs' || key === 'patternProperties') {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          Object.values(value).forEach(walk);
        }
      } else if (key === 'allOf' || key === 'anyOf' || key === 'oneOf' || key === 'prefixItems') {
        if (Array.isArray(value)) value.forEach(walk);
        if (key === 'items' && Array.isArray(value)) value.forEach(walk);
      } else if (key === 'items' || key === 'additionalProperties' || key === 'propertyNames'
        || key === 'if' || key === 'then' || key === 'else' || key === 'not' || key === 'contains') {
        if (Array.isArray(value)) value.forEach(walk); else walk(value);
      }
    }
  };
  walk(schema);
  return found;
}

export function isSupportedSchema(schema) {
  for (const keyword of collectSchemaKeywords(schema)) {
    if (!KNOWN_KEYWORDS.has(keyword)) return { ok: false, keyword };
  }
  return { ok: true };
}

const codePointLength = value => [...value].length;

function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  }
  if (a && b && typeof a === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a); const kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

class Ctx {
  constructor(root) {
    this.root = root;
  }
  resolve(ref) {
    if (typeof ref !== 'string' || !ref.startsWith('#/')) {
      throw new SchemaDefinitionError(`unsupported $ref '${ref}': only local pointer refs are implemented`);
    }
    let node = this.root;
    for (const rawToken of ref.slice(2).split('/')) {
      const token = rawToken.replace(/~1/g, '/').replace(/~0/g, '~');
      if (node === null || typeof node !== 'object' || !(token in node)) {
        throw new SchemaDefinitionError(`unresolved $ref '${ref}'`);
      }
      node = node[token];
    }
    return node;
  }
}

// Error shape mirrors the reference reporting in contract.structural():
// {path: [...], message}. `context` carries sub-errors for variant keywords
// exactly like jsonschema's best_match material.
function run(ctx, schema, value, path, errors, depth) {
  if (depth > 96) throw new SchemaDefinitionError('schema applicator recursion limit exceeded');
  if (schema === true) return;
  if (schema === false) {
    errors.push({ path, message: 'False schema rejects every value' });
    return;
  }
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) {
    throw new SchemaDefinitionError('schema nodes must be objects or booleans');
  }
  if ('$ref' in schema) {
    if (Object.keys(schema).length !== 1) {
      throw new SchemaDefinitionError('$ref must be the only keyword beside it in this subset');
    }
    return run(ctx, ctx.resolve(schema.$ref), value, path, errors, depth + 1);
  }
  for (const keyword of Object.keys(schema)) {
    if (!KNOWN_KEYWORDS.has(keyword)) {
      throw new SchemaDefinitionError(`unsupported schema keyword '${keyword}' at ${path.join('.') || '$'}`);
    }
  }
  const push = message => errors.push({ path: [...path], message, context: [] });
  const typed = Array.isArray(value) ? 'array'
    : value === null ? 'null'
      : typeof value === 'object' ? 'object'
        : typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'number')
          : typeof value;
  if ('type' in schema) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    for (const t of allowed) {
      if (!['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'].includes(t)) {
        throw new SchemaDefinitionError(`unknown schema type '${t}'`);
      }
    }
    const ok = allowed.some(t => t === typed || (t === 'number' && typed === 'integer'));
    if (!ok) push(` ${JSON.stringify(typed)} is not of type ${JSON.stringify(Array.isArray(schema.type) ? schema.type.join(' or ') : schema.type)}`.trim());
  }
  if ('enum' in schema) {
    if (!Array.isArray(schema.enum)) throw new SchemaDefinitionError('enum must be an array');
    if (!schema.enum.some(choice => deepEqual(choice, value))) {
      push(`${short(value)} is not one of ${schema.enum.map(short).join(', ')}`);
    }
  }
  if ('const' in schema) {
    if (!deepEqual(schema.const, value)) push(`${short(value)} was expected ${short(schema.const)}`);
  }
  if (typed === 'object') {
    const keys = Object.keys(value);
    if ('required' in schema) {
      for (const key of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) push(`'${key}' is a required property`);
      }
    }
    const props = schema.properties ?? {};
    if ('properties' in schema && (typeof props !== 'object' || Array.isArray(props))) {
      throw new SchemaDefinitionError('properties must be an object');
    }
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        run(ctx, props[key], value[key], [...path, key], errors, depth + 1);
      }
    }
    if ('propertyNames' in schema) {
      for (const key of keys) {
        const before = errors.length;
        run(ctx, schema.propertyNames, key, [...path, key], errors, depth + 1);
        relabel(errors, before, `property name '${key}' is invalid`);
      }
    }
    if ('additionalProperties' in schema) {
      const ap = schema.additionalProperties;
      const extra = keys.filter(key => !Object.prototype.hasOwnProperty.call(props, key));
      if (ap === false) {
        if (extra.length) push(`Additional properties are not allowed (${extra.map(k => `'${k}'`).join(', ')} was/were unexpected)`);
      } else if (extra.length) {
        for (const key of extra) run(ctx, ap, value[key], [...path, key], errors, depth + 1);
      }
    }
    if ('minProperties' in schema && keys.length < schema.minProperties) push(`${keys.length} is less than the minimum of ${schema.minProperties}`);
    if ('maxProperties' in schema && keys.length > schema.maxProperties) push(`${keys.length} is greater than the maximum of ${schema.maxProperties}`);
  }
  if (typed === 'array') {
    if ('items' in schema) {
      const items = schema.items;
      if (Array.isArray(items)) {
        throw new SchemaDefinitionError('tuple-form items is not used by the pinned schemas and is not implemented');
      }
      value.forEach((element, index) => run(ctx, items, element, [...path, index], errors, depth + 1));
    }
    if ('minItems' in schema && value.length < schema.minItems) push(`${value.length} is too short`);
    if ('maxItems' in schema && value.length > schema.maxItems) push(`${value.length} is too long`);
    if (schema.uniqueItems === true) {
      outer: for (let i = 0; i < value.length; i += 1) {
        for (let j = i + 1; j < value.length; j += 1) {
          if (deepEqual(value[i], value[j])) { push('Array items are not unique'); break outer; }
        }
      }
    }
  }
  if (typed === 'string') {
    const length = codePointLength(value);
    if ('minLength' in schema && length < schema.minLength) push(`${short(value)} is shorter than ${schema.minLength}`);
    if ('maxLength' in schema && length > schema.maxLength) push(`${short(value)} is longer than ${schema.maxLength}`);
    if ('pattern' in schema) {
      if (typeof schema.pattern !== 'string') throw new SchemaDefinitionError('pattern must be a string');
      let rx;
      try { rx = new RegExp(schema.pattern); }
      catch { throw new SchemaDefinitionError(`pattern '${schema.pattern}' is not a supported expression`); }
      if (!rx.test(value)) push(`${short(value)} does not match '${schema.pattern}'`);
    }
  }
  if (typed === 'integer' || typed === 'number') {
    if ('minimum' in schema && value < schema.minimum) push(`${value} is less than the minimum of ${schema.minimum}`);
    if ('maximum' in schema && value > schema.maximum) push(`${value} is greater than the maximum of ${schema.maximum}`);
    for (const unsupported of ['exclusiveMinimum', 'exclusiveMaximum', 'multipleOf']) {
      if (unsupported in schema) throw new SchemaDefinitionError(`'${unsupported}' is not used by the pinned schemas and is not implemented`);
    }
  }
  for (const combinator of ['allOf', 'anyOf', 'oneOf']) {
    if (!(combinator in schema)) continue;
    const branches = schema[combinator];
    if (!Array.isArray(branches)) throw new SchemaDefinitionError(`${combinator} must be an array`);
    const combinatorErrors = [];
    const matches = [];
    branches.forEach((branch, index) => {
      const local = [];
      run(ctx, branch, value, path, local, depth + 1);
      if (local.length === 0) matches.push(index); else combinatorErrors.push(...local);
    });
    if (combinator === 'allOf' && combinatorErrors.length) errors.push(...combinatorErrors);
    if (combinator === 'anyOf' && matches.length === 0) {
      errors.push({ path: [...path], message: `None ${short(value)} are valid`, context: combinatorErrors });
    }
    if (combinator === 'oneOf' && matches.length !== 1) {
      const message = matches.length === 0
        ? `None ${short(value)} are valid`
        : `${short(value)} is valid under each of ${matches.map(i => `subschema ${i}`).join(', ')}`;
      errors.push({ path: [...path], message, context: combinatorErrors });
    }
  }
  if ('if' in schema) {
    const probe = [];
    run(ctx, schema.if, value, path, probe, depth + 1);
    if (probe.length === 0) {
      if ('then' in schema) run(ctx, schema.then, value, path, errors, depth + 1);
    } else if ('else' in schema) {
      run(ctx, schema.else, value, path, errors, depth + 1);
    }
  }
}

function relabel(errors, from, note) {
  for (let i = from; i < errors.length; i += 1) errors[i].message = `${note}: ${errors[i].message}`;
}

function short(value) {
  const text = typeof value === 'string' ? `'${value.slice(0, 60)}'` : JSON.stringify(value) ?? String(value);
  return text.length > 80 ? text.slice(0, 77) + '...' : text;
}

// Validates a parsed document against a parsed schema. Throws InvalidContract
// with `location: message` exactly like the reference structural() when the
// document is invalid; returns the document when it validates. Selection of
// the reported error mirrors the reference: errors sorted by (path, message),
// the first one wins, and its deepest contextual child is preferred.
export function validateStructural(document, schema, options = {}) {
  const ctx = makeCtx(schema);
  const errors = [];
  run(ctx, schema, document, [], errors, 0);
  if (errors.length === 0) return document;
  const order = errors.map(error => error.path.map(String).join('\u0000'));
  const indices = errors.map((_, index) => index)
    .sort((a, b) => (order[a] < order[b] ? -1 : order[a] > order[b] ? 1 : (errors[a].message < errors[b].message ? -1 : 1)));
  let chosen = errors[indices[0]];
  if (chosen.context && chosen.context.length) {
    chosen = chosen.context.reduce((best, item) => (item.path.length > best.path.length ? item : best), chosen.context[0]);
  }
  const where = chosen.path.length ? chosen.path.join('.') : (options.where ?? '$');
  throw new InvalidContract(where, String(chosen.message).slice(0, 400));
}

function makeCtx(schema) {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new SchemaDefinitionError('the root schema must be an object or boolean');
  }
  return new Ctx(schema);
}
