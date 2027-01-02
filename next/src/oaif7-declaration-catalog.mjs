// SPDX-License-Identifier: Apache-2.0
// Schema-derived authoring aids, not document admission or runtime execution.
import { OAIF7_RELEASE, OAIF7_SCHEMAS as schemas, OAIF7_SCHEMA_TEXT as SCHEMA_TEXT } from './oaif7-contract.mjs';

export const declarationRelease = OAIF7_RELEASE;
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
