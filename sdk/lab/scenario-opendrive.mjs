/* SPDX-License-Identifier: Apache-2.0 */
// Bounded ASAM OpenDRIVE (.xodr) import into the ZARC scenario world model.
// This is a PARTIAL SUBSET import, not OpenDRIVE compliance. Everything that
// cannot be represented honestly is recorded in the compatibility output and
// surfaced to the author; nothing is invented (notably signal state timing,
// which OpenDRIVE does not carry).
import {parseXml,findAll,findChild,attrNumber} from './scenario-xml.mjs';
import {SCENARIO_LIMITS} from './scenario-document.mjs';

export const OPENDRIVE_COMPATIBILITY=Object.freeze({
  format:'OpenDRIVE',
  classification:'PARTIAL_SUBSET_IMPORT',
  supported:Object.freeze([
    'road elements with id and declared length',
    'planView geometry of type line and arc (centerline resampled to [s, x, y] points)',
    'laneRecord lanes with id, type and constant width (polynomial width evaluated at s=0)',
    'lane speed limits from <speed><elem> where present (m/s or km/h)',
    'signal positions from <signals><signal> (state timing is NOT part of OpenDRIVE and is never fabricated)']),
  unsupported:Object.freeze([
    'geometry types other than line/arc (poly3, paramPoly3, spiral, rd8, rd10, poly4, hyperbola, curve, freeform, polyline): the affected road is rejected and reported',
    'lane width polynomial variation along s (b, c, d coefficients)',
    'lane borders, lanes @sf/@verifying, road linking, geometry @z elevation',
    'speed limits encoded outside <speed><elem> (userData, rules, OpenDRIVE 1.7+ extensions)',
    'signal type and state schedules (imported signals are type "unspecified" with no schedule)',
    'junctions, tunnels, bridges, lateral/longitudinal profiles, userData, warnings']),
  notClaimed:'Not OpenDRIVE compliance. A bounded import subset for the ZARC scenario model; the compatibility record lists exactly what was supported, ignored or rejected for each file.'});

const KNOWN=new Set(['OpenDRIVE','OpenDrive','road','planView','geometry','lanes','laneRecord','width','border','speed','elem','signals','signal','userData','type','link','laneLink','view','distance','waterRisk','proportional']);
const GEOMETRY_TYPES=new Set(['line','arc']);

function sampleGeometry(type,attrs,start,compat){
  // Returns {points:[[s,x,y]...], endS, endHdg, endX, endY} or null when unsupported.
  const length=attrNumber(attrs,'length');
  if(length===undefined||length<=0){compat.unsupportedEncountered.push('geometry-without-positive-length');return null;}
  const x=attrNumber(attrs,'x')??0,y=attrNumber(attrs,'y')??0,hdg=attrNumber(attrs,'hdg')??0;
  const s0=attrNumber(attrs,'s')??start;
  if(type==='line'){
    const endHdg=hdg;
    return {points:[[s0,x,y],[s0+length,x+length*Math.cos(hdg),y+length*Math.sin(hdg)]],endS:s0+length,endHdg,endX:x+length*Math.cos(hdg),endY:y+length*Math.sin(hdg)};
  }
  const curvature=attrNumber(attrs,'curvature');
  if(curvature===undefined||curvature===0){
    compat.unsupportedEncountered.push('arc-without-curvature');
    return null;
  }
  const samples=Math.max(2,Math.min(64,Math.ceil(length/2)+1));
  const points=[];
  for(let k=0;k<samples;k++){
    const ds=length*k/(samples-1);
    const theta=hdg+curvature*ds;
    const radius=1/Math.abs(curvature);
    const sign=Math.sign(curvature);
    const px=curvature===0?x+ds*Math.cos(hdg):x+sign*radius*(Math.sin(theta)-Math.sin(hdg));
    const py=y+sign*radius*(Math.cos(hdg)-Math.cos(theta));
    points.push([s0+ds,px,py]);
  }
  const endHdg=hdg+curvature*length;
  const last=points.at(-1);
  return {points,endS:s0+length,endHdg,endX:last[1],endY:last[2]};
}

/** Parse an .xodr document into {world, compatibility}. Throws only when the
 * file cannot yield any usable road; per-road problems are recorded. */
export function parseOpenDrive(text){
  const root=parseXml(text);
  if(root.name!=='OpenDRIVE')throw new Error('Not an OpenDRIVE file: root element is <'+root.name+'>');
  const versionDetected=root.attrs.version??root.attrs.revMajor??'unspecified (no version attribute in file)';
  const compatibility={...OPENDRIVE_COMPATIBILITY,versionDetected,ignoredElements:[],rejectedRoads:[]};
  const ignored=new Set();
  const unsupportedEncountered=new Set();
  const trackIgnored=node=>{if(!KNOWN.has(node.name))ignored.add(node.name);for(const child of node.children)trackIgnored(child);};
  trackIgnored(root);
  const roads=[];
  for(const road of findAll(root,'road')){
    const id=road.attrs.id;
    const lengthM=attrNumber(road.attrs,'length');
    if(id===undefined||lengthM===undefined||lengthM<=0||lengthM>5000){compatibility.rejectedRoads.push({id:id??'(missing)',reason:'missing or out-of-range id/length (1–5000 m)'});continue;}
    const compat={unsupportedEncountered};
    const planView=findChild(road,'planView');
    const geometries=planView?findAll(planView,'geometry'):[];
    if(!geometries.length){compatibility.rejectedRoads.push({id,reason:'no planView geometry'});continue;}
    let unsupported=false;const points=[];let cursor=0;let continuityOk=true;
    for(const geometry of geometries){
      const type=geometry.attrs.type??'line';
      if(!GEOMETRY_TYPES.has(type)){unsupported=true;compat.unsupportedEncountered.add('geometry-type:'+type);break;}
      const gStart=attrNumber(geometry.attrs,'s');
      if(gStart!==undefined&&Math.abs(gStart-cursor)>1e-6){continuityOk=false;}
      const sampled=sampleGeometry(type,geometry.attrs,cursor,compat);
      if(!sampled){unsupported=true;break;}
      for(const [s,x,y] of sampled.points){
        if(s<=cursor+1e-9&&points.length)continue; // skip duplicated join point
        points.push([s,x,y]);
      }
      cursor=sampled.endS;
    }
    if(unsupported||!points.length){compatibility.rejectedRoads.push({id,reason:'unsupported geometry subset'});continue;}
    if(points.length<2){compatibility.rejectedRoads.push({id,reason:'centerline collapsed to fewer than 2 points'});continue;}
    if(cursor<lengthM-0.01)compatibility.rejectedRoads.push({id,reason:`centerline shorter than declared length (${cursor.toFixed(1)} of ${lengthM} m); road rejected to avoid a partial centerline`});
    else if(!continuityOk)compatibility.rejectedRoads.push({id,reason:'geometry chain is not contiguous'});
    else{
      // Resample to the scenario point budget when needed.
      let sampledPoints=points;
      if(sampledPoints.length>SCENARIO_LIMITS.geometryPoints){
        const kept=[];const stride=sampledPoints.length/SCENARIO_LIMITS.geometryPoints;
        for(let k=0;k<SCENARIO_LIMITS.geometryPoints;k++)kept.push(sampledPoints[Math.min(sampledPoints.length-1,Math.round(k*stride))]);
        sampledPoints=kept;
      }
      const lanesEl=findChild(road,'lanes');
      const laneRecords=lanesEl?findAll(lanesEl,'laneRecord'):[];
      // Speed limits from <speed><elem> when present.
      let speedLimit=null;
      for(const speed of findAll(road,'speed')){
        for(const elem of findAll(speed,'elem')){
          const value=attrNumber(elem.attrs,'value');
          if(value===undefined)continue;
          const unit=elem.attrs.unit??'m/s';
          const mps=unit==='km/h'?value/3.6:unit==='m/s'?value:NaN;
          if(!Number.isFinite(mps)){compat.unsupportedEncountered.add('speed-unit:'+unit);continue;}
          speedLimit=speedLimit===null?mps:Math.max(speedLimit,mps);
        }
      }
      const lanes=[];
      for(const record of laneRecords){
        const laneId=attrNumber(record.attrs,'id');
        if(laneId===undefined)continue;
        const widthEl=findChild(record,'width');
        const width=widthEl?(attrNumber(widthEl.attrs,'a')??3.0):3.0;
        if(widthEl&&['b','c','d'].some(key=>{const v=attrNumber(widthEl.attrs,key);return v!==undefined&&v!==0;}))compat.unsupportedEncountered.add('lane-width-polynomial');
        lanes.push({id:`lane-${laneId}`,index:lanes.length,direction:laneId>0?'positive':laneId<0?'negative':'none',speedLimitMps:speedLimit!==null?Math.min(83.4,speedLimit):null,widthM:Math.max(2,Math.min(6,width)),sourceType:record.attrs.type??'driving'});
      }
      if(!lanes.length){compatibility.rejectedRoads.push({id,reason:'no lane records'});continue;}
      const signals=[];
      const signalsEl=findChild(road,'signals');
      for(const signal of signalsEl?findAll(signalsEl,'signal'):[]){
        const s=attrNumber(signal.attrs,'s');
        if(s===undefined||s<0||s>lengthM)continue;
        signals.push({id:signal.attrs.id??`signal-${signals.length}`,type:'unspecified',s,laneId:null,schedule:null});
      }
      roads.push({id,lanes:lanes.map(({sourceType,...lane})=>lane),geometry:{points:sampledPoints.map(([s,x,y])=>[s,Math.round(x*1e6)/1e6,Math.round(y*1e6)/1e6])},signals,
        compatibility:{source:'OpenDRIVE',geometryTypes:[...new Set(geometries.map(g=>g.attrs.type??'line'))],speedLimitSource:speedLimit!==null?'speed-elem':'none',laneWidthAt:'s=0',laneSourceTypes:[...new Set(lanes.map(lane=>lane.sourceType))]}});
    }
  }
  compatibility.unsupportedEncountered=[...unsupportedEncountered].sort();
  compatibility.ignoredElements=[...ignored].sort();
  if(!roads.length)throw new Error('OpenDRIVE import yielded no usable road: '+compatibility.rejectedRoads.map(r=>`${r.id} (${r.reason})`).join('; '));
  return {world:{roads},compatibility};
}