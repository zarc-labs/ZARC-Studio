// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Static inventory for the single active Studio; literal references are not runtime evidence. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,join,normalize} from 'node:path';
const html=readFileSync('index.html','utf8');
// The scanned set is the module graph the page actually loads. A hand-kept list drifts behind
// every new module and then reports a wired control as unreferenced, so the graph is walked
// from the page's own script tags and an absent module fails the run instead of shrinking it.
const importSpec=/\b(?:from|import)\s*\(?\s*['"](\.[^'"]+\.mjs)['"]/g;
// This is a bounded static inventory, not an ECMAScript parser or proof of browser wiring.
const attribute=(tag,name)=>tag.match(new RegExp("(?:^|\\s)"+name+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(value=>value!==undefined);
const entryScripts=[...html.matchAll(/<script\b[^>]*>/gi)].map(m=>m[0])
  .filter(tag=>attribute(tag,'type')?.toLowerCase()==='module')
  .map(tag=>attribute(tag,'src')).filter(src=>src?.endsWith('.mjs'))
  .map(src=>normalize(src).replace(/\\/g,'/'));
assert.ok(entryScripts.length,'index.html declares no module scripts; the control inventory is blind');
const modules=[];const queue=[...entryScripts];const visited=new Set();
while(queue.length){const p=queue.shift();if(visited.has(p))continue;visited.add(p);
  assert.ok(existsSync(p),'module in the page graph is absent: '+p);modules.push(p);
  for(const m of readFileSync(p,'utf8').matchAll(importSpec))queue.push(normalize(join(dirname(p),m[1])).replace(/\\/g,'/'));}
const code=modules.map(p=>readFileSync(p,'utf8')).join('\n');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
const controls=[...html.matchAll(/<(button|input|select|textarea)\b[^>]*\bid="([^"]+)"[^>]*>/g)].map(m=>({kind:m[1],id:m[2],literalReference:code.includes("'"+m[2]+"'")||code.includes('"'+m[2]+'"')}));
const missing=[...code.matchAll(/\$\('([^']+)'\)/g)].map(m=>m[1]).filter(x=>!ids.includes(x));assert.deepEqual(missing,[]);assert.ok(controls.filter(c=>c.kind==='button').every(c=>c.literalReference),'unreferenced button');assert.equal(existsSync('legacy'),false);assert.doesNotMatch(html,/<iframe\b/);
const inventory={scope:'static control wiring only',entryScripts,modules:modules.length,modulePaths:modules,ids:ids.length,controls,missing,acceptance:'NOT RUN'};
if(process.argv.includes('--inventory'))console.log(JSON.stringify(inventory,null,2));else{console.log(JSON.stringify({entryScripts,modules:modules.length,modulePaths:modules,ids:ids.length,controls:controls.length,missing},null,2));const result=spawnSync(process.execPath,['tools/browser-smoke.mjs'],{stdio:'inherit'});if(result.error)throw result.error;process.exitCode=result.status??1;}
