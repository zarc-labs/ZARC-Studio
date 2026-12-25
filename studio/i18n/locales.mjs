// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* The closed set of locale modules the lazy loader may fetch (S1-016 / S2-014).

   The catalog is hand-authored; this table names where each locale lives and nothing else. A code
   that is not listed here cannot be fetched at all: loadLocale() throws before it touches the
   network, so a preference written into localStorage by hand ('../../etc/passwd', 'ru', '') can never
   turn the loader into an arbitrary file read, and no locale can be added by a caller.

   The specifiers are built from this table rather than written as thirteen literal import() calls so
   that a cold page load only ever fetches the source locale. Consequence to state plainly: static
   reference walkers — tools/first-load-census.mjs and tests/desktop-static-allowlist.test.mjs — see
   the source locale (imported literally by studio/i18n.mjs) and not the twelve others.
   tests/i18n-split-parity.test.mjs is the compensating gate: it enumerates this table against the
   thirteen supported languages, loads every listed module through the real loader path, and pins each
   locale block to the digest of the text as it was authored, so the walked-around set cannot grow,
   rot or change value silently. */
export const sourceLocale='en';
/* Each value is relative to THIS file, i.e. to studio/i18n/, so it resolves to the locale module next
   to it under every host. localeSpecifiers() below is the same set expressed from the repo root, which
   is the form the closure walks and the gates compare against. */
const modules=new Map(Object.entries({
 en:'./en.mjs',
 de:'./de.mjs',
 fr:'./fr.mjs',
 es:'./es.mjs',
 it:'./it.mjs',
 pt:'./pt.mjs',
 'zh-Hans':'./zh-Hans.mjs',
 'zh-Hant':'./zh-Hant.mjs',
 ja:'./ja.mjs',
 ko:'./ko.mjs',
 hi:'./hi.mjs',
 ml:'./ml.mjs',
 ar:'./ar.mjs'
}));
export const localeCodes=Object.freeze([...modules.keys()]);
export const localeSpecifiers=Object.freeze(Object.fromEntries([...modules].map(([code,path])=>[code,'studio/i18n/'+path.slice(2)])));
export function isLocaleCode(code){return typeof code==='string'&&modules.has(code);}
/* Relative to this module, resolved through import.meta.url so the fetch stays same-origin under both
   product hosts and never takes a caller-supplied string. */
export function localeModule(code){
 const path=modules.get(code);
 if(!path)throw new RangeError('Unsupported interface language: '+String(code).slice(0,32));
 return new URL(path,import.meta.url);
}
