# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2027 ZARC Labs
import argparse
import threading
import functools
import json
import hashlib
import re
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
parser = argparse.ArgumentParser(description="Exercise the reference lab in a local browser; no physical qualification.")
parser.add_argument("--browser", help="Path to a separately provisioned Chromium executable")
parser.add_argument("--output", required=True, type=Path, help="Local output directory for artifacts")
args = parser.parse_args()
base = args.output.resolve()
base.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[1]
handler=functools.partial(SimpleHTTPRequestHandler,directory=str(root))
server=ThreadingHTTPServer(('127.0.0.1',0),handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    external=[]
    page.on('request',lambda r: external.append(r.url) if not r.url.startswith(f'http://127.0.0.1:{server.server_port}/') else None)
    page.goto(f'http://127.0.0.1:{server.server_port}/studio/reference-lab.html')
    expect(page.locator('#summary')).to_contain_text('6 within tolerance')
    page.locator('#case').select_option('discrepancy')
    assert '1 missing' in page.locator('#summary').inner_text()
    page.locator('#stage-reference').click()
    page.locator('#validate').click()
    expect(page.locator("#status")).to_have_text(re.compile(r"^ADMIT"))
    page.locator('#apply').click()
    source=page.locator('#committed').inner_text()
    assert json.loads(source)['measurements'][2]['quality']=='unavailable'
    with page.expect_download() as info: page.locator('#export').click()
    doc=base/'reference-measurement.json';info.value.save_as(doc)
    assert doc.read_bytes().decode()==source
    page.locator('#stage-reference').click()
    page.locator('#draft').fill('{"format":"old"}')
    page.locator('#validate').click()
    expect(page.locator("#status")).to_have_text(re.compile(r"^Refused"))
    assert page.locator('#apply').is_disabled()
    page.locator('#cancel').click()
    assert page.locator('#committed').inner_text()==source
    with page.expect_download() as info: page.locator('#export-report').click()
    report=base/'reference-review.json';info.value.save_as(report)
    assert json.loads(report.read_text())['measurement']['sha256']==hashlib.sha256(doc.read_bytes()).hexdigest()
    page.locator('#source').set_input_files(doc)
    page.locator('#open').click()
    expect(page.locator("#status")).to_have_text(re.compile(r"^Draft staged"))
    page.locator('#validate').click()
    expect(page.locator("#status")).to_have_text(re.compile(r"^ADMIT"))
    page.locator('#apply').click()
    page.locator('#variant').select_option('Zonal')
    assert page.get_by_role('button',name='Front zone — Zephyr').is_visible()
    page.get_by_role('button',name='Front zone — Zephyr').click()
    assert 'Front zone' in page.locator('#component-detail').inner_text()
    page.locator('#case').select_option('different-clock')
    assert '6 not comparable' in page.locator('#summary').inner_text()
    page.locator('#case').select_option('discrepancy')
    page.get_by_role('button',name='Select tick 4').click()
    assert 'outside tolerance' in page.locator('#sample-detail').inner_text()
    page.locator('#guide').select_option('technical')
    page.locator('#guide-next').click()
    assert 'Platforms' in page.locator('#guide-status').inner_text()
    for width,height in [(1920,1080),(1440,900),(1366,768),(2560,1440),(1024,768)]:
        page.set_viewport_size({'width':width,'height':height})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.set_viewport_size({'width':1440,'height':900})
    page.screenshot(path=str(base/'reference-lab-desktop.png'),full_page=True)
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('#theme').select_option('contrast')
    page.screenshot(path=str(base/'reference-lab-mobile.png'),full_page=True)
    assert not errors,errors
    assert not external,external
    print('Browser journey passed; 1920, 1440, 1366, 2560, 1024, 390 px overflow checks; no page errors or external requests.')
    browser.close()
server.shutdown()
