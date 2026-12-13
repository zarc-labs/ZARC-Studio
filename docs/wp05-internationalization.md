# WP05 internationalization: initial shell slice
Baseline: 4e60b4aa5b1cf2167f9ca3dc165407372a24ab91. Status: partial implementation, not worldwide localization acceptance.

- 13 interface locales, 65 keys each (845 messages), centralized, provisional translations. These are not professionally linguistically reviewed.
- Explicit settings preference, browser fallback, script-aware Chinese, Arabic document direction, stable keys, parameter substitution, Intl number/date/unit/plural helpers, shell navigation, tabs, shell commands, onboarding headings, selected layout validation, selected live status labels and selected static controls.
- English is the fallback locale; unknown message IDs are visible as bracketed keys. No translation of project data, source, controlled statements, IDs, exports or protocol identifiers. Numeric locale remains separately configurable; display formatting never changes stored engineering values.
- Existing ES module stack retained; no dependency added. Native host allowlist extended only for these two static modules.

## Remaining scope
Full extraction of static/dynamic strings from all ten workbenches, translated validation and errors, report and onboarding text, chart and accessibility labels, detached windows, native dialogs, full source-wide unused-key detection, full locale-aware chart/report/date/unit integration, RTL splitter and keyboard behavior verification, execution of the browser screenshot/overflow/accessibility matrix and independent linguistic review remain open. The key count measures only the migrated slice, not whole-product language coverage. No controlled requirement completion asserted. Tests are added but full checkout and browser execution are blocked by local DNS in this session. Do not mark the work package complete.
