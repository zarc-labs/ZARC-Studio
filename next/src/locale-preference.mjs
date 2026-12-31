// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {isLocaleCode,sourceLocale} from "../../studio/i18n-locales.mjs";

// Compatible with the existing Studio interface-language preference. Do not
// persist any engineering or user-authored material in this presentation key.
export const LANGUAGE_PREFERENCE_KEY="zarc.studio.language.v1";
export function readLanguagePreference(storage){
 try{
  const value=storage.getItem(LANGUAGE_PREFERENCE_KEY);
  return {language:isLocaleCode(value)?value:sourceLocale,persisted:true};
 }catch{return {language:sourceLocale,persisted:false}}
}
export function writeLanguagePreference(storage,language){
 if(!isLocaleCode(language))throw RangeError("Unsupported interface language");
 try{
  storage.setItem(LANGUAGE_PREFERENCE_KEY,language);
  return storage.getItem(LANGUAGE_PREFERENCE_KEY)===language;
 }catch{return false}
}
