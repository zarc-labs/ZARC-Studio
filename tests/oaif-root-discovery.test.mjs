/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Regression coverage for the sibling OAIF checkout resolution: the documented
// default must not silently depend on one fixed workspace layout. Resolution is
// environment override first, then the documented default, then git-remote-
// derived sibling discovery, then an actionable reason naming the layout.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
 DEFAULT_ROOT_SPECIFIER,
 ROOT_ENVIRONMENT_VARIABLE,
 discoverOaifSibling,
 inspectOaifRoot,
 remoteRepositoryName,
 resolveOaifRoot,
} from '../tools/oaif-consumer-source.mjs';
import {
 MEASURED_UPSTREAM_REVISIONS,
 SIBLING_CHECKOUT_DEPENDENT,
 blockedReport,
 describeOaifCheckout,
 resolveOaifRoot as resolveHookOaifRoot,
} from '../tools/oaif-conformance-hook.mjs';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const temporary = [];
const initOaif = root => {
 mkdirSync(root, { recursive: true });
 const git = args => execFileSync('git', ['-C', root, ...args], { stdio: 'ignore' });
 git(['init']);
 git(['-c', 'user.name=OAIF Test', '-c', 'user.email=oaif-test@example.invalid', 'commit', '--allow-empty', '-m', 'fixture']);
 git(['remote', 'add', 'origin', 'https://github.com/zarc-labs/OAIF.git']);
 return root;
};

const scratch = () => {
 const directory = mkdtempSync(join(tmpdir(), 'oaif-root-'));
 temporary.push(directory);
 return directory;
};
after(() => { for (const directory of temporary) rmSync(directory, { recursive: true, force: true }); });

test('remote URLs are parsed into repository names without touching git', () => {
 assert.equal(remoteRepositoryName('https://github.com/zarc-labs/ZARC-Studio.git'), 'ZARC-Studio');
 assert.equal(remoteRepositoryName('https://github.com/zarc-labs/OAIF'), 'OAIF');
 assert.equal(remoteRepositoryName('git@github.com:zarc-labs/ZARC-Studio.git'), 'ZARC-Studio');
 assert.equal(remoteRepositoryName('https://github.com/zarc-labs/OAIF/'), 'OAIF');
 assert.equal(remoteRepositoryName('not a url'), null);
 assert.equal(remoteRepositoryName(undefined), null);
});

test('the environment override wins and a blank value falls back to the default', () => {
 const base = scratch();
 const studio = join(base, 'workspace', 'ZARC-Studio');
 mkdirSync(studio, { recursive: true });
 const supplied = resolveOaifRoot({ env: { OAIF_STUDIO_ROOT: '../OAIF' }, repositoryRoot: studio });
 assert.equal(supplied.source, 'environment');
 assert.equal(supplied.root, resolve(studio, '../OAIF'));
 const blank = resolveOaifRoot({ env: { OAIF_STUDIO_ROOT: '  ' }, repositoryRoot: studio });
 assert.equal(blank.source, 'default');
 assert.equal(blank.specifier, DEFAULT_ROOT_SPECIFIER);
 assert.equal(ROOT_ENVIRONMENT_VARIABLE, 'OAIF_STUDIO_ROOT');
});

test('the documented default resolves when it exists', async () => {
 const base = scratch();
 // studio root at <base>/workspace/studio makes ../../OAIF land at <base>/OAIF.
 const studio = join(base, 'workspace', 'studio');
 const oaif = join(base, 'OAIF');
 mkdirSync(studio, { recursive: true });
 initOaif(oaif);
 const inspected = await inspectOaifRoot({ env: {}, repositoryRoot: studio });
 assert.equal(inspected.available, true);
 assert.equal(inspected.source, 'default');
 assert.equal(inspected.root, oaif);
 assert.match(inspected.revision, /^[0-9a-f]{40}$/);
});

test('a relocated worktree finds the OAIF checkout by sibling discovery', async () => {
 const base = scratch();
 // Programme-worktree style layout: the default ../../OAIF (<base>/group/OAIF)
 // does not exist, but an OAIF checkout sits under a shared ancestor.
 const worktree = join(base, 'group', 'studio-wt', 'w1-reconcile');
 const oaif = join(base, 'OAIF');
 mkdirSync(worktree, { recursive: true });
 initOaif(oaif);
 const inspected = await inspectOaifRoot({ env: {}, repositoryRoot: worktree });
 assert.equal(inspected.available, true);
 assert.equal(inspected.source, 'sibling');
 assert.equal(inspected.root, oaif);
 const discovery = await discoverOaifSibling({ repositoryRoot: worktree });
 assert.equal(discovery.root, oaif);
 assert.ok(discovery.tried.length >= 1);
});

test('an explicit environment override is never replaced by discovery', async () => {
 const base = scratch();
 const studio = join(base, 'workspace', 'studio');
 mkdirSync(join(base, 'workspace', 'OAIF'), { recursive: true });
 mkdirSync(studio, { recursive: true });
 const inspected = await inspectOaifRoot({
  env: { OAIF_STUDIO_ROOT: join(scratch(), 'missing') }, repositoryRoot: studio,
 });
 assert.equal(inspected.available, false);
 assert.equal(inspected.source, 'environment');
 assert.match(inspected.reason, /OAIF checkout not found at/);
 assert.match(inspected.reason, /OAIF_STUDIO_ROOT/);
});

test('with nothing to find the reason names the expected sibling layout', async () => {
 const base = scratch();
 const studio = join(base, 'deep', 'layout', 'studio');
 mkdirSync(studio, { recursive: true });
 const inspected = await inspectOaifRoot({ env: {}, repositoryRoot: studio });
 assert.equal(inspected.available, false);
 assert.equal(inspected.source, 'default');
 assert.match(inspected.reason, /OAIF checkout not found at/);
 assert.match(inspected.reason, /sibling discovery found no OAIF checkout/);
 assert.match(inspected.reason, /expected layout: an OAIF checkout as a sibling directory/);
 assert.match(inspected.reason, /OAIF_STUDIO_ROOT/);
 const discovery = await discoverOaifSibling({ repositoryRoot: studio });
 assert.equal(discovery.root, null);
 assert.ok(discovery.tried.length >= 1);
});

test('automatic discovery refuses named impostors and ambiguous verified checkouts', async () => {
 const base = scratch();
 const studio = join(base, 'group', 'worktree', 'studio');
 mkdirSync(studio, { recursive: true });
 mkdirSync(join(base, 'OAIF'));
 assert.equal((await discoverOaifSibling({ repositoryRoot: studio })).root, null);
 initOaif(join(base, 'OAIF-one'));
 initOaif(join(base, 'OAIF-two'));
 const ambiguous = await discoverOaifSibling({ repositoryRoot: studio });
 assert.equal(ambiguous.root, null);
 assert.equal(ambiguous.ambiguous, true);
 const explicit = await inspectOaifRoot({ env: { OAIF_STUDIO_ROOT: join(base, 'OAIF-one') }, repositoryRoot: studio });
 assert.equal(explicit.available, true);
});

// --- The conformance hook's independent restatement (2026-12-19) -------------
// tools/oaif-conformance-hook.mjs deliberately re-states the root contract of
// tools/oaif-consumer-source.mjs instead of importing it. Two independent
// canonicalisers agreeing is the evidence, so these tests compare them rather
// than merging them. Every fixture is a scratch directory: no test here reads the
// real sibling OAIF checkout, and none of them can pass by skipping.

test('the conformance hook restates the same root contract as the consumer source', () => {
 assert.equal(SIBLING_CHECKOUT_DEPENDENT, true);
 // The two root resolvers are independent implementations, not aliases: they must
 // agree on output without sharing code. That agreement is the evidence.
 assert.notEqual(resolveHookOaifRoot, resolveOaifRoot);
 // The two implementations must name the same environment variable and default.
 const base = scratch();
 const studio = join(base, 'workspace', 'studio');
 mkdirSync(studio, { recursive: true });
 const cases = [
  { env: {}, label: 'default' },
  { env: { OAIF_STUDIO_ROOT: '  ' }, label: 'blank' },
  { env: { OAIF_STUDIO_ROOT: '../OAIF' }, label: 'environment' },
  { env: { OAIF_STUDIO_ROOT: join(base, 'somewhere', 'OAIF') }, label: 'absolute' },
 ];
 for (const { env, label } of cases) {
  const source = resolveOaifRoot({ env, repositoryRoot: studio });
  const hook = resolveHookOaifRoot({ env, repositoryRoot: studio });
  assert.equal(hook.source, source.source, label + ': source disagrees between the two implementations');
  assert.equal(hook.root, source.root, label + ': root disagrees between the two implementations');
  assert.equal(hook.specifier, source.specifier, label + ': specifier disagrees');
 }
 // Positive control: the comparison above is not comparing two empty objects.
 assert.equal(resolveHookOaifRoot({ env: {}, repositoryRoot: studio }).specifier, DEFAULT_ROOT_SPECIFIER);
 assert.equal(ROOT_ENVIRONMENT_VARIABLE, 'OAIF_STUDIO_ROOT');
});

test('the conformance hook reports an unresolvable sibling instead of degrading silently', () => {
 const base = scratch();
 const studio = join(base, 'deep', 'layout', 'studio');
 mkdirSync(studio, { recursive: true });
 const checkout = describeOaifCheckout({ env: {}, repositoryRoot: studio, revisionProbe: () => ({ revision: null, detail: 'not probed' }) });
 assert.equal(checkout.state, 'UNRESOLVED');
 assert.match(checkout.reason, /OAIF checkout not found at/);
 assert.match(checkout.reason, new RegExp(ROOT_ENVIRONMENT_VARIABLE));
 // The reason must carry the measured upstream fact, dated, not a bare fault line.
 assert.match(checkout.reason, new RegExp(MEASURED_UPSTREAM_REVISIONS.main));
 assert.match(checkout.reason, new RegExp(MEASURED_UPSTREAM_REVISIONS.measured_on));
 const blocked = blockedReport({ checkout, reason: checkout.reason });
 assert.equal(blocked.state, 'UNRESOLVED');
 assert.equal(blocked.summary.pass, 0);
 assert.equal(blocked.summary.unresolved, 1);
 assert.equal(blocked.acceptance, 'NOT RUN');
 assert.match(blocked.conformance_claim, /NONE/);
});

test('the conformance hook CLI emits a machine-readable UNRESOLVED report on an absent checkout', () => {
 const absent = join(scratch(), 'absent-oaif');
 // execFileSync throws on a non-zero exit; this leg must observe exit 1, so spawn.
 const run = spawnSync(process.execPath, ['tools/oaif-conformance-hook.mjs'], {
  cwd: REPOSITORY_ROOT, encoding: 'utf8', timeout: 120000, windowsHide: true,
  env: { ...process.env, [ROOT_ENVIRONMENT_VARIABLE]: absent },
 });
 assert.equal(run.status, 1, 'an unresolvable sibling must not exit 0');
 const report = JSON.parse(run.stdout);
 assert.equal(report.schema, 'studio.oaif-conformance-hook/1');
 assert.equal(report.state, 'UNRESOLVED');
 assert.equal(report.sibling_checkout_dependent, true);
 assert.equal(report.acceptance, 'NOT RUN');
 assert.equal(report.summary.pass, 0);
 assert.equal(report.summary.unresolved, 1);
 assert.deepEqual(report.checks, []);
 assert.match(report.root_resolution.reason, /OAIF checkout not found at/);
 // The candidate authority state is reported too; on pre-main the PR #813 pin
 // document is absent and that is a state, never a module-resolution crash.
 assert.ok(['RESOLVED', 'UNRESOLVED'].includes(report.candidate_authority.status));
 assert.match(report.conformance_claim, /NONE/);
});
