// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Optional trusted loopback host; the original static lab stays unchanged. */
import {createServer} from 'node:http';
import {randomBytes,randomUUID,timingSafeEqual,createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {brotliCompress,gzip,constants as ZLIB_CONSTANTS} from 'node:zlib';
import {createRuntimeRouter,RUNTIME_PROFILES,classifyHostCause} from './ipc.mjs';
import {createDevelopmentService,storedProjectContext} from './development.mjs';
import {validateBoundedJson} from '../core/contracts.mjs';
import {describe} from '../core/errors.mjs';
import {createWorkspaceSelection} from '../core/workspace-selection.mjs';
import {classifyBuildProjectBinding} from '../core/project-context.mjs';
import {openWorkspaceStore} from '../services/storage.mjs';
import {configuredAssistant} from '../services/assistant-broker.mjs';
import {MAX_WORKSPACE_BYTES} from '../lab/project.mjs';

const MAX_BODY=65536,MAX_STATIC=32*1024*1024;
/* First-load transfer encoding. Negotiated per response from Accept-Encoding,
   brotli before gzip, and only for text-shaped assets above a byte floor below
   which compression costs more than it saves. Binary is deliberately excluded:
   lab/renderer.mjs readBundledStudioEnvironment compares the response
   content-length against the pinned HDRI byte count and consumes the raw body
   stream, so an encoded .hdr would fail its length check. */
const ENCODE_FLOOR=1024,ENCODABLE=/\.(?:mjs|js|css|json|html|md)$/;
/* Bounded encoder effort, measured with the async zlib API so the cost is off
   the event loop. The brotli default (quality 11) is a first-load regression on
   a single-threaded loopback host: re-measured 2026-12-25 at this revision,
   quality 11 costs 762 ms for the largest served text asset
   (evidence/test-manifest.json, 373,230 B) against 42 ms at quality 6, and
   575 ms versus 15 ms for studio/app.mjs (314,123 B), while the browser requests
   the whole graph at once. Quality 6 returns 114,149 B where quality 11 returns
   99,873 B for the same file: 14% more bytes for 1/18 of the CPU.
   Before 2026-12-25 this comment cited a 1,792 ms / 1,095,178-byte case, the
   thirteen-locale catalog aggregate; that asset is no longer on the served set
   (the split into studio/i18n-* modules made it a Node-only audit module), so the figures
   above describe the largest payload the host actually encodes today.
   tests/desktop-static-transfer.test.mjs pins both the ratio and the wall clock.
   The bytes never saved on an incompressible asset are recorded once, so a
   no-shrink asset is not re-compressed on every request. */
const BROTLI_QUALITY=6,GZIP_LEVEL=6;
/* Static asset caching. No served URL is content-addressed (index.html imports
   studio/app.mjs by plain path), so 'immutable' would be a lie: the operator
   edits these files on a running host. 'no-cache' keeps the isolation intent —
   nothing is reused without asking the host — while the content-digest ETag
   below turns a repeat load into bodyless 304s instead of 3.36 MB of re-transfer.
   This applies to the served static module graph ONLY; every /api/v1 response and
   every refusal keeps the no-store default in `headers` because those carry live
   workspace, build and session state. */
const STATIC_CACHE='private, no-cache';
const transferCache=new Map(),TRANSFER_ENTRIES=256;
const brotliEncode=bytes=>new Promise((resolve,reject)=>brotliCompress(bytes,
 {params:{[ZLIB_CONSTANTS.BROTLI_PARAM_QUALITY]:BROTLI_QUALITY}},(error,result)=>error?reject(error):resolve(result)));
const gzipEncode=bytes=>new Promise((resolve,reject)=>gzip(bytes,{level:GZIP_LEVEL},
 (error,result)=>error?reject(error):resolve(result)));
// The representation identity is the content digest, not the path: a stale
// encoded body or ETag surviving an edit to a served source would make the
// validator dishonest, which is worse than compressing twice.
async function representation(path,bytes,info){
 const key=path+'|'+info.size+'|'+Math.round(info.mtimeMs);
 let entry=transferCache.get(key);
 if(!entry){
  entry={etag:'"'+createHash('sha256').update(bytes).digest('base64url')+'"',encodings:new Map()};
  if(transferCache.size>=TRANSFER_ENTRIES)transferCache.delete(transferCache.keys().next().value);
  transferCache.set(key,entry);
 }
 return entry;
}
// Accept-Encoding is a quality-weighted list, and q=0 means "not acceptable".
// A substring test would encode for a client that explicitly refused it, so the
// tokens are parsed and only codings above zero are admitted.
function acceptCodings(header){
 const accepted=new Set();
 for(const token of String(header??'').split(',')){
  const [coding,...params]=token.trim().toLowerCase().split(';');
  if(!coding)continue;
  const weight=params.find(entry=>entry.trim().startsWith('q='));
  if(weight===undefined){accepted.add(coding);continue;}
  const value=Number(weight.trim().slice(2));
  if(value>0)accepted.add(coding);
 }
 return accepted;
}
function selectEncoding(acceptEncoding){
 const codings=acceptCodings(acceptEncoding);
 if(codings.has('br')||codings.has('*'))return 'br';
 return codings.has('gzip')?'gzip':null;
}
// Resolves to the encoded buffer, or null when the encoding is not worth it.
async function encodeStatic(entry,bytes,wanted){
 if(entry.encodings.has(wanted))return entry.encodings.get(wanted);
 const encoded=wanted==='br'?await brotliEncode(bytes):await gzipEncode(bytes);
 const value=encoded.length>=bytes.length?null:encoded;
 entry.encodings.set(wanted,value);return value;
}
// RFC 9110 §8.8.3.4: a conditional request carries a comma-separated list, and a
// weak validator compares over the entity-tag alone. '*' matches any. Only
// If-None-Match is honoured: Last-Modified is sent for information, but mtime
// resolution on a host where the operator edits served sources is not a strong
// enough validator to suppress a body on its own.
function preconditionMatched(ifNoneMatch,etag){
 if(ifNoneMatch===undefined)return false;
 if(ifNoneMatch==='*')return true;
 return ifNoneMatch.split(',').some(value=>value.trim().replace(/^W\//,'')===etag);
}
// Bounded shutdown drain: pending runtime operations get this long to finish
// before the close is refused instead of hanging the shutdown forever.
const CLOSE_DRAIN_TIMEOUT_MS=30000;
const TOKEN=/^[a-f0-9]{64}$/;
const assets=new Map([
 ['/','index.html'],['/index.html','index.html'],
 // Reference lab: exact static file paths only. No additional operational routes.
 ['/studio/reference-lab.html','studio/reference-lab.html'],
 ['/studio/reference-lab.css','studio/reference-lab.css'],
 ['/studio/reference-lab.en.json','studio/reference-lab.en.json'],
 ['/studio/reference-lab.mjs','studio/reference-lab.mjs'],
 ['/studio/reference-workspace.mjs','studio/reference-workspace.mjs'],
 ['/studio/reference-temperature.mjs','studio/reference-temperature.mjs'],
 ['/studio/contract-session.mjs','studio/contract-session.mjs'],
 ['/lab/legacy-format-metadata.mjs','lab/legacy-format-metadata.mjs'],
 ['/examples/reference-lab/ambient.dbc','examples/reference-lab/ambient.dbc'],
 ['/examples/reference-lab/ambient.ldf','examples/reference-lab/ambient.ldf'],
 ['/examples/reference-lab/ambient.arxml','examples/reference-lab/ambient.arxml'],
 ['/examples/reference-lab/zarc-plan.json','examples/reference-lab/zarc-plan.json'],
 ['/examples/reference-lab/zarc-recording.jsonl','examples/reference-lab/zarc-recording.jsonl'],
 ['/examples/reference-lab/oaif-templates.json','examples/reference-lab/oaif-templates.json'],
 ['/core/oaif-admission-core.mjs','core/oaif-admission-core.mjs'],
 ['/core/oaif-artifact-identity.mjs','core/oaif-artifact-identity.mjs'],
 ['/core/oaif-browser-admission.mjs','core/oaif-browser-admission.mjs'],
 ['/core/oaif-composition.mjs','core/oaif-composition.mjs'],
 ['/core/oaif-domain-catalog.mjs','core/oaif-domain-catalog.mjs'],
 ['/core/oaif-encoding.mjs','core/oaif-encoding.mjs'],
 ['/core/oaif-engineering-package.mjs','core/oaif-engineering-package.mjs'],
 ['/core/oaif-interactions.mjs','core/oaif-interactions.mjs'],
 ['/core/oaif-measurement-document.mjs','core/oaif-measurement-document.mjs'],
 ['/core/oaif-module-set.mjs','core/oaif-module-set.mjs'],
 ['/core/oaif-representations.mjs','core/oaif-representations.mjs'],
 ['/core/oaif-schema-bundle.mjs','core/oaif-schema-bundle.mjs'],
 ['/core/oaif-semantics.mjs','core/oaif-semantics.mjs'],
 ['/core/oaif-timing.mjs','core/oaif-timing.mjs'],
 ['/core/oaif-value-document.mjs','core/oaif-value-document.mjs'],
 ['/core/oaif-values.mjs','core/oaif-values.mjs'],
 ['/core/sha256.mjs','core/sha256.mjs'],
 ...['app','synthetic-observability','android-central-model','android-central-demo','bus-campaign','vehicle-live','aaos-bridge-session','mission-workbench','mission','mission-board','vehicle-composer-ui','digital-twin','runtime','runtime-observation','project-services','requirements','development','analysis','scenario-regression','scenario-worker','engineering','measurement-tools','i18n','i18n-registry','i18n-locales','i18n-en','i18n-de','i18n-fr','i18n-es','i18n-it','i18n-pt','i18n-zh-Hans','i18n-zh-Hant','i18n-ja','i18n-ko','i18n-hi','i18n-ml','i18n-ar','icons','assistant-workspace','collaboration-launch','nested-docking','workspace-presets','virtual-window','ecu-replacement','service-allocation','scratch-recovery','layout-recovery','oaif-review-panel','oaif5-authority','oaif5-conformance','oaif5-zonal','oaif5-zonal-lab','genesis-native-capture','scene-editor','w3-ux-cockpit','w4-render-surfaces','w4-loading-states','demo-cockpit-views','w2-ux-completion','scenario-editor','virtual-simulation','vendor-contract-ui','vendor-contract-campaign','incident-assistance-ui','fleet-rollout-ui','demonstration-mode','provenance-policy','provenance-panel','causal-inspector','causal-timeline','criticality-panel','feature-runtime-ui','feature-runtime','live-topology','recovery-workbench'].map(n=>['/studio/'+n+'.mjs','studio/'+n+'.mjs']),['/studio/vehicle-live.css','studio/vehicle-live.css'],['/studio/style.css','studio/style.css'],['/studio/nested-docking.css','studio/nested-docking.css'],['/lab/design-tokens.css','lab/design-tokens.css'],
 // The lazy catalog loader (studio/i18n.mjs) statically imports only the source locale and fetches
 // the selected one through studio/i18n-locales.mjs, whose specifier is built at call time. A static
 // walk from the page entries therefore sees i18n-en.mjs, i18n-registry.mjs and i18n-locales.mjs and
 // nothing else, while a browser switching to Malay really does request i18n-ml.mjs. The thirteen
 // locale modules plus those two are carried in the studio name list above rather than as a separate
 // block: an unlisted locale module would 404 into the loader's en fallback and render the wrong
 // language without an error, so tests/desktop-static-allowlist.test.mjs pins the served set against
 // localeSpecifiers() AND against the studio/i18n-* files on disk, and a locale without a route fails.
 ['/lab/assets/studio_small_03_1k.hdr','lab/assets/studio_small_03_1k.hdr'],
 ...['domain','vehicle-composer','vehicle-lifecycle','digital-twin','de-environment-view','environment-conditions','environment-generator','environment-models','environment-random','environment-surfaces','twin-imports','twin-registry','electronic-assembly','native-twin-observations','project','renderer','vendor','gltf','asset-worker','asset-worker-client','vehicle-geometry','simulation-engine','simulation-reference','si-motion','virtual-hardware','measurement','instruments','topology-workspace','architecture-topology','measurement-analysis','architecture-model','architecture-viewport','dbc-profile','calibration-maps','safety-project','network-observations','simulation-sweep','oaif-review-inspection','scene-model','render-config','render-features','twin-vehicle-parameters','twin-components','twin-component-geometry','w3-devws-workspace','w3-ux-cockpit','w3-ux-perspectives','w4-render-pipeline','w4-render-materials','w4-render-lighting','w4-render-effects','w2-render-fog','w2-render-paint','w2-render-material-families','w2-perf-resources','w3-perf-scene','w3-perf-stream','comm-network','w3-devws-virtual-ecu','scenario-document','scenario-simulation','simulation-fidelity','fleet-rollout','recovery-supervisor','vehicle-recovery-demo'].map(n=>['/lab/'+n+'.mjs','lab/'+n+'.mjs']),
 ...['errors','contracts','clock','bus','schema','semantic-rename','project-context','saved-project-build','source-workbench','assistant-policy','assistant-context','assistant-engineering','workspace-selection','desktop-layout','canonical-order','oaif-yaml','oaif-canonical','incident-assistance','criticality-scheduler','aaos-commands'].map(n=>['/core/'+n+'.mjs','core/'+n+'.mjs']),
 ...['view','review','virtual-ecu','session','injection','dtc'].map(n=>['/diagnostics/'+n+'.mjs','diagnostics/'+n+'.mjs']),
 ...['draft-model','trace-model','reqif','artifact-signature','draft-store','upstream-applicability'].map(n=>['/requirements/'+n+'.mjs','requirements/'+n+'.mjs']),
 ...['register','trace','evidence','features','upstream-baseline'].map(n=>['/requirements/'+n+'.json','requirements/'+n+'.json']),['/evidence/test-manifest.json','evidence/test-manifest.json'],
 ['/node_modules/babylonjs/babylon.js','node_modules/babylonjs/babylon.js'],['/ui/runtime-client.mjs','ui/runtime-client.mjs'],['/ui/response-text.mjs','ui/response-text.mjs'],['/ui/native-workspace-client.mjs','ui/native-workspace-client.mjs'],['/docs/requirements.md','docs/requirements.md']
]);
// Reachability of every served module route, measured at this revision.
//
// The map above is an exact-path allowlist, so it can name a module that no page
// ever imports. That is not automatically wrong — a worker root needs a route and
// an explicitly retained standalone surface needs one too — but an unexplained
// entry is an unbounded entry: nothing stops the next one. So each served `.mjs`
// route that is NOT reachable from the browser graph roots declared in
// tests/desktop-static-allowlist.test.mjs is named below with its own reason, and
// that test fails if a served route is neither graph-reachable nor named here, or
// if a reason here stops corresponding to a served route.
//
// Static routes (`.css`, `.html`, `.json`, `.hdr`, `.md`, the vendored engine
// bundle) are outside this table: they are reached by `<link>`, `<script>` and
// `fetch()` rather than by an `import` edge, which is a different question than
// the one the module graph answers.
export const SERVED_SURFACE_REASONS=Object.freeze({
 'studio/scenario-worker.mjs':'Worker root. studio/app.mjs:854 and studio/engineering.mjs:39 start it through new Worker(new URL(...)), which an import walk from the page entries cannot see; the route exists so the worker itself can load.',
 'lab/simulation-sweep.mjs':'Reached only from studio/scenario-worker.mjs, i.e. inside the worker graph rather than the page graph.',
 'lab/asset-worker.mjs':'Worker root. lab/asset-worker-client.mjs:22 starts it through new Worker(new URL(\'./asset-worker.mjs\',...)).',
 'studio/w4-render-surfaces.mjs':'Admitted standalone render-surface module. studio/demo-cockpit-views.mjs:15 names it only in prose, so no import edge exists; retained with the recorded decision in docs/governance/module-graph-dead-code-disposition-2026-12-18.md and architecture/reuse-catalog.json, not by silence.',
 'lab/w4-render-effects.mjs':'Imported only by studio/w4-render-surfaces.mjs, which is itself a standalone admitted surface; served so that surface stays loadable on the trusted host.',
 'lab/architecture-viewport.mjs':'Named only as a data label in studio/demo-cockpit-views.mjs:41, never imported. Retained standalone surface; see docs/governance/module-graph-dead-code-disposition-2026-12-18.md.',
 'lab/w2-render-fog.mjs':'Retained standalone render-effect surface with no importer in the served graph; listed as an unimplemented-consumption case rather than deleted, so deletion needs the owner parity note first. Recorded RETAIN-SHIPPED-SDK in docs/governance/module-graph-dead-code-disposition-2026-12-18.md and shipped as a public module in sdk/sdk-manifest.json.',
 'lab/topology-workspace.mjs':'Deliberately reachable-only topology workspace. docs/topology-inspection.md records that no studio/ module imports it; it is served as a standalone surface and tested by node --test tests/topology-workspace.test.mjs, not by the product graph.',
 'lab/architecture-topology.mjs':'Imported only by lab/topology-workspace.mjs (itself reachable-only); docs/topology-inspection.md records the same non-import from studio/.',
 'lab/comm-network.mjs':'Imported by lab/demo-environment-core.mjs, which is not on the served set, and deliberately re-implemented rather than imported by studio/w2-ux-completion.mjs:33; served so the demo-environment path stays loadable when a host admits it.',
 'core/bus.mjs':'Imported by lab/asam-xil.mjs, which is not on the served set. Kept because the core surface list is the admitted protocol-layer set, not a transitive closure.',
 'core/schema.mjs':'Admitted schema-registry surface with no importer on the served graph; retained deliberately, and reachable-only by declaration here. Listed as an admitted module in architecture/reuse-catalog.json.',
 'diagnostics/virtual-ecu.mjs':'Standalone diagnostics surface served with the rest of the diagnostics set; studio/w2-ux-completion.mjs consumes lab/w3-devws-virtual-ecu.mjs instead, and the audit trail for that choice is docs/governance/module-graph-dead-code-disposition-2026-12-18.md.',
 'requirements/upstream-applicability.mjs':'Requirements-side module with no importer on the served graph; served because the requirements workspace treats it as an entry module, not because the page graph reaches it. Recorded RETAIN-SHIPPED-SDK in docs/governance/module-graph-dead-code-disposition-2026-12-18.md and shipped as a public module in sdk/sdk-manifest.json.',
});
// Surfaces that are deliberately NOT on this host, stated rather than implied.
// The collaboration client under collaboration/ is tracked and is served by
// `npm start` (python -m http.server over the repository root), but the trusted
// host serves only the exact paths in the map above, so opening
// collaboration/collaboration.html here answers 404. studio/collaboration-launch.mjs
// is the trusted-host route: it contributes an https origin link, not this page.
// tests/desktop-static-allowlist.test.mjs pins both halves of that statement.
// It also pins completeness: every tracked file under collaboration/ is enumerated
// below — six at this revision, the page, its two modules, its stylesheet and the two
// operator templates — so "python-host-only" describes the whole feature instead of
// the loadable half, and a new asset there cannot appear without a stated host status.
export const DELIBERATELY_UNSERVED_SURFACES=Object.freeze({
 'collaboration/collaboration.html':'python-host-only: the collaboration page and its modules are reachable on the default repository host, not on the trusted host, which allowlists studio/collaboration-launch.mjs instead.',
 'collaboration/collaboration.mjs':'python-host-only: loaded by collaboration/collaboration.html on the default host; no trusted-host route is admitted for it.',
 'collaboration/client.mjs':'python-host-only: imported by collaboration/collaboration.mjs on the default host; the trusted host reaches collaboration through the launcher origin link only.',
 'collaboration/collaboration.css':'python-host-only: stylesheet of collaboration/collaboration.html on the default host.',
 // The directory holds six tracked files; the four above are the page and its code,
 // these two are the operator-facing templates it loads. They are enumerated too, so
 // "python-host-only" covers every asset of the feature rather than the loadable half,
 // and a served credentials-shaped filename on the trusted host is refused by name.
 'collaboration/credentials.example.json':'python-host-only: template copied by the operator next to the collaboration page on the default host; the trusted host serves no /collaboration/* path, and an example credential file is not something to admit by accident.',
 'collaboration/operator-config.example.json':'python-host-only: template the collaboration page reads its origin and room settings from on the default host; no trusted-host route is admitted for it.',
});
const mime=path=>path.endsWith('.hdr')?'application/octet-stream':path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':path.endsWith('.json')?'application/json; charset=utf-8':(/\.(?:md|dbc|ldf|arxml)$/.test(path))?'text/plain; charset=utf-8':'text/javascript; charset=utf-8';
const headers={
 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
};
function send(res,status,value,type='application/json; charset=utf-8',extra={}){
 const body=Buffer.isBuffer(value)?value:Buffer.from(type.startsWith('application/json')?JSON.stringify(value):value);
 res.writeHead(status,{...headers,'Content-Type':type,'Content-Length':body.length,...extra});res.end(body);
}
// refusals caused by a caught error carry a machine-readable cause category in
// the response body; the underlying detail goes to the operator log only.
// Deterministic guard refusals keep the plain error-only body.
const reject=(res,status,message,cause=null)=>send(res,status,cause===null?{error:message}:{error:message,cause});
function matchesToken(value,token){
 if(typeof value!=='string'||!value.startsWith('Bearer '))return false;
 const supplied=value.slice(7);return TOKEN.test(supplied)&&timingSafeEqual(Buffer.from(supplied),Buffer.from(token));
}
async function body(req,limit=MAX_BODY,validate=true){
 if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']??''))throw Error('JSON content type required');
 if(req.headers['content-length']!==undefined&&(!/^\d+$/.test(req.headers['content-length'])||Number(req.headers['content-length'])>limit))throw Error('Request body exceeds limit');
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Request body exceeds limit');chunks.push(chunk)}
 const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));if(validate)validateBoundedJson(value);return value;
}
const workspacePath='/api/v1/workspace';
const workspaceLimit=MAX_WORKSPACE_BYTES+2048;
const workspaceRevision=x=>x===null||typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function workspaceResult(record){
 const {state,sha256,workspace}=record;
 if(!['VALID','MISSING','CORRUPT'].includes(state)||!workspaceRevision(sha256))throw Error('Invalid store result');
 return {version:1,state,sha256,workspace,changed:record.changed??null,durability:record.durability??null};
}
export async function createWorkspaceServer({router,scope,token,port=0,workspaceStore=null,development=null,assistantBroker=null,sourceRevision=development?.sourceRevision??null,log=null,closeDrainTimeoutMs=CLOSE_DRAIN_TIMEOUT_MS}){
 if(!TOKEN.test(token)||!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid local workspace configuration');
 if(!Number.isSafeInteger(closeDrainTimeoutMs)||closeDrainTimeoutMs<0||closeDrainTimeoutMs>3600000)throw Error('Invalid shutdown drain timeout');
 validateBoundedJson(scope);
 const hostLog=log??(line=>console.error(line));
 // One helper for every refusal that swallows a caught error: classify the real
 // underlying cause, log the detail for the operator and return the refusal with
 // the stable cause category in the response body.
 const refuse=(res,status,message,error)=>{
  const cause=classifyHostCause(error);
  try{hostLog('Studio host refusal: '+status+' cause='+cause+' message="'+message+'" underlying='+describe(error).slice(0,512));}catch{/* logging must not reject the refusal */}
  return reject(res,status,message,cause);
 };
 const profiles=router.profileIds.map(id=>({id,...RUNTIME_PROFILES[id]}));
 const session=()=>({version:1,scope:router.getScope?.()??scope,profiles,...(router.projectSwitch?{projectSwitch:true}:{})});
 let origin,closing;
 const selection=workspaceStore?createWorkspaceSelection(()=>workspaceStore.read()):null;
 async function bindBuild(job){
  if(job===null)return null;
  let current=null;
  // An unreadable or corrupt workspace store must not silently masquerade as
  // "no stored context": log the degraded state for the operator. The binding
  // classification then honestly reports STORED_CONTEXT_UNAVAILABLE.
  if(workspaceStore)try{current=storedProjectContext(await workspaceStore.read(),sourceRevision).context}
  catch(error){try{hostLog('Studio host degraded: stored project context unreadable for build binding: '+describe(error).slice(0,512));}catch{/* logging must not break the bind */}}
  return {...job,storedProjectBinding:classifyBuildProjectBinding(job.context,current)};
 }
 const server=createServer({requestTimeout:15000,headersTimeout:5000,keepAliveTimeout:2000,maxHeaderSize:8192},async(req,res)=>{
  try{
   if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==new URL(origin).host)return reject(res,403,'Loopback host required');
   if(req.url.startsWith('/api/')){
    if(!matchesToken(req.headers.authorization,token))return reject(res,401,'Local operator token required');
    if((req.headers.origin!==undefined&&req.headers.origin!==origin)||(req.headers['sec-fetch-site']!==undefined&&req.headers['sec-fetch-site']!=='same-origin'))return reject(res,403,'Same-origin request required');
    if(req.method==='GET'&&req.url==='/api/v1/assistant/state')return assistantBroker?send(res,200,assistantBroker.state()):reject(res,404,'AI model not authorized');
    if(req.method==='GET'&&req.url==='/api/v1/session')return send(res,200,session());
    if(req.method==='GET'&&req.url==='/api/v1/development')return development?send(res,200,{version:1,actions:development.actions,scope:session().scope,...(development.interactiveDebug?{interactiveDebug:true}:{})}):reject(res,404,'Native development is not configured');
    if(req.method==='GET'&&req.url==='/api/v1/project-context'){
     if(!workspaceStore||typeof sourceRevision!=='string'||!/^[a-f0-9]{40}$/.test(sourceRevision))return reject(res,404,'Stored project context unavailable');
     try{return send(res,200,{...storedProjectContext(await workspaceStore.read(),sourceRevision).context,projectBuild:development?.projectBuild===true,projectBuildMode:development?.projectBuildMode??null})}
     catch(error){return refuse(res,409,'Select a valid stored active project',error)}
    }
    if(req.method==='GET'&&req.url==='/api/v1/project-build/history'){
     if(!development?.projectBuild)return reject(res,404,'Project build history unavailable');
     try{return send(res,200,{version:1,records:await development.projectBuildHistory(),acceptance:'NOT RUN'})}
     catch(error){return refuse(res,409,'Retained build history requires operator review',error)}
    }
    if(req.method==='GET'&&req.url==='/api/v1/project-build'){
     if(!development?.projectBuild)return reject(res,404,'Project build unavailable');
     return send(res,200,{version:1,build:await bindBuild(await development.observeProjectBuild())});
    }
    if(req.method==='GET'&&req.url===workspacePath+'/selection'){
     if(!selection)return reject(res,404,'Native workspace storage is not configured');
     return send(res,200,selection.observe());
    }
    if(req.method==='GET'&&req.url===workspacePath){
     if(!workspaceStore)return reject(res,404,'Native workspace storage is not configured');
     try{const record=await workspaceStore.read();selection?.revision(record.sha256);return send(res,200,workspaceResult(record))}catch(error){return refuse(res,409,'Native workspace read refused; inspect operator storage',error)}
    }
    if(req.method!=='POST'||req.headers.origin!==origin)return reject(res,403,'Same-origin POST required');
    if(['/api/v1/assistant/prepare','/api/v1/assistant/run','/api/v1/assistant/cancel'].includes(req.url)){
     if(!assistantBroker)return reject(res,404,'AI model not authorized');
     let value;try{value=await body(req,256*1024,false);}catch{return reject(res,400,'Invalid bounded AI request');}
     try{const action=req.url.split('/').at(-1);if(JSON.stringify(value).includes(token))return reject(res,400,'Sensitive assistant request refused');return send(res,200,await assistantBroker[action](value));}catch(error){return refuse(res,409,'AI provider request refused or failed',error);}
    }
    if(req.url===workspacePath+'/selection'){
     if(!selection)return reject(res,404,'Native workspace storage is not configured');
     let value;try{value=await body(req)}catch{return reject(res,400,'Invalid shared selection request')}
     try{return send(res,200,await selection.publish(value))}catch(error){return refuse(res,409,'Shared selection refused; reload stored project revision',error)}
    }
    if([workspacePath+'/save',workspacePath+'/restore'].includes(req.url)){
     if(!workspaceStore)return reject(res,404,'Native workspace storage is not configured');
     const save=req.url.endsWith('/save');let request;
     try{
      request=await body(req,workspaceLimit,false);
      const keys=save?['expectedSha256','workspace']:['expectedSha256'];
      if(!request||typeof request!=='object'||Array.isArray(request)||Object.keys(request).length!==keys.length||!keys.every(k=>Object.hasOwn(request,k))||!workspaceRevision(request.expectedSha256))throw Error('Invalid workspace request');
      if(save&&(!request.workspace||typeof request.workspace!=='object'||Array.isArray(request.workspace)))throw Error('Invalid workspace document');
     }catch{return reject(res,400,'Invalid workspace storage request')}
     try{
      const result=save?await workspaceStore.save(JSON.stringify(request.workspace),request.expectedSha256):await workspaceStore.restorePrevious(request.expectedSha256);
      selection?.revision(result.sha256);return send(res,200,workspaceResult(result));
     }catch(error){return refuse(res,409,'Native workspace write refused; reload the stored revision or inspect operator storage',error)}
    }
    if(req.url==='/api/v1/runtime-recovery/list'||req.url==='/api/v1/runtime-recovery/attach'){
     let value;try{value=await body(req)}catch{return reject(res,400,'Invalid runtime recovery request')}
     try{return send(res,200,req.url.endsWith('/list')?{version:1,operations:router.recoverable(value)}:{version:1,...router.recover(value)})}
     catch(error){return refuse(res,409,'Runtime recovery refused; reconnect to current project session',error)}
    }
    if(req.url==='/api/v1/project-build/start'){
     if(!workspaceStore||!development?.projectBuild)return reject(res,404,'Project build unavailable');
     let expected;try{expected=await body(req)}catch{return reject(res,400,'Invalid project build request')}
     if(router.hasPending()||development.hasPending())return reject(res,409,'Engineering execution is active');
     try{
      const record=await workspaceStore.read();
      if(router.hasPending()||development.hasPending())return reject(res,409,'Engineering execution is active');
      return send(res,200,await bindBuild(development.startProjectBuild(record,expected)));
     }catch(error){return refuse(res,409,'Project build refused; reload active stored revision',error)}
    }
    if(req.url==='/api/v1/project-build/cancel'){
     if(!development?.projectBuild)return reject(res,404,'Project build unavailable');
     try{const value=await body(req);if(!value||Object.keys(value).length!==1||typeof value.id!=='string')throw Error('Invalid build identity');return send(res,200,await bindBuild(development.cancelProjectBuild(value.id)))}
     catch(error){return refuse(res,409,'Project build cancellation refused',error)}
    }
    if(req.url==='/api/v1/development/debug'){
     if(!development?.interactiveDebug)return reject(res,404,'Interactive local debugger is not authorized');
     let value;try{value=await body(req)}catch{return reject(res,400,'Invalid debugger request')}
     const scope=session().scope,keys=['workspaceId','projectId','sessionGeneration','action',...(value&&['break','delete','frame'].includes(value.action)?['parameter']:[])];
     if(!value||Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k))||
      !['workspaceId','projectId','sessionGeneration'].every(k=>value[k]===scope[k])||router.hasPending())return reject(res,409,'Debugger request refused');
     try{return send(res,200,await development.interactive(value.action,value.parameter))}
     catch(error){return refuse(res,409,'Debugger action refused or failed',error)}
    }
    if(req.url==='/api/v1/development/run'){
     if(!development)return reject(res,404,'Native development is not configured');
     let value;try{value=await body(req)}catch{return reject(res,400,'Invalid development request')}
     const scope=session().scope,keys=['workspaceId','projectId','sessionGeneration','action',...(value&&['completion','definition','hover','references','diagnostics','rename-preview'].includes(value.action)?['query']:[])];
     if(!value||Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k))||
      !['workspaceId','projectId','sessionGeneration'].every(k=>value[k]===scope[k])||
      !development.actions.includes(value.action)||router.hasPending()||development.hasPending())return reject(res,409,'Development request refused');
     try{return send(res,200,await development.run(value.action,value.query))}catch(error){return refuse(res,409,'Development tool failed or unavailable',error)}
    }
    if(development?.hasPending()&&['/api/v1/invoke','/api/v1/native-project/select'].includes(req.url))return reject(res,409,'Native development operation is active');
    if(req.url==='/api/v1/native-project/select'){
     if(!router.projectSwitch)return reject(res,404,'Native project switching is not configured');
     let request;try{request=await body(req,MAX_BODY,false)}catch{return reject(res,400,'Invalid native project request')}
     if(development?.hasPending())return reject(res,409,'Native development operation is active');
     try{router.selectNativeProject(request);return send(res,200,session())}
     catch(error){return refuse(res,409,'Native project selection refused; check revision, authorization and operation cleanup',error)}
    }
    if(!['/api/v1/invoke','/api/v1/observe'].includes(req.url))return reject(res,404,'Unknown local method');
    let value;try{value=await body(req)}catch{return reject(res,400,'Invalid or oversized JSON request')}
    try{
     if(req.url==='/api/v1/invoke'&&development?.hasPending())return reject(res,409,'Native development operation is active');
     const result=req.url==='/api/v1/invoke'?router.invoke(value):router.observe(value);
     validateBoundedJson(result);return send(res,200,result);
    }catch(error){return refuse(res,400,'Local request refused',error)}
   }
   if(req.method!=='GET'||!assets.has(req.url))return reject(res,404,'Unknown local resource');
   const path=assets.get(req.url),absolute=fileURLToPath(new URL('../'+path,import.meta.url));
   const info=await stat(absolute);if(!info.isFile()||info.size>MAX_STATIC)return reject(res,404,'Resource unavailable');
   const bytes=await readFile(absolute);if(bytes.length>MAX_STATIC)return reject(res,404,'Resource unavailable');
   // Vary is stated on every static path, including 304s and the identity path:
   // the response depends on a request header, so no intermediary may reuse it
   // across clients. Named `encoded`, never `body`: `body` is this host's request
   // parser and a shadowing const in this block puts every earlier body(req)
   // call in its TDZ.
   const entry=await representation(path,bytes,info);
   const validators={'Cache-Control':STATIC_CACHE,'ETag':entry.etag,'Vary':'Accept-Encoding',
    'Last-Modified':info.mtime.toUTCString()};
   if(preconditionMatched(req.headers['if-none-match'],entry.etag)){
    // 304 carries the validators and nothing else: no body, no Content-Encoding.
    res.writeHead(304,validators);res.end();return;
   }
   const wanted=ENCODABLE.test(path)&&bytes.length>=ENCODE_FLOOR?selectEncoding(req.headers['accept-encoding']):null;
   const encoded=wanted===null?null:await encodeStatic(entry,bytes,wanted);
   return encoded?send(res,200,encoded,mime(path),{...validators,'Content-Encoding':wanted})
    :send(res,200,bytes,mime(path),validators);
  }catch(error){
   // Last-resort handler: keep the cause like every other refusal path — the
   // stable cause category goes to the response, the detail to the operator log.
   if(!res.headersSent)return refuse(res,404,'Local resource unavailable',error);
   try{hostLog('Studio host stream failure after headers sent: '+describe(error).slice(0,512));}catch{/* logging must not throw into the socket */}
   res.end();
  }
 });
 server.maxConnections=16;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve()})});
 origin='http://127.0.0.1:'+server.address().port;
 function close(){
  if(!closing){
   assistantBroker?.close();
   try{router.close()}catch{/* router shutdown errors are non-fatal */}
   closing=(async()=>{
    await development?.close();
    await new Promise(resolve=>server.close(resolve));
    // Do not report shutdown complete while provider cleanup is pending: wait
    // a bounded time for the router to drain, then refuse the close instead of
    // hanging forever on a stuck pending operation.
    const deadline=Date.now()+closeDrainTimeoutMs;
    try{
     while(router.hasPending()){
      if(Date.now()>=deadline)throw Error('Runtime provider cleanup still pending after the '+closeDrainTimeoutMs+'ms shutdown drain deadline');
      await new Promise(resolve=>setTimeout(resolve,100));
     }
    }finally{await workspaceStore?.close()}
   })();
  }
  return closing;
 }
 return Object.freeze({origin,url:origin+'/',close});
}
// Trusted operator CLI only. Toolchain paths and pins never enter browser requests.
export function configuredProfiles(values){
 if(!Array.isArray(values.profile)||!values.profile.length)throw Error('At least one runtime profile required');
 return values.profile.map(id=>{
  if(!Object.hasOwn(RUNTIME_PROFILES,id))throw Error('Unknown runtime profile: '+id);
  if(id==='qemu-vectors')return {id,options:{arm:values.arm,riscv:values.riscv}};
  if(id==='runtime-qemu-grant')return {id,options:{grantConfig:values['qemu-grant-config']}};
  if(id==='runtime-lockstep')return {id,options:{grantConfig:values['lockstep-grant-config']}};
  if(['p01-native','p01-sustained'].includes(id))return {id,options:{p01Project:values['p01-project'],p01ProjectSha256:values['p01-project-sha256']}};
  if(id==='renode-capture')return {id,options:{capture:values.capture,pins:values.pins,variant:values.variant??'baseline'}};
  if(id==='renode-native'||id==='qemu-zephyr-native'){
   const options={workspace:values['firmware-workspace'],sdk:values['firmware-sdk'],
    binarySha256:id==='renode-native'?values['renode-sha256']:values['qemu-sha256']};
   if(id==='renode-native')options.variant=values.variant??'baseline';
   else Object.assign(options,{binary:values['qemu-binary'],board:values['qemu-board']??'qemu_cortex_m3'});
   return {id,options};
  }
  return {id,options:{}};
 });
}
// Bind dedicated P01 hosts to the exact operator-pinned project input.
 // Mixed reference hosts keep their explicit reference identity; switching
 // a project requires a new session generation, never renderer-supplied paths.
export function configuredRuntimeScope(profiles,uuid=randomUUID){
 const p=profiles.length===1&&['p01-native','p01-sustained'].includes(profiles[0].id)?profiles[0]:null;
 if(p&&!/^[a-f0-9]{64}$/.test(p.options?.p01ProjectSha256??''))throw Error('Trusted pinned P01 project required');
 return Object.freeze({workspaceId:'workspace-'+uuid(),projectId:p?'p01-'+p.options.p01ProjectSha256:'reference-'+uuid(),sessionGeneration:1});
}
async function main(){
 const {values}=parseArgs({options:{
  source:{type:'string'},commit:{type:'string'},'output-root':{type:'string'},profile:{type:'string',multiple:true},
  port:{type:'string',default:'8761'},timeout:{type:'string',default:'120'},python:{type:'string'},
  arm:{type:'string'},riscv:{type:'string'},capture:{type:'string'},pins:{type:'string'},variant:{type:'string'},
  'firmware-workspace':{type:'string'},'firmware-sdk':{type:'string'},'renode-sha256':{type:'string'},
  'qemu-binary':{type:'string'},'qemu-sha256':{type:'string'},'qemu-board':{type:'string'},
  'qemu-grant-config':{type:'string'},'lockstep-grant-config':{type:'string'},
  'p01-project':{type:'string'},'p01-project-sha256':{type:'string'},
  'workspace-directory':{type:'string'},'allow-project-switch':{type:'boolean',default:false},
  'authorize-ai-local':{type:'boolean',default:false},'authorize-ai-cloud':{type:'boolean',default:false},
  'authorize-runtime':{type:'boolean',default:false},'authorize-development':{type:'boolean',default:false},'authorize-local-debug':{type:'boolean',default:false},'authorize-project-target-emulation':{type:'boolean',default:false}
 }});
 if(!values['authorize-runtime']||!values.source||!values.commit||!values['output-root']||!values.profile?.length)throw Error('Explicit --authorize-runtime, --source, --commit, --output-root and --profile required');
 if(values['authorize-project-target-emulation']&&(!values['authorize-development']||!values['workspace-directory']||!values['firmware-workspace']||!values['firmware-sdk']||!values['renode-sha256']))throw Error('Project target emulation requires development, workspace storage, firmware workspace, SDK and Renode SHA-256');
 let assistantBroker=null;try{assistantBroker=configuredAssistant(process.env,values['authorize-ai-cloud'],values['authorize-ai-local']);}catch{console.error('Optional AI model admission refused; non-AI engineering remains available.');}
 const profiles=configuredProfiles(values);
 const scope=configuredRuntimeScope(profiles);
 const grant='host-'+randomBytes(24).toString('hex'),token=randomBytes(32).toString('hex');
 const router=await createRuntimeRouter({configuration:{source:values.source,commit:values.commit,timeout:Number(values.timeout),...(values.python?{python:values.python}:{})},profiles,outputRoot:values['output-root'],activeSession:()=>scope,authorize:()=>grant,allowProjectSwitch:values['allow-project-switch']});
 const workspaceStore=values['workspace-directory']?await openWorkspaceStore(values['workspace-directory']):null;
 const development=values['authorize-development']?createDevelopmentService({source:values.source,commit:values.commit,python:values.python??'python3',authorizeDebug:values['authorize-local-debug'],projectOutputRoot:values['workspace-directory']?values['output-root']:null,targetBuild:values['authorize-project-target-emulation']?{workspace:values['firmware-workspace'],sdk:values['firmware-sdk'],renodeSha256:values['renode-sha256']}:null}):null;
 let host;try{host=await createWorkspaceServer({router,scope,token,port:Number(values.port),workspaceStore,development,assistantBroker,sourceRevision:values.commit})}catch(error){assistantBroker?.close();await workspaceStore?.close();throw error}
 console.log('ZARC Studio: '+host.origin+'/');console.log('Operator token (enter in Runtime perspective): '+token);
 console.log(scope.projectId.startsWith('p01-')?'Runtime session bound to exact P01 input SHA-256: '+scope.projectId.slice(4):'Fixed reference scenarios are not the editable synthetic project.');
 console.log('No physical network is connected.');
 let stopping=false;const stop=()=>{if(stopping)return;stopping=true;console.log('Requesting shutdown and waiting for provider cleanup');host.close().then(()=>console.log('Local workspace closed')).catch(error=>{console.error('Workspace close refused: '+error.message);process.exitCode=1})};
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(error=>{console.error(error.message);process.exitCode=1});


