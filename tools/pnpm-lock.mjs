// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// A bounded reader for a pnpm v9 lockfile, written so that the dependency inventory can see the
// application under `v0-workbench/`, whose packages `package-lock.json` cannot express at all.
//
// WHY A LINE SCANNER AND NOT A YAML PARSER. This module exists to make a dependency set observable.
// Pulling a YAML library into the tree to do that would add an unaudited runtime dependency to the
// tool that audits runtime dependencies, and would need an owner admission record under
// `tools/dependency-change-gate.mjs`. The shapes needed here are stable in pnpm 9 — a top-level
// section marker, a two-space `name@version` key, and a six-space importer declaration — and are
// matched directly. Anything else is refused rather than guessed at, so a lockfile that changes shape
// fails the next regeneration instead of publishing a silently shorter inventory.
//
// WHAT THIS DOES NOT CLAIM. A pnpm lockfile records no licence expression for any package. This
// reader returns names, versions and scope only. It never infers a licence, and no caller may treat an
// entry here as admitted.
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const defaultLockfile = path.join(root, 'v0-workbench', 'pnpm-lock.yaml');

// `<name>@<version>` optionally followed by parenthesised peer suffixes. The version separator is the
// last `@` before the first `(`, because a scoped name begins with `@` and a peer suffix contains
// further `@` separators. Returns null for anything that is not that shape, so an unexpected key is
// counted and reported rather than folded into a guessed name.
export function splitKey(key) {
  const base = key.split('(')[0];
  const at = base.lastIndexOf('@');
  if (at <= 0) return null;
  const name = base.slice(0, at);
  const version = base.slice(at + 1);
  if (!name || !/^[0-9]/.test(version) || version.includes('/')) return null;
  return {name, version, peers: base.length !== key.length};
}

export function parsePnpmLock(text, {source = 'pnpm-lock.yaml'} = {}) {
  const lines = String(text).split('\n');
  const declared = lines.find(line => /^lockfileVersion:/.test(line));
  if (!declared) throw Error(`${source} declares no lockfileVersion`);
  const lockfileVersion = declared.slice(declared.indexOf(':') + 1).trim().replace(/^['"]|['"]$/g, '');
  if (!/^9(\.\d+)?$/.test(lockfileVersion)) {
    throw Error(`${source} is pnpm lockfile version ${lockfileVersion}; this reader decodes 9.x only`);
  }
  // A key line is exactly two spaces, a non-space start, and no interior space: `  'a@1':` or `  a@1: {}`.
  const keyLine = /^ {2}(?:'([^']+)'|"([^"]+)"|([^ :\t]+)):(?:\s|$)/;
  const importKey = /^ {6}'?([^'":\s]+)'?:$/;
  let section = '';
  let bucket = '';
  let pending = null;
  const snapshotKeys = [];
  const packageKeys = [];
  const direct = new Map();
  for (const line of lines) {
    if (/^[A-Za-z]+:/.test(line)) {
      section = line.slice(0, line.indexOf(':'));
      bucket = '';
      continue;
    }
    if (section === 'importers') {
      const bucketMatch = /^ {4}(dependencies|devDependencies|optionalDependencies):$/.exec(line);
      if (bucketMatch) {
        bucket = bucketMatch[1] === 'devDependencies' ? 'dev' : 'prod';
        continue;
      }
      const nameMatch = importKey.exec(line);
      if (nameMatch && bucket && !/^(specifier|version)$/.test(nameMatch[1])) {
        pending = {name: nameMatch[1], bucket};
        continue;
      }
      const versionMatch = /^ {8}version:\s*(\S.*)$/.exec(line);
      if (versionMatch && pending) {
        const split = splitKey(`${pending.name}@${versionMatch[1].trim().replace(/^['"]|['"]$/g, '')}`);
        // Keyed by name and resolved base version, because the same package name can appear at two
        // versions in one tree and only the declared one is a direct dependency.
        if (split) direct.set(`${split.name}@${split.version}`, pending.bucket);
        pending = null;
      }
      continue;
    }
    const match = keyLine.exec(line);
    if (!match) continue;
    const key = match[1] ?? match[2] ?? match[3];
    if (section === 'snapshots') snapshotKeys.push(key);
    else if (section === 'packages') packageKeys.push(key);
  }
  const seen = new Map();
  let unparsed = 0;
  let peerSuffixed = 0;
  for (const key of [...snapshotKeys, ...packageKeys]) {
    const split = splitKey(key);
    if (!split) {
      unparsed += 1;
      continue;
    }
    if (split.peers) peerSuffixed += 1;
    const id = `${split.name}@${split.version}`;
    const current = seen.get(id);
    if (current) {
      current.occurrences += 1;
      continue;
    }
    seen.set(id, {
      name: split.name,
      version: split.version,
      occurrences: 1,
      scope: direct.has(id) ? 'direct' : 'transitive',
      dev: direct.get(id) === 'dev',
    });
  }
  // Shape drift first: when nothing parses at all, "yielded no package keys" would hide the real reason.
  if (unparsed) throw Error(`${source} has ${unparsed} package keys outside the name@version shape`);
  if (!seen.size) throw Error(`${source} yielded no package keys; the reader no longer matches its shape`);
  const entries = [...seen.values()]
    .map(entry => ({...entry, dev: entry.scope === 'direct' ? entry.dev : false}))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return {
    lockfileVersion,
    entries,
    snapshots: snapshotKeys.length,
    packages: packageKeys.length,
    peerSuffixed,
    unparsed,
    declaredDirect: direct.size,
  };
}

export function readDefaultPnpmLock() {
  return parsePnpmLock(readFileSync(defaultLockfile, 'utf8'), {source: 'v0-workbench/pnpm-lock.yaml'});
}
