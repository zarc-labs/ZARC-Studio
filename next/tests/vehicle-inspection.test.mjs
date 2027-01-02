// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {geometryBounds,mergeBounds,explodeOffset,inspectControllers,controllerLinks,declaredControllerDistance} from "../src/vehicle-inspection.ts";
test("exploded view displacement is bounded, reversible and independent of part order",()=>{
 const a=geometryBounds([-3,0,-1,-1,2,1]),b=geometryBounds([1,0,-1,3,2,1]);
 assert.deepEqual(mergeBounds([b,a]),mergeBounds([a,b]));
 const overall=mergeBounds([a,b]);
 assert.deepEqual(explodeOffset(a,overall,1),[-1,0,0]);
 assert.deepEqual(explodeOffset(b,overall,.5),[.5,0,0]);
 assert.ok(explodeOffset(a,overall,0).every(n=>n===0));
 assert.deepEqual(explodeOffset(overall,overall,1),[0,0,0]);
 assert.throws(()=>explodeOffset(a,overall,3));
 assert.throws(()=>geometryBounds([1,NaN,3]));
});
test("rendered anchor markers and routes are separate from declared controller distances",()=>{
 const ecus=[{id:"A",xyz:[0,0,0]},{id:"B",xyz:[3,0,4]}],anchors=[{ecuId:"B",xyz:[1,2,2]}];
 const positions=inspectControllers(ecus,anchors);
 assert.deepEqual(positions[0].rendered,[0,.15,0]);
 assert.deepEqual(positions[1].declared,[3,0,4]);
 assert.deepEqual(positions[1].rendered,[1,2,2]);
 assert.equal(declaredControllerDistance(ecus,"A","B"),5);
 const links=[{from:"A",to:"B",kind:"network"},{from:"B",to:"A",kind:"power"},{from:"missing",to:"A",kind:"network"},{from:"A",to:"A",kind:"network"}];
 assert.equal(controllerLinks(positions,links,"all").length,2);
 assert.deepEqual(controllerLinks(positions,links,"power")[0].toPosition,[0,.15,0]);
 assert.equal(controllerLinks(positions,links,"network")[0].kind,"network");
 assert.throws(()=>declaredControllerDistance(ecus,"A","A"));
 assert.throws(()=>declaredControllerDistance(ecus,"A","missing"));
 assert.deepEqual(ecus,[{id:"A",xyz:[0,0,0]},{id:"B",xyz:[3,0,4]}]);
});
