/* Static inventory for the single active Studio; literal references are not runtime evidence. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const html=readFileSync('index.html','utf8'),modules=['studio/app.mjs','studio/runtime.mjs','studio/requirements.mjs','studio/project-services.mjs','studio/development.mjs','studio/engineering.mjs','studio/measurement-tools.mjs','studio/assistant-policy.mjs','studio/assistant-workspace.mjs'],code=modules.map(p=>readFileSync(p,'utf8')).join('\n');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
const controls=[...html.matchAll(/<(button|input|select|textarea)\b[^>]*\bid="([^"]+)"[^>]*>/g)].map(m=>({kind:m[1],id:m[2],literalReference:code.includes("'"+m[2]+"'")||code.includes('"'+m[2]+'"')}));
const missing=[...code.matchAll(/\$\('([^']+)'\)/g)].map(m=>m[1]).filter(x=>!ids.includes(x));assert.deepEqual(missing,[]);assert.ok(controls.filter(c=>c.kind==='button').every(c=>c.literalReference),'unreferenced button');assert.equal(existsSync('legacy'),false);assert.doesNotMatch(html,/<iframe\b/);
const inventory={scope:'static control wiring only',ids:ids.length,controls,missing,acceptance:'NOT RUN'};
if(process.argv.includes('--inventory'))console.log(JSON.stringify(inventory,null,2));else{console.log(JSON.stringify({ids:ids.length,controls:controls.length,missing},null,2));const result=spawnSync(process.execPath,['tools/browser-smoke.mjs'],{stdio:'inherit'});if(result.error)throw result.error;process.exitCode=result.status??1;}
