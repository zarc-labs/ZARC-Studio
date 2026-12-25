// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* The catalog store behind studio/i18n.mjs (S1-016 / S2-014).

   A locale module (studio/i18n/<code>.mjs) registers its catalog when it is evaluated. That single
   rule gives both consumers what they need without either of them knowing about the other:

   - a page that imports only studio/i18n.mjs evaluates the source locale (`en`, imported statically
     so lookups are synchronous before first paint) and fetches one module per locale the user
     selects — the measured per-locale block is 72-126 KB instead of the 1.1 MB all-locale module;
   - a Node consumer that imports studio/i18n-catalogs.mjs (the compatibility aggregate, which
     statically imports every locale module) gets all thirteen catalogs registered synchronously,
     so catalog parity audits and CLI lookups keep working without a promise.

   register() is first-write-wins: the authored module for a locale is the only writer, and a second
   evaluation of the same specifier in one realm cannot happen, so a locale can never be redefined by
   a late loader. */
const stores=new Map();
const inflight=new Map();
export function register(code,catalog){
 if(typeof code!=='string'||!code)throw new TypeError('register needs a locale code');
 if(!catalog||typeof catalog!=='object')throw new TypeError('register needs a catalog object');
 const frozen=Object.isFrozen(catalog)?catalog:Object.freeze(catalog);
 if(!stores.has(code))stores.set(code,frozen);
 return stores.get(code);
}
export function peek(code){return stores.get(code);}
export function has(code){return stores.has(code);}
export function loadedCodes(){return [...stores.keys()];}
/* Deduplicating loader: `fetcher` is invoked at most once per code, and concurrent requests for the
   same locale share one module fetch. A failed load is evicted so a retry after a transient network
   error is possible; the caller keeps its synchronous English fallback in the meantime. */
export function ensure(code,fetcher){
 if(stores.has(code))return Promise.resolve(stores.get(code));
 let pending=inflight.get(code);
 if(!pending){
  pending=Promise.resolve().then(fetcher).then(mod=>{
   if(!mod||!mod.catalog)throw new Error('locale module for '+code+' exported no catalog');
   const catalog=register(code,mod.catalog);
   inflight.delete(code);
   return catalog;
  },error=>{inflight.delete(code);throw error;});
  inflight.set(code,pending);
 }
 return pending;
}
