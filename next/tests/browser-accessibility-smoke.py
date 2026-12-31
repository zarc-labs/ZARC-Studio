# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Focused keyboard, locale and GPU browser observations; not WCAG conformance."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None,headless=True)
    page=browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True,reduced_motion="reduce")
    page.goto("http://127.0.0.1:4173/")
    page.keyboard.press("Tab")
    expect(page.get_by_role("link",name="Skip to active workspace")).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.locator("main")).to_be_focused()
    trigger=page.get_by_role("button",name="Commands (Ctrl+K)")
    trigger.focus()
    page.keyboard.press("Enter")
    palette=page.get_by_role("dialog",name="Workspace commands")
    expect(palette).to_be_visible()
    expect(palette.get_by_role("textbox",name="Search commands")).to_be_focused()
    page.keyboard.press("Escape")
    expect(palette).not_to_be_visible()
    expect(trigger).to_be_focused()
    nav=page.get_by_role("complementary",name="Engineering workspaces")
    nav.get_by_role("button",name="Verification",exact=True).focus()
    page.keyboard.press("Enter")
    expect(nav.get_by_role("button",name="Verification",exact=True)).to_have_attribute("aria-current","page")
    for code in ["de","fr","es","it","pt","zh-Hans","zh-Hant","ja","ko","hi","ml","ar","en"]:
        page.locator(".workspace-preferences summary").click() if page.locator(".workspace-preferences").get_attribute("open") is None else None
        page.locator(".workspace-preferences select").first.select_option(code)
        expect(page.locator("html")).to_have_attribute("lang",code)
        expect(page.locator("html")).to_have_attribute("dir","rtl" if code=="ar" else "ltr")
        if code!="en":
            expect(page.get_by_role("button",name="Run WebGPU probe",exact=True)).to_have_count(0)
    page.get_by_role("button",name="Run WebGPU probe",exact=True).click()
    export=page.get_by_role("button",name="Export WebGPU observation")
    expect(export).to_be_enabled(timeout=20000)
    with page.expect_download() as downloaded:export.click()
    report=json.loads(downloaded.value.path().read_text())
    assert report["hardwareQualification"]=="NOT_RUN" and report["status"] in ["UNAVAILABLE","FUNCTIONAL_PASS","FAIL"],report
    print("PASS: skip link, focus restoration, keyboard navigation, all 13 document locales/direction, WebGPU probe result",report["status"])
    browser.close()
