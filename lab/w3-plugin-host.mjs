// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Declarative plugin and extension host (mission S45).
   Honest scope: a plugin is validated, permission-bounded, compatibility-checked,
   trust-gated DATA. No plugin code is loaded, executed or sandboxed, because no
   executable plugin loading is admitted. Bound kinds (mission S45-01/02/05/06/07/08/10/11/12)
   route admitted descriptors through the real in-repository consumer modules via
   bindPluginSurface; kinds without a backing runtime surface remain explicitly
   descriptor-only. Untrusted or over-permissioned manifests are refused at
   discovery. No network, filesystem, process, hardware or secret access. */

import {admitSimulationAdapter} from './simulation-adapters.mjs';
import {parseDbcProfile} from './dbc-profile.mjs';
import {inspectLegacyFormat} from './legacy-format-metadata.mjs';
import {fromGltf,fromKicadNetlist,fromKicadBoard,fromVehicleParameters,fromTwinComponents} from './twin-imports.mjs';
import {exportNetworkXml,exportSignalsYaml,exportMeasurementsCsv,exportTraceJson} from './comm-exporters.mjs';
import {shadeModeStatus,PROJECTION_MODES,STANDARD_VIEWS,standardViewPose} from './w3-viz-engineering-views.mjs';
import {createMenuBarModel} from './w3-ux-cockpit.mjs';
import {perspectiveDescriptor,perspectiveLayout} from './w3-ux-perspectives.mjs';
// Mission S45-10: the runtime-integration kind validates declared provider
// integrations through the real bridge protocol vocabulary. Admitted as an
// explicit cross-layer edge (architecture/boundaries.json admitted_edges); the
// host never launches a session or a native process from a plugin declaration.
import {providerDescriptors} from '../runtime/bridge.mjs';

export const PLUGIN_HOST_V1=Object.freeze({
  apiVersion:1,
  hostApiVersion:1,
  maxManifestBytes:131_072,
  maxDocuments:16,
  maxDiscoveryBytes:2_097_152,
  maxRecords:32,
  maxHistory:64,
  maxCapabilities:32,
  maxSpecBytes:16_384,
  executable:false,
  signatureVerification:false,
  networkAccess:false,
  kinds:Object.freeze(['visualization','engineering-panel','vehicle-component','sensor',
    'simulation-model','communication-adapter','importer','exporter','test-provider',
    'runtime-integration','dashboard','automation-workflow']),
  // Capability ids a manifest of each kind may declare. Validation refuses any
  // other capability id for that kind, so declarations stay honest per surface.
  kindCapabilities:Object.freeze({
    visualization:['visualization-descriptor'],
    'engineering-panel':['panel-descriptor'],
    'vehicle-component':['ecu-type-definitions'],
    sensor:['signal-definitions'],
    'simulation-model':['simulation-descriptor'],
    'communication-adapter':['protocol-description'],
    importer:['format-description'],
    exporter:['format-description'],
    'test-provider':['test-descriptor'],
    'runtime-integration':['runtime-descriptor'],
    dashboard:['dashboard-descriptor'],
    'automation-workflow':['workflow-step-descriptor']
  }),
  // The only permissions a plugin may ever declare. Anything else is refused.
  admittedPermissions:Object.freeze(['read-project','read-requirements','read-measurements',
    'read-diagnostics','write-draft-notes','export-report']),
  forbiddenPermissions:Object.freeze(['execute','network','filesystem','secrets','hardware','process']),
  // What actually consumes each admitted kind today. Declared, never implied.
  // Bound kinds route through bindPluginSurface into the named in-repository
  // consumer module; the binding validates the descriptor at bind time and
  // dispatches invocation to the real consumer function. No plugin code runs.
  runtimeSurfaces:Object.freeze({
    sensor:'admissible as signal-definitions via lab/extension-sdk-v1.mjs',
    'vehicle-component':'admissible as ecuTypes metadata via declarative package validation',
    visualization:'bound via bindPluginSurface -> lab/w3-viz-engineering-views.mjs view descriptors',
    'engineering-panel':'bound via bindPluginSurface -> lab/w3-ux-cockpit.mjs menu-bar model',
    'simulation-model':'bound via bindPluginSurface -> lab/simulation-adapters.mjs admitSimulationAdapter',
    'communication-adapter':'bound via bindPluginSurface -> lab/dbc-profile.mjs parseDbcProfile / lab/legacy-format-metadata.mjs inspectLegacyFormat',
    importer:'bound via bindPluginSurface -> lab/twin-imports.mjs importer entry points',
    exporter:'bound via bindPluginSurface -> lab/comm-exporters.mjs exporter functions',
    'test-provider':'descriptor-only',
    'runtime-integration':'bound via bindPluginSurface -> runtime/bridge.mjs providerDescriptors protocol validation',
    dashboard:'bound via bindPluginSurface -> lab/w3-ux-perspectives.mjs perspective descriptors',
    'automation-workflow':'bound via bindPluginSurface -> bounded step interpreter (admitted action vocabulary only)'
  }),
  notice:'Declarative-only plugin host. Manifests are validated data; no plugin code executes. Bound kinds dispatch admitted descriptors through the named in-repository consumer; descriptor-only kinds have no runtime consumption surface yet. Signatures are only verified when admitSigned is used with a trust-registered signing key (PLUGIN_SIGNATURE_V1).'
});

const fail=message=>{throw new TypeError(message)};
const bytes=value=>new TextEncoder().encode(value).length;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).sort().join(',')===[...keys].sort().join(',');
const label=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x===x.trim();
const ident=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(x);
const dns=x=>typeof x==='string'&&/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(x)&&x.length<=96;
const semver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);
const unique=(list,pick=x=>x)=>new Set(list.map(pick)).size===list.length;
const freeze=value=>{
  if(value!==null&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
  return value;
};

// Fail-closed manifest validation against the published v1 contract.
export function parsePluginManifestV1(text){
  if(typeof text!=='string'||!text.length||text.length>PLUGIN_HOST_V1.maxManifestBytes||
    bytes(text)>PLUGIN_HOST_V1.maxManifestBytes)
    fail('Invalid or oversized plugin manifest text');
  let manifest;
  try{manifest=JSON.parse(text)}catch(error){fail('Plugin manifest: '+error.message)}
  if(!exact(manifest,['apiVersion','id','version','kind','title','publisher','permissions',
    'compatibility','capabilities','entry','limits']))
    fail('Invalid plugin manifest fields; unknown fields are refused');
  if(manifest.apiVersion!==PLUGIN_HOST_V1.apiVersion)fail('Unsupported plugin API version');
  if(!dns(manifest.id))fail('Plugin id must be reverse-DNS');
  if(!semver(manifest.version))fail('Plugin version must be semver');
  if(!PLUGIN_HOST_V1.kinds.includes(manifest.kind))fail('Unknown plugin kind');
  if(!label(manifest.title,120)||!label(manifest.publisher,120))fail('Invalid plugin title or publisher');
  if(!Array.isArray(manifest.permissions)||!unique(manifest.permissions)||
    manifest.permissions.some(p=>!PLUGIN_HOST_V1.admittedPermissions.includes(p))||
    manifest.permissions.some(p=>PLUGIN_HOST_V1.forbiddenPermissions.includes(p)))
    fail('Plugin permissions outside the admitted boundary');
  if(!exact(manifest.compatibility,['minHostApi','maxHostApi'])||
    !Number.isSafeInteger(manifest.compatibility.minHostApi)||manifest.compatibility.minHostApi<1||manifest.compatibility.minHostApi>10||
    !Number.isSafeInteger(manifest.compatibility.maxHostApi)||manifest.compatibility.maxHostApi<1||manifest.compatibility.maxHostApi>10||
    manifest.compatibility.minHostApi>manifest.compatibility.maxHostApi)
    fail('Invalid plugin compatibility declaration');
  if(!Array.isArray(manifest.capabilities)||manifest.capabilities.length<1||
    manifest.capabilities.length>PLUGIN_HOST_V1.maxCapabilities||!unique(manifest.capabilities,c=>c.id))
    fail('Invalid plugin capability list');
  const allowed=PLUGIN_HOST_V1.kindCapabilities[manifest.kind];
  for(const capability of manifest.capabilities){
    if(!exact(capability,['id','summary','spec'])||!ident(capability.id)||
      !label(capability.summary,200)||!obj(capability.spec))
      fail('Invalid plugin capability entry');
    if(!allowed.includes(capability.id))
      fail('Capability '+capability.id+' not declared for kind '+manifest.kind);
    if(bytes(JSON.stringify(capability.spec))>PLUGIN_HOST_V1.maxSpecBytes)
      fail('Plugin capability spec exceeds the byte limit');
  }
  if(!exact(manifest.entry,['mode','description'])||manifest.entry.mode!=='declarative-only'||
    !label(manifest.entry.description,300))
    fail('Plugin entry must be declarative-only with a description');
  if(!exact(manifest.limits,['maxRecords'])||!Number.isSafeInteger(manifest.limits.maxRecords)||
    manifest.limits.maxRecords<1||manifest.limits.maxRecords>64)
    fail('Invalid plugin limits');
  return freeze(manifest);
}

// Compatibility verdict against the host API version; refusal, not correction.
export function checkPluginCompatibility(manifest,hostApiVersion=PLUGIN_HOST_V1.hostApiVersion){
  if(!obj(manifest)||!exact(manifest.compatibility??{},['minHostApi','maxHostApi']))
    fail('Invalid manifest for compatibility check');
  if(!Number.isSafeInteger(hostApiVersion)||hostApiVersion<1||hostApiVersion>10)
    fail('Invalid host API version');
  const {minHostApi,maxHostApi}=manifest.compatibility,reasons=[];
  if(hostApiVersion<minHostApi)reasons.push('host API '+hostApiVersion+' below plugin minimum '+minHostApi);
  if(hostApiVersion>maxHostApi)reasons.push('host API '+hostApiVersion+' above plugin maximum '+maxHostApi);
  return freeze({compatible:reasons.length===0,reasons});
}

// Permission boundary: declared permissions must be a subset of the grants the
// host operator actually extends. Ungranted declarations are refused.
export function checkPluginPermissions(manifest,grants){
  if(!obj(manifest)||!Array.isArray(manifest.permissions))fail('Invalid manifest for permission check');
  if(!Array.isArray(grants)||!unique(grants)||
    grants.some(p=>!PLUGIN_HOST_V1.admittedPermissions.includes(p)))
    fail('Invalid host grant list');
  const reasons=manifest.permissions.filter(p=>!grants.includes(p)).map(p=>'permission not granted: '+p);
  return freeze({granted:reasons.length===0,reasons});
}

// Trust gate: a plugin is admitted only with an explicit, authorized trust
// record from its declared publisher. Absent or untrusted records refuse.
// A record may carry an optional signingKey (EC P-256 public JWK); it is the
// only trust anchor admitSigned will accept for cryptographic verification.
export function decidePluginTrust(manifest,trustRecords){
  if(!obj(manifest)||!label(manifest.publisher,120))fail('Invalid manifest for trust decision');
  if(!Array.isArray(trustRecords))fail('Invalid trust registry');
  for(const record of trustRecords){
    const keys=['publisher','authorized','license'];
    if(obj(record.signingKey))keys.push('signingKey');
    if(!exact(record,keys)||!label(record.publisher,120)||
      typeof record.authorized!=='boolean'||!label(record.license,120))
      fail('Invalid trust record');
    if(obj(record.signingKey)&&!isEcP256PublicJwk(record.signingKey))
      fail('Trust signing key must be an EC P-256 public JWK');
  }
  const match=trustRecords.find(r=>r.publisher===manifest.publisher&&r.authorized===true&&label(r.license,120));
  return freeze({trusted:match!==undefined,license:match?match.license:null,
    signingKey:match&&obj(match.signingKey)?freeze(JSON.parse(JSON.stringify(match.signingKey))):null,
    reason:match?null:'no authorized trust record for publisher '+manifest.publisher});
}

// Cryptographic manifest signatures (mission S45-21). Real WebCrypto ECDSA
// P-256/SHA-256 over the exact manifest text; the only trust anchor is an
// explicit signing key published in the authorized trust record. This replaces
// no honesty label: the FNV-1a fingerprint above stays cryptographic:false.
export const PLUGIN_SIGNATURE_V1=Object.freeze({
  apiVersion:1,algorithm:'ECDSA-P256-SHA256',hash:'SHA-256',curve:'P-256',
  maxSignatureBytes:128,maxKeyJwkBytes:2048,
  trustAnchor:'authorized trust record signing key',cryptographic:true
});
const b64url=view=>{
  const bytes=view instanceof Uint8Array?view:new Uint8Array(view);
  let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
};
const fromB64url=text=>{
  if(typeof text!=='string'||!/^[A-Za-z0-9_-]+$/.test(text)||text.length>PLUGIN_SIGNATURE_V1.maxSignatureBytes)
    fail('Invalid signature encoding');
  const padded=text.replace(/-/g,'+').replace(/_/g,'/')+'=='.slice(0,(4-(text.length%4))%4);
  const binary=atob(padded);
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
};
const isEcP256PublicJwk=jwk=>{
  if(!obj(jwk))return false;
  const required=['crv','kty','x','y'],optional=['ext','key_ops'];
  const keys=Object.keys(jwk).sort();
  for(const key of required)if(!keys.includes(key))return false;
  for(const key of keys)if(!required.includes(key)&&!optional.includes(key))return false;
  if(jwk.kty!=='EC'||jwk.crv!=='P-256')return false;
  if(typeof jwk.x!=='string'||typeof jwk.y!=='string')return false;
  if(jwk.ext!==undefined&&typeof jwk.ext!=='boolean')return false;
  if(jwk.key_ops!==undefined&&(!Array.isArray(jwk.key_ops)||jwk.key_ops.some(op=>typeof op!=='string')))return false;
  return new TextEncoder().encode(JSON.stringify(jwk)).length<=PLUGIN_SIGNATURE_V1.maxKeyJwkBytes;
};
const subtle=()=>{
  if(!globalThis.crypto?.subtle)fail('WebCrypto subtle is unavailable in this runtime');
  return globalThis.crypto.subtle;
};

// Sign exact manifest text with a caller-supplied EC P-256 private key object
// (the WebCrypto CryptoKey itself). Used by tests and tooling to produce real
// signatures; the host never invents or stores private keys.
export async function signPluginManifest(text,privateKey){
  const data=new TextEncoder().encode(typeof text==='string'?text:'');
  const signature=await subtle().sign({name:'ECDSA',hash:'SHA-256'},privateKey,data);
  return b64url(signature);
}

// Verify a detached ECDSA P-256/SHA-256 signature over the manifest text
// against an explicit public JWK. Refusal, never correction.
export async function verifyPluginManifestSignature({text,signature,publicKeyJwk}={}){
  if(typeof text!=='string'||!text.length)fail('Invalid manifest text for signature verification');
  if(!isEcP256PublicJwk(publicKeyJwk))fail('Signature verification requires an EC P-256 public JWK');
  const reasons=[];let valid=false;
  try{
    const key=await subtle().importKey('jwk',publicKeyJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    valid=await subtle().verify({name:'ECDSA',hash:'SHA-256'},key,fromB64url(signature),new TextEncoder().encode(text));
  }catch(error){reasons.push(error instanceof Error?error.message:String(error))}
  if(!valid&&reasons.length===0)reasons.push('signature does not match the manifest text and public key');
  return freeze({valid,reasons,algorithm:PLUGIN_SIGNATURE_V1.algorithm,
    cryptographic:true,signatureVerified:valid});
}

// Non-cryptographic integrity fingerprint (FNV-1a/32 over the UTF-8 bytes) for
// change detection only. It is NOT a signature and provides no authenticity.
export function verifyPluginManifest(text){
  let manifest=null,reasons=[];
  try{manifest=parsePluginManifestV1(text)}catch(error){reasons.push(error.message)}
  const data=new TextEncoder().encode(typeof text==='string'?text:'');
  let hash=0x811c9dc5;
  for(const byte of data){hash^=byte;hash=Math.imul(hash,0x01000193)>>>0;}
  return freeze({valid:manifest!==null,reasons,
    fingerprint:hash.toString(16).padStart(8,'0'),
    cryptographic:false,signatureVerified:false});
}

const key=(id,version)=>id+'@'+version;

export function createPluginHost({grants=[],trust=[],hostApiVersion=PLUGIN_HOST_V1.hostApiVersion}={}){
  if(!Array.isArray(grants)||!unique(grants)||
    grants.some(p=>!PLUGIN_HOST_V1.admittedPermissions.includes(p)))
    fail('Invalid host grants');
  if(!Array.isArray(trust))fail('Invalid trust registry');
  if(!Number.isSafeInteger(hostApiVersion)||hostApiVersion<1||hostApiVersion>10)fail('Invalid host API version');
  const records=new Map(),events=[];let seq=0;
  const entry=(id,version)=>{
    const record=records.get(key(id,version));
    if(!record)fail('Unknown plugin version: '+key(id,version));
    return record;
  };
  const transition=(record,action,to)=>{
    record.state=to;
    events.push({seq:++seq,action,pluginId:record.manifest.id,version:record.manifest.version,from:record.previousState??null,to});
    if(events.length>PLUGIN_HOST_V1.maxHistory)events.shift();
  };
  // Full admission pipeline: parse -> compatibility -> permissions -> trust.
  const admit=manifest=>{
    const m=parsePluginManifestV1(typeof manifest==='string'?manifest:JSON.stringify(manifest));
    if(records.size>=PLUGIN_HOST_V1.maxRecords)fail('Plugin record limit exceeded');
    const k=key(m.id,m.version);
    if(records.has(k))fail('Plugin version already admitted: '+k);
    const compatibility=checkPluginCompatibility(m,hostApiVersion);
    if(!compatibility.compatible)fail('Plugin incompatible: '+compatibility.reasons.join('; '));
    const permissions=checkPluginPermissions(m,grants);
    if(!permissions.granted)fail('Plugin permission refused: '+permissions.reasons.join('; '));
    const trustDecision=decidePluginTrust(m,trust);
    if(!trustDecision.trusted)fail('Untrusted plugin refused: '+trustDecision.reason);
    records.set(k,{manifest:m,state:'enabled',previousState:null,signatureVerified:false,history:[]});
    const record=records.get(k);
    transition(record,'admit','enabled');
    return describe(m.id,m.version);
  };
  // Signed admission: the ordinary admission pipeline plus real ECDSA
  // verification against the publisher trust record's signing key. A record
  // without a signing key, or a bad signature, refuses loudly.
  const admitSigned=async(document,signature)=>{
    if(!exact(document,['source','text']))fail('Invalid signed plugin document');
    const m=parsePluginManifestV1(document.text);
    const trustDecision=decidePluginTrust(m,trust);
    if(!trustDecision.trusted)fail('Untrusted plugin refused: '+trustDecision.reason);
    if(!trustDecision.signingKey)fail('Plugin publisher has no registered signing key; signed admission refused');
    const verification=await verifyPluginManifestSignature({text:document.text,signature,publicKeyJwk:trustDecision.signingKey});
    if(!verification.valid)fail('Plugin signature refused: '+verification.reasons.join('; '));
    const described=admit(document.text);
    const record=entry(described.id,described.version);
    record.signatureVerified=true;
    transition(record,'sign','enabled');
    return describe(described.id,described.version);
  };
  const describe=(id,version)=>{
    const record=entry(id,version);
    return freeze({id:record.manifest.id,version:record.manifest.version,kind:record.manifest.kind,
      state:record.state,capabilities:JSON.parse(JSON.stringify(record.manifest.capabilities)),
      declaredPermissions:[...record.manifest.permissions],
      grantedPermissions:record.manifest.permissions.filter(p=>grants.includes(p)),
      runtimeSurface:PLUGIN_HOST_V1.runtimeSurfaces[record.manifest.kind],
      reviewRequired:true,executable:false,signatureVerified:record.signatureVerified===true,
      notice:PLUGIN_HOST_V1.notice});
  };
  return Object.freeze({
    apiVersion:PLUGIN_HOST_V1.apiVersion,
    admit,
    admitSigned,
    // Batch discovery with per-plugin error isolation: one invalid manifest is
    // recorded as a refusal and never fails or contaminates the others.
    discover(documents){
      if(!Array.isArray(documents)||documents.length<1||documents.length>PLUGIN_HOST_V1.maxDocuments)
        fail('Expected 1-16 plugin documents');
      let total=0;const sources=new Set(),admitted=[],refusals=[];
      for(const document of documents){
        if(!exact(document,['source','text'])||!label(document.source,256)||sources.has(document.source))
          fail('Invalid or duplicate plugin document source');
        sources.add(document.source);
        total+=typeof document.text==='string'?bytes(document.text):0;
        if(total>PLUGIN_HOST_V1.maxDiscoveryBytes)fail('Plugin discovery byte limit exceeded');
        try{admitted.push({...admit(document.text),source:document.source})}
        catch(error){refusals.push({source:document.source,reason:error instanceof Error?error.message:String(error)})}
      }
      admitted.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
      refusals.sort((a,b)=>a.source.localeCompare(b.source));
      return freeze({apiVersion:PLUGIN_HOST_V1.apiVersion,admitted,refusals});
    },
    disable(id,version){const record=entry(id,version);
      if(record.state!=='enabled')fail('Only an enabled plugin can be disabled');
      transition(record,'disable','disabled');return describe(id,version)},
    enable(id,version){const record=entry(id,version);
      if(record.state!=='disabled')fail('Only a disabled plugin can be enabled');
      transition(record,'enable','enabled');return describe(id,version)},
    uninstall(id,version){const record=entry(id,version);
      transition(record,'uninstall','removed');return describe(id,version)},
    describe,
    admitted(){return [...records.values()].filter(r=>r.state==='enabled')
      .map(r=>JSON.parse(JSON.stringify(r.manifest)))
      .sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)},
    snapshot(){return freeze({apiVersion:PLUGIN_HOST_V1.apiVersion,
      plugins:[...records.values()].map(r=>({id:r.manifest.id,version:r.manifest.version,state:r.state,transitions:r.history.length}))
        .sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),
      events:[...events].map(e=>({...e}))})}
  });
}

// Example plugins (mission S45-20): declarative manifests only, exercised by the
// test suite. Fictional namespaces; no code, no privileges beyond read-project.
export const SAMPLE_PLUGIN_MANIFESTS=Object.freeze([
  Object.freeze({apiVersion:1,id:'fictional.sample-sensor',version:'1.0.0',kind:'sensor',
    title:'Sample road-friction sensor',publisher:'fictional.example-labs',
    permissions:['read-project'],compatibility:{minHostApi:1,maxHostApi:1},
    capabilities:[{id:'signal-definitions',summary:'Declares a bounded road-friction signal.',
      spec:{signals:[{id:'roadFriction',type:'number',unit:'1',schemaVersion:1}]}}],
    entry:{mode:'declarative-only',description:'Signal definitions consumed by the signal namespace.'},
    limits:{maxRecords:8}}),
  Object.freeze({apiVersion:1,id:'fictional.sample-dashboard',version:'1.0.0',kind:'dashboard',
    title:'Sample energy dashboard',publisher:'fictional.example-labs',
    permissions:['read-measurements'],compatibility:{minHostApi:1,maxHostApi:1},
    capabilities:[{id:'dashboard-descriptor',summary:'Declares a read-only energy overview layout.',
      spec:{panels:['energy','powertrain']}}],
    entry:{mode:'declarative-only',description:'Descriptor-only until a dashboard runtime surface exists.'},
    limits:{maxRecords:8}}),
  Object.freeze({apiVersion:1,id:'fictional.sample-importer',version:'1.0.0',kind:'importer',
    title:'Sample measurement importer',publisher:'fictional.example-labs',
    permissions:['read-project','export-report'],compatibility:{minHostApi:1,maxHostApi:1},
    capabilities:[{id:'format-description',summary:'Declares a bounded measurement-file format.',
      spec:{format:'sample-mdf',maxBytes:1048576}}],
    entry:{mode:'declarative-only',description:'Format description only; no import executes.'},
    limits:{maxRecords:8}})
]);

export function samplePluginManifestTexts(){
  return freeze(SAMPLE_PLUGIN_MANIFESTS.map(manifest=>({
    source:'sample:'+manifest.id,
    text:JSON.stringify(manifest,null,2)
  })));
}

/* Runtime consumption surfaces for bound plugin kinds (mission S45-01/02/05/06/07/08/11/12).
   A binding is produced only for an enabled, admitted plugin; the declared
   capability spec is validated at bind time against the real in-repository
   consumer, and invoke() dispatches to that consumer function. Plugin code
   never executes: the binding routes admitted DATA through reviewed modules.
   Kinds without a backing consumer (test-provider) stay descriptor-only and refuse to bind. */
export const PLUGIN_CONSUMPTION_V1=Object.freeze({
  apiVersion:1,executable:false,
  boundKinds:Object.freeze(['visualization','engineering-panel','simulation-model','communication-adapter','importer','exporter','dashboard','runtime-integration','automation-workflow']),
  descriptorOnlyKinds:Object.freeze(['test-provider']),
  maxPanels:8,maxPanelItems:12,maxPerspectives:8,
  runtimeProtocolVersionShape:/^\d+\.\d+\.\d+$/,
  runtimeProviderModes:Object.freeze(['replay','execute']),
  runtimeProviderHealth:Object.freeze(['ok','degraded','unavailable','unknown']),
  importerFormats:Object.freeze(['gltf','kicad-netlist','kicad-board','vehicle-parameters','twin-components']),
  exporterFormats:Object.freeze(['network-xml','signals-yaml','measurements-csv','trace-json']),
  legacyProfileFormats:Object.freeze(['dbc','LDF','A2L','ASC','MDF','BLF']),
  workflowActions:Object.freeze(['set-parameter','record-note']),
  maxWorkflowSteps:16,
  notice:'Bindings dispatch admitted plugin descriptors through the named reviewed consumer modules. No plugin code executes; every consumer enforces its own bounds and refusals.'
});

const IMPORTER_ROUTES=Object.freeze({
  gltf:(input,scope)=>fromGltf(input,scope),
  'kicad-netlist':(input,scope)=>fromKicadNetlist(input,scope),
  'kicad-board':(input,scope)=>fromKicadBoard(input,scope),
  'vehicle-parameters':(input,scope)=>fromVehicleParameters(input,scope),
  'twin-components':(input,scope)=>fromTwinComponents(input,scope)
});
const EXPORTER_ROUTES=Object.freeze({
  'network-xml':payload=>exportNetworkXml(payload),
  'signals-yaml':payload=>exportSignalsYaml(payload),
  'measurements-csv':payload=>exportMeasurementsCsv(payload),
  'trace-json':payload=>exportTraceJson(payload)
});
// Bounded automation-workflow interpreter: steps are admitted data applied to a
// plain parameter snapshot. Only the admitted action vocabulary exists; anything
// else refuses. record-note requires the write-draft-notes permission.
const WORKFLOW_BOUNDS=Object.freeze({mass:[100,50000],drag:[0,2],traction:[0,15]});
function runWorkflowSteps(steps,grants){
  if(!Array.isArray(steps)||steps.length<1||steps.length>PLUGIN_CONSUMPTION_V1.maxWorkflowSteps)
    fail('Invalid workflow step count');
  const parameters={...WORKFLOW_BOUNDS},trace=[];
  for(let index=0;index<steps.length;index++){
    const step=steps[index];
    if(!obj(step)||!exact(step,step.action==='set-parameter'?['action','key','value']:step.action==='record-note'?['action','note']:['action']))
      fail('Invalid workflow step shape at '+index);
    if(step.action==='set-parameter'){
      if(!Object.hasOwn(WORKFLOW_BOUNDS,step.key))fail('Workflow parameter outside the admitted vocabulary: '+step.key);
      const [min,max]=WORKFLOW_BOUNDS[step.key];
      if(typeof step.value!=='number'||!Number.isFinite(step.value)||step.value<min||step.value>max)
        fail('Workflow value outside the admitted range for '+step.key);
      parameters[step.key]=step.value;
      trace.push({index,action:'set-parameter',key:step.key,value:step.value});
    }else if(step.action==='record-note'){
      if(!grants.includes('write-draft-notes'))fail('Workflow note refused: write-draft-notes not granted');
      if(!label(step.note,300))fail('Invalid workflow note');
      trace.push({index,action:'record-note',note:step.note});
    }else fail('Unknown workflow action: '+step.action);
  }
  return freeze({parameters:freeze(JSON.parse(JSON.stringify(parameters))),trace:freeze(trace),stepsExecuted:trace.length});
}

// Bind an admitted plugin's descriptor to its real consumer. Throws (refusal)
// for descriptor-only kinds, disabled plugins and invalid declared specs.
export function bindPluginSurface(host,id,version){
  if(!obj(host)||typeof host.describe!=='function')fail('Invalid plugin host');
  const described=host.describe(id,version);
  if(described.state!=='enabled')fail('Only an enabled plugin can bind a consumption surface');
  const grants=described.grantedPermissions;
  const capability=described.capabilities[0];
  const spec=capability?.spec;
  if(!obj(spec))fail('Plugin capability spec is missing');
  const base=Object.freeze({id:described.id,version:described.version,kind:described.kind,
    capability:capability.id,executable:false,bound:true});
  switch(described.kind){
    case 'visualization':{
      // Mission S45-01: the declared view descriptor is validated through the
      // real visualization consumer; a shade mode the consumer reports as
      // non-operational is refused with the consumer's own honest reason. All
      // admitted modes are operational today (photorealistic as a
      // configuration-gated candidate approximation), so the refusal path is
      // structural, not a photorealistic claim.
      if(!exact(spec,['shadeMode','projection','view']))
        fail('Visualization spec must declare shadeMode, projection and view');
      const shade=shadeModeStatus(spec.shadeMode); // unknown modes throw inside the consumer
      if(!shade.operational)fail('Visualization shade mode refused: '+shade.reason);
      if(!PROJECTION_MODES.includes(spec.projection))fail('Projection mode outside the admitted vocabulary');
      if(!STANDARD_VIEWS.includes(spec.view))fail('Standard view outside the admitted vocabulary');
      const {shadeMode,projection,view}=spec;
      return freeze({...base,consumer:'lab/w3-viz-engineering-views.mjs#shadeModeStatus/standardViewPose',
        invoke:options=>({shadeMode,projection,view,shadeStatus:shadeModeStatus(shadeMode),
          pose:standardViewPose(view,options??{})})});
    }
    case 'engineering-panel':{
      // Mission S45-02: declared panels become a bounded, data-only menu-bar
      // model. Items carry no executable behaviour: the model never receives
      // run functions, so no plugin-declared action can ever execute.
      if(!exact(spec,['panels'])||!Array.isArray(spec.panels)||!spec.panels.length||spec.panels.length>PLUGIN_CONSUMPTION_V1.maxPanels)
        fail('Engineering-panel spec must declare 1-8 panels');
      const menus=spec.panels.map(panel=>{
        if(!exact(panel,['id','label','items'])||!ident(panel.id)||typeof panel.label!=='string'||!panel.label.length||panel.label.length>120||
          !Array.isArray(panel.items)||!panel.items.length||panel.items.length>PLUGIN_CONSUMPTION_V1.maxPanelItems)
          fail('Invalid declared engineering panel');
        return {id:panel.id,label:panel.label,items:panel.items.map(item=>{
          if(!exact(item,['id','label'])||!ident(item.id)||typeof item.label!=='string'||!item.label.length||item.label.length>120)
            fail('Invalid declared panel item');
          return {id:item.id,label:item.label};
        })};
      });
      const bar=createMenuBarModel({menus});
      return freeze({...base,consumer:'lab/w3-ux-cockpit.mjs#createMenuBarModel',
        invoke:()=>({panels:bar.menus(),notice:'Panel menu data model; items carry no executable behaviour.'})});
    }
    case 'dashboard':{
      // Mission S45-11: declared dashboard perspectives are validated through
      // the real perspective consumer; unknown ids and non-admitted pages refuse.
      if(!exact(spec,['perspectives'])||!Array.isArray(spec.perspectives)||!spec.perspectives.length||
        spec.perspectives.length>PLUGIN_CONSUMPTION_V1.maxPerspectives||
        new Set(spec.perspectives).size!==spec.perspectives.length)
        fail('Dashboard spec must declare 1-8 unique workspace perspectives');
      const descriptors=spec.perspectives.map(perspectiveDescriptor);
      return freeze({...base,consumer:'lab/w3-ux-perspectives.mjs#perspectiveDescriptor',
        invoke:()=>({dashboards:descriptors.map(d=>({...d,layout:perspectiveLayout(d.id)}))})});
    }
    case 'simulation-model':{
      if(!exact(spec,['adapters'])||!Array.isArray(spec.adapters)||!spec.adapters.length||spec.adapters.length>16)
        fail('Simulation-model spec must declare 1-16 adapters');
      // Validate every declared adapter through the real SIL/MIL/HIL boundary now.
      const admitted=spec.adapters.map(adapter=>admitSimulationAdapter(adapter));
      return freeze({...base,consumer:'lab/simulation-adapters.mjs#admitSimulationAdapter',
        invoke:()=>({adapters:admitted})});
    }
    case 'communication-adapter':{
      if(!exact(spec,['profiles'])||!Array.isArray(spec.profiles)||!spec.profiles.length||spec.profiles.length>16)
        fail('Communication-adapter spec must declare 1-16 profiles');
      const parsed=spec.profiles.map(profile=>{
        if(!exact(profile,['name','format','text'])||!ident(profile.name)||!PLUGIN_CONSUMPTION_V1.legacyProfileFormats.includes(profile.format))
          fail('Invalid declared communication profile');
        if(profile.format==='dbc')return {name:profile.name,format:profile.format,profile:parseDbcProfile(profile.text)};
        const input=profile.format==='MDF'||profile.format==='BLF'?new TextEncoder().encode(''):profile.text;
        return {name:profile.name,format:profile.format,inspection:inspectLegacyFormat(input,profile.format)};
      });
      return freeze({...base,consumer:'lab/dbc-profile.mjs#parseDbcProfile / lab/legacy-format-metadata.mjs#inspectLegacyFormat',
        invoke:name=>{
          const match=parsed.find(profile=>profile.name===name);
          if(!match)fail('Unknown declared profile: '+name);
          return {name:match.name,format:match.format,
            ...(match.profile?{profile:match.profile}:{inspection:match.inspection})};
        }});
    }
    case 'importer':{
      if(!exact(spec,['format','maxBytes'])||!PLUGIN_CONSUMPTION_V1.importerFormats.includes(spec.format)||
        !Number.isSafeInteger(spec.maxBytes)||spec.maxBytes<1||spec.maxBytes>4_194_304)
        fail('Importer spec must declare an admitted format and a bounded byte limit');
      return freeze({...base,consumer:'lab/twin-imports.mjs#'+spec.format,
        invoke:async(input,scope)=>{
          const size=input instanceof Uint8Array?input.byteLength:new TextEncoder().encode(String(typeof input==='string'?input:'')).length;
          if(size>spec.maxBytes)fail('Importer input exceeds the declared byte limit');
          if(spec.format==='gltf'&&!(input instanceof Uint8Array))fail('gltf importer requires bytes');
          return IMPORTER_ROUTES[spec.format](input,scope);
        }});
    }
    case 'exporter':{
      if(!exact(spec,['formats'])||!Array.isArray(spec.formats)||!spec.formats.length||spec.formats.length>8||
        spec.formats.some(format=>!PLUGIN_CONSUMPTION_V1.exporterFormats.includes(format)))
        fail('Exporter spec must declare admitted formats only');
      return freeze({...base,consumer:'lab/comm-exporters.mjs#'+spec.formats.join(','),
        invoke:format=>{
          if(!spec.formats.includes(format))fail('Exporter format not declared by the plugin: '+format);
          return EXPORTER_ROUTES[format];
        }});
    }
    case 'runtime-integration':{
      // Mission S45-10: the declared provider integration is validated through
      // the real runtime bridge protocol vocabulary and the provider contract.
      // Data validation only: no session is launched and no native process runs
      // from a plugin declaration; an incompatible advertisement simply yields
      // the bridge's loud incompatible state with every capability withheld.
      if(!exact(spec,['providerProtocol','providers'])||!obj(spec.providerProtocol)||
        !Array.isArray(spec.providers)||!spec.providers.length||spec.providers.length>8)
        fail('Runtime-integration spec must declare a provider protocol and 1-8 providers');
      const declaredProtocol=spec.providerProtocol;
      // Shape is checked here; compatibility is the real bridge's decision.
      if(!exact(declaredProtocol,['version','supported'])||
        !PLUGIN_CONSUMPTION_V1.runtimeProtocolVersionShape.test(declaredProtocol.version)||
        !Array.isArray(declaredProtocol.supported)||declaredProtocol.supported.length!==2||
        declaredProtocol.supported.some(version=>typeof version!=='string'||
          !PLUGIN_CONSUMPTION_V1.runtimeProtocolVersionShape.test(version)))
        fail('Provider protocol must declare a well-formed bridge version and range');
      const providers={};
      for(const provider of spec.providers){
        if(!exact(provider,['id','mode','health'])||!ident(provider.id)||
          !PLUGIN_CONSUMPTION_V1.runtimeProviderModes.includes(provider.mode)||
          !PLUGIN_CONSUMPTION_V1.runtimeProviderHealth.includes(provider.health)||
          Object.hasOwn(providers,provider.id))
          fail('Invalid declared runtime provider');
        providers[provider.id]={mode:provider.mode,missing:[],health:provider.health,batch_stimulus:false};
      }
      const {protocol,descriptors}=providerDescriptors({
        provider_protocol:{state:'advertised',version:declaredProtocol.version,supported:declaredProtocol.supported},
        providers});
      return freeze({...base,consumer:'runtime/bridge.mjs#providerDescriptors',
        invoke:()=>({protocol,descriptors})});
    }
    case 'automation-workflow':{
      if(!exact(spec,['steps'])||!Array.isArray(spec.steps)||!spec.steps.length)
        fail('Automation-workflow spec must declare steps');
      // Validate the whole step program at bind time; execution re-validates.
      runWorkflowSteps(spec.steps,grants);
      return freeze({...base,consumer:'bounded step interpreter (PLUGIN_CONSUMPTION_V1.workflowActions)',
        invoke:steps=>runWorkflowSteps(steps??spec.steps,grants)});
    }
    default:
      fail('Plugin kind '+described.kind+' is descriptor-only; no consumption surface exists');
  }
}