// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Aggregate view of the Studio interface catalog — one frozen object keyed by locale code.

   The authored text lives one module per locale in studio/i18n/<code>.mjs (S1-016 / S2-014, wave 8):
   before the split a cold page load paid for all thirteen locales (1,107,827 B) to render one of them,
   because studio/i18n.mjs imported this module statically. It no longer does. Nothing a page imports
   reaches this file any more; it is the compatibility surface for the Node side of the estate — the
   catalog parity gates, the CLI, the desktop tooling — which want every locale at once, synchronously.

   Importing it evaluates all thirteen locale modules, and each one registers its catalog with
   studio/i18n/registry.mjs as a side effect, so studio/i18n.mjs lookups become complete for every
   locale in the same tick. That is why this module must keep importing all thirteen literally: it is
   the whole-catalog entry point, and a page must not use it.

   Provisional engineering UI translations; not normative translations. */
import {catalog as en} from './i18n/en.mjs';
import {catalog as de} from './i18n/de.mjs';
import {catalog as fr} from './i18n/fr.mjs';
import {catalog as es} from './i18n/es.mjs';
import {catalog as it} from './i18n/it.mjs';
import {catalog as pt} from './i18n/pt.mjs';
import {catalog as zhHans} from './i18n/zh-Hans.mjs';
import {catalog as zhHant} from './i18n/zh-Hant.mjs';
import {catalog as ja} from './i18n/ja.mjs';
import {catalog as ko} from './i18n/ko.mjs';
import {catalog as hi} from './i18n/hi.mjs';
import {catalog as ml} from './i18n/ml.mjs';
import {catalog as ar} from './i18n/ar.mjs';
export const catalogs=Object.freeze({en,de,fr,es,it,pt,'zh-Hans':zhHans,'zh-Hant':zhHant,ja,ko,hi,ml,ar});
