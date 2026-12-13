/* Isolated synthetic scenario calculation. No host transport, filesystem or native authority. */
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {expandScenario} from './analysis.mjs';
self.onmessage=event=>{
 const request=event.data;let engine=null;
 try{
  if(!request||request.kind!=='synthetic-scenario'||typeof request.id!=='string')throw Error('Invalid scenario request');
  const inputs=expandScenario(request.segments),captureLimit=256,frames=[];let dropped=0;
  engine=createReferenceSimulation(request.project,{vehicleModel:'si-motion/1'});
  engine.reset();engine.start();
  for(let i=0;i<inputs.length;i++){const frame=engine.step(inputs[i]);if(frames.length===captureLimit){frames.shift();dropped++;}frames.push(frame);
   if(i%25===24||i+1===inputs.length)self.postMessage({kind:'progress',id:request.id,completed:i+1,total:inputs.length});}
  engine.stop();self.postMessage({kind:'result',id:request.id,output:{version:1,frames,dropped,final:engine.snapshot()}});
 }catch(e){self.postMessage({kind:'error',id:request?.id,message:e?.message??String(e)});}
 finally{engine?.close();}
};
