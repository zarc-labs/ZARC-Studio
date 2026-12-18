// SPDX-License-Identifier: Apache-2.0
// Copyright (c) ZARC Labs contributors. See LICENSE and NOTICE.
//
// tools/module-usage.mjs — unused-code / dead-module inventory report (issue #467).
//
// Scans every *.mjs module under lab/, services/ and cli/ and reports, for each
// module, which other modules import it by a static relative specifier, plus
// non-import references from package.json and .github/workflows/*.yml. The
// importer corpus is every source directory outside tests/ and the generated
// sdk/ mirror — not a fixed list — so an import from studio/, core/ or any other
// layer counts. Test importers are counted separately: a module imported only
// from tests/ is flagged, not silently treated as consumed.
//
// Report-only by rule: this tool deletes nothing and recommends nothing for
// deletion. Modules with zero non-test importers are inventory candidates for
// owner review with proven consumer parity established first.
//
// Honest limits: static scan only. Specifiers built at runtime (template
// strings, variables, conditional require), re-exports through generated
// surfaces (sdk/), and documentation-only references are NOT tracked.
// Transitive reachability from entry points is not computed; direct importer
// counts are reported as-is.
//
// Usage: node tools/module-usage.mjs --out <path> [--repo-root <path>]

import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const SCAN_DIRS = ['lab', 'services', 'cli'];
const EXCLUDED_SCAN_PREFIXES = ['node_modules/', 'sdk/', '.git/'];
// Tests are the referencing side, never a consumer that makes a module live; sdk/
// is the generated mirror of production modules, so counting it would let the
// mirror vouch for itself.
const NON_IMPORTER_DIRS = new Set(['tests', 'sdk', 'node_modules']);

const IMPORT_FROM_RE = /\bfrom\s*['"]([^'"]+)['"]/g;
const IMPORT_CALL_RE = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const REQUIRE_RE = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

function listMjsFiles(rootDir, dir) {
  const absDir = resolve(rootDir, dir);
  if (!existsSync(absDir)) return [];
  const out = [];
  const stack = [absDir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSorted(current, { withFileTypes: true })) {
      const abs = resolve(current, entry.name);
      const rel = relative(rootDir, abs).split('\\').join('/');
      if (entry.isDirectory()) {
        if (!EXCLUDED_SCAN_PREFIXES.some((p) => rel.startsWith(p))) stack.push(abs);
      } else if (entry.name.endsWith('.mjs')) {
        out.push(rel);
      }
    }
  }
  return out.sort();
}

function sourceDirs(root) {
  // Every top-level source directory, so a layer added later is counted as a
  // consumer without anyone remembering to extend a list.
  return readdirSorted(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !NON_IMPORTER_DIRS.has(e.name))
    .map((e) => e.name)
    .sort();
}

function readdirSorted(dir, options) {
  // Local import of readdir to keep the fs surface explicit; sorted for determinism.
  const { readdirSync } = require_fs();
  return readdirSync(dir, options).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function require_fs() {
  // eslint-disable-next-line no-undef
  return fsModule;
}

import * as fsModule from 'node:fs';

function extractSpecifiers(source) {
  const specs = new Set();
  for (const re of [IMPORT_FROM_RE, IMPORT_CALL_RE, REQUIRE_RE]) {
    re.lastIndex = 0;
    let m = re.exec(source);
    while (m !== null) {
      specs.add(m[1]);
      m = re.exec(source);
    }
  }
  return [...specs];
}

function resolveSpecifier(rootDir, importerRel, spec) {
  if (!spec.startsWith('.')) return null; // bare specifier: package, out of scope
  const base = resolve(rootDir, dirname(importerRel), spec);
  const candidates = [base, `${base}.mjs`, resolve(base, 'index.mjs')];
  for (const c of candidates) {
    if (existsSync(c) && readStatIsFile(c)) return relative(rootDir, c).split('\\').join('/');
  }
  return null;
}

function readStatIsFile(p) {
  return fsModule.statSync(p).isFile();
}

function textReferences(rootDir, patternFiles, needle) {
  const hits = [];
  for (const rel of patternFiles) {
    const abs = resolve(rootDir, rel);
    if (!existsSync(abs)) continue;
    if (readFileSync(abs, 'utf8').includes(needle)) hits.push(rel);
  }
  return hits;
}

export function scanModuleUsage({ repoRoot = REPO_ROOT } = {}) {
  const root = resolve(repoRoot);
  if (!existsSync(resolve(root, 'package.json'))) {
    throw new Error(`module-usage requires a repository root containing package.json; ${root} does not`);
  }

  const inScope = listMjsFiles(root, SCAN_DIRS[0])
    .concat(listMjsFiles(root, SCAN_DIRS[1]), listMjsFiles(root, SCAN_DIRS[2]))
    .sort();

  // Candidate importer corpus: every .mjs the repository ships as source, except
  // the test side and the generated sdk/ mirror — the corpus the issue #467 audit
  // used. Deriving it from the tree rather than a hard-coded directory list is the
  // point: the previous list omitted studio/, core/, diagnostics/, ui/, contracts/
  // and collaboration/, so a module imported only from studio/ was reported as
  // having no non-test importer at all.
  const importerFiles = sourceDirs(root).flatMap((d) => listMjsFiles(root, d));
  const topLevelMjs = readdirSorted(root, { withFileTypes: false })
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => name);
  const allImporters = [...new Set([...importerFiles, ...topLevelMjs])].sort();
  const testFiles = listMjsFiles(root, 'tests');

  const importersByModule = new Map(); // module -> { nonTest: Set, test: Set }
  const ensure = (mod) => {
    if (!importersByModule.has(mod)) importersByModule.set(mod, { nonTest: new Set(), test: new Set() });
    return importersByModule.get(mod);
  };
  for (const mod of inScope) ensure(mod);

  const scanForImporters = (files, bucket) => {
    for (const file of files) {
      const abs = resolve(root, file);
      if (!existsSync(abs)) continue;
      let source;
      try {
        source = readFileSync(abs, 'utf8');
      } catch {
        continue;
      }
      for (const spec of extractSpecifiers(source)) {
        const target = resolveSpecifier(root, file, spec);
        if (target === null || target === file) continue;
        if (importersByModule.has(target)) importersByModule.get(target)[bucket].add(file);
      }
    }
  };
  scanForImporters(allImporters.filter((f) => !f.startsWith('tests/')), 'nonTest');
  scanForImporters(testFiles, 'test');

  const workflowFiles = existsSync(resolve(root, '.github/workflows'))
    ? readdirSorted(resolve(root, '.github/workflows'), { withFileTypes: false })
        .filter((n) => n.endsWith('.yml') || n.endsWith('.yaml'))
        .map((n) => `.github/workflows/${n}`)
    : [];
  const packageJson = existsSync(resolve(root, 'package.json')) ? 'package.json' : null;

  const modules = inScope.map((mod) => {
    const { nonTest, test } = importersByModule.get(mod);
    const base = mod.split('/').pop();
    const packageRefs = packageJson === null ? [] : textReferences(root, [packageJson], base);
    const workflowRefs = textReferences(root, workflowFiles, base);
    let usageClass;
    if (nonTest.size > 0) usageClass = 'imported';
    else if (packageRefs.length > 0 || workflowRefs.length > 0) usageClass = 'referenced-not-imported';
    else if (test.size > 0) usageClass = 'test-only';
    else usageClass = 'no-known-consumer';
    return {
      module: mod,
      usage_class: usageClass,
      importers_non_test: [...nonTest].sort(),
      importers_test: [...test].sort(),
      package_json_references: packageRefs,
      workflow_references: workflowRefs,
    };
  });

  const byClass = {};
  for (const m of modules) byClass[m.usage_class] = (byClass[m.usage_class] ?? 0) + 1;

  return {
    schema: 'studio.module-usage/1',
    scanned_modules: modules.length,
    scanned_dirs: SCAN_DIRS,
    counts_by_usage_class: byClass,
    modules,
    honesty: {
      statement:
        'Static-scan inventory only. No module was deleted and no deletion is recommended; ' +
        'zero-non-test-importer modules are inventory candidates for owner review with ' +
        'proven consumer parity established first (issue #467 rule).',
      limits: [
        'runtime-built specifiers (variables, template strings) are not tracked',
        'generated sdk/ mirror and documentation references are not counted as importers',
        'transitive reachability from entry points is not computed',
      ],
    },
  };
}

function main(argv) {
  const args = argv.slice(2);
  let out = null;
  let repoRoot = REPO_ROOT;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--out') {
      out = args[i + 1];
      i += 1;
    } else if (args[i] === '--repo-root') {
      repoRoot = args[i + 1];
      i += 1;
    } else {
      process.stderr.write(`unknown argument: ${args[i]}\n`);
      return 2;
    }
  }
  if (out === null || out === undefined || repoRoot === undefined || typeof repoRoot !== 'string' || out === '') {
    process.stderr.write('usage: node tools/module-usage.mjs --out <path> [--repo-root <path>]\n');
    return 2;
  }
  let report;
  try {
    report = scanModuleUsage({ repoRoot });
  } catch (err) {
    process.stderr.write(`module-usage failed: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
  const text = `${JSON.stringify(report, null, 2)}\n`;
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), text, 'utf8');
  const flagged = report.modules.filter((m) => m.usage_class !== 'imported');
  process.stdout.write(
    `module-usage: ${report.scanned_modules} modules scanned; classes ${JSON.stringify(report.counts_by_usage_class)}; ${flagged.length} without non-test importers; wrote ${out}\n`,
  );
  return 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv);
}