# WP10 role preset localization

Base Studio revision: 3817015a019bcf4730545ed197b9db5da22f3db6.

Extends the existing provisional 13-language catalog with all six role labels, selector label, apply action, explanation and applied status. Stable option values and role layout definitions are unchanged. The applied status is re-rendered after a locale switch using the last applied role rather than the uncommitted selector value. Translations are provisional engineering UI text, not independently reviewed or normative. OEM remains a shared acronym.

Executed in connector JavaScript: 290 structural assertions over the exact candidate catalog and binding strings passed, including preservation of all existing catalog entries, ten new keys per language, placeholder parity and stable option IDs. This is not a Node, DOM or native application test. A Node i18n regression test is added but remains unexecuted here. Product/browser execution and native-language review remain open. No controlled status changes.
