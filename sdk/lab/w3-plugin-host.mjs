/* Declarative plugin and extension host (mission S45).
   Honest scope: a plugin is validated, permission-bounded, compatibility-checked,
   trust-gated DATA. No plugin code is loaded, executed or sandboxed, because no
   executable plugin loading is admitted; kinds without a backing runtime surface
   are explicitly descriptor-only. Untrusted or over-permissioned manifests are
   refused at discovery. No network, filesystem, process, hardware or secret access. */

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
  runtimeSurfaces:Object.freeze({
    sensor:'admissible as signal-definitions via lab/extension-sdk-v1.mjs',
    'vehicle-component':'admissible as ecuTypes metadata via declarative package validation',
    visualization:'descriptor-only',
    'engineering-panel':'descriptor-only',
    'simulation-model':'descriptor-only',
    'communication-adapter':'descriptor-only',
    importer:'descriptor-only',
    exporter:'descriptor-only',
    'test-provider':'descriptor-only',
    'runtime-integration':'descriptor-only',
    dashboard:'descriptor-only',
    'automation-workflow':'descriptor-only'
  }),
  notice:'Declarative-only plugin host. Manifests are validated data; no plugin code executes and no signature verification is performed. Descriptor-only kinds have no runtime consumption surface yet.'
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
export function decidePluginTrust(manifest,trustRecords){
  if(!obj(manifest)||!label(manifest.publisher,120))fail('Invalid manifest for trust decision');
  if(!Array.isArray(trustRecords))fail('Invalid trust registry');
  for(const record of trustRecords)
    if(!exact(record,['publisher','authorized','license'])||!label(record.publisher,120)||
      typeof record.authorized!=='boolean'||!label(record.license,120))
      fail('Invalid trust record');
  const match=trustRecords.find(r=>r.publisher===manifest.publisher&&r.authorized===true&&label(r.license,120));
  return freeze({trusted:match!==undefined,license:match?match.license:null,
    reason:match?null:'no authorized trust record for publisher '+manifest.publisher});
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
    records.set(k,{manifest:m,state:'enabled',previousState:null,history:[]});
    const record=records.get(k);
    transition(record,'admit','enabled');
    return describe(m.id,m.version);
  };
  const describe=(id,version)=>{
    const record=entry(id,version);
    return freeze({id:record.manifest.id,version:record.manifest.version,kind:record.manifest.kind,
      state:record.state,capabilities:JSON.parse(JSON.stringify(record.manifest.capabilities)),
      declaredPermissions:[...record.manifest.permissions],
      grantedPermissions:record.manifest.permissions.filter(p=>grants.includes(p)),
      runtimeSurface:PLUGIN_HOST_V1.runtimeSurfaces[record.manifest.kind],
      reviewRequired:true,executable:false,signatureVerified:false,
      notice:PLUGIN_HOST_V1.notice});
  };
  return Object.freeze({
    apiVersion:PLUGIN_HOST_V1.apiVersion,
    admit,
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