// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {catalogs} from './i18n-catalogs.mjs';
export const languages=Object.freeze({"en":"English","de":"Deutsch","fr":"Français","es":"Español","it":"Italiano","pt":"Português","zh-Hans":"简体中文","zh-Hant":"繁體中文","ja":"日本語","ko":"한국어","hi":"हिन्दी","ml":"മലയാളം","ar":"العربية"});
export const preferenceKey='zarc.studio.language.v1';
export function resolveLocale(preferences=[]){
 for(const raw of preferences){try{
  const locale=new Intl.Locale(raw);const base=locale.language;
  if(base==='zh'){const script=locale.script||locale.maximize().script;return script==='Hant'?'zh-Hant':'zh-Hans';}
  if(Object.hasOwn(languages,base))return base;
 }catch{}}
 return 'en';
}
export function catalogIssues(){
 const issues=[];const keys=Object.keys(catalogs.en);
 const placeholders=s=>[...s.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map(m=>m[1]).sort().join(',');
 for(const lang of Object.keys(languages)){
  const c=catalogs[lang]??{};
  for(const key of keys){
   if(typeof c[key]!=='string'||!c[key].trim())issues.push(lang+': missing '+key);
   else if(placeholders(c[key])!==placeholders(catalogs.en[key]))issues.push(lang+': placeholders '+key);
  }
  for(const key of Object.keys(c))if(!Object.hasOwn(catalogs.en,key))issues.push(lang+': extra '+key);
 }
 return issues;
}
export function createI18n({storage,preferredLanguages=[]}={}){
 let preference='auto';try{const p=storage?.getItem(preferenceKey);if(Object.hasOwn(languages,p))preference=p;}catch{}
 let locale=preference==='auto'?resolveLocale(preferredLanguages):preference;
 const listeners=new Set(),formatters=new Map();
 function formatter(kind,selected,options){const key=JSON.stringify([kind,selected,options]);let format=formatters.get(key);if(!format){format=kind==='number'?new Intl.NumberFormat(selected??undefined,options):kind==='date'?new Intl.DateTimeFormat(selected??undefined,options):new Intl.PluralRules(selected??undefined,options);if(formatters.size>=64)formatters.delete(formatters.keys().next().value);formatters.set(key,format);}return format;}
 const api={
  get locale(){return locale;},get preference(){return preference;},get direction(){return locale==='ar'?'rtl':'ltr';},
  setPreference(value){
   if(value!=='auto'&&!Object.hasOwn(languages,value))throw new RangeError('Unsupported interface language');
   preference=value;locale=value==='auto'?resolveLocale(preferredLanguages):value;
   let persisted=Boolean(storage);try{if(value==='auto')storage?.removeItem(preferenceKey);else storage?.setItem(preferenceKey,value);}catch{persisted=false;}
   for(const listener of listeners)listener(api);return persisted;
  },
  subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
  t(key,params={}){
   const pattern=(Object.hasOwn(catalogs[locale],key)?catalogs[locale][key]:undefined)??(Object.hasOwn(catalogs.en,key)?catalogs.en[key]:undefined);
   if(pattern===undefined)return '['+key+']';
   return pattern.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(token,name)=>Object.hasOwn(params,name)?String(params[name]):token);
  },
  plural(key,count){const category=formatter('plural',locale,{}).select(count);const candidate=key+'.'+category;
   return api.t(Object.hasOwn(catalogs[locale],candidate)?candidate:key,{count:api.number(count)});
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
