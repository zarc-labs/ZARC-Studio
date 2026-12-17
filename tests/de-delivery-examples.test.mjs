/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S50-07/09/10: the committed delivery examples must keep validating against
   the real consuming modules. These tests bind the example artifacts to the
   parsers/validators so an example can never drift into an invalid state. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateEnvironment,deriveEnvironmentEffects} from '../lab/environment-models.mjs';
import {parseDbcProfile,exportDbcProfile} from '../lab/dbc-profile.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';

const ROOT=join(fileURLToPath(new URL('.',import.meta.url)),'..');
const read=name=>readFileSync(join(ROOT,name),'utf8');

test('standalone example environment validates and derives effects',()=>{
 const doc=JSON.parse(read('examples/environment-standalone.json'));
 const environment=validateEnvironment(doc.environment);
 assert.equal(environment.fidelity,'sensor-aware');
 const effects=deriveEnvironmentEffects(environment);
 assert.equal(effects.fidelity,'sensor-aware');
 assert.ok(effects.interpretation.includes('not a physical qualification'));
});

test('example DBC configuration parses and round-trips canonically',()=>{
 const text=read('examples/vehicle-network.dbc');
 const profile=parseDbcProfile(text);
 assert.equal(profile.nodes.join(','),'ECM,DASH,BRAKE');
 assert.deepEqual(profile.messages.map(m=>m.name),['EngineData','WheelSpeeds','BrakeCommand']);
 assert.equal(exportDbcProfile(profile),text);
});

test('example software-architecture project validates and the committed report matches inspection',()=>{
 const project=JSON.parse(read('examples/lab-project.json'));
 const inspected=inspectArchitecture(project);
 const report=JSON.parse(read('examples/software-architecture/lab-project-report.json'));
 assert.equal(report.architecture,inspected.architecture);
 assert.equal(report.ecus.length,inspected.ecus.length);
 const validation=JSON.parse(read('examples/software-architecture/lab-project-validation.json'));
 assert.equal(validation.valid,true);
});