"""Real Chromium, isolated assistant fixture; no external resources or provider calls."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import shutil
import threading
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
MODULES = {'/studio/assistant-workspace.mjs', '/core/assistant-policy.mjs',
           '/core/assistant-context.mjs', '/core/assistant-engineering.mjs'}
HTML = b"""<!doctype html><html lang="en"><meta charset="utf-8"><title>Assistant fixture</title>
<div id="assistant"></div><script type="module">
import {mountAssistant} from '/studio/assistant-workspace.mjs';
window.fixture={scope:'fixture:1',source:'int value=1;',notes:'review'};
const context=(kind,id,text)=>({kind,id,label:kind,revision:fixture.scope,text});
window.assistant=mountAssistant(document.getElementById('assistant'),{
 scope:()=>fixture.scope,notes:{read:()=>fixture.notes,write:v=>fixture.notes=v},
 source:{read:id=>id==='source:1'?fixture.source:null,write:(id,v)=>{if(id!=='source:1')throw Error('wrong source');fixture.source=v;}},
 configuration:{canApply:()=>false,canRollback:()=>false},
 getContext:kinds=>kinds.flatMap(k=>k==='source'?[context(k,'source:1',fixture.source)]:k==='notes'?[context(k,'notes',fixture.notes)]:[])
});
</script></html>"""


def run():
    requests = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            requests.append(('GET', self.path))
            if self.path == '/':
                data, kind = HTML, 'text/html'
            elif self.path in MODULES:
                data, kind = (ROOT / self.path[1:]).read_bytes(), 'text/javascript'
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            requests.append(('POST', self.path))
            self.send_error(403)

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    origin = f'http://127.0.0.1:{server.server_port}'
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium') or None, headless=True)
            page = browser.new_page(viewport={'width': 1440, 'height': 1000})
            errors, unexpected = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))

            def route(r):
                if r.request.url.startswith(origin + '/'):
                    r.continue_()
                else:
                    unexpected.append(r.request.url)
                    r.abort()

            page.route('**/*', route)
            page.goto(origin)
            page.wait_for_function('Boolean(window.assistant)')
            button = lambda name: page.get_by_role('button', name=name, exact=True)
            label = lambda name: page.get_by_label(name, exact=True)
            prepare, send = button('Preview selected context'), button('Approve preview and run')
            expect(label('Enable optional assistant')).not_to_be_checked()
            expect(prepare).to_be_disabled()
            label('Provider').select_option('local-engineering')
            label('Enable optional assistant').check()
            label('Allow approved edits to scratch source only').check()
            button('Apply session configuration').click()
            label('source').check()
            label('Engineering task').select_option('source-proposal')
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
            button('Approve change to scratch source').click()
            assert page.evaluate('fixture.source') == 'int value=2;'
            button('Rollback last scratch edit').click()
            assert page.evaluate('fixture.source') == 'int value=1;'

            label('source').uncheck()
            label('Select plain-text documents').set_input_files({
                'name': 'engineering.txt', 'mimeType': 'text/plain',
                'buffer': b'An ECU reports temperature.'})
            button('Index selected local documents').click()
            expect(page.locator('#assistant-corpus')).to_contain_text('engineering.txt')
            label('document').check()
            label('Engineering task').select_option('document-search')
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
            assert all(method == 'GET' and path in MODULES | {'/', '/favicon.ico'}
                       for method, path in requests), requests
            browser.close()
        print('PASS: isolated Chromium assistant; disabled default, stale context, permission revocation, approved edit/rollback, local corpus, scope isolation and no provider requests.')
    finally:
        server.shutdown()
        server.server_close()
        worker.join()


if __name__ == '__main__':
    run()
