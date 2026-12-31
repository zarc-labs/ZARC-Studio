// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {useEffect,useState} from "react";
import {catalog as english} from "../../studio/i18n-en.mjs";
import {localeCodes} from "../../studio/i18n-locales.mjs";
type Catalog=Record<string,string>;
const loaders=import.meta.glob<{catalog:Catalog}>("../../studio/i18n-*.mjs");
const base:Catalog=english;
export function useInterfaceLanguage(){
 const [language,setLanguage]=useState("en");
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
 const t=(key:string,fallback:string)=>words[key]??base[key]??fallback;
 return {language,setLanguage,localeCodes,t,error,applied};
}
