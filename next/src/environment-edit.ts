// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {admitHeightmap,roadLaneGeometry,validateEnvironmentDocument} from "../../lab/environment-generator.mjs";
import {ROAD_SURFACES} from "../../lab/environment-surfaces.mjs";
type Environment=ReturnType<typeof validateEnvironmentDocument>;
export function parseBoundedJson(text:string){
 if(new TextEncoder().encode(text).length>4_000_000)throw Error("Environment input exceeds 4 MB");
 return JSON.parse(text);
}
export function normalizeEnvironmentDraft(value:Environment):Environment{
 const next=structuredClone(value);
 const t=next.terrain;
 next.terrain=admitHeightmap({rows:t.rows,cols:t.cols,cellSizeM:t.cellSizeM,material:t.material,data:t.elevations});
 // Retain original procedural metadata only if the elevations and dimensions
 // are unchanged by this normalization.
 if(JSON.stringify(next.terrain.elevations)===JSON.stringify(t.elevations)&&JSON.stringify(next.terrain.extentM)===JSON.stringify(t.extentM))next.terrain=t;
 next.lanes=next.roads.map((road:Environment["roads"][number])=>({roadId:road.id,lanes:roadLaneGeometry(road)}));
 next.surfaceProperties={...next.surfaceProperties,roadSurfaces:next.roads.map((road:Environment["roads"][number])=>{
 const surface=ROAD_SURFACES[road.surface as keyof typeof ROAD_SURFACES];
 if(!surface)throw Error("Unsupported road surface: "+road.surface);
 return {roadId:road.id,surface:road.surface,muBand:surface.muBand}
 }),terrainMaterial:{...next.surfaceProperties.terrainMaterial,material:next.terrain.material}};
 return validateEnvironmentDocument(next);
}
export function replaceHeightmap(environment:Environment,text:string):Environment{
 const next=structuredClone(environment);next.terrain=admitHeightmap(parseBoundedJson(text));
 return normalizeEnvironmentDraft(next);
}
