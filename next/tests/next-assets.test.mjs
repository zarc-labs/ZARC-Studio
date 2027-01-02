// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {nextBuildAssets} from '../../desktop/next-assets.mjs';
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'studio-next-assets-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'assets'));await writeFile(join(root,'assets','index-ABCDEFGH.js'),'console.log("fixture")');
 await writeFile(join(root,'index.html'),'<html data-next-workbench><script src="/assets/index-ABCDEFGH.js"></script></html>');
 return root;
}
test('only the built React entrypoint and hashed assets are routable',async t=>{
 const dir=await fixture(t),routes=await nextBuildAssets(dir);
 assert.deepEqual([...routes.keys()].sort(),['/','/assets/index-ABCDEFGH.js','/index.html']);
 assert.equal(routes.has('/studio/app.mjs'),false);
 assert.equal(routes.has('/assets/../index.html'),false);
});
test('foreign scripts and unrecognized artifacts fail closed',async t=>{
 const dir=await fixture(t);
 await writeFile(join(dir,'index.html'),'<html data-next-workbench><script src="/evil.js"></script></html>');
 await assert.rejects(nextBuildAssets(dir),/Unresolved/);
 await writeFile(join(dir,'assets','secret.json'),'{}');
 await assert.rejects(nextBuildAssets(dir),/Unexpected/);
});
test('symlinked build content is refused',async t=>{
 const dir=await fixture(t);
 await symlink(join(dir,'index.html'),join(dir,'assets','linked-ABCDEFGH.js'));
 await assert.rejects(nextBuildAssets(dir),/Unexpected/);
});
