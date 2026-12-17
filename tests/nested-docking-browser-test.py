# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Independent Chromium DOM fixture; no network navigation or external assets."""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = '''<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body>
<div id="deck" class="page-deck"><section data-page="vehicle" id="panel-vehicle"><input id="draft" value="initial"><button id="draftButton">Edit</button></section><section data-page="architecture" id="panel-architecture">Architecture</section><section data-page="software" id="panel-software">Software</section><section data-page="assistant" id="panel-assistant">Assistant</section></div></body></html>'''


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or None, headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_content(HTML)
        page.add_style_tag(content=(ROOT / 'studio/nested-docking.css').read_text(encoding='utf-8'))
        # Import actual module bytes through local in-memory module URLs; only the
        # relative dependency specifier is rebound for this standalone fixture.
        page.evaluate('''async ({core, ui}) => {
            const coreURL=URL.createObjectURL(new Blob([core],{type:'text/javascript'}));
            const uiURL=URL.createObjectURL(new Blob([ui.replace('../core/desktop-layout.mjs',coreURL)],{type:'text/javascript'}));
            try {
                const {createNestedDock,initialNestedDock}=await import(uiURL);
                let counter=0;
                window.dock=createNestedDock({deck:document.getElementById('deck'),label:x=>x,onChange:()=>dock.render(),uuid:()=>String(++counter)});
                window.original=document.getElementById('draft');
                dock.enable(initialNestedDock({tabs:['vehicle','architecture','software'],page:'vehicle'}),'vehicle');dock.render();
            } finally {URL.revokeObjectURL(uiURL);URL.revokeObjectURL(coreURL);}
        }''', {'core': (ROOT / 'core/desktop-layout.mjs').read_text(encoding='utf-8'), 'ui': (ROOT / 'studio/nested-docking.mjs').read_text(encoding='utf-8')})
        page.locator('#draft').fill('unsaved draft')
        page.locator('#nested-tab-architecture').click()
        page.get_by_role('button', name='Split right', exact=True).click()
        assert page.locator('.nested-group').count() == 2
        assert page.locator('.nested-horizontal').count() == 1
        page.locator('#nested-tab-software').drag_to(page.locator('.nested-group').nth(1).get_by_text('Below', exact=True))
        assert page.locator('.nested-group').count() == 3
        assert page.locator('.nested-vertical').count() == 1
        divider = page.get_by_role('separator', name='Resize nested vertical split')
        divider.focus()
        divider.press('ArrowDown')
        assert divider.get_attribute('aria-valuenow') == '52'
        page.locator('#nested-tab-vehicle').click()
        assert page.locator('#draft').input_value() == 'unsaved draft'
        assert page.evaluate('document.getElementById("draft") === original')
        page.evaluate("window.retained=dock.snapshot();dock.disable();dock.enable(retained,'vehicle');dock.render()")
        assert page.locator('.nested-group').count() == 3
        assert page.locator('#draft').input_value() == 'unsaved draft'
        software = page.locator('.nested-group').filter(has=page.locator('#nested-tab-software'))
        software.get_by_role('button', name='Close tab', exact=True).click()
        assert page.locator('.nested-group').count() == 2
        assert page.locator('.nested-vertical').count() == 0
        page.evaluate("dock.navigate('assistant');dock.render()")
        assert page.locator('#panel-assistant').is_visible()
        assert not errors, errors
        browser.close()
    print('PASS: real Chromium fixture: nested docking, drag/drop, keyboard resize, restoration, collapse and retained draft DOM')


if __name__ == '__main__':
    run()
