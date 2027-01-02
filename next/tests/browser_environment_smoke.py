# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Production preview graphical environment authoring journey."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright, expect

def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None, headless=True)
        page = browser.new_page(viewport={"width":1440,"height":1000}, accept_downloads=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto("http://127.0.0.1:4173/")
        page.locator(".nav").get_by_role("button", name="Vehicle", exact=True).click()
        page.get_by_role("button", name="Generate candidate").click()
        doc = page.get_by_label("Environment document JSON")
        source = json.loads(doc.input_value())
        panel = page.get_by_role("region", name="Graphical environment editor")
        expect(panel.get_by_label("Environment plan map")).to_be_visible()
        panel.get_by_role("button", name="Select "+source["roads"][0]["id"]+" · waypoint 1", exact=True).click()
        p = source["roads"][0]["waypoints"][0]
        panel.get_by_label("Plan X (m)").fill(str(p["xM"]+1))
        panel.get_by_label("Plan Z (m)").fill(str(p["zM"]+2))
        panel.get_by_role("button", name="Stage feature move").click()
        expect(panel.get_by_role("status")).to_have_text("Feature move staged")
        moved = json.loads(doc.input_value())
        assert moved["roads"][0]["waypoints"][0] == {"xM":p["xM"]+1,"zM":p["zM"]+2}
        assert moved["lanes"] != source["lanes"]
        panel.get_by_label("Plan X (m)").fill("999999")
        panel.get_by_role("button", name="Stage feature move").click()
        expect(panel.get_by_role("alert")).to_be_visible()
        assert json.loads(doc.input_value()) == moved
        panel.get_by_text("Road properties", exact=True).click()
        panel.get_by_label("Lane count").fill("3")
        panel.get_by_label("Lane width (m)").fill("3")
        panel.get_by_label("Road surface").select_option("gravel")
        panel.get_by_role("button", name="Stage road properties").click()
        expect(panel.get_by_role("status")).to_have_text("Road properties staged")
        assert json.loads(doc.input_value())["roads"][0]["widthM"] == 9
        panel.get_by_label("Plan X (m)").fill("25")
        panel.get_by_label("Plan Z (m)").fill("25")
        panel.get_by_label("New feature").select_option("obstacles")
        panel.get_by_role("button", name="Stage new feature at plan point").click()
        expect(panel.get_by_role("status")).to_have_text("New feature staged")
        assert len(json.loads(doc.input_value())["obstacles"]) == len(source["obstacles"])+1
        panel.get_by_label("Plan X (m)").fill("0")
        panel.get_by_label("Plan Z (m)").fill("0")
        panel.get_by_text("Edit terrain sample", exact=True).click()
        panel.get_by_role("button", name="Inspect terrain sample").click()
        panel.get_by_label("Terrain elevation (m)").fill("12.5")
        panel.get_by_role("button", name="Stage terrain elevation").click()
        expect(panel.get_by_role("status")).to_have_text("Terrain elevation staged")
        staged = json.loads(doc.input_value())
        assert 12.5 in staged["terrain"]["elevations"]
        active = page.get_by_role("button", name="Export active environment")
        # No candidate operation commits a project transaction.
        initial_active = active.is_enabled()
        prior = None
        if initial_active:
            with page.expect_download() as download:
                active.click()
            prior = json.loads(download.value.path().read_text())
            assert prior != staged
        page.get_by_role("button", name="Apply environment").click()
        expect(active).to_be_enabled()
        with page.expect_download() as download:
            active.click()
        assert json.loads(download.value.path().read_text()) == staged
        page.get_by_role("button", name="Undo", exact=True).click()
        expect(page.get_by_role("button", name="Apply environment")).to_be_disabled()
        expect(page.get_by_text("Project changed since staging.",exact=False)).to_be_visible()
        if initial_active:
            with page.expect_download() as download:
                active.click()
            assert json.loads(download.value.path().read_text()) == prior
        else:
            expect(active).to_be_disabled()
        page.get_by_role("button", name="Redo", exact=True).click()
        expect(page.get_by_role("button", name="Apply environment")).to_be_enabled()
        expect(active).to_be_enabled()
        with page.expect_download() as download:
            active.click()
        assert json.loads(download.value.path().read_text()) == staged
        assert not errors, errors
        print("PASS: plan selection, staged move, rejected invalid coordinate, road properties, object addition, terrain edit, export equality, apply/undo/redo")
        browser.close()

if __name__ == "__main__":
    run()
