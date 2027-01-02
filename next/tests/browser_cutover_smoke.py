# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2027 ZARC Labs
"""Focused React-only trusted-host journey. Neither native nor physical qualification."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:4173/"

def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None,
            headless=True,
        )
        page = browser.new_page(viewport={"width": 1440, "height": 1000}, accept_downloads=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("dialog", lambda dialog: dialog.accept())
        response = page.goto(URL)
        assert response.status == 200 and response.headers.get("content-security-policy")
        for path in ("studio/app.mjs", "studio/style.css", "package.json", "assets/%2e%2e%2findex.html"):
            assert page.request.get(URL+path).status == 404, path
        assert page.request.get(URL+"api/v1/session").status == 401
        panel = page.get_by_role("region", name="OAIF 7 declaration engineering")
        # Use the actual candidate OAIF workbench heading in case the region has a more specific label.
        panel = page.locator("section").filter(has=page.get_by_role("heading", name="OAIF 7.0.0 declaration engineering", exact=True)).last
        expect(panel).to_be_visible()
        panel.get_by_label("Admission mode").select_option("draft")
        panel.get_by_label("Document family").select_option("semantic-library")
        panel.get_by_role("button", name="Start schema scaffold").click()
        panel.get_by_role("button", name="Validate draft").click()
        expect(panel.get_by_text("ADMIT", exact=True)).to_be_visible()
        panel.get_by_label("Association rationale").fill("Browser migration test")
        panel.get_by_role("button", name="Declare local association").click()
        expect(panel.get_by_role("button", name="Export local association")).to_be_visible()
        panel.get_by_label("Draft JSON", exact=False).fill('{"format":"oaif/3.0.0"}')
        panel.get_by_role("button", name="Validate draft").click()
        expect(panel.get_by_role("alert")).to_contain_text("SCHEMA")
        nav = page.locator(".nav")
        nav.get_by_label("New project name").fill("Portable session browser")
        nav.get_by_role("button", name="Create new project").click()
        expect(page.locator("main .heading")).to_contain_text("Portable session browser")
        page.locator(".workspace-preferences summary").click()
        section = page.get_by_role("region", name="Portable engineering session")
        with page.expect_download() as downloaded:
            section.get_by_role("button", name="Export portable session").click()
        saved = downloaded.value.path().read_bytes()
        assert json.loads(saved)["schema"] == "zarc.studio.next.portable-session/1"
        nav.get_by_label("Open project").select_option("0")
        expect(page.locator("main .heading")).not_to_contain_text("Portable session browser")
        section.locator("input[type=file]").set_input_files({"name":"session.json","mimeType":"application/json","buffer":saved})
        expect(page.locator("main .heading")).to_contain_text("Portable session browser")
        assert not errors, errors
        print("PASS React-only hardened route, OAIF 7 positive/legacy refusal, local association, portable session restoration")
        browser.close()

if __name__ == "__main__":
    run()
