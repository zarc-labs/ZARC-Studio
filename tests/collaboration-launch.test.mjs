// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collaborationOrigin,mountCollaborationLaunch} from '../studio/collaboration-launch.mjs';
test('only explicit canonical HTTPS origins are admitted; no embedded credentials or artifacts',()=>{
 assert.equal(collaborationOrigin('https://team.example:9443'),'https://team.example:9443/');
 assert.equal(collaborationOrigin('https://team.example/'),'https://team.example/');
 for(const url of ['http://team.example','javascript:alert(1)','https://user:pass@team.example','https://team.example/path','https://team.example/?token=secret','https://team.example/#project',' https://team.example','https://team.example\\evil','https://team.example:443','https://TEAM.example'])assert.throws(()=>collaborationOrigin(url),url);
});
test('launcher performs no navigation or network operation until the user follows the prepared link',()=>{
 function element(){return {hidden:false,value:'',textContent:'',handlers:{},addEventListener(k,f){this.handlers[k]=f;},removeAttribute(k){delete this[k];}};}
 const nodes=Object.fromEntries(['collaborationOrigin','collaborationPrepare','collaborationLink','collaborationLaunchStatus'].map(id=>[id,element()]));
 mountCollaborationLaunch({getElementById:id=>nodes[id]});
 const input=nodes.collaborationOrigin,button=nodes.collaborationPrepare,link=nodes.collaborationLink;
 assert.equal(link.hidden,true);assert.equal(link.href,undefined);
 input.value='https://approved.example:9443';button.handlers.click();
 assert.equal(link.hidden,false);assert.equal(link.href,'https://approved.example:9443/');
 input.value='https://approved.example/?secret=1';input.handlers.input();
 assert.equal(link.hidden,true);assert.equal(link.href,undefined);
 button.handlers.click();assert.equal(link.hidden,true);
});
