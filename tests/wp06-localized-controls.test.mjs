// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createI18n,languages,catalogIssues} from '../studio/i18n.mjs';
/* S1-016/S2-014: studio/i18n.mjs now loads one locale at a time, so an unqualified catalogIssues()
   audits only what that realm has fetched. The whole-catalog aggregate is imported here explicitly —
   auditing thirteen locales requires thirteen catalogs, which is what this row has always checked. */
import {catalogs} from '../studio/i18n-catalogs.mjs';
const keys=["a11yDockEnable","a11yDockDisable","a11yDockGroup","a11yDockDestination","a11yDockMove","a11ySplitLeft","a11ySplitRight","a11ySplitAbove","a11ySplitBelow","a11ySplitControls","a11ySplitDecrease","a11ySplitIncrease","a11yFreezeReference","a11yReferenceLive","a11yReferenceFrozen","a11yFreezeNative","a11yFollowGrants","a11yMediaReview","a11ySceneCue","a11yAddCue","a11yTextCompanion","a11yDownloadText","a11yNativeReview","a11yNativeAccept","a11yNativeCancel","a11yPreviousRows","a11yNextRows"];
test('WP06 controls have complete catalog entries and interpolated values in every supported locale',()=>{assert.deepEqual(catalogIssues(),[]);for(const locale of Object.keys(languages)){const i=createI18n({preferredLanguages:[locale]});i.setPreference(locale);for(const key of keys){const value=i.t(key,{number:3,time:120});assert.ok(value.trim());assert.notEqual(value,'['+key+']');assert.doesNotMatch(value,/\{(?:number|time)\}/);if(key==='a11yDockGroup')assert.match(value,/3/);if(key==='a11yReferenceFrozen')assert.match(value,/120/);}assert.equal(i.direction,locale==='ar'?'rtl':'ltr');}});
