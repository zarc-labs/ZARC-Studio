/* Explicit loopback test transport or configured TLS collaboration host. No runtime authority. */
import {createServer} from 'node:http';
import {createServer as createHttpsServer} from 'node:https';
import {isIP} from 'node:net';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const HEX = /^[a-f0-9]{64}$/;
const SUBJECT = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const MAX_BODY = 4_000_000;
const digest = value => createHash('sha256').update(value, 'utf8').digest('hex');
const isHex = value => typeof value === 'string' && HEX.test(value);

// Provisioned by the trusted operator; identities never originate in a request.
// Raw credentials are not retained, and an expired or removed credential fails.
export function createConfiguredAuthenticator({credentials, now = Date.now} = {}) {
  if (!Array.isArray(credentials) || typeof now !== 'function') throw Error('Credential configuration required');
  const records = new Map();
  for (const {subject, tokenSha256, expiresAt} of credentials) {
    if (typeof subject !== 'string' || !SUBJECT.test(subject) || !isHex(tokenSha256) ||
        !Number.isSafeInteger(expiresAt) || records.has(tokenSha256))
      throw Error('Invalid collaboration credential');
    records.set(tokenSha256, {subject, expiresAt});
  }
  return Object.freeze({
    authenticate(token) {
      if (!isHex(token)) return null;
      const record = records.get(digest(token));
      return record && record.expiresAt > now() ? record.subject : null;
    },
    revoke(tokenSha256) { return records.delete(tokenSha256); }
  });
}

function send(res, status, value) {
  const bytes = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8',
    'Content-Length':bytes.length, 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'Cross-Origin-Resource-Policy':'same-origin'});
  res.end(bytes);
}

async function json(req) {
  if (!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type'] ?? ''))
    throw Error('JSON required');
  const length = req.headers['content-length'];
  if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > MAX_BODY))
    throw Error('Body too large');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Error('Body too large');
    chunks.push(chunk);
  }
  const value = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks)));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Object required');
  return value;
}

const routes = new Map([
  ['/api/v1/collaboration/read', ['read', ['projectId']]],
  ['/api/v1/collaboration/commit', ['commit', ['projectId','expectedSha256','text']]],
  ['/api/v1/collaboration/revoke', ['revoke', ['projectId','subject']]],
  ['/api/v1/collaboration/commit-audited', ['commit-audited', ['projectId','operationId','expectedSequence','expectedSha256','text']]],
  ['/api/v1/collaboration/export', ['export', ['projectId','confirm']]],
  ['/api/v1/collaboration/workflow', ['workflow', ['projectId']]],
  ['/api/v1/collaboration/event', ['event', ['projectId','request']]],
  ['/api/v1/collaboration/presence', ['presence', ['projectId','selection']]],
  ['/api/v1/collaboration/presence-read', ['presence-read', ['projectId']]]
]);
const errors = new Map([
  ['ACCESS_DENIED', [403,'Project access denied']],
  ['CONFLICT', [409,'Reload and explicitly resolve the conflict']],
  ['INVALID_INPUT', [400,'Invalid collaboration input']],
  ['PROJECT_UNAVAILABLE', [409,'Shared project unavailable']],
  ['BUSY',[503,'Collaboration service busy; retry explicitly']]
]);

// Deliberately separate from desktop/main.mjs: never proxy native runtime grants.
const assets=new Map([
  ['/',['collaboration.html','text/html; charset=utf-8']],
  ['/collaboration.mjs',['collaboration.mjs','text/javascript; charset=utf-8']],
  ['/collaboration.css',['collaboration.css','text/css; charset=utf-8']],
  ['/client.mjs',['client.mjs','text/javascript; charset=utf-8']],
  ['/lab/project.mjs',['../lab/project.mjs','text/javascript; charset=utf-8']],
  ['/lab/domain.mjs',['../lab/domain.mjs','text/javascript; charset=utf-8']],
  ['/lab/architecture-model.mjs',['../lab/architecture-model.mjs','text/javascript; charset=utf-8']],
  ['/core/source-workbench.mjs',['../core/source-workbench.mjs','text/javascript; charset=utf-8']]
]);
async function staticAsset(req,res) {
  const [file,type]=assets.get(req.url);
  const bytes=await readFile(new URL('../collaboration/'+file,import.meta.url));
  res.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length,'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
  res.end(bytes);
}

export async function createCollaborationHttpServer({enabled = false, service, port = 0, tls = null} = {}) {
  if (enabled === false) return null;
  if (enabled !== true || !service || !Number.isInteger(port) || port < 0 || port > 65535)
    throw Error('Explicit collaboration transport configuration required');
  let origin,bindAddress='127.0.0.1';
  if(tls!==null) {
    if(!tls || !tls.key || !tls.cert || !isIP(tls.bindAddress) || port===0)
      throw Error('Explicit TLS certificate, key, IP bind address and port required');
    const configured=new URL(tls.origin);
    if(configured.protocol!=='https:' || configured.username || configured.password ||
       configured.pathname!=='/' || configured.search || configured.hash ||
       Number(configured.port||443)!==port || configured.origin!==tls.origin)
      throw Error('Explicit HTTPS origin matching configured port required');
    origin=configured.origin;bindAddress=tls.bindAddress;
  }
  const options={requestTimeout:15000,headersTimeout:5000,keepAliveTimeout:2000,maxHeaderSize:8192};
  const handler=async(req,res)=>{
    try {
      if(req.headers.host!==new URL(origin).host) return send(res,403,{error:'Configured host required'});
      if(!tls && (req.socket.remoteAddress!=='127.0.0.1'||req.headers.origin!==undefined||req.headers['sec-fetch-site']!==undefined))
        return send(res,403,{error:'Local non-browser client required'});
      if(tls && ((req.headers.origin!==undefined && req.headers.origin!==origin) ||
          (req.headers['sec-fetch-site']!==undefined && !['same-origin','none'].includes(req.headers['sec-fetch-site']))))
        return send(res,403,{error:'Same-origin collaboration request required'});
      if(tls && req.method==='GET' && assets.has(req.url)) return await staticAsset(req,res);
      if(tls && req.headers['sec-fetch-site']!==undefined && req.headers.origin!==origin)
        return send(res,403,{error:'Same-origin browser POST required'});
      const authorization = req.headers.authorization;
      const token = typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7) : null;
      if (!isHex(token)) return send(res, 401, {error:'Collaboration credential required'});
      const route = routes.get(req.url);
      if (req.method !== 'POST' || !route) return send(res, 404, {error:'Unknown collaboration method'});
      let value;
      try { value = await json(req); }
      catch { return send(res, 400, {error:'Invalid or oversized JSON'}); }
      const [action, fields] = route;
      if (Object.keys(value).length !== fields.length || !fields.every(k => Object.hasOwn(value,k)) ||
          typeof value.projectId !== 'string' || !SUBJECT.test(value.projectId))
        return send(res, 400, {error:'Invalid collaboration input'});
      let result;
      if (action === 'read') result = await service.read(token, value.projectId);
      else if (action === 'commit') result = await service.commit(token, value.projectId,
        {expectedSha256:value.expectedSha256, text:value.text});
      else if(action==='revoke') result = await service.revoke(token,value.projectId,value.subject);
      else if(action==='commit-audited') result = await service.commitAudited(token,value.projectId,{
        operationId:value.operationId,expectedSequence:value.expectedSequence,expectedSha256:value.expectedSha256,text:value.text});
      else if(action==='export') result = await service.exportProject(token,value.projectId,value.confirm);
      else if(action==='workflow') result = await service.workflow(token,value.projectId);
      else if(action==='event') result = await service.event(token,value.projectId,value.request);
      else if(action==='presence') result = await service.presence(token,value.projectId,value.selection);
      else result = await service.presence(token,value.projectId);
      return send(res, 200, {version:1, ...result});
    } catch (error) {
      const [status,message] = errors.get(error?.code) ?? [500,'Collaboration operation unavailable'];
      if (!res.headersSent) send(res, status, {error:message});
      else res.end();
    }
  };
  const server=tls?createHttpsServer({...options,key:tls.key,cert:tls.cert,minVersion:'TLSv1.3'},handler)
    :createServer(options,handler);
  server.maxConnections = 16;
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(port,bindAddress,() => {server.removeListener('error',reject);resolve();});
  });
  if(!tls) origin = 'http://127.0.0.1:' + server.address().port;
  let closing;
  return Object.freeze({origin, close() {
    return closing ??= new Promise((resolve,reject) => server.close(error => error ? reject(error) : resolve()));
  }});
}
