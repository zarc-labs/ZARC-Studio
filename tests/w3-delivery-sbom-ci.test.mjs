/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W3-DELIVERY: CI reproducibility of the shipped SBOM.

   docs/software-bill-of-materials.json is a committed projection of the pinned
   lockfile. tests/product-version-authority.test.mjs proves it is not stale (its
   lockfileSha256 matches the committed lockfile bytes), but a field-level match
   does not prove the document can be regenerated: a hand-edited file with a
   correct digest passes that gate. The reproducibility proof therefore has to run
   in CI: regenerate the document from package-lock.json, reject any drift against
   the committed bytes, and retain the artifact.

   This suite is the coupling that keeps that proof honest. It reads the workflow
   that owns the step, so deleting the step or weakening the drift assertion fails
   here rather than silently removing the only regeneration evidence.

   Home: .github/workflows/lab-browser.yml (`Studio frontend browser`). The
   dependency-provenance gate family (npm ci from the lockfile, tools/licence.mjs,
   tools/graphics-dependency.mjs) already lives there, and that workflow already
   retains evidence with the repository's single upload-artifact pin. verify.yml is
   the other natural home, but it is byte-locked by tests/source-trace.test.mjs
   (admitted blob abc58ee622099980b013664978b5b44f6c89657c, action-revision-line
   edits only), so no new step can be added to it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildSbom,sbomText,deriveNonNpmRuntimes} from '../tools/w3-delivery-sbom.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(ROOT,path),'utf8');

const WORKFLOW='.github/workflows/lab-browser.yml';
const PILOT='.github/workflows/main-verification-pilot.yml';
const SBOM='docs/software-bill-of-materials.json';
const GENERATION='npm run sbom -- --out '+SBOM;
// The one upload-artifact revision the repository standardises on (v7.0.2).
const ARTIFACT_PIN='cf430e030ddbb5b0abf93d22962f4752f3646cd9';

/* Step blocks are split on the six-space list marker the jobs in this repository
   use. A block is one step: its `uses:`/`run:`/`with:` lines stay together, so an
   assertion about a step cannot be satisfied by two unrelated steps. */
function steps(source){
 const blocks=[];
 let current=null;
 for(const line of source.split(/\r?\n/)){
  if(/^ {6}- /.test(line)){
   if(current)blocks.push(current.join('\n'));
   current=[line];
  } else if(current)current.push(line);
 }
 if(current)blocks.push(current.join('\n'));
 return blocks;
}

const workflow=steps(read(WORKFLOW));

test('the sbom npm script is the generator the CI step invokes',()=>{
 const pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.scripts.sbom,'node tools/w3-delivery-sbom.mjs',
  'package.json must keep declaring the sbom script the CI reproducibility step calls');
});

test('CI regenerates the shipped SBOM from the lockfile',()=>{
 const step=workflow.find(block=>block.includes(GENERATION));
 assert.ok(step,`${WORKFLOW} has no step running \`${GENERATION}\`; the committed SBOM has no regeneration proof in CI`);
 assert.match(step,/set -eu/,
  'the regeneration step must abort on the first failing command');
});

test('CI rejects any drift between the regenerated SBOM and the committed bytes',()=>{
 const step=workflow.find(block=>block.includes(GENERATION));
 assert.ok(step,`${WORKFLOW} no longer regenerates ${SBOM}`);
 assert.match(step,/git [^\n]*diff[^\n]*--exit-code[^\n]*--\s*'?docs\/software-bill-of-materials\.json/,
  'the regeneration must be followed by a git diff --exit-code assertion on the committed SBOM');
 assert.ok(step.indexOf(GENERATION)<step.search(/git [^\n]*diff[^\n]*--exit-code/),
  'the drift assertion must run after the regeneration, not before it');
});

test('CI retains the regenerated SBOM as a release artifact',()=>{
 const step=workflow.find(block=>/uses: actions\/upload-artifact@/.test(block)&&block.includes(SBOM));
 assert.ok(step,`${WORKFLOW} does not upload ${SBOM} as an artifact`);
 assert.match(step,new RegExp('uses: actions/upload-artifact@'+ARTIFACT_PIN+' # v7\\.0\\.2'),
  'the artifact step must use the repository-wide pinned upload-artifact revision');
 assert.match(step,/retention-days: \d+/,
  'the artifact must state its retention like the neighbouring evidence steps');
 assert.match(step,/if-no-files-found: error/,
  'a missing SBOM artifact must fail the job rather than warn');
 // After a failed drift check the tree holds the regenerated document, not the
 // shipped one, so retaining the artifact unconditionally would archive the
 // wrong bytes under the shipped name.
 assert.doesNotMatch(step,/if:\s*always\(\)/,
  'the SBOM artifact must be retained only when the drift gate passed');
});

test('the SBOM workflow keeps one upload-artifact revision',()=>{
 const pins=[...new Set([...read(WORKFLOW).matchAll(/actions\/upload-artifact@([0-9a-f]{40})/g)].map(match=>match[1]))];
 assert.deepEqual(pins,[ARTIFACT_PIN],`${WORKFLOW} mixes upload-artifact revisions`);
});

test('the reproducibility proof runs before the browser toolchain install',()=>{
 const generation=workflow.findIndex(block=>block.includes(GENERATION));
 const browser=workflow.findIndex(block=>/playwright install/.test(block));
 assert.ok(generation>=0,`${WORKFLOW} no longer regenerates the SBOM`);
 assert.ok(browser>=0,'the browser toolchain step disappeared; this ordering guard needs revisiting');
 assert.ok(generation<browser,
  'dependency provenance must fail cheaply, before the Chromium toolchain is installed');
});

test('the chosen workflow is reached by the consolidated verification run',()=>{
 assert.match(read(PILOT),/uses: \.\/\.github\/workflows\/lab-browser\.yml/,
  `${WORKFLOW} is no longer called by ${PILOT}, so its SBOM gate would not run`);
});

test('the committed SBOM is byte-identical to the generator output for this lockfile',()=>{
 // S3-017: the shipped document must be the generator's FULL output, including the
 // declared non-npm runtime section the release asset needs; deriving keeps this proof
 // honest if README, the Playwright pin or desktopCandidate moves again.
 // Inputs mirror the CLI exactly, including the second lockfile: a test that re-derived only the npm
 // graph would have called a document missing its pnpm section "byte-identical".
 const built=sbomText(buildSbom({lockText:read('package-lock.json'),packageText:read('package.json'),nonNpmRuntimes:deriveNonNpmRuntimes({packageText:read('package.json')}),pnpmText:read('v0-workbench/pnpm-lock.yaml')}));
 assert.equal(read(SBOM),built,
  `${SBOM} is not the generator's own bytes; regenerate with: ${GENERATION}`);
});
