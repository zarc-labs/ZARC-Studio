// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {createContext,createElement,useContext,useEffect,useState,type ReactNode} from "react";
import {catalog as english} from "../../studio/i18n-en.mjs";
import {localeCodes,isLocaleCode} from "../../studio/i18n-locales.mjs";
import {candidateTranslation} from "./candidate-locales.mjs";
import {readLanguagePreference,writeLanguagePreference} from "./locale-preference.mjs";
type Catalog=Record<string,string>;
const loaders=import.meta.glob<{catalog:Catalog}>(["../../studio/i18n-*.mjs","!../../studio/i18n-en.mjs","!../../studio/i18n-locales.mjs","!../../studio/i18n-registry.mjs","!../../studio/i18n-catalogs.mjs"]);
const base:Catalog=english;
function useLanguageState(){
 const [initial]=useState(()=>readLanguagePreference({getItem:(key:string)=>window.localStorage.getItem(key)}));
 const [language,selectLanguage]=useState(initial.language);
 const [persisted,setPersisted]=useState(initial.persisted);
 function setLanguage(value:string){
  if(!isLocaleCode(value))return;
  selectLanguage(value);
  setPersisted(writeLanguagePreference({
   getItem:(key:string)=>window.localStorage.getItem(key),
   setItem:(key:string,text:string)=>window.localStorage.setItem(key,text)
  },value));
 }
 const [words,setWords]=useState<Catalog>(base);
 const [error,setError]=useState("");
 const [applied,setApplied]=useState("en");
 useEffect(()=>{
  let active=true;
  const apply=(catalog:Catalog)=>{if(active){setWords(catalog);setApplied(language);setError("");document.documentElement.lang=language;document.documentElement.dir=language==="ar"?"rtl":"ltr"}};
  if(language==="en")apply(base);
  else if(localeCodes.includes(language)){
   const loader=loaders["../../studio/i18n-"+language+".mjs"];
   if(loader)void loader().then(data=>apply(data.catalog)).catch(()=>{if(active)setError("Language catalog could not be loaded")});
   else setError("Language catalog unavailable");
  }
  return()=>{active=false};
 },[language]);
 const t=(key:string,fallback:string)=>candidateTranslation(applied,key)??words[key]??base[key]??fallback;
 return {language,setLanguage,localeCodes,t,error:error||(!persisted?"Language preference could not be retained in browser storage":""),applied};
}

const LanguageContext=createContext<ReturnType<typeof useLanguageState>|null>(null);
export function InterfaceLanguageProvider({children}:{children:ReactNode}){return createElement(LanguageContext.Provider,{value:useLanguageState()},children)}
export function useInterfaceLanguage(){const context=useContext(LanguageContext);if(!context)throw Error("Interface language provider is missing");return context}
export function LocaleText({code,fallback}:{code:string;fallback:string}){return useInterfaceLanguage().t(code,fallback)}
