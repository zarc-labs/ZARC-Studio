// SPDX-License-Identifier: Apache-2.0
// Schema-derived authoring aids, not document admission or runtime execution.
import { OAIF_RELEASE } from '../../core/oaif-values.mjs';
import { SCHEMA_TEXT } from '../../core/oaif-schema-bundle.mjs';

const schemas = Object.fromEntries(Object.entries(SCHEMA_TEXT).map(([name, text]) => [name, JSON.parse(text)]));
export const declarationRelease = OAIF_RELEASE.version;
export const declarationFamilies = Object.freeze(Object.entries(schemas).map(([key, schema]) => Object.freeze({
  key, title: schema.title, format: schema.properties.format.const, required: Object.freeze([...schema.required]),
})));

function family(key) {
  if (!Object.hasOwn(schemas, key)) throw new Error('Unknown OAIF 7 declaration family.');
  return schemas[key];
}

export function declarationFields(key) {
  const schema = family(key);
  return Object.entries(schema.properties).map(([name, property]) => ({
    name, required: schema.required.includes(name),
    kind: property.type ?? (Object.hasOwn(property, 'const') ? 'constant' : property.$ref ? 'reference' : 'declaration'),
    constant: property.const ?? null,
  }));
}

export function declarationDraft(key) {
  const schema = family(key);
  const draft = Object.fromEntries(schema.required.map(name => {
    const property = schema.properties[name];
    return [name, Object.hasOwn(property, 'const') ? property.const : property.type === 'array' ? [] : null];
  }));
  return JSON.stringify(draft, null, 2) + '\n';
}

export function declarationSchemaText(key) {
  family(key);
  return SCHEMA_TEXT[key];
}
