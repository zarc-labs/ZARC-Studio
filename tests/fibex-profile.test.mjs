/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Tests for the bounded FIBEX read/validate profile (lab/fibex-profile.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseFibexProfile,validateFibexProfile,FIBEX_NAMESPACE,FIBEX_PROFILE_LIMITS} from '../lab/fibex-profile.mjs';

const validFibex=[
 '<?xml version="1.0" encoding="UTF-8"?>',
 '<FIBEX xmlns="'+FIBEX_NAMESPACE+'" VERSION="3.3.0">',
 '  <TOCOL-CLUSTER ID="cluster1" NAME="BodyCluster">',
 '    <TOCOL-CONTROLLER ID="ecu1" NAME="DoorEcu"></TOCOL-CONTROLLER>',
 '    <TOCOL-CONTROLLER ID="ecu2" NAME="EngineEcu">',
 '    </TOCOL-CONTROLLER>',
 '    <FRAME ID="frame1" NAME="SpeedFrame" LENGTH="8"></FRAME>',
 '  </TOCOL-CLUSTER>',
 '  <SYSTEM-CONSTRAINT-GROUP ID="constraints"></SYSTEM-CONSTRAINT-GROUP>',
 '</FIBEX>',''].join('\n');

test('fibex: the admitted draft subset parses and validates',()=>{
 const model=parseFibexProfile(validFibex);
 assert.equal(model.profile,'zarc-studio.fibex-draft/1');
 assert.equal(model.version,'3.3.0');
 assert.equal(model.schemaValidated,false);
 assert.equal(model.completeness,'draft-subset');
 assert.equal(model.clusters.length,1);
 const cluster=model.clusters[0];
 assert.equal(cluster.id,'cluster1');
 assert.equal(cluster.name,'BodyCluster');
 assert.deepEqual(cluster.controllers.map(c=>c.name),['DoorEcu','EngineEcu']);
 assert.deepEqual(cluster.frames,[{id:'frame1',name:'SpeedFrame',lengthBytes:8}]);
 // Unknown elements are counted, never interpreted.
 assert.equal(model.ignoredElementCount,1);
 assert.equal(validateFibexProfile(model),model);
});

test('fibex: root, namespace and version identification are strict',()=>{
 assert.throws(()=>parseFibexProfile('<AUTOSAR xmlns="http://autosar.org/schema/r4.0"></AUTOSAR>'),/FIBEX root element/);
 assert.throws(()=>parseFibexProfile('<FIBEX xmlns="http://example.com/other" VERSION="3.3.0"></FIBEX>'),/namespace/);
 assert.throws(()=>parseFibexProfile('<FIBEX xmlns:fx="'+FIBEX_NAMESPACE+'" VERSION="3.3.0"></FIBEX>'),/namespace/);
 assert.throws(()=>parseFibexProfile('<FIBEX xmlns="'+FIBEX_NAMESPACE+'"></FIBEX>'),/VERSION/);
 assert.throws(()=>parseFibexProfile('<FIBEX xmlns="'+FIBEX_NAMESPACE+'" VERSION="latest"></FIBEX>'),/VERSION/);
 // Namespace and version are identified exactly as tools/standards-xml.py does.
 assert.equal(FIBEX_NAMESPACE,'http://www.asam.net/xml/fbx');
});

test('fibex: structural refusals state their reasons',()=>{
 assert.throws(()=>parseFibexProfile(['<FIBEX xmlns="'+FIBEX_NAMESPACE+'" VERSION="1.0">','<TOCOL-CLUSTER ID="c"></TOCOL-CLUSTER>','</FIBEX>'].join('\n')),/ID and NAME/);
 const dupCluster=validFibex.replace('</FIBEX>','  <TOCOL-CLUSTER ID="cluster1" NAME="Second"></TOCOL-CLUSTER>\n</FIBEX>');
 assert.throws(()=>parseFibexProfile(dupCluster),/duplicate cluster ID/);
 const dup=validFibex.replace('ID="ecu2"','ID="ecu1"');
 assert.throws(()=>parseFibexProfile(dup),/duplicate controller ID/);
 const badLen=validFibex.replace('LENGTH="8"','LENGTH="0"');
 assert.throws(()=>parseFibexProfile(badLen),/frame length/);
 const badLen2=validFibex.replace('LENGTH="8"','LENGTH="'+(FIBEX_PROFILE_LIMITS.maxFrameLengthBytes+1)+'"');
 assert.throws(()=>parseFibexProfile(badLen2),/frame length/);
 assert.throws(()=>parseFibexProfile(validFibex.replace('LENGTH="8"','LENGTH="eight"')),/integer LENGTH/);
 assert.throws(()=>parseFibexProfile(validFibex+'</FIBEX>'),/content after the root/);
 assert.throws(()=>parseFibexProfile(validFibex.replace('</FIBEX>','')),/incomplete/);
 assert.throws(()=>parseFibexProfile(validFibex+'\n<GARBUSTAG></GARBUSTAG>\n'),/content after the root|unbalanced|GARBAGE/);
});

test('fibex: DTD, entities, comments, self-closing tags and non-ASCII are refused',()=>{
 assert.throws(()=>parseFibexProfile('<!DOCTYPE FIBEX><FIBEX xmlns="'+FIBEX_NAMESPACE+'" VERSION="1.0"></FIBEX>'),/DOCTYPE|DTD|unsupported|FIBEX root/);
 assert.throws(()=>parseFibexProfile(validFibex.replace('<TOCOL-CLUSTER','<!-- note --><TOCOL-CLUSTER')),/comments/);
 assert.throws(()=>parseFibexProfile(validFibex.replace('<TOCOL-CONTROLLER ID="ecu1" NAME="DoorEcu"></TOCOL-CONTROLLER>','<TOCOL-CONTROLLER ID="ecu1" NAME="DoorEcu"/>')),/self-closing/);
 assert.throws(()=>parseFibexProfile(validFibex.replace('DoorEcu','DoorÉcu')),/bounded ASCII/);
 assert.throws(()=>parseFibexProfile(validFibex.replace('NAME="BodyCluster"','NAME="a&b"')),/entity/);
});

test('fibex: budgets and empty profiles are refused',()=>{
 assert.throws(()=>parseFibexProfile('x'.repeat(FIBEX_PROFILE_LIMITS.maxChars+1)),/bounded ASCII|line budget|FIBEX line 0/);
 const noClusters=['<FIBEX xmlns="'+FIBEX_NAMESPACE+'" VERSION="1.0">','</FIBEX>'].join('\n');
 assert.throws(()=>parseFibexProfile(noClusters),/at least one cluster/);
 // validateFibexProfile refuses smuggled or out-of-budget models.
 assert.throws(()=>validateFibexProfile({profile:'other'}),/unknown profile/);
 assert.throws(()=>validateFibexProfile({...parseFibexProfile(validFibex),version:'nope'}),/version/);
 assert.throws(()=>validateFibexProfile({profile:'zarc-studio.fibex-draft/1',version:'1.0',clusters:[]}),/cluster budget/);
});