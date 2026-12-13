# WP05 internationalization: initial shell slice
Baseline: 4e60b4aa5b1cf2167f9ca3dc165407372a24ab91. Status: partial implementation, not worldwide localization acceptance.

- 13 interface locales, 65 keys each (845 messages), centralized, provisional translations. These are not professionally linguistically reviewed.
- Explicit settings preference, browser fallback, script-aware Chinese, Arabic document direction, stable keys, parameter substitution, Intl number/date/unit/plural helpers, shell navigation, tabs, shell commands, onboarding headings, selected layout validation, selected live status labels and selected static controls.
- English is the fallback locale; unknown message IDs are visible as bracketed keys. No translation of project data, source, controlled statements, IDs, exports or protocol identifiers. Numeric locale remains separately configurable; display formatting never changes stored engineering values.
- Existing ES module stack retained; no dependency added. Native host allowlist extended only for these two static modules.

## Remaining scope
Full extraction of static/dynamic strings from all ten workbenches, translated validation and errors, report and onboarding text, chart and accessibility labels, detached windows, native dialogs, full source-wide unused-key detection, full locale-aware chart/report/date/unit integration, RTL splitter and keyboard behavior verification, execution of the browser screenshot/overflow/accessibility matrix and independent linguistic review remain open. The key count measures only the migrated slice, not whole-product language coverage. No controlled requirement completion asserted. Tests are added but full checkout and browser execution are blocked by local DNS in this session. Do not mark the work package complete.

## Verification and integration record
- Isolated V8 execution of committed localization logic: 90 assertions passed before the merge reconciliation. Catalog keys, placeholders and source bindings rechecked after reconciliation; no missing, unknown or unused migrated keys. Added an explicit absent-storage regression test and checked its behavior in the same isolate. This is not a full Node or browser run.
- Reconciled concurrent remote main `8c479fadffe566154ad504f7317132aaeacabad3` without replacing upstream DOM identifiers or dropping existing literal control references. Modified app syntax parsed after module imports were stripped. Full browser matrix and Node suite not executed locally.

## WP05 continuation — expanded workbench presentation
- Source revision: `1831546a987fb52e44db0adc7fa2072908a7d26f`. Expanded to 246 keys in each of 13 provisional locales (3198 messages). 177 newly bound static text occurrences, plus translated attributes. Preserved all original HTML identifiers and option values exactly. Canonical requirement text and exported artifacts stay unchanged.
- Locale-aware live metrics, speed units, chart tick labels, selected empty states, measurement track summaries and print-review heading/time; cached Intl formatters avoid constructing one per sample. Added translated accessible labels, placeholder support and option-value regression tests.
- Full source-wide hardcoded-string migration, remaining help/report body/error messages and complete actual browser matrix still open. No professionally reviewed translation or full product acceptance claimed. Tests added but full Node/browser run remains blocked by local DNS.

## WP05 continuation — localized interactive workflows
- Added 112 used translation keys per locale on top of concurrent accessibility and assistant contributions: 387 keys × 13 locales (5,031 messages). Added 57 static bindings and 57 explicit localized UI error, confirmation and status replacements. Detached monitor now follows selected language/direction, with locale-aware values. Source position labels localize without changing the source language identifier.
- 12 localization tests passed in isolated V8 using committed source. Catalog, placeholder and used-key checks passed. Concurrent main changes reconciled with preserved DOM identifiers and option values. No full checkout, native Node suite, browser screenshots or professional linguistic qualification claimed.
- Remaining: full static and dynamic message extraction, all chart/report/help/validation paths and actual browser verification. Do not equate complete catalog parity with complete product localization.

## WP05 continuation — onboarding, requirements and verification presentation
- Baseline 8784b57a15ba4a4b6ef08484dc882c08c1b64f24. Added 69 used catalog keys across all 13 languages (456 total keys per locale; 5928 messages). Translated quick-start cards, requirements-draft operations, controlled evidence controls, scenario and functional-safety controls and selected explanatory warnings without modifying normative data or approval semantics.
- Browser matrix now traverses all eleven workspaces in each of the 13 locales, asserts workspace accessibility labels, and optionally captures screenshots of seven representative locales across every workspace and settings. This test is added, not represented as executed in a real browser.
- Verified exact DOM identifier and select-option value preservation, catalog completeness and placeholder consistency. Remaining static and dynamic messages still require migration and visual and professional linguistic validation.

## WP05 continuation — measurement and retained-observation presentation
- Baseline 3817015a019bcf4730545ed197b9db5da22f3db6. Added 56 used catalog keys across all 13 languages (512 total keys per locale; 6656 messages). Translated measurement, replay, calibration, signal analysis, annotations, comparison and historical campaign controls and selected explanatory warnings. Recorded data, timestamps, identifiers and option values remain canonical.
- Verified exact DOM identifier and select-option value preservation, catalog completeness and placeholder consistency. Remaining static and dynamic messages still require migration and browser and professional linguistic validation.

- Reconciled concurrent role-preset localization from main a0c25392a5e641ca1bae0bdcd7113e206a4b42ce; total catalog keys now 522 per locale.

## WP05 continuation — project lifecycle and local workspace presentation
- Baseline 9499ac3438bfacef32b5c1fbd23dd17fcde8391e. Added 41 used catalog keys across all 13 languages (563 total keys per locale; 7319 messages). Translated project lifecycle, recovery, storage, collaboration launcher, workspace layout and inspector controls and selected explanatory warnings. Project records, storage behavior, credentials and option values remain unchanged.
- Verified exact DOM identifier and select-option value preservation, catalog completeness and placeholder consistency. Remaining static and dynamic messages still require migration and browser and professional linguistic validation.

- Reconciled concurrent main afea15572bb504884f521ebf742eb10047ad4acb; preserved upstream project and verification controls.

## WP05 continuation — graphics, development and native document review
- Reconciled concurrent accessibility changes on 0de2aa2a6d1d18ad9e51ceaf3bc606ba8a68213a; reused upstream docking, freeze, media and approval translations rather than duplicating keys. Added 47 used keys beyond those upstream changes; 637 keys per locale across 13 locales. Translated graphics/media, architecture, development, native review explanation and dynamic orbit, ECU and frozen-time labels without altering state transitions or approval semantics.
- Preserved DOM IDs and option values exactly, checked catalog and placeholder parity, and parsed app syntax. Native review table data remains in its source language. Full browser, native menus and professional linguistic validation remain open.

- Further reconciled concurrent main c207eaef7309a2a91304ca22d45d0272757fb7ea; preserved upstream snapshot and graphics updates.

## WP05 continuation — native runtime and synthetic peripheral presentation
- Baseline 5facfe0129ecb1a1a197331fa69a30146e0e1947. Added 39 used keys across all 13 languages (676 total keys per locale; 8788 messages). Translated virtual stimulus, native runtime evidence, retained operation and measurement, P01 authoring and selected safety/provenance warnings. No provider capabilities, project data, execution logic, admission checks or export schemas changed.
- Checked catalog/placeholder parity and exact DOM identifier and select-option value preservation. Browser and native platform qualification and independent linguistic review remain open.

## WP05 continuation — architecture evidence and recovery presentation
- Baseline 6e22111b27f695c711ddfd022d418b3070051a32. Added 49 used keys across all 13 languages (725 total keys per locale; 9425 messages). Translated architecture dependency and cost comparison, snapshots, scenario assertions/regression evidence, scratch recovery, ECU replacement, detached tabs and layout retention controls. Localized scratch review warning and explicit approval/cancellation without changing their behavior. Canonical project data and English source-language review table/error text are retained.
- Checked catalog/placeholder parity and exact DOM identifier and select-option value preservation. Browser and native platform qualification and independent linguistic review remain open.

## WP05 continuation — localized engineering choice labels
- Baseline 4d1e27923f1fcbf22693e1bd5f5f43ee0e7929f6. Added 43 new catalog keys and 48 option bindings across 13 locales. Camera, renderer, navigation, trigger, architecture, requirement kind, scenario and panel arrangement choices now retain explicit canonical values independent of display language. Numeric resolutions, unit symbols, vehicle-kind acronyms and language autonyms intentionally retain their technical spelling.
- Checked exact original option value sequence and DOM IDs, catalog/placeholder parity and added enum regression coverage. Full browser/native and linguistic validation remain open.

- Reconciled concurrent remote main d79338f6ff0d56d39f0056837d657f2d9042caeb; preserved upstream dialog changes and canonical option values.
