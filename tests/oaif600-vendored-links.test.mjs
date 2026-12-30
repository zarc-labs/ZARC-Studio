/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Every relative link inside the vendored OAIF release must resolve inside the vendored tree.
//
// examples/oaif-6.0.0/ is upstream's bytes, re-derived from one immutable commit by
// tools/oaif5-pin.mjs — the only writer. `specification/core.md` is normative prose that links to its
// sibling documents by name, and this repository ships a curated subset of the release, so a link can
// point at a path the subset does not carry. The 2026-12-30 estate review measured three such links:
// `specification/core.md:29` and `:88` to `review-values.md`, and `:109` to `requirements.md`.
//
// Repairing them inside the mirror is not available: editing a vendored byte would make
// docs/oaif-6.0.0-release-pin.json describe bytes that do not exist at the revision it names, which is
// the failure the whole pin exists to prevent. So the two documents joined the vendored set instead —
// pinned rows, not hand-placed copies — and this gate keeps the invariant that made that the right
// fix: the mirror has no unresolved relative link, and the pin is what accounts for the bytes a link
// lands on.
//
// Both directions are covered. A vendored document that gains a dangling link fails. So does a
// mirrored byte that stops being a row of the release pin, because then a link can land on content the
// pin does not claim.
//
// What this deliberately does not claim: it proves navigation and pin coverage, not the correctness of
// any upstream sentence, and it advances no status. `core/oaif-revision.mjs` still states
// `normativeAdmission:false` and `consumerCutover:'NOT_AUTHORIZED'`; vendoring a document is not
// admission of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIRROR = 'examples/oaif-6.0.0';
const INLINE_LINK = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const ABSOLUTE = /^(?:https?:|mailto:|ftp:|data:|\/\/)/i;

/** Every Markdown file under `root`, as forward-slash relative paths, sorted. */
function markdownFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const here = join(dir, entry.name);
      if (entry.isDirectory()) walk(here);
      else if (entry.isFile() && entry.name.endsWith('.md')) out.push(relative(root, here).split(sep).join('/'));
    }
  };
  if (existsSync(root)) walk(root);
  return out.sort();
}

/**
 * Every inline relative Markdown link under `root` that does not resolve inside `root`.
 *
 * A target resolves against the linking file's own directory first, then against the mirror root,
 * because upstream prose uses both the sibling form (`review-values.md`) and the up-one form
 * (`../edition6/release.json`). An absolute URL and a same-document anchor are not this tree's
 * business; a fragment on a relative path still has to land on a real file.
 */
function unresolvedLinks(root) {
  const found = [];
  for (const rel of markdownFiles(root)) {
    const lines = readFileSync(join(root, rel), 'utf8').split('\n');
    lines.forEach((line, index) => {
      for (const match of line.matchAll(INLINE_LINK)) {
        const target = match[1];
        if (ABSOLUTE.test(target)) continue;
        const path = target.split('#')[0];
        if (!path) continue;
        const sibling = resolve(root, dirname(rel), path);
        const fromRoot = resolve(root, path);
        if (!existsSync(sibling) && !existsSync(fromRoot)) found.push({ site: `${rel}:${index + 1}`, target });
      }
    });
  }
  return found.sort((a, b) => (`${a.site}|${a.target}` < `${b.site}|${b.target}` ? -1 : 1));
}

/** Tracked Markdown under the mirror — the population the real legs read, so they cannot be vacuous. */
function trackedMarkdown() {
  return execFileSync('git', ['-C', ROOT, 'ls-files', '--', `${MIRROR}/*.md`], { encoding: 'utf8' })
    .split('\n').filter(Boolean).map((p) => p.split('\\').join('/'));
}

test('the vendored mirror resolves every relative link it contains', () => {
  const found = unresolvedLinks(join(ROOT, MIRROR));
  assert.deepEqual([], found, 'unresolved relative links in the vendored OAIF mirror: ' +
    found.map((row) => `${row.site} -> ${row.target}`).join(', '));
});

test('the mirror leg reads the whole pinned Markdown population, not an empty one', () => {
  // A scanner over no files passes for the wrong reason, so the population it read is named against
  // an independent source: the release pin's own Markdown rows. Measured at this revision the mirror
  // carries five Markdown documents and three inline links, all three in specification/core.md, which
  // is what the leg below refuses to let fall to zero.
  const pin = JSON.parse(readFileSync(join(ROOT, 'docs/oaif-6.0.0-release-pin.json'), 'utf8'));
  const pinnedMarkdown = pin.files.map((row) => row.path).filter((p) => p.endsWith('.md')).sort();
  const tracked = trackedMarkdown();
  assert.deepEqual(pinnedMarkdown, tracked, 'the Markdown the walker sees and the Markdown the pin claims' +
    ' are different sets, so a link can land outside what this gate checks');
  assert.ok(tracked.includes(`${MIRROR}/specification/core.md`),
    'the normative document this gate exists to keep navigable is no longer tracked');
  let links = 0;
  for (const rel of tracked) {
    links += [...readFileSync(join(ROOT, rel), 'utf8').matchAll(INLINE_LINK)].length;
  }
  assert.ok(links >= 3, `${links} inline links across ${tracked.length} documents — the walker matches` +
    ' almost nothing, so a clean verdict above would mean nothing');
});

test('each vendored Markdown byte is a row of the release pin', () => {
  const pin = JSON.parse(readFileSync(join(ROOT, 'docs/oaif-6.0.0-release-pin.json'), 'utf8'));
  const byPath = new Map(pin.files.map((row) => [row.path, row]));
  const tracked = trackedMarkdown();
  for (const rel of tracked) {
    const row = byPath.get(rel);
    assert.ok(row, `${rel} sits in the mirror but no pin row claims it, so a link can land on` +
      ' unpinned bytes');
    const bytes = readFileSync(join(ROOT, rel));
    assert.equal(row.bytes, bytes.length, `${rel} byte count moved away from the pin`);
    assert.equal(row.sha256, createHash('sha256').update(bytes).digest('hex'),
      `${rel} no longer matches the pin digest`);
  }
  const index = JSON.parse(readFileSync(join(ROOT, MIRROR, 'index.json'), 'utf8'));
  assert.equal(pin.file_count, index.file_count, 'the pin and the vendored index disagree about the set size');
  assert.equal(pin.file_count, byPath.size, 'the pin lists duplicate paths');
});

test('the cited sibling documents are pinned bytes, not untracked copies', () => {
  const pin = JSON.parse(readFileSync(join(ROOT, 'docs/oaif-6.0.0-release-pin.json'), 'utf8'));
  const index = JSON.parse(readFileSync(join(ROOT, MIRROR, 'index.json'), 'utf8'));
  const cited = ['specification/core.md', 'specification/review-values.md', 'specification/requirements.md'];
  for (const origin of cited) {
    const path = `${MIRROR}/${origin}`;
    const row = pin.files.find((entry) => entry.path === path);
    assert.ok(row, `${path} is cited by the mirror but named by no pin row`);
    assert.ok(index.files.some((entry) => entry.path === path), `${path} is absent from the vendored index`);
    assert.ok(trackedMarkdown().includes(path), `${path} is pinned but not tracked`);
    assert.equal(row.sha256, createHash('sha256').update(readFileSync(join(ROOT, path))).digest('hex'),
      `${path} bytes do not reproduce the pin`);
  }
  // The citation itself: if upstream stops linking, the rows stay (they are normative prose this
  // repository reads), but this gate's reason for existing is recorded rather than assumed.
  const core = readFileSync(join(ROOT, `${MIRROR}/specification/core.md`), 'utf8').split('\n');
  assert.match(core[28] ?? '', /\]\(review-values\.md\)/, 'core.md line 29 no longer cites review-values.md');
  assert.match(core[87] ?? '', /\]\(review-values\.md\)/, 'core.md line 88 no longer cites review-values.md');
  assert.match(core[108] ?? '', /\]\(requirements\.md\)/, 'core.md line 109 no longer cites requirements.md');
});

test('a dangling link the mirror gains is reported, not missed', () => {
  // Positive control: a fixture with one broken sibling link, one working anchor link and one
  // working up-one link must yield exactly the one finding. Without this leg the clean verdict above
  // could be a scanner that matches nothing.
  const holder = join(ROOT, '.tmp-vendored-link-fixture');
  try {
    mkdirSync(join(holder, 'specification'), { recursive: true });
    mkdirSync(join(holder, 'edition6'), { recursive: true });
    writeFileSync(join(holder, 'specification', 'core.md'), [
      'line one',
      'see [values](review-values.md) and [anchor](anchor-doc.md#x).',
      'up one [release](../edition6/release.json), out of tree [web](https://example.com/x.md).',
      '',
    ].join('\n'), 'utf8');
    writeFileSync(join(holder, 'specification', 'anchor-doc.md'), '# anchor\n', 'utf8');
    writeFileSync(join(holder, 'edition6', 'release.json'), '{}\n', 'utf8');
    const found = unresolvedLinks(holder);
    assert.deepEqual([{ site: 'specification/core.md:2', target: 'review-values.md' }], found,
      'the scanner missed the one hole the fixture opens, or invented another');
    assert.deepEqual(['specification/anchor-doc.md', 'specification/core.md'], markdownFiles(holder),
      'the recursive walker mis-listed the fixture: it must see both documents and no .json');
  } finally {
    rmSync(holder, { recursive: true, force: true });
  }
  assert.ok(!existsSync(holder), 'the fixture outlived its own test');
});
