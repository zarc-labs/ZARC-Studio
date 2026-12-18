// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Minimal Node-side catalog loader for the CLI surfaces.
   The browser i18n module (studio/i18n.mjs) is pure Intl + catalog lookup and
   works unchanged under Node; the CLI has no storage and no navigator, so the
   interface language comes from ZARC_STUDIO_CLI_LANG (a supported locale code)
   and otherwise falls back to English. Brand output prefixes (for example
   'studio: ') are product tags, not prose, and stay untranslated. */
import {createI18n,languages} from '../studio/i18n.mjs';
const requested=typeof process==='undefined'?undefined:process.env?.ZARC_STUDIO_CLI_LANG;
const preferred=requested&&Object.hasOwn(languages,requested)?[requested]:[];
export const cliI18n=createI18n({preferredLanguages:preferred});
export const t=(key,params)=>cliI18n.t(key,params);