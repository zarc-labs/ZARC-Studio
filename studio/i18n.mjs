// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Locale resolution and catalog lookup for Studio (S1-016 / S2-014, wave 8).

   Until this revision this file's third line statically imported the whole thirteen-locale catalog
   module (i18n-catalogs.mjs beside it), which put 1,107,827 B and 15,860 strings — every locale the
   product ships, twelve of them unreachable without a user action — in the static module closure of
   index.html. The catalog is now one module per locale under studio/i18n/, and this file imports only
   the source locale:

   - `en` is imported statically on purpose. It is the deterministic fallback and it must be readable
     in the same tick as the first bindLocale, before any network round trip. It is 74,346 B of the
     authored block (measured), not 1,107,827 B.
   - every other locale is fetched by loadLocale() through studio/i18n/locales.mjs, which accepts only
     the thirteen codes it lists; an unknown code throws instead of reaching the network.
   - a locale that has not arrived yet renders `en` (never a bracketed key for a known key), and the
     subscribers are notified once it lands, so the existing i18n.subscribe -> refreshLanguage ->
     bindLocale path repaints the translated strings. Switching language stays synchronous for state
     (locale, direction, persisted preference) and asynchronous only for the text.

   The Node side of the estate still imports studio/i18n-catalogs.mjs, which evaluates all thirteen
   locale modules and registers them, so catalog audits stay synchronous and complete. */
import {peek,ensure} from './i18n/registry.mjs';
import {isLocaleCode,localeCodes,localeModule,sourceLocale} from './i18n/locales.mjs';
import {catalog as sourceCatalog} from './i18n/en.mjs';
export const languages=Object.freeze({"en":"English","de":"Deutsch","fr":"Français","es":"Español","it":"Italiano","pt":"Português","zh-Hans":"简体中文","zh-Hant":"繁體中文","ja":"日本語","ko":"한국어","hi":"हिन्दी","ml":"മലയാളം","ar":"العربية"});
export const preferenceKey='zarc.studio.language.v1';
export {sourceLocale};
export function resolveLocale(preferences=[]){
 for(const raw of preferences){try{
  const locale=new Intl.Locale(raw);const base=locale.language;
  if(base==='zh'){const script=locale.script||locale.maximize().script;return script==='Hant'?'zh-Hant':'zh-Hans';}
  if(Object.hasOwn(languages,base))return base;
 }catch{}}
 return 'en';
}
/* Fetch one locale catalog into the store. Idempotent and deduplicated: concurrent callers for the
   same code share a single module fetch. Rejects for a code the product does not ship. */
export function loadLocale(code){
 if(!isLocaleCode(code))return Promise.reject(new RangeError('Unsupported interface language: '+String(code).slice(0,32)));
 return ensure(code,()=>import(localeModule(code)));
}
export function loadedLocales(){return localeCodes.filter(code=>Boolean(peek(code)));}
export function catalogFor(code){return peek(code);}
/* Parity audit of a catalog map against the source locale: every supported locale must carry every
   source key with the same placeholder set, and no key the source does not have. Pass a map to audit
   something other than what is loaded — catalogIssues(catalogs) from studio/i18n-catalogs.mjs audits
   all thirteen. With no argument it audits the loaded store and names every locale that has not been
   fetched yet: an unloaded locale is a reported issue, never a silently skipped one, so this function
   cannot be made to pass by loading less. */
export function catalogIssues(source){
 const issues=[];
 const snapshot=source??Object.fromEntries(localeCodes.map(code=>[code,peek(code)]));
 const en=snapshot[sourceLocale];
 if(!en||typeof en!=='object'){return [sourceLocale+': catalog not loaded'];}
 const keys=Object.keys(en);
 const placeholders=s=>[...s.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map(m=>m[1]).sort().join(',');
 for(const lang of Object.keys(languages)){
  const c=snapshot[lang];
  if(!c||typeof c!=='object'){issues.push(lang+': catalog not loaded');continue;}
  for(const key of keys){
   if(typeof c[key]!=='string'||!c[key].trim())issues.push(lang+': missing '+key);
   else if(placeholders(c[key])!==placeholders(en[key]))issues.push(lang+': placeholders '+key);
  }
  for(const key of Object.keys(c))if(!Object.hasOwn(en,key))issues.push(lang+': extra '+key);
 }
 return issues;
}
export function createI18n({storage,preferredLanguages=[]}={}){
 let preference='auto';try{const p=storage?.getItem(preferenceKey);if(Object.hasOwn(languages,p))preference=p;}catch{}
 let locale=preference==='auto'?resolveLocale(preferredLanguages):preference;
 const listeners=new Set(),formatters=new Map();
 function formatter(kind,selected,options){const key=JSON.stringify([kind,selected,options]);let format=formatters.get(key);if(!format){format=kind==='number'?new Intl.NumberFormat(selected??undefined,options):kind==='date'?new Intl.DateTimeFormat(selected??undefined,options):new Intl.PluralRules(selected??undefined,options);if(formatters.size>=64)formatters.delete(formatters.keys().next().value);formatters.set(key,format);}return format;}
 /* Warm the locale this instance renders. Until it resolves, lookups fall back to the source locale;
    when it lands the instance notifies, which is the same repaint path a language switch already uses.
    A locale that cannot be fetched is left to the fallback: the UI stays readable in the source
    language and the failure is visible as an untranslatable surface rather than a broken page. */
 function request(code){
  if(!isLocaleCode(code)||peek(code))return;
  loadLocale(code).then(()=>{if(locale===code)for(const listener of [...listeners])listener(api);},()=>{});
 }
 request(locale);
 const api={
  get locale(){return locale;},get preference(){return preference;},get direction(){return locale==='ar'?'rtl':'ltr';},
  setPreference(value){
   if(value!=='auto'&&!Object.hasOwn(languages,value))throw new RangeError('Unsupported interface language');
   preference=value;locale=value==='auto'?resolveLocale(preferredLanguages):value;
   let persisted=Boolean(storage);try{if(value==='auto')storage?.removeItem(preferenceKey);else storage?.setItem(preferenceKey,value);}catch{persisted=false;}
   request(locale);
   for(const listener of listeners)listener(api);return persisted;
  },
  subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
  t(key,params={}){
   const active=peek(locale)??sourceCatalog;
   const pattern=(Object.hasOwn(active,key)?active[key]:undefined)??(Object.hasOwn(sourceCatalog,key)?sourceCatalog[key]:undefined);
   if(pattern===undefined)return '['+key+']';
   return pattern.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(token,name)=>Object.hasOwn(params,name)?String(params[name]):token);
  },
  plural(key,count){const category=formatter('plural',locale,{}).select(count);const candidate=key+'.'+category;const active=peek(locale)??sourceCatalog;
   return api.t(Object.hasOwn(active,candidate)?candidate:key,{count:api.number(count)});
  },
  number(value,options={},override=locale){return formatter('number',override,options).format(value);},
  date(value,options={}){return formatter('date',locale,options).format(value);},
  unit(value,unit,options={},override=locale){return api.number(value,{...options,style:'unit',unit},override);}
 };
 return api;
}
export function bindLocale(root,i18n){
 root.documentElement.lang=i18n.locale;root.documentElement.dir=i18n.direction;
 for(const node of root.querySelectorAll('[data-i18n]'))node.textContent=i18n.t(node.dataset.i18n);
 /* PRD-267: workspace eyebrows are "NN / <workspace name>". The name is already a catalog value, so the
  eyebrow reuses its page key and only the ordinal is markup; binding it stops the eyebrow from staying
  English while its own <h1> translates. text-transform:uppercase on the same selector keeps the display
  convention without forcing a JS case fold on scripts that have none. */
 for(const node of root.querySelectorAll('[data-i18n-ordinal]'))node.textContent=node.dataset.i18nOrdinal+' / '+i18n.t(node.dataset.i18n);
 for(const node of root.querySelectorAll('[data-i18n-aria]'))node.setAttribute('aria-label',i18n.t(node.dataset.i18nAria));
 for(const node of root.querySelectorAll('[data-i18n-title]'))node.setAttribute('title',i18n.t(node.dataset.i18nTitle));
 for(const node of root.querySelectorAll('[data-i18n-placeholder]'))node.setAttribute('placeholder',i18n.t(node.dataset.i18nPlaceholder));
 /* S1-015 (PRD-266): the heading is the workspace's own name, bound with data-i18n like every other
  static label; the "<name> Studio" brand pattern belongs to the document title, which app.mjs sets
  per navigation. Deriving the heading here made every page read "X Studio" and produced the
  ungrammatical "Engineering assistant Studio". */
}
