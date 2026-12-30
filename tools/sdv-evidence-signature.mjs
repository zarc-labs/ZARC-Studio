// SPDX-License-Identifier: Apache-2.0
// Reuse the repository's existing candidate signing and independent verification tools.
import {readFileSync,statSync} from 'node:fs';
import {basename,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {signPackage,packageBytes} from './evidence-package-sign.mjs';
import {verifyPackage} from './evidence-package-verify.mjs';
import {verifyEvidencePackage} from './evidence-package-core.mjs';

function read(path,max=4_000_000){
  if(!statSync(path).isFile()||statSync(path).size>max)throw Error('FILE_TOO_LARGE_OR_NOT_REGULAR');
  return readFileSync(path);
}
export function signEnvelope(file,privateKeyPem,publicKeyPem,signerId){
  const name=basename(file);
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name))throw Error('INVALID_ENVELOPE_NAME');
  const content=read(file,2_000_000);
  if(verifyEvidencePackage(JSON.parse(content.toString('utf8'))).status!=='CONSISTENT')throw Error('INVALID_ENVELOPE');
  return signPackage({artifacts:[{path:name,content}],privateKeyPem,publicKeyPem,signerId}).package;
}
export function verifyEnvelopeSignature(pkg,rootDirectory,trustedKeySha256){
  if(typeof trustedKeySha256!=='string'||!/^[a-f0-9]{64}$/.test(trustedKeySha256)||
    pkg?.keySha256!==trustedKeySha256||pkg?.manifest?.keySha256!==trustedKeySha256)
    return {ok:false,code:'TRUSTED_KEY_MISMATCH'};
  const result=verifyPackage(pkg,{rootDirectory});
  if(!result.ok)return result;
  const files=pkg.manifest.artifacts;
  if(files.length!==1||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(files[0].path))
    return {ok:false,code:'INVALID_ENVELOPE_MANIFEST'};
  const envelope=JSON.parse(read(resolve(rootDirectory,files[0].path),2_000_000).toString('utf8'));
  const verification=verifyEvidencePackage(envelope);
  return {ok:verification.status==='CONSISTENT',signature:result,envelope:verification,
    trust:'Operator-pinned key; producer authority and execution remain separately reviewed.'};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const [mode,...args]=process.argv.slice(2);
    if(mode==='sign'&&args.length===4){
      const [file,privateFile,publicFile,signer]=args;
      process.stdout.write(packageBytes(signEnvelope(file,read(privateFile).toString('utf8'),read(publicFile).toString('utf8'),signer)));
    }else if(mode==='verify'&&args.length===3){
      const [file,root,pin]=args;
      const result=verifyEnvelopeSignature(JSON.parse(read(file).toString('utf8')),resolve(root),pin);
      console.log(JSON.stringify(result));if(!result.ok)process.exitCode=2;
    }else throw Error('USAGE');
  }catch(error){console.error(JSON.stringify({ok:false,reason:error.message}));process.exitCode=2;}
}
