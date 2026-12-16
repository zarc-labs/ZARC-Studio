/* SPDX-License-Identifier: Apache-2.0 */
// Read-only access to a sibling OAIF checkout for the Studio consumption layer.
// The studio layer holds no filesystem authority, so root discovery and file
// reads live here in the tooling layer and are handed to the consumer as an
// injected reader. Nothing is ever written, created or pinned in the sibling
// checkout, and an absent checkout is an explicit skip with a reason rather
// than a failure or an empty success.
import { readFile, readdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOaifConsumer, MAX_ARTIFACT_BYTES } from '../studio/oaif-consumer.mjs';

export const ROOT_ENVIRONMENT_VARIABLE = 'OAIF_STUDIO_ROOT';
export const DEFAULT_ROOT_SPECIFIER = '../../OAIF';
const DISCOVERY_ANCESTOR_LIMIT = 3;

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const absent = (root, reason) => ({ ...root, available: false, reason });

/** Parse a git remote URL into its repository name (pure; exported for tests). */
export function remoteRepositoryName(url) {
 if (typeof url !== 'string') return null;
 const match = url.trim().match(/(?:^|\/)([A-Za-z0-9._-]+?)(?:\.git)?\/?$/);
 return match ? match[1] : null;
}

/** Best-effort read of the origin remote URL; never throws and never mutates. */
export function gitRemoteOrigin(repositoryRoot = REPOSITORY_ROOT) {
 try {
  const url = execFileSync('git', ['-C', repositoryRoot, 'remote', 'get-url', 'origin'],
   { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, windowsHide: true });
  return remoteRepositoryName(url);
 } catch {
  return null;
 }
}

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

/**
 * Git-remote-derived sibling discovery for worktree and relocated layouts:
 * walk the ancestors of the Studio checkout (bounded) and look for an OAIF
 * checkout directory sitting beside them. Read-only; returns the first
 * candidate directory found and every ancestor it tried.
 */
export async function discoverOaifSibling({ repositoryRoot = REPOSITORY_ROOT } = {}) {
 const tried = [];
 let ancestor = dirname(resolve(repositoryRoot));
 for (let depth = 0; depth < DISCOVERY_ANCESTOR_LIMIT && ancestor !== dirname(ancestor); depth += 1) {
  tried.push(ancestor);
  let entries;
  try {
   entries = await readdir(ancestor, { withFileTypes: true });
  } catch {
   entries = [];
  }
  const directories = entries.filter(entry => entry.isDirectory());
  const match = directories.find(entry => entry.name === 'OAIF')
   || directories.find(entry => /oaif/i.test(entry.name));
  if (match) return { root: join(ancestor, match.name), name: match.name, specifier: `${match.name} (sibling discovery under ${ancestor})`, tried };
  ancestor = dirname(ancestor);
 }
 return { root: null, name: null, specifier: null, tried };
}

/** Report whether the resolved checkout is a readable directory, with a reason either way. */
export async function inspectOaifRoot({ env = process.env, repositoryRoot = REPOSITORY_ROOT } = {}) {
 const root = resolveOaifRoot({ env, repositoryRoot });
 let directory;
 try {
  directory = await stat(root.root);
 } catch {
  directory = null;
 }
 if (directory?.isDirectory()) return { ...root, available: true, reason: null };
 if (directory) {
  return absent(root, 'OAIF checkout path ' + root.root + ' is not a directory; set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a sibling OAIF checkout');
 }
 if (root.source === 'environment') {
  return absent(root, 'OAIF checkout not found at ' + root.root + ' (resolved from ' + root.source + ' "' + root.specifier + '"); set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a sibling OAIF checkout to consume OAIF draft contracts');
 }
 // The documented default is absent: try git-remote-derived sibling discovery
 // so relocated checkouts and programme worktrees resolve without configuration.
 const discovery = await discoverOaifSibling({ repositoryRoot });
 if (discovery.root) {
  const discovered = { root: discovery.root, source: 'sibling', specifier: discovery.specifier };
  try {
   const found = await stat(discovered.root);
   if (found.isDirectory()) return { ...discovered, available: true, reason: null };
  } catch { /* fall through to the actionable reason */ }
 }
 const repository = gitRemoteOrigin(repositoryRoot);
 const beside = repository ? `the ${repository} checkout` : 'the Studio checkout';
 return absent(root, 'OAIF checkout not found at ' + root.root + ' (resolved from ' + root.source + ' "' + root.specifier + '"); sibling discovery found no OAIF checkout under ' + (discovery.tried.join(', ') || 'no readable ancestor') + '; expected layout: an OAIF checkout as a sibling directory beside ' + beside + ' (for example C:\\workspace\\OAIF next to C:\\workspace\\ZARC-Studio), or set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a sibling OAIF checkout to consume OAIF draft contracts');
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