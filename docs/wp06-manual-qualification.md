# WP06 manual accessibility qualification protocol

Status: NOT RUN. This is a repeatable qualification procedure, not a result or declaration of conformance. Use the exact repository revision and unmodified distribution. Record OS, browser/Electron version, renderer backend, assistive technology and version, locale, viewport, display scaling and input device. Attach actual evidence, expected/observed behavior, criterion, issue reference and reviewer for each case. Record unavailable features as BLOCKED, never PASS. Use WCAG 2.2 criterion matrix for complete criterion-level review.

| Scenario | Manual execution | Expected evidence |
|---|---|---|
| Keyboard shell and dialogs | Tab from document start; use skip link; open every dialog; forward/back traversal, Escape and focus return | Focus order, names, visible indicator, no keyboard trap |
| Docking and native windows | Reorder, close, split, move and resize with keyboard and individual clicks; cancel a pointer resize; use window cycling and monitor recovery | Preserved draft and focus, correct split values, no loss when monitor disconnects |
| Digital twin | Select every supported ECU, group and component using non-canvas controls; compare graph and hierarchy, inspect imported geometry and perform equivalent operations | Side-by-side task outcomes, missing operations separately recorded |
| Live and retained data | Start synthetic simulation and freeze display; verify execution and recording continue; read samples and paginate, resume; repeat with an admitted native provider | Accurate time, source, quality, fresh/held distinction; no invented observations |
| Assistant and collaboration | Use offline assistant and explicit preview; test errors, read proposal and reject; use authorized test collaboration account and inspect conflict/expiry | Names, review order, focus recovery, no unapproved modification |
| Native document | Open a local valid project/workspace through OS association or menu; review; cancel, then approve in a fresh test window; try invalid document | Native dialog and review accessibility, unchanged scope on cancellation |
| Media | Capture a reference PNG and silent video; author description and timed cues; download text and JSON separately; compare every meaningful visible event and relationship with authored text | Reviewer records omissions, corrects text, and signs artifact-specific equivalence only if supported |
| Visual access | All themes, high contrast/forced colors, reduced motion, 200% zoom, 320 CSS px reflow, independent text spacing, portrait and landscape | No lost functionality; document legitimate two-dimensional exceptions; check all focus and chart states |
| Languages | All 13 interface locales; inspect mixed-language content and Arabic RTL, numerals and physical docking directions | Actual pronunciation, correct labels, locale review and documented fallbacks |

Suggested platform matrix: Windows with NVDA and Chromium/Electron; macOS with VoiceOver and Safari/Electron where supported; Linux with Orca and supported Chromium/Electron; keyboard-only and touch/single-pointer sessions. Record actual tool availability; do not infer one platform's results from another. Test reduced motion and flash risk independently. An automated axe result cannot establish these manual outcomes.

Evidence record fields: revision, case ID, WCAG criterion, applicability rationale, environment, exact steps, expected, observed, evidence path, PASS/FAIL/BLOCKED/NOT RUN, defect, reviewer, timestamp. Keep all evidence revision-bound and protect project data and credentials. Do not mark the baseline as conformant while any applicable criterion is unresolved.
