// Read-only local JSON inspection; no signature, approval, or physical action.
import {openSync,readSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseSafetyProject,safetyProjectReport,MAX_SAFETY_BYTES} from '../lab/safety-project.mjs';
function boundedRead(path,max){
 const fd=openSync(path,'r');
 try{const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const got=readSync(fd,b,n,b.length-n,null);if(!got)break;n+=got}if(n>max)throw Error('File exceeds byte limit');return b.subarray(0,n)}finally{closeSync(fd)}
}
try{
 const [path,vehicle,...extra]=process.argv.slice(2);
 if(!path||extra.length)throw Error('Usage: node tools/safety-project.mjs safety.json [vehicle-project.json]');
 const p=parseSafetyProject(new TextDecoder('utf-8',{fatal:true}).decode(boundedRead(path,MAX_SAFETY_BYTES)));
 const sha=vehicle?createHash('sha256').update(boundedRead(vehicle,2000000)).digest('hex'):null;
 const report=safetyProjectReport(p,{vehicleProjectSha256:sha});
 console.log(JSON.stringify(report,null,2));
 if(report.vehicleIdentityCheck==='DIGEST MISMATCH')process.exitCode=2;
}catch(e){console.error(e.message);process.exitCode=1}
