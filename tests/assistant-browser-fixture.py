# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Real Chromium, isolated assistant fixture; no external resources or provider calls."""
from pathlib import Path
import json
import shutil
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
HTML = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Assistant fixture</title><div id="assistant"></div></html>'


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or None, headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors, unexpected = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: unexpected.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        page.route('http://**/*', lambda r: r.abort())
        page.route('https://**/*', lambda r: r.abort())
        page.set_content(HTML)
        # No navigation or network access: actual module source is loaded from
        # local in-memory URLs. Only the relative import specifiers are rebound.
        # The document is about:blank, so its origin is opaque and every blob URL is
        # blob:null/<uuid>; a null blob base is not hierarchical, so a relative
        # specifier left unrebanded fails to resolve. Each module in the graph is
        # therefore rebound here, including core/assistant-engineering.mjs's own
        # ./assistant-policy.mjs import (added by ab649670 after this fixture was
        # written), which the graph below did not previously carry. The same hazard
        # recurred on 2026-12-25: 2ac0808e made core/assistant-policy.mjs import
        # ./contracts.mjs, and core/contracts.mjs imports ./errors.mjs, so the page
        # failed with "Failed to resolve module specifier \"./contracts.mjs\"". Both
        # modules are now carried in the graph. Adding a relative import to any module
        # here means adding it to the read map AND rebinding its specifier.
        # The i18n aggregate left the page graph on 2026-12-25 (S1-016 / S2-014): studio/i18n.mjs now
        # imports three modules beside it -- ./i18n-registry.mjs, ./i18n-locales.mjs and ./i18n-en.mjs --
        # and i18n-en.mjs imports ./i18n-registry.mjs too. All four are carried and bound here, because a
        # blob module that names a relative specifier it cannot resolve fails the page exactly as the two
        # hazards above did. The locale module's own import is rebound on ITS variable, not on i18n's:
        # the specifier string is identical for both modules, so a rebind attached to the wrong one reads
        # as complete and still dies at load. tests/browser-fixture-import-binding.test.mjs now pins that.
        page.evaluate('''async ({policy, contracts, errors, context, engineering, i18n, registry, locales, sourceLocale, ui}) => {
            const url=s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}));
            const er=url(errors);
            const ct=url(contracts.replace("'./errors.mjs'",JSON.stringify(er)));
            const p=url(policy.replace("'./contracts.mjs'",JSON.stringify(ct))),e=url(engineering.replace("'./assistant-policy.mjs'",JSON.stringify(p)));
            const c=url(context.replace("'./assistant-policy.mjs'",JSON.stringify(p)));
            const rg=url(registry),lc=url(locales);
            const sl=url(sourceLocale.replace("'./i18n-registry.mjs'",JSON.stringify(rg)));
            const l=url(i18n.replace("'./i18n-registry.mjs'",JSON.stringify(rg))
              .replace("'./i18n-locales.mjs'",JSON.stringify(lc))
              .replace("'./i18n-en.mjs'",JSON.stringify(sl)));
            const u=url(ui.replace("'../core/assistant-policy.mjs'",JSON.stringify(p))
              .replace("'../core/assistant-context.mjs'",JSON.stringify(c))
              .replace("'../core/assistant-engineering.mjs'",JSON.stringify(e))
              .replace("'./i18n.mjs'",JSON.stringify(l)));
            try{
                const {mountAssistant}=await import(u);
                window.fixture={scope:'fixture:1',source:'int value=1;',notes:'review'};
                const item=(kind,id,text)=>({kind,id,label:kind,revision:fixture.scope,text});
                window.assistant=mountAssistant(document.getElementById('assistant'),{
                    scope:()=>fixture.scope,notes:{read:()=>fixture.notes,write:v=>fixture.notes=v},
                    source:{read:id=>id==='source:1'?fixture.source:null,write:(id,v)=>{if(id!=='source:1')throw Error('wrong source');fixture.source=v;}},
                    configuration:{canApply:()=>false,canRollback:()=>false},
                    getContext:kinds=>kinds.flatMap(k=>k==='source'?[item(k,'source:1',fixture.source)]:k==='notes'?[item(k,'notes',fixture.notes)]:[])
                });
            }finally{for(const v of [u,l,c,e,p,ct,er,rg,lc,sl])URL.revokeObjectURL(v);}
        }''', {key:(ROOT / path).read_text(encoding='utf-8') for key,path in {
            'policy':'core/assistant-policy.mjs','contracts':'core/contracts.mjs',
            'errors':'core/errors.mjs','context':'core/assistant-context.mjs',
            'engineering':'core/assistant-engineering.mjs','i18n':'studio/i18n.mjs',
            'registry':'studio/i18n-registry.mjs','locales':'studio/i18n-locales.mjs',
            'sourceLocale':'studio/i18n-en.mjs','ui':'studio/assistant-workspace.mjs'}.items()})
        button = lambda name: page.get_by_role('button', name=name, exact=True)
        label = lambda name: page.get_by_label(name, exact=True)
        # A <select> mounted inside its <label> contributes its option text to the
        # label text Playwright matches against, so exact matching cannot resolve the
        # two selects; tests/next-studio.test.mjs uses the same non-exact form for the
        # engineering-task select. The option values below are asserted exactly.
        choice = lambda name: page.get_by_label(name)
        prepare, send = button('Preview selected context'), button('Approve preview and run')
        expect(label('Enable optional assistant')).not_to_be_checked()
        expect(prepare).to_be_disabled()
        expect(choice('Provider')).to_have_count(1)
        choice('Provider').select_option('local-engineering')
        expect(choice('Provider')).to_have_value('local-engineering')
        label('Enable optional assistant').check()
        label('Allow approved edits to scratch source only').check()
        button('Apply session configuration').click()
        label('source').check()
        expect(choice('Engineering task')).to_have_count(1)
        choice('Engineering task').select_option('source-proposal')
        expect(choice('Engineering task')).to_have_value('source-proposal')
        label('Question').fill(json.dumps({'find': 'value=1', 'replace': 'value=2'}))
        prepare.click()
        expect(send).to_be_enabled()
        page.evaluate("fixture.source='int changed=1;'")
        send.click()
        expect(page.locator('#assistant-error')).to_contain_text('Engineering context changed')
        expect(send).to_be_disabled()
        page.evaluate("fixture.source='int value=1;'")
        prepare.click()
        label('Allow approved edits to scratch source only').uncheck()
        expect(send).to_be_disabled()
        expect(prepare).to_be_disabled()
        label('Allow approved edits to scratch source only').check()
        button('Apply session configuration').click()
        prepare.click()
        send.click()
        expect(page.locator('#assistant-after')).to_have_text('int value=2;')
        assert page.evaluate('fixture.source') == 'int value=1;'
        page.evaluate("fixture.source='int changed=1;'")
        button('Approve change to scratch source').click()
        expect(page.locator('#assistant-error')).to_contain_text('Engineering context changed since')
        assert page.evaluate('fixture.source') == 'int changed=1;'
        page.evaluate("fixture.source='int value=1;'")
        prepare.click()
        send.click()
        expect(page.locator('#assistant-after')).to_have_text('int value=2;')
        button('Approve change to scratch source').click()
        assert page.evaluate('fixture.source') == 'int value=2;'
        button('Rollback last scratch edit').click()
        assert page.evaluate('fixture.source') == 'int value=1;'

        label('source').uncheck()
        # about:blank may be an insecure context in hardened browsers.
        # The real SHA-256 corpus is separately exercised by native Node tests.
        corpus_exercised = page.evaluate('Boolean(crypto.subtle)')
        if corpus_exercised:
            label('Select plain-text documents').set_input_files({
                'name': 'engineering.txt', 'mimeType': 'text/plain',
                'buffer': b'An ECU reports temperature.'})
            button('Index selected local documents').click()
            expect(page.locator('#assistant-corpus')).to_contain_text('engineering.txt')
            label('document').check()
            expect(choice('Engineering task')).to_have_count(1)
            choice('Engineering task').select_option('document-search')
            expect(choice('Engineering task')).to_have_value('document-search')
            label('Question').fill('temperature')
            prepare.click()
            expect(page.locator('#assistant-preview')).to_contain_text('sha256:')
            send.click()
            expect(page.locator('#assistant-answer')).to_contain_text('An ECU reports temperature.')
        page.evaluate("fixture.scope='fixture:2';assistant.refreshScope()")
        expect(prepare).to_be_disabled()
        expect(label('Enable optional assistant')).not_to_be_checked()
        expect(label('Question')).to_have_value('')
        expect(page.locator('#assistant-corpus')).to_have_text('No imported documents.')
        assert not errors, errors
        assert not unexpected, unexpected
        browser.close()
    print('PASS: isolated Chromium assistant; disabled default, stale context, permission revocation, approved edit/rollback, scope isolation and no HTTP(S) requests. Browser corpus: ' + ('PASS' if corpus_exercised else 'NOT RUN (WebCrypto unavailable in blank document).'))


if __name__ == '__main__':
    run()
