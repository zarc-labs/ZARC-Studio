// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* The ZARC interface-package validation subset, ported keyword for keyword.
   `src/engineering/local_exchange/json_schema.py` in the ZARC repository is the platform-side
   counterpart of this module: same closed keyword set, same semantics for every keyword it does
   support, same refusal of anything else. Keeping one dialect on both sides is the point of the
   contract package, so a schema that the platform validator refuses must not quietly validate here
   and the reverse must hold too.

   Deliberate deviations, each declared in the vendored coverage manifest under `declared_extensions`:

   * IFC-EXT-001 adds `exclusiveMinimum` and `exclusiveMaximum`, which the published exchange schema
     uses and the platform subset refuses (recorded there as IFC-DEF-001). A third unsupported
     keyword is still refused.
   * Python compares `const` and `enum` members over a canonical byte encoding. JavaScript has no
   byte-level object identity, so the equivalent here is a canonical JSON string with sorted keys,
   which orders and normalises the same way for the record types in this package.

   Pure module: no file system, no clock, no network, no Node built-in. The caller supplies text.
*/

export const SUPPORTED_KEYWORDS = Object.freeze([
  '$schema', '$id', '$ref', '$defs', 'definitions', 'title', 'description', 'type', 'required',
  'properties', 'additionalProperties', 'items', 'enum', 'const', 'pattern', 'minLength', 'maxLength',
  'minimum', 'maximum', 'minItems', 'maxItems', 'uniqueItems', 'oneOf', 'anyOf', 'allOf', 'format',
  'default', 'examples', 'deprecated', 'x-known-values', 'x-note', 'x-scope',
]);

/* Declared extension of the shared subset. Must stay equal to the manifest entry it names. */
export const DECLARED_EXTENSION_KEYWORDS = Object.freeze(['exclusiveMinimum', 'exclusiveMaximum']);

const ALLOWED = new Set([...SUPPORTED_KEYWORDS, ...DECLARED_EXTENSION_KEYWORDS]);

export class SchemaDefinitionError extends Error {}

function jsonType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const kind = typeof value;
  if (kind === 'object') return 'object';
  if (kind === 'boolean') return 'boolean';
  if (kind === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (kind === 'string') return 'string';
  throw new SchemaDefinitionError('unsupported instance type: ' + kind);
}

function matchesType(value, expected) {
  const actual = jsonType(value);
  if (expected === 'number') return actual === 'integer' || actual === 'number';
  return actual === expected;
}

/* Canonical encoding used for const and enum identity: keys sorted, no insignificant space. */
export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value === undefined ? null : value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
}

function resolvePointer(root, ref) {
  if (!ref.startsWith('#/')) throw new SchemaDefinitionError('only local $ref values are supported: ' + ref);
  let node = root;
  for (let token of ref.slice(2).split('/')) {
    token = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!(node && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, token))) {
      throw new SchemaDefinitionError('unresolvable $ref: ' + ref);
    }
    node = node[token];
  }
  return node;
}

export function checkSchemaKeywords(schema, where = '$') {
  if (typeof schema === 'boolean') return;
  if (!(schema && typeof schema === 'object' && !Array.isArray(schema))) {
    throw new SchemaDefinitionError(where + ': schema must be an object or boolean');
  }
  const unknown = Object.keys(schema).filter((key) => !ALLOWED.has(key)).sort();
  if (unknown.length) throw new SchemaDefinitionError(where + ': unsupported keywords ' + unknown.join(', '));
  for (const key of DECLARED_EXTENSION_KEYWORDS) {
    if (key in schema && (typeof schema[key] !== 'number' || !Number.isFinite(schema[key]))) {
      throw new SchemaDefinitionError(where + '/' + key + ': must be a finite number');
    }
  }
  for (const key of ['properties', '$defs', 'definitions']) {
    if (key in schema) {
      const holder = schema[key];
      if (!(holder && typeof holder === 'object' && !Array.isArray(holder))) {
        throw new SchemaDefinitionError(where + '/' + key + ': must be an object');
      }
      for (const [name, child] of Object.entries(holder)) checkSchemaKeywords(child, where + '/' + key + '/' + name);
    }
  }
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
    checkSchemaKeywords(schema.additionalProperties, where + '/additionalProperties');
  }
  if ('items' in schema) checkSchemaKeywords(schema.items, where + '/items');
  for (const key of ['oneOf', 'anyOf', 'allOf']) {
    if (key in schema) {
      if (!Array.isArray(schema[key]) || !schema[key].length) {
        throw new SchemaDefinitionError(where + '/' + key + ': must be a non-empty array');
      }
      schema[key].forEach((child, index) => checkSchemaKeywords(child, where + '/' + key + '/' + index));
    }
  }
}

/* Every keyword a schema instance uses that is outside the platform subset, i.e. relies on the
   declared extension IFC-EXT-001. Walks the same schema positions as checkSchemaKeywords so a
   property named `minimum` is never mistaken for the keyword. */
export function dialectGap(schema, found = new Set()) {
  if (typeof schema === 'boolean') return [...found].sort();
  if (!(schema && typeof schema === 'object' && !Array.isArray(schema))) return [...found].sort();
  for (const key of Object.keys(schema)) if (!SUPPORTED_KEYWORDS.includes(key)) found.add(key);
  for (const key of ['properties', '$defs', 'definitions']) {
    if (schema[key] && typeof schema[key] === 'object' && !Array.isArray(schema[key])) {
      for (const child of Object.values(schema[key])) dialectGap(child, found);
    }
  }
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
    dialectGap(schema.additionalProperties, found);
  }
  if ('items' in schema) dialectGap(schema.items, found);
  for (const key of ['oneOf', 'anyOf', 'allOf']) {
    if (Array.isArray(schema[key])) for (const child of schema[key]) dialectGap(child, found);
  }
  return [...found].sort();
}

function formatOk(value, format) {
  if (format === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
  if (format === 'date-time') return !Number.isNaN(Date.parse(value)) && /\d{2}:\d{2}/.test(value);
  return true;
}

function validateInto(value, schema, root, path, errors) {
  if (schema === true) return;
  if (schema === false) return void errors.push(path + ': value is not permitted');
  if ('$ref' in schema) return void validateInto(value, resolvePointer(root, schema.$ref), root, path, errors);

  if ('type' in schema) {
    const expected = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!expected.some((item) => matchesType(value, item))) {
      return void errors.push(path + ': expected type ' + JSON.stringify(expected) + ', got ' + jsonType(value));
    }
  }
  if ('const' in schema && canonical(value) !== canonical(schema.const)) {
    errors.push(path + ': expected constant ' + JSON.stringify(schema.const));
  }
  if ('enum' in schema && !schema.enum.some((item) => canonical(item) === canonical(value))) {
    errors.push(path + ': ' + JSON.stringify(value) + ' is not one of ' + JSON.stringify(schema.enum));
  }

  if (typeof value === 'string') {
    if ('minLength' in schema && value.length < schema.minLength) errors.push(path + ': shorter than ' + schema.minLength + ' characters');
    if ('maxLength' in schema && value.length > schema.maxLength) errors.push(path + ': longer than ' + schema.maxLength + ' characters');
    if ('pattern' in schema && !new RegExp(schema.pattern).test(value)) errors.push(path + ': does not match pattern ' + JSON.stringify(schema.pattern));
    if ('format' in schema && !formatOk(value, schema.format)) errors.push(path + ': invalid ' + schema.format + ' value');
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if ('minimum' in schema && value < schema.minimum) errors.push(path + ': less than minimum ' + schema.minimum);
    if ('maximum' in schema && value > schema.maximum) errors.push(path + ': greater than maximum ' + schema.maximum);
    if ('exclusiveMinimum' in schema && value <= schema.exclusiveMinimum) errors.push(path + ': not above exclusive minimum ' + schema.exclusiveMinimum);
    if ('exclusiveMaximum' in schema && value >= schema.exclusiveMaximum) errors.push(path + ': not below exclusive maximum ' + schema.exclusiveMaximum);
  }

  if (Array.isArray(value)) {
    if ('minItems' in schema && value.length < schema.minItems) errors.push(path + ': fewer than ' + schema.minItems + ' items');
    if ('maxItems' in schema && value.length > schema.maxItems) errors.push(path + ': more than ' + schema.maxItems + ' items');
    if (schema.uniqueItems) {
      const seen = value.map(canonical);
      if (new Set(seen).size !== seen.length) errors.push(path + ': items are not unique');
    }
    if ('items' in schema) value.forEach((item, index) => validateInto(item, schema.items, root, path + '[' + index + ']', errors));
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const properties = schema.properties || {};
    for (const name of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, name)) errors.push(path + ": missing required property '" + name + "'");
    }
    const additional = 'additionalProperties' in schema ? schema.additionalProperties : true;
    for (const [name, item] of Object.entries(value)) {
      if (Object.prototype.hasOwnProperty.call(properties, name)) validateInto(item, properties[name], root, path + '.' + name, errors);
      else if (additional === false) errors.push(path + ': unexpected property ' + JSON.stringify(name));
      else if (additional && typeof additional === 'object') validateInto(item, additional, root, path + '.' + name, errors);
    }
  }

  for (const key of ['allOf', 'anyOf', 'oneOf']) {
    if (!(key in schema)) continue;
    const branches = schema[key].map((branch) => {
      const local = [];
      validateInto(value, branch, root, path, local);
      return local;
    });
    if (key === 'allOf') branches.forEach((local) => errors.push(...local));
    else if (key === 'anyOf') { if (branches.every((local) => local.length)) errors.push(path + ': does not satisfy anyOf'); }
    else {
      const passing = branches.filter((local) => !local.length).length;
      if (passing !== 1) errors.push(path + ': expected exactly one oneOf branch, ' + passing + ' matched');
    }
  }
}

/* Returns the list of human-readable errors; an empty list means the value is valid. The schema
   itself is checked first, so a malformed or dialect-foreign contract fails as a definition error
   instead of passing every record it was meant to refuse. */
export function validate(value, schema, path = '$') {
  checkSchemaKeywords(schema);
  const errors = [];
  validateInto(value, schema, schema, path, errors);
  return errors;
}

/* Read the `x-known-values` annotation for an optional property, as the platform side does. */
export function knownValues(schema, propertyName) {
  const property = (schema.properties || {})[propertyName];
  if (property && typeof property === 'object' && Array.isArray(property['x-known-values'])) return property['x-known-values'];
  return null;
}
