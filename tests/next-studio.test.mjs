import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('new shell has unique controls, ten perspectives and no embedded legacy UI',()=>{
 const html=read('index.html'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 assert.equal([...html.matchAll(/data-page="/g)].length,10);assert.doesNotMatch(html,/<iframe\b|legacy\/|lab\/workspace\.html|src\/app\.mjs/);
 for(const file of ['studio/app.mjs','studio/runtime.mjs'])for(const m of read(file).matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),file+': '+m[1]);
 for(const file of ['studio/app.mjs','studio/runtime.mjs','studio/style.css'])assert.ok(existsSync(new URL('../'+file,import.meta.url)));
});
test('new entrypoint is explicitly served by trusted host; host policy is unchanged',()=>{
 const host=read('desktop/main.mjs');for(const file of ['studio/app.mjs','studio/runtime.mjs','studio/style.css'])assert.ok(host.includes("'/"+file+"'"));
 assert.match(host,/127\.0\.0\.1/);assert.match(host,/frame-ancestors 'self'/);
});
