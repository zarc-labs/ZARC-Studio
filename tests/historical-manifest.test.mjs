// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const python=process.platform==='win32'?'python':'python3';
/* The gate reads blob bytes from this repository, so a variant of the record has to
   live inside it to be checked by path. build/ is ignored; a stray copy cannot
   become tracked evidence. */
const reject=(name,mutate,needles)=>{
 const manifest=JSON.parse(readFileSync(join(root,'manifest.json'),'utf8'));
 mutate(manifest);
 const path=join(root,'build','historical-manifest-variant.json');
 mkdirSync(dirname(path),{recursive:true});
 writeFileSync(path,Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
 const result=spawnSync(python,[join(root,'tools','manifest_pins.py'),'--manifest',path],
  {cwd:root,encoding:'utf8',env:{...process.env,ZARC_STUDIO_MANIFEST_ROOT:root}});
 rmSync(path,{force:true});
 assert.notEqual(result.status,0,`${name} must be rejected: ${result.stdout}`);
 for(const pattern of [].concat(needles))assert.ok(pattern.test(result.stderr),`${name}: expected ${pattern} in ${result.stderr}`);
};

test('foundation manifest explicitly declares historical unsigned scope',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../manifest.json',import.meta.url),'utf8'));
 assert.equal(manifest.scope,'HISTORICAL_SNAPSHOT');
 assert.equal(manifest.status,'DRAFT_UNSIGNED');
 assert.equal(manifest.version,'0.1.0-draft');
 assert.equal(manifest.source_commit,'a37c20c57446fa177de152713be2302915f6259a');
 assert.equal(manifest.source_manifest_blob,'0ae569f61e466af0dc06d3c2501b91705438c5b3');
 assert.equal(Object.keys(manifest.files).length,34);
 for(const digest of Object.values(manifest.files))assert.match(digest,/^[0-9a-f]{64}$/);
});

/* tools/manifest_pins.py carries the hermetic fixture suite (`--self-test`). These
   cases run the same checks against the real objects of this repository, because a
   gate that only ever rejects a fixture it generated itself proves nothing about the
   record it is installed to protect. */
test('the pin gate accepts the record at the commit it names',()=>{
 const result=spawnSync(python,[join(root,'tools','manifest_pins.py')],
  {cwd:root,encoding:'utf8',env:{...process.env,ZARC_STUDIO_MANIFEST_ROOT:root}});
 assert.equal(result.status,0,result.stderr);
 assert.match(result.stdout,/34 digests compared with a37c20c57446 \(source_commit\), all 34 match/);
 assert.match(result.stdout,/named but absent at HEAD: 3 \(src\/app\.mjs, src\/domain\.mjs, src\/style\.css\)/);
 assert.match(result.stdout,/proven by this run: nothing except the digests above/);
});

test('the pin gate rejects a tampered digest in the real record',()=>{
 reject('tampered digest',m=>{m.files['README.md']='0'.repeat(64);},/README\.md: digest [0-9a-f]{12}\.\.\. does not match the bytes committed at a37c20c57446/);
});

test('the pin gate rejects a path missing at source_commit but not at HEAD',()=>{
 /* src/app.mjs is exactly the path the audit called nonexistent. It is absent at HEAD
    and present at the baseline, so a HISTORICAL_SNAPSHOT must accept it. */
 reject('path absent at source_commit',m=>{delete m.files['src/app.mjs'];m.files['src/never-at-the-baseline.mjs']='0'.repeat(64);},
  /src\/never-at-the-baseline\.mjs is not present at a37c20c57446/);
});

test('the pin gate rejects a scope change that would move the baseline',()=>{
 /* This is what the audit did, and what the gate must refuse: read the same
    HISTORICAL_SNAPSHOT pins as if they described the current tree. Three pinned paths
    are gone at HEAD and most of the rest have drifted, so the run fails loudly
    instead of quietly implying the record was corrupt. No entry is deleted and
    source_commit is not touched to make that go away. */
 reject('scope moved to HEAD',m=>{delete m.source_commit;delete m.source_manifest_blob;m.scope='CURRENT_TREE';},
  [/src\/app\.mjs is not present at HEAD/,/does not match the bytes committed at HEAD/]);
 reject('undefined scope',m=>{m.scope='AUDIT_GUESS';},/scope 'AUDIT_GUESS' is not one of/);
});

test('the pin gate rejects pins regenerated against HEAD, preserving the snapshot',()=>{
 /* Recomputing every digest at HEAD is exactly the acceptance criterion the audit
    asked for. The gate must refuse it: doing that would overwrite the only record of
    what the foundation commit contained. */
 reject('regenerated against HEAD',m=>{
  for(const path of Object.keys(m.files)){
   const shown=spawnSync('git',['show',`HEAD:${path}`],{cwd:root,encoding:'buffer'});
   if(shown.status===0)m.files[path]=createHash('sha256').update(shown.stdout).digest('hex');
  }
 },/does not match the bytes committed at a37c20c57446/);
});

test('the pin gate refuses even a truthful addition to the historical record',()=>{
 /* manifest.json really is that digest at the baseline, so every pin check passes.
    It is still rejected: source_manifest_blob pins the 34-entry map, and silently
    growing a historical integrity record is how a later reader ends up unable to
    say what it ever claimed. A new pin belongs in a new CURRENT_TREE artifact. */
 reject('appended pin',m=>{m.files['manifest.json']='229068782b36ab3d59b38fe119d9ca22636d896019ac68bf92d8d36379a5a7a7';},
  [/the pin map no longer matches the map inside source_manifest_blob/]);
});
