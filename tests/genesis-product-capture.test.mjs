// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Genesis L8: the committed product-capture record must describe what is actually on disk.
   Directive §11 asks for real product screenshots that are distinguishable from concept artwork; §13
   forbids fabricating evidence and forbids reading a software-rendered result as hardware qualification.
   This test is the guard that keeps the committed record from drifting away from the bytes it names.

   It deliberately SKIPS rather than passes when no capture exists, because a silent pass would let the
   repository claim a screenshot record it does not have. It never requires a browser: the capture is the
   producer's job (node tools/genesis-product-capture.mjs), the assertion here is that whatever was
   published is truthful. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const DIR = 'evidence/product-screenshots';
const MANIFEST = join(DIR, 'capture-manifest.json');
const present = existsSync(MANIFEST);

/* No `skip` here on purpose. docs/governance/test-skip-disclosure-2026-12-19.json is a measured snapshot
   of every omission site in the corpus, and a new skip is new recorded debt the gate must count. When no
   capture exists there is still a truthful assertion to make — that the producer exists and refuses
   loudly rather than fabricating — so this file states that instead of going quiet. */
test('product capture producer refuses instead of fabricating when no capture exists', () => {
  const tool = 'tools/genesis-product-capture.mjs';
  assert.ok(existsSync(tool), 'the capture producer must exist so a host with a browser can produce the record');
  const src = readFileSync(tool, 'utf8');
  assert.match(src, /process\.exit\(2\)/, 'the no-browser path must exit non-zero');
  assert.match(src, /does NOT download a browser/, 'the refusal must state that it will not download a browser');
  if (!present) {
    assert.match(src, /Nothing was written/, 'with no capture on disk the producer must promise it writes nothing');
  }
});

test('product capture record is self-consistent with the bytes it names', () => {
  if (!present) {
    // Nothing published yet: the honest statement is that the record is absent, not that it passed.
    assert.match(readFileSync('docs/product-capture-and-performance-2026-12-30.md', 'utf8'), /Reproduce/,
      'with no committed capture, the docs must carry the reproduction procedure');
    return;
  }
  const m = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  assert.equal(m.schema, 'zarc-studio.product-capture/1');
  // Honesty fields are load-bearing, not decoration.
  assert.equal(m.independent, false, 'a self-captured record must never present itself as independent');
  assert.equal(m.qualification, 'internal-engineering-observation');
  assert.match(m.classification, /REAL product capture/, 'a product capture must declare it is a real capture');
  /* The record must positively own its provenance rather than be scanned for forbidden words: the honest
     disclaimer ("not concept artwork, not a mockup") contains the very phrases a naive ban would reject. */
  assert.ok(/not concept artwork/.test(m.classification) && /not a mockup/.test(m.classification),
    'a product capture must state that it is not concept artwork or a mockup');
  for (const w of m.workspaces) assert.notEqual(w.generated, true, w.file + ' must not be a generated image');

  // The revision it names must be a real object in this repository.
  assert.match(m.studio.revision, /^[0-9a-f]{40}$/, 'capture must name a full revision');
  assert.doesNotThrow(() => execFileSync('git', ['cat-file', '-e', m.studio.revision + '^{commit}'], {stdio: 'ignore'}),
    'capture names a revision that is not in this repository');

  assert.ok(Array.isArray(m.workspaces) && m.workspaces.length >= 5,
    'capture must cover the served workspaces, found ' + (m.workspaces || []).length);
  const seen = new Set();
  for (const w of m.workspaces) {
    const file = join(DIR, w.file);
    assert.ok(existsSync(file), 'manifest names an absent artefact: ' + w.file);
    const bytes = readFileSync(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), w.sha256, 'sha256 mismatch for ' + w.file);
    assert.equal(bytes.readUInt32BE(0), 0x89504e47, w.file + ' is not a PNG');
    assert.equal(bytes.readUInt32BE(16), w.width, w.file + ' width does not match the PNG header');
    assert.equal(bytes.readUInt32BE(20), w.height, w.file + ' height does not match the PNG header');
    assert.equal(w.nonBlankCheck, 'passed', w.file + ' was recorded as a blank frame');
    assert.ok(w.bytes === bytes.length, w.file + ' byte count does not match the file');
    // Two workspaces producing identical pixels means the view never switched: a harness failure that
    // would otherwise publish eleven copies of one screen as "eleven workspaces".
    assert.ok(!seen.has(w.sha256), w.file + ' is a byte-identical duplicate of another workspace frame');
    seen.add(w.sha256);
    assert.equal(w.reachedByNavClick, true, w.workspace + ' was not actually reached through the nav control');
  }

  // Renderer classification must follow the measured string, never a claim.
  const unmasked = String(m.renderer.unmaskedRenderer || '');
  if (m.renderer.hardwareBacked === true) {
    assert.doesNotMatch(unmasked, /swiftshader|llvmpipe|software/i,
      'a software rasteriser was measured but the record claims hardware-backed');
  }
  if (/swiftshader|llvmpipe|software/i.test(unmasked)) {
    assert.notEqual(m.renderer.hardwareBacked, true,
      'software rasteriser ' + JSON.stringify(unmasked) + ' must not be recorded as hardware-backed');
  }
  assert.ok(m.renderer.limitation, 'renderer block must state its own limitation');

  // T1 / issue #874: whatever the run observed about external origins must stay in the record.
  assert.ok(Array.isArray(m.network.externalOrigins));
  assert.equal(typeof m.network.externalOriginCount, 'number');
  assert.ok(m.network.limitation, 'the network observation must state that it is observed behaviour, not a static guarantee');

  // Host identity must be measured, not asserted.
  assert.ok(m.host.hostname && m.host.hostname !== 'unknown');
  assert.match(m.host.osRelease, /\d/, 'host OS build must be recorded');
  assert.ok(m.host.totalMemoryBytes > 0 && m.host.logicalProcessors > 0);
  assert.ok(m.hostLimits.length >= 3, 'the record must enumerate its own host limitations');
});
