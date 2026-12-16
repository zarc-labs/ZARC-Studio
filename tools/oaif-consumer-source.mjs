/* SPDX-License-Identifier: Apache-2.0 */
// Read-only access to a sibling OAIF checkout for the Studio consumption layer.
// The studio layer holds no filesystem authority, so root discovery and file
// reads live here in the tooling layer and are handed to the consumer as an
// injected reader. Nothing is ever written, created or pinned in the sibling
// checkout, and an absent checkout is an explicit skip with a reason rather
// than a failure or an empty success.
import { readFile, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOaifConsumer, MAX_ARTIFACT_BYTES } from '../studio/oaif-consumer.mjs';

export const ROOT_ENVIRONMENT_VARIABLE = 'OAIF_STUDIO_ROOT';
export const DEFAULT_ROOT_SPECIFIER = '../../OAIF';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const absent = (root, reason) => ({ ...root, available: false, reason });

/**
 * Resolve the sibling OAIF checkout. `OAIF_STUDIO_ROOT` wins; otherwise the
 * documented default `../../OAIF` is resolved against the Studio repository
 * root, which is the layout the programme worktrees use.
 */
export function resolveOaifRoot({ env = process.env, repositoryRoot = REPOSITORY_ROOT } = {}) {
 const supplied = env?.[ROOT_ENVIRONMENT_VARIABLE];
 if (typeof supplied === 'string' && supplied.trim() !== '') {
  const specifier = supplied.trim();
  return { root: resolve(repositoryRoot, specifier), source: 'environment', specifier };
 }
 return { root: resolve(repositoryRoot, DEFAULT_ROOT_SPECIFIER), source: 'default', specifier: DEFAULT_ROOT_SPECIFIER };
}

/** Report whether the resolved checkout is a readable directory, with a reason either way. */
export async function inspectOaifRoot({ env = process.env, repositoryRoot = REPOSITORY_ROOT } = {}) {
 const root = resolveOaifRoot({ env, repositoryRoot });
 let directory;
 try {
  directory = await stat(root.root);
 } catch {
  return absent(root, 'OAIF checkout not found at ' + root.root + ' (resolved from ' + root.source + ' "' + root.specifier + '"); set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a sibling OAIF checkout to consume OAIF draft contracts');
 }
 if (!directory.isDirectory()) {
  return absent(root, 'OAIF checkout path ' + root.root + ' is not a directory; set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a sibling OAIF checkout');
 }
 return { ...root, available: true, reason: null };
}

/**
 * Bounded read-only reader over one checkout root. Only repository-relative
 * artifact paths inside the checkout are admitted; anything else is refused
 * with an explicit reason and no bytes are returned.
 */
export function createSiblingReader(root, { maxBytes = MAX_ARTIFACT_BYTES } = {}) {
 return async function read(specifier) {
  if (typeof specifier !== 'string' || specifier.length === 0 || specifier.length > 200 || isAbsolute(specifier) || !/^[A-Za-z0-9._/-]+$/.test(specifier) || specifier.split('/').includes('..')) {
   return { status: 'unavailable', reason: 'artifact specifier refused: ' + String(specifier) };
  }
  const target = resolve(root, specifier);
  const inside = relative(root, target);
  if (inside.startsWith('..') || isAbsolute(inside)) {
   return { status: 'unavailable', reason: 'artifact path leaves the OAIF checkout: ' + specifier };
  }
  let information;
  try {
   information = await stat(target);
  } catch {
   return { status: 'unavailable', reason: 'OAIF artifact not present in the sibling checkout: ' + specifier };
  }
  if (!information.isFile()) {
   return { status: 'unavailable', reason: 'OAIF artifact is not a regular file: ' + specifier };
  }
  if (information.size === 0 || information.size > maxBytes) {
   return { status: 'unavailable', reason: 'OAIF artifact is outside the ' + maxBytes + ' byte read bound: ' + specifier };
  }
  try {
   return { status: 'available', bytes: information.size, text: await readFile(target, 'utf8') };
  } catch {
   return { status: 'unavailable', reason: 'OAIF artifact could not be read: ' + specifier };
  }
 };
}

/** Consume the sibling checkout, or skip every area with the checkout reason. */
export async function consumeSiblingOaif({ env = process.env, repositoryRoot = REPOSITORY_ROOT } = {}) {
 const root = await inspectOaifRoot({ env, repositoryRoot });
 const consumer = createOaifConsumer({
  read: root.available ? createSiblingReader(root.root) : async () => ({ status: 'unavailable', reason: root.reason }),
 });
 return { source: root, report: await consumer.consume() };
}