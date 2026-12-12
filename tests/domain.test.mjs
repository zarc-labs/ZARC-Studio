import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vehicle,Registry} from '../src/domain.mjs';

const fixture=n=>JSON.parse(readFileSync(new URL(`../examples/${n}.json`,import.meta.url)));

test('vendor local-name collision stays namespaced',()=>{
 const r=new Registry();
 r.install(fixture('alpha'));
 r.install(fixture('beta'));
 assert.equal(r.list().length,2);
 assert.notEqual(r.list()[0].key,r.list()[1].key);
 assert.notEqual(r.list()[0].unit,r.list()[1].unit);
});

test('permissions and executable capabilities rejected',()=>{
 const r=new Registry();
 const a=fixture('alpha');
 a.permissions=['network'];
 assert.throws(()=>r.install(a));
 assert.equal(r.list().length,0);
});

test('transactional manifest rejection',()=>{
 const r=new Registry();
 const a=fixture('alpha');
 a.signals.push({...a.signals[0]});
 assert.throws(()=>r.install(a));
 assert.equal(r.list().length,0);
});

test('uninstall does not affect unrelated provider',()=>{
 const r=new Registry();
 r.install(fixture('alpha'));
 r.install(fixture('beta'));
 assert.equal(r.uninstall('fictional.alpha@1.0.0'),true);
 assert.equal(r.list()[0].key,'fictional.beta/v1/velocity');
});

test('determinism and reset',()=>{
 const v=new Vehicle();
 const run=()=>Array.from({length:50},()=>v.step({throttle:.6,brake:0,steering:.2}));
 const first=run();
 v.reset();
 assert.deepEqual(run(),first);
 assert.equal(v.snapshot().timeMs,5000);
});

test('removal preview nonmutating; removed samples unavailable; restore',()=>{
 const v=new Vehicle();
 assert.deepEqual(v.previewRemoval('drive').signals,['acceleration']);
 assert.equal(v.samples().find(s=>s.id==='acceleration').quality,'valid');
 v.remove('drive');
 const s=v.step({throttle:1,brake:0,steering:0}).find(s=>s.id==='acceleration');
 assert.equal(s.quality,'unavailable');
 assert.equal(s.value,null);
 assert.equal(v.snapshot().speed,0);
 v.restore('drive');
 assert.equal(v.step({throttle:1,brake:0,steering:0}).find(s=>s.id==='acceleration').quality,'valid');
 assert.ok(v.snapshot().speed>0);
});

test('invalid simulation input leaves time unchanged',()=>{
 const v=new Vehicle();
 assert.throws(()=>v.step({throttle:2,brake:0,steering:0}));
 assert.equal(v.snapshot().timeMs,0);
});

test('sample provenance and timestamp',()=>{
 const v=new Vehicle();
 for(const s of v.step({throttle:0,brake:0,steering:0})){
  assert.equal(s.timestampMs,100);
  assert.equal(s.sourceKind,'simulated');
  assert.equal(s.clockDomain,'simulation');
 }
});
