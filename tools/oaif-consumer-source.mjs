/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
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

/** Validate the actual checkout identity, not its directory name. */
function checkoutIdentity(root) {
 const git = args => execFileSync('git', ['-C', root, ...args],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, windowsHide: true }).trim();
 try {
  const top = resolve(git(['rev-parse', '--show-toplevel']));
  const comparable = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
  if (comparable(top) !== comparable(root)) return null;
  const origin = git(['remote', 'get-url', 'origin']);
  if (!/^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)zarc-labs\/oaif(?:\.git)?\/?$/i.test(origin)) return null;
  const revision = git(['rev-parse', '--verify', 'HEAD^{commit}']);
  if (!/^[0-9a-f]{40}$/.test(revision)) return null;
  if (git(['status', '--porcelain', '--untracked-files=all'])) return null;
  return { origin, revision };
 } catch { return null; }
}

/** Find verified OAIF checkouts in the bounded ancestor walk; refuse ambiguity. */
export async function discoverOaifSibling({ repositoryRoot = REPOSITORY_ROOT } = {}) {
 const tried = [];
 const matches = [];
 let ancestor = dirname(resolve(repositoryRoot));
 for (let depth = 0; depth < DISCOVERY_ANCESTOR_LIMIT && ancestor !== dirname(ancestor); depth += 1) {
  tried.push(ancestor);
  let entries;
  try { entries = await readdir(ancestor, { withFileTypes: true }); }
  catch { entries = []; }
  for (const entry of entries.filter(entry => entry.isDirectory() && /oaif/i.test(entry.name))) {
   const root = join(ancestor, entry.name);
   const identity = checkoutIdentity(root);
   if (identity) matches.push({ root, name: entry.name, specifier: `${entry.name} (sibling discovery under ${ancestor})`, ...identity });
  }
  ancestor = dirname(ancestor);
 }
 if (matches.length === 1) return { ...matches[0], tried };
 return { root: null, name: null, specifier: null, tried, ambiguous: matches.length > 1 };
}

/** Resolve a clean OAIF checkout and report its exact committed revision. */
export async function inspectOaifRoot({ env = process.env, repositoryRoot = REPOSITORY_ROOT } = {}) {
 const root = resolveOaifRoot({ env, repositoryRoot });
 let directory;
 try { directory = await stat(root.root); } catch { directory = null; }
 if (directory && !directory.isDirectory()) {
  return absent(root, 'OAIF checkout path ' + root.root + ' is not a directory; set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a sibling OAIF checkout');
 }
 if (directory?.isDirectory()) {
  const identity = checkoutIdentity(root.root);
  if (identity) return { ...root, ...identity, available: true, reason: null };
  if (root.source === 'environment') return absent(root, 'OAIF checkout identity or clean revision could not be verified at ' + root.root + '; set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a clean zarc-labs/OAIF checkout');
 }
 if (root.source === 'environment') {
  return absent(root, 'OAIF checkout not found at ' + root.root + ' (resolved from ' + root.source + ' "' + root.specifier + '"); set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a sibling OAIF checkout');
 }
 const discovery = await discoverOaifSibling({ repositoryRoot });
 if (discovery.root) {
  return { root: discovery.root, source: 'sibling', specifier: discovery.specifier, origin: discovery.origin, revision: discovery.revision, available: true, reason: null };
 }
 if (discovery.ambiguous) return absent(root, 'Multiple verified OAIF checkouts found; select one explicitly with ' + ROOT_ENVIRONMENT_VARIABLE);
 const repository = gitRemoteOrigin(repositoryRoot);
 const beside = repository ? `the ${repository} checkout` : 'the Studio checkout';
 return absent(root, 'OAIF checkout not found at ' + root.root + '; sibling discovery found no OAIF checkout with verified clean identity under ' + (discovery.tried.join(', ') || 'no readable ancestor') + '; expected layout: an OAIF checkout as a sibling directory beside ' + beside + ', or set ' + ROOT_ENVIRONMENT_VARIABLE + ' to a clean zarc-labs/OAIF checkout');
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