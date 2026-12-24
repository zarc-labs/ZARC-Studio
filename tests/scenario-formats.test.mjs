/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Real coverage for the bounded ASAM OpenDRIVE (.xodr) and OpenSCENARIO (.xosc)
   importers. Unlike the earlier records for STD-026/STD-027, every case here
   loads the committed fixture files from disk and asserts on the parsed
   structure the modules actually return.

   Scope note (honest by construction): these are pure-function unit tests over
   the repository's own synthetic fixtures. They are NOT evidence of OpenDRIVE or
   OpenSCENARIO compliance, NOT evidence against a surveyed or vendor-authored
   road network, and NOT a runtime/UI import claim. Neither parser is reachable
   from the Studio product surface; see docs/protocol-reachability.md. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {parseOpenDrive,OPENDRIVE_COMPATIBILITY} from '../lab/scenario-opendrive.mjs';
import {parseOpenScenario,OPENSCENARIO_COMPATIBILITY,OPENSCENARIO_DECISION} from '../lab/scenario-openscenario.mjs';
import {parseXml} from '../lab/scenario-xml.mjs';
import {SCENARIO_LIMITS} from '../lab/scenario-document.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const XODR_PATH=join(here,'fixtures','w2','urban-intersection.xodr');
const XOSC_PATH=join(here,'fixtures','w2','mini-story.xosc');
const xodr=()=>readFileSync(XODR_PATH,'utf8');
const xosc=()=>readFileSync(XOSC_PATH,'utf8');

/* ------------------------------------------------------------------ XML base */

test('fixture files are present, non-trivial and well-formed to the module reader',()=>{
  const a=xodr(),b=xosc();
  assert.ok(a.length>400 && b.length>400,'fixtures must be real committed documents, not stubs');
  assert.equal(parseXml(a).name,'OpenDRIVE');
  assert.equal(parseXml(b).name,'OpenSCENARIO');
  // The reader is namespace-agnostic: xmlns is carried as a plain attribute.
  assert.equal(parseXml(a).attrs.xmlns,'http://www.asam.net/std');
});

test('scenario-xml reader refuses hostile input instead of resolving it',()=>{
  assert.throws(()=>parseXml('<a b="1" b="2"/>'),/Duplicate attribute/);
  assert.throws(()=>parseXml('<a><b></c></a>'),/Mismatched close tag/);
  assert.throws(()=>parseXml('<a>&nbsp;</a>'),/Unknown XML entity/);
  assert.throws(()=>parseXml(42),/XML input must be a string/);
  assert.throws(()=>parseXml('<a/><!ENTITY x "y">'),/External entity declarations are rejected/);
});

/* -------------------------------------------------------------- OpenDRIVE */

test('OpenDRIVE fixture parses to two roads with full compatibility accounting',()=>{
  const {world,compatibility}=parseOpenDrive(xodr());
  assert.equal(compatibility.format,'OpenDRIVE');
  assert.equal(compatibility.classification,'PARTIAL_SUBSET_IMPORT');
  assert.equal(compatibility.versionDetected,'1.0','version read from the file, not assumed');
  assert.deepEqual(world.roads.map(r=>r.id),['1','2']);
  assert.deepEqual(compatibility.rejectedRoads,[],'the committed fixture must not silently lose a road');
  assert.deepEqual(compatibility.ignoredElements,[],'every element in the fixture is a known element');
  assert.deepEqual(compatibility.unsupportedEncountered,[]);
});

test('OpenDRIVE planView line+arc geometry is resampled to [s,x,y] points',()=>{
  const {world}=parseOpenDrive(xodr());
  const road1=world.roads[0];
  const pts=road1.geometry.points;
  // 2 points for the 50 m line, 26 arc samples (ceil(50/2)+1) minus 1 shared join point.
  assert.equal(pts.length,27);
  assert.deepEqual(pts[0],[0,0,0]);
  assert.deepEqual(pts.at(-1),[100,97.942554,12.241744]);
  assert.ok(pts.length<=SCENARIO_LIMITS.geometryPoints,'must respect the scenario point budget');
  // s must be strictly increasing and coordinates rounded to 1e-6.
  for(let k=1;k<pts.length;k++)assert.ok(pts[k][0]>pts[k-1][0],'centerline s values must increase');
  for(const [s,x,y] of pts){
    assert.equal(x,Math.round(x*1e6)/1e6);
    assert.equal(y,Math.round(y*1e6)/1e6);
    assert.ok(s>=0 && s<=100.000001);
  }
  assert.deepEqual(road1.compatibility.geometryTypes,['line','arc']);
});

test('OpenDRIVE lanes, km/h speed conversion and signals are projected without invention',()=>{
  const {world}=parseOpenDrive(xodr());
  const road1=world.roads[0];
  assert.deepEqual(road1.lanes.map(l=>l.id),['lane--1','lane-1']);
  assert.deepEqual(road1.lanes.map(l=>l.direction),['negative','positive']);
  assert.deepEqual(road1.lanes.map(l=>l.widthM),[3.5,3.5],'constant width taken from @a at s=0');
  assert.deepEqual(road1.lanes.map(l=>l.index),[0,1]);
  // <elem value="50.0" unit="km/h"> must be converted to m/s, not passed through.
  for(const lane of road1.lanes)assert.equal(lane.speedLimitMps,50/3.6);
  assert.equal(road1.compatibility.speedLimitSource,'speed-elem');
  assert.equal(road1.compatibility.laneWidthAt,'s=0');
  assert.deepEqual(road1.compatibility.laneSourceTypes,['driving']);
  // Signals carry position only; type and state schedule are never fabricated.
  assert.equal(road1.signals.length,1);
  assert.deepEqual(road1.signals[0],{id:'sig1',type:'unspecified',s:50,laneId:null,schedule:null});
  assert.equal(road1.signals[0].schedule,null,'OpenDRIVE carries no signal timing');
  // Road 2 declares no <speed> and no signals at all.
  const road2=world.roads[1];
  assert.equal(road2.compatibility.speedLimitSource,'none');
  assert.deepEqual(road2.lanes.map(l=>l.speedLimitMps),[null,null]);
  assert.deepEqual(road2.signals,[]);
  assert.deepEqual(road2.geometry.points,[[0,50,0],[40,50.000001,40]]);
});

test('OpenDRIVE rejects a wrong root element with a stated error',()=>{
  assert.throws(()=>parseOpenDrive('<RoadNet><road id="1" length="10"/></RoadNet>'),
    /^.*Not an OpenDRIVE file: root element is <RoadNet>/);
  assert.throws(()=>parseOpenDrive(''),/no root element/);
  assert.throws(()=>parseOpenDrive('   '),/no root element/);
});

test('OpenDRIVE records an empty road set as rejected rather than yielding an empty world',()=>{
  assert.throws(()=>parseOpenDrive('<OpenDRIVE version="1.7"/>'),
    /OpenDRIVE import yielded no usable road/);
});

test('OpenDRIVE rejects out-of-subset roads per road, with the documented reasons',()=>{
  const road=(attrs,body)=>`<OpenDRIVE>${`<road ${attrs}>${body}</road>`}</OpenDRIVE>`;
  const lanes='<lanes><laneRecord id="-1" type="driving"/></lanes>';
  const line=(len)=>`<planView><geometry s="0" x="0" y="0" hdg="0" length="${len}" type="line"/></planView>`;
  // id/length guard (1-5000 m)
  assert.throws(()=>parseOpenDrive(road('id="1" length="9000"',line(10)+lanes)),
    /1 \(missing or out-of-range id\/length/);
  assert.throws(()=>parseOpenDrive(road('id="2" length="0"',line(10)+lanes)),
    /2 \(missing or out-of-range id\/length/);
  assert.throws(()=>parseOpenDrive(road('length="50"',line(10)+lanes)),
    /\(missing\) \(missing or out-of-range id\/length/);
  // geometry outside the line/arc subset
  assert.throws(()=>parseOpenDrive(road('id="3" length="50"',
    '<planView><geometry s="0" x="0" y="0" hdg="0" length="50" type="paramPoly3"/></planView>'+lanes)),
    /3 \(unsupported geometry subset\)/);
  // missing planView / missing lanes
  assert.throws(()=>parseOpenDrive(road('id="5" length="50"',lanes)),/5 \(no planView geometry\)/);
  assert.throws(()=>parseOpenDrive(road('id="4" length="50"',line(50)+'<lanes/>')),/4 \(no lane records\)/);
  // a centerline shorter than the declared length is rejected, never truncated silently
  assert.throws(()=>parseOpenDrive(road('id="6" length="50"',line(10)+lanes)),
    /6 \(centerline shorter than declared length \(10\.0 of 50 m\)/);
});

test('OpenDRIVE keeps a road that only ignores optional content, and reports the ignored unit',()=>{
  // Unknown-but-harmless elements are reported, not fatal (documented behaviour).
  const {world,compatibility}=parseOpenDrive(
    '<OpenDRIVE><road id="10" length="50">'+
    '<planView><geometry s="0" x="0" y="0" hdg="0" length="50" type="line"/></planView>'+
    '<junctions><junction id="9"/></junctions>'+lanesOf()+'</road></OpenDRIVE>');
  assert.equal(world.roads.length,1,'junction content is ignored, the road survives');
  assert.deepEqual(compatibility.ignoredElements,['junction','junctions']);
  // A speed unit outside m/s and km/h is recorded and NOT converted into a limit.
  const mph=parseOpenDrive(
    '<OpenDRIVE><road id="11" length="50">'+
    '<planView><geometry s="0" x="0" y="0" hdg="0" length="50" type="line"/></planView>'+
    '<speed><elem value="30" unit="mph"/></speed>'+lanesOf()+'</road></OpenDRIVE>');
  assert.deepEqual(mph.compatibility.unsupportedEncountered,['speed-unit:mph']);
  assert.deepEqual(mph.world.roads[0].lanes.map(l=>l.speedLimitMps),[null]);
});
const lanesOf=()=>'<lanes><laneRecord id="-1" type="driving"/></lanes>';

test('OpenDRIVE regression: degenerate geometry is recorded, not crashed on (Set.push defect)',()=>{
  // Before this revision sampleGeometry() called .push() on a Set, so the two
  // degenerate-geometry paths raised TypeError instead of the documented
  // record-and-reject behaviour. These are the regression guards.
  const zeroLength=`<OpenDRIVE><road id="9" length="50"><planView><geometry s="0" x="0" y="0" hdg="0" length="0" type="line"/></planView>${lanesOf()}</road></OpenDRIVE>`;
  assert.throws(()=>parseOpenDrive(zeroLength),(e)=>{
    assert.ok(!(e instanceof TypeError),'must not raise TypeError from a Set mutation');
    assert.equal(e.name,'Error');
    assert.match(e.message,/9 \(unsupported geometry subset\)/);
    return true;
  });
  const noCurvature=`<OpenDRIVE><road id="8" length="50"><planView><geometry s="0" x="0" y="0" hdg="0" length="50" type="arc"/></planView>${lanesOf()}</road></OpenDRIVE>`;
  assert.throws(()=>parseOpenDrive(noCurvature),(e)=>{
    assert.ok(!(e instanceof TypeError),'must not raise TypeError from a Set mutation');
    assert.match(e.message,/8 \(unsupported geometry subset\)/);
    return true;
  });
  // The markers must actually land in the compatibility record when another road survives.
  const mixed=parseOpenDrive('<OpenDRIVE>'+
    `<road id="1" length="50"><planView><geometry s="0" x="0" y="0" hdg="0" length="50" type="line"/></planView>${lanesOf()}</road>`+
    `<road id="2" length="50"><planView><geometry s="0" x="0" y="0" hdg="0" length="0" type="line"/></planView>${lanesOf()}</road>`+
    `<road id="3" length="50"><planView><geometry s="0" x="0" y="0" hdg="0" length="50" type="arc"/></planView>${lanesOf()}</road>`+
    '</OpenDRIVE>');
  assert.deepEqual(mixed.world.roads.map(r=>r.id),['1'],'only the sound road survives');
  assert.deepEqual(mixed.compatibility.unsupportedEncountered,
    ['arc-without-curvature','geometry-without-positive-length']);
  assert.deepEqual(mixed.compatibility.rejectedRoads.map(r=>r.id),['2','3']);
});

test('OpenDRIVE lane width polynomial variation along s is reported, width still taken at s=0',()=>{
  const {world,compatibility}=parseOpenDrive(
    '<OpenDRIVE><road id="12" length="50">'+
    '<planView><geometry s="0" x="0" y="0" hdg="0" length="50" type="line"/></planView>'+
    '<lanes><laneRecord id="-1" type="driving"><width s="0" a="3" b="0.5" c="0" d="0"/></laneRecord></lanes>'+
    '</road></OpenDRIVE>');
  assert.deepEqual(compatibility.unsupportedEncountered,['lane-width-polynomial']);
  assert.equal(world.roads[0].lanes[0].widthM,3,'evaluated at s=0 only, as declared');
});

test('OpenDRIVE module declares its own non-compliance and unsupported scope',()=>{
  assert.match(OPENDRIVE_COMPATIBILITY.notClaimed,/Not OpenDRIVE compliance/);
  assert.ok(OPENDRIVE_COMPATIBILITY.unsupported.some(s=>/junctions/i.test(s)));
  assert.ok(OPENDRIVE_COMPATIBILITY.supported.some(s=>/state timing is NOT part of OpenDRIVE/i.test(s)));
});

/* ------------------------------------------------------------ OpenSCENARIO */

test('OpenSCENARIO fixture parses to a validated ZARC scenario document',()=>{
  const {document,compatibility}=parseOpenScenario(xosc());
  assert.equal(document.schema,'zarc-studio.scenario/1');
  assert.equal(document.id,'osc-import');
  assert.equal(document.name,'Imported OpenSCENARIO 1.0 (import)');
  assert.equal(compatibility.versionDetected,'1.0');
  assert.equal(compatibility.classification,'PARTIAL_SUBSET_IMPORT');
  assert.equal(document.durationMs,7000,'longest trajectory (6000 ms) plus the 1 s bounded tail');
  assert.equal(document.termination.atMs,7000);
  // validateScenarioDocument normalizes the criteria record, so assert the shape it returns.
  assert.deepEqual(document.passFailCriteria,
    [{id:'imported-collision-check',metric:'collisions',actorId:null,operator:'<=',value:0,unit:null,required:true}]);
  // The returned document has been through validateScenarioDocument: defaults are present.
  assert.ok(document.actors.every(a=>a.dimensions && typeof a.updateEveryMs==='number'));
});

test('OpenSCENARIO entities, init spawns and waypoint trajectories are projected',()=>{
  const {document}=parseOpenScenario(xosc());
  assert.deepEqual(document.actors.map(a=>a.id),['osc-ego','osc-pedestrian']);
  assert.deepEqual(document.actors.map(a=>a.kind),['vehicle','pedestrian'],'kind inferred from entity name');
  const ego=document.actors[0];
  assert.equal(ego.controller.type,'trajectory');
  assert.deepEqual(ego.controller.waypoints,[
    {tMs:2000,x:10,y:0},{tMs:4000,x:20,y:0},{tMs:6000,x:30,y:0}],
    'timegap accumulates into absolute ms');
  assert.equal(ego.controller.speedMps,0,'explicit waypoint times are authoritative');
  assert.deepEqual({x:ego.spawn.x,y:ego.spawn.y,speed:ego.spawn.speed},{x:0,y:0,speed:5},'<property name="Speed"> from Init');
  const ped=document.actors[1];
  assert.equal(ped.controller.type,'standstill');
  assert.deepEqual({x:ped.spawn.x,y:ped.spawn.y},{x:20,y:0});
});

test('OpenSCENARIO start conditions become observational triggers with no actuation',()=>{
  const {document,compatibility}=parseOpenScenario(xosc());
  assert.equal(document.triggers.length,2);
  assert.deepEqual(document.triggers[0].condition,{kind:'actor-speed',actorId:'osc-ego',operator:'==',value:0},
    'rule="standstill" maps to speed == 0');
  assert.deepEqual(document.triggers[1].condition,{kind:'actor-speed',actorId:'osc-pedestrian',operator:'<=',value:0},
    'ByEntityCondition/Standstill property="speed" maps to speed <= @value');
  assert.ok(document.triggers.every(t=>t.once===true));
  assert.equal(document.events.length,2);
  assert.ok(document.events.every(e=>Array.isArray(e.actions)&&e.actions.length===0),
    'imported triggers must carry no actuation actions');
  assert.ok(compatibility.assumptions.some(s=>/observational events with no actuation/.test(s)));
});

test('OpenSCENARIO records out-of-subset content as ignored instead of silently accepting it',()=>{
  const {compatibility}=parseOpenScenario(xosc());
  // CatalogReference and ShortOrLongAction are in the fixture precisely so this
  // is exercised: the ManeuverGroup branch is NOT parsed and must be reported.
  assert.deepEqual(compatibility.ignoredElements,['CatalogReference','ShortOrLongAction']);
  assert.ok(OPENSCENARIO_COMPATIBILITY.unsupported.some(s=>/ManeuverGroup\/StandardManeuver action vocabulary/.test(s)));
});

test('OpenSCENARIO refuses a foreign root, an absent version and a 2.x file with stated errors',()=>{
  assert.throws(()=>parseOpenScenario('<OpenDRIVE/>'),/Not an OpenSCENARIO file: root element is <OpenDRIVE>/);
  assert.throws(()=>parseOpenScenario(''),/no root element/);
  assert.throws(()=>parseOpenScenario('<OpenSCENARIO revMinor="0"><Storyboard/></OpenSCENARIO>'),
    /declares no revMajor; version cannot be determined/);
  assert.throws(()=>parseOpenScenario('<OpenSCENARIO revMajor="2" revMinor="0"><Storyboard/></OpenSCENARIO>'),(e)=>{
    assert.match(e.message,/OpenSCENARIO 2\.x is NOT parsed/);
    assert.match(e.message,/revMajor=2/,'the rejected version must be named in the error');
    return true;
  });
  assert.match(OPENSCENARIO_DECISION.version2,/separate work package/);
  assert.throws(()=>parseOpenScenario('<OpenSCENARIO revMajor="1"><Storyboard/></OpenSCENARIO>'),
    /OpenSCENARIO import yielded no actors/);
});

test('OpenSCENARIO records malformed trajectories instead of importing partial motion',()=>{
  const wrap=(inner)=>`<OpenSCENARIO revMajor="1"><Entities><ScenarioObject name="Ego"/></Entities>
    <Storyboard><Stories><Story><Event><Then><Private><entityRef>[Ego]</entityRef>${inner}</Private></Then></Event></Story></Stories></Storyboard></OpenSCENARIO>`;
  const missing=parseOpenScenario(wrap('<trajectory><Waypoint timegap="2.0" position_y="1"/></trajectory>'));
  assert.ok(missing.compatibility.ignoredElements.includes('malformed-trajectory'));
  assert.equal(missing.document.actors[0].controller.type,'standstill','a malformed trajectory must not become motion');
  const tooEarly=parseOpenScenario(wrap('<trajectory><Waypoint timegap="0.05" position_x="1" position_y="1"/></trajectory>'));
  assert.ok(tooEarly.compatibility.ignoredElements.includes('trajectory-first-waypoint-within-one-step'));
  assert.throws(()=>parseOpenScenario('<OpenSCENARIO revMajor="1"><Storyboard><Init><Actions><Private><worldPosition x="1" y="2"/></Private></Actions></Init></Storyboard></OpenSCENARIO>'),
    /yielded no actors/,'an entityRef-less Private cannot mint an actor');
});

test('OpenSCENARIO refuses declared speeds outside the representable range',()=>{
  const withSpeed=(v)=>parseOpenScenario(`<OpenSCENARIO revMajor="1"><Entities><ScenarioObject name="Ego"/></Entities>
    <Storyboard><Init><Actions><Private><entityRef>[Ego]</entityRef><worldPosition x="0" y="0"/><property name="Speed" value="${v}"/></Private></Actions></Init></Storyboard></OpenSCENARIO>`);
  assert.equal(withSpeed('12').document.actors[0].spawn.speed,12);
  // Out-of-range values fall back to the validated default of 0; they are never clamped up or passed through.
  assert.equal(withSpeed('40').document.actors[0].spawn.speed,0,'above 33 m/s is outside the subset');
  assert.equal(withSpeed('-1').document.actors[0].spawn.speed,0,'negative speed is refused');
});

test('OpenSCENARIO assumption record states the kind inference and time parameterisation',()=>{
  const {compatibility}=parseOpenScenario(xosc());
  assert.ok(compatibility.assumptions.some(s=>/time-parameterised by Waypoint timegap/.test(s)));
  assert.ok(Array.isArray(OPENSCENARIO_COMPATIBILITY.supported) && OPENSCENARIO_COMPATIBILITY.supported.length>0);
  assert.match(OPENSCENARIO_COMPATIBILITY.notClaimed,/Not OpenSCENARIO compliance/);
});

/* -------------------------------------- #903 filename-derived scenario id */

test('issue #903: an ordinary *.xosc filename sourceName imports and mints a valid id',()=>{
  // The ASAM 1.x FileHeader sourceName is free-form, so a shipped file name is a legal
  // value. The id is now derived FROM the file name (directory part and one trailing
  // extension dropped) instead of embedding it, so it satisfies the document id contract
  // /^[a-z][a-z0-9-]{0,63}$/ rather than tripping on the dot.
  const dotted=parseOpenScenario(xosc(),{sourceName:'mini-story.xosc'}).document;
  const bare=parseOpenScenario(xosc(),{sourceName:'mini-story'}).document;
  assert.equal(dotted.id,'osc-mini-story');
  // The newly-accepted value agrees with the form callers had to pre-normalise to.
  assert.equal(dotted.id,bare.id,'a filename and its extension-free stem must name the same scenario');
  assert.match(dotted.id,/^[a-z][a-z0-9-]{0,63}$/);
  // The old rejection is genuinely gone, not absorbed by a looser schema check.
  assert.ok(!dotted.id.includes('.'),'no dot may survive into the id');
  // Provenance is preserved for display: the original sourceName is kept verbatim.
  assert.equal(dotted.name,'Imported OpenSCENARIO 1.0 (mini-story.xosc)');
  // The CLI call site strips directory and extension itself, so both routes agree.
  const cliStyle='examples/mini-story.xosc'.split(/[\/]/).pop().replace(/\.[^.]+$/,'');
  assert.equal(parseOpenScenario(xosc(),{sourceName:cliStyle}).document.id,dotted.id);
});

test('issue #903: a path-bearing sourceName is accepted and never reaches a filesystem path',()=>{
  // Backslashes come from code points so this suite stays free of escape-sequence ambiguity.
  const BS=String.fromCharCode(92),winPath=C=>'C:'+BS+C+BS+'Mini Story.xosc';
  // keys storage by it, so traversal-shaped input is inert rather than privileged.
  for(const value of ['some/path/mini-story.xosc',winPath('caps'),'../../etc/passwd.xosc','../escalation']){
    const document=parseOpenScenario(xosc(),{sourceName:value}).document;
    assert.match(document.id,/^[a-z][a-z0-9-]{0,63}$/,'the id must stay schema-valid for '+value);
    assert.ok(!document.id.includes('/')&&!document.id.includes(BS)&&!document.id.includes('..'),
      'directory syntax must not leak into the id for '+value);
    assert.equal(document.name,`Imported OpenSCENARIO 1.0 (${value})`,'the original value stays visible for provenance');
  }
  // Collisions are deterministic: same basename in different directories, same id.
  assert.equal(parseOpenScenario(xosc(),{sourceName:'a/mini.xosc'}).document.id,
    parseOpenScenario(xosc(),{sourceName:'b/mini.xosc'}).document.id);
  // A long path stays inside the display name bound rather than failing the schema.
  const deep=parseOpenScenario(xosc(),{sourceName:'dir/'.repeat(30)+'deep-case.xosc'}).document;
  assert.ok(deep.name.length<=120,'the display name must not exceed the 120-character schema bound');
});

test('issue #903: unusable sourceName values are still refused before any parsing',()=>{
  // Widening the accepted filename set must not drop the guard on genuinely unusable input.
  // Control characters are built from code points so this suite stays plain ASCII source.
  const nul=String.fromCharCode(0),bel=String.fromCharCode(7),tab=String.fromCharCode(9);
  assert.throws(()=>parseOpenScenario(xosc(),{sourceName:''}),/sourceName must be a non-empty string/);
  assert.throws(()=>parseOpenScenario(xosc(),{sourceName:'   '}),/sourceName must be a non-empty string/);
  assert.throws(()=>parseOpenScenario(xosc(),{sourceName:42}),/sourceName must be a non-empty string/);
  assert.throws(()=>parseOpenScenario(xosc(),{sourceName:'a'+bel+'b'}),/must not contain control characters/);
  assert.throws(()=>parseOpenScenario(xosc(),{sourceName:'tab'+tab+'host.xosc'}),/must not contain control characters/);
  assert.throws(()=>parseOpenScenario(xosc(),{sourceName:'x'+nul}),/must not contain control characters/);
  assert.throws(()=>parseOpenScenario(xosc(),{sourceName:'a'.repeat(241)}),/at most 240 characters/);
  // The guard runs up front, so a bad sourceName cannot hide behind an unrelated failure.
  assert.throws(()=>parseOpenScenario('<OpenSCENARIO revMajor="2"/>',{sourceName:'x'+nul}),/must not contain control characters/);
});

test('issue #903: entity names keep their REF-legal dots in actor ids, unlike the document id',()=>{
  // Only the document id is filename-derived. Actor ids come from the import-time slug,
  // whose dot survives because the actor reference contract
  // /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/ admits it; widening the filename gate must not
  // silently rename entities.
  const dottedEntity=()=>'<OpenSCENARIO revMajor="1"><Entities><ScenarioObject name="Ego.v1"/></Entities>'
    +'<Storyboard><Init><Actions><Private><entityRef>[Ego.v1]</entityRef><worldPosition x="0" y="0"/></Private></Actions></Init></Storyboard></OpenSCENARIO>';
  const document=parseOpenScenario(dottedEntity(),{sourceName:'mini-story.xosc'}).document;
  assert.deepEqual(document.actors.map(a=>a.id),['osc-ego.v1'],'actor identity must be untouched by this change');
  assert.equal(document.id,'osc-mini-story');
});
