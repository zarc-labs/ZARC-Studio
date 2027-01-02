// SPDX-License-Identifier: Apache-2.0
// Shared, read-only contract metadata for the React OAIF workspaces.
import { OAIF_RELEASE } from '../../core/oaif-values.mjs';
import { SCHEMA_TEXT } from '../../core/oaif-schema-bundle.mjs';

function freezeTree(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

export const OAIF7_RELEASE = OAIF_RELEASE.version;
export const OAIF7_SCHEMA_TEXT = SCHEMA_TEXT;
export const OAIF7_SCHEMAS = freezeTree(Object.fromEntries(Object.entries(SCHEMA_TEXT).map(([name, text]) => [name, JSON.parse(text)])));
