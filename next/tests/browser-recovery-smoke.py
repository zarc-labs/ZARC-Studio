# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Focused candidate browser journey; start npm run preview on loopback first.

Requires an independently installed Playwright and Chromium test environment.
This is not the complete M4 browser or hardware qualification suite.
"""
import os
import json
from pathlib import Path
import subprocess
import re
import shutil
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:4173/"
RECOVERY_KEY = "zarc-studio.workspace-recovery.v1"
LANGUAGES = ["en", "de", "fr", "es", "it", "pt", "zh-Hans", "zh-Hant", "ja", "ko", "hi", "ml", "ar"]


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None,
            headless=True,
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        errors, requests = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: requests.append(request.url))
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(URL)
        nav = page.locator(".nav")
        expect(page.get_by_role("heading", name="Architecture", exact=True)).to_be_visible()
        assert not any("/viewport-" in request for request in requests)
        page.get_by_label("Link filter").select_option("network")
        link = page.get_by_label("Inspect declared link")
        assert link.locator("option").count() > 1
        link.select_option(index=1)
        expect(page.get_by_label("Selected declared link")).to_contain_text("network")
        page.get_by_label("Link filter").select_option("all")
        nav.get_by_role("button", name="Project", exact=True).click()
        expect(page.get_by_role("heading", name="Optional configuration recovery")).to_be_visible()
        assert page.evaluate("(key) => localStorage.getItem(key)", RECOVERY_KEY) is None
        page.get_by_label("Asset identifier").fill("demo-model")
        page.get_by_label("Label", exact=True).fill("Browser model")
        page.get_by_role("button", name="Add validated reference").click()
        expect(page.get_by_text("Browser model · demo-model")).to_be_visible()
        page.get_by_role("button", name="Enable recovery").click()
        nav.get_by_label("New project name").fill("Browser Recovery Journey")
        nav.get_by_role("button", name="Create new project").click()
        expect(page.locator("main .heading")).to_contain_text("Browser Recovery Journey")
        expect(page.get_by_text("Browser model · demo-model")).to_have_count(0)
        nav.get_by_label("Open project").select_option("0")
        expect(page.get_by_text("Browser model · demo-model")).to_be_visible()
        nav.get_by_label("Open project").select_option("1")
        assert page.evaluate("(key) => JSON.parse(localStorage.getItem(key)).projects.at(-1).name", RECOVERY_KEY) == "Browser Recovery Journey"
        page.reload()
        expect(page.locator("main .heading")).not_to_contain_text("Browser Recovery Journey")
        nav.get_by_role("button", name="Project", exact=True).click()
        page.get_by_role("button", name="Inspect retained copy").click()
        expect(page.get_by_text("Browser Recovery Journey", exact=False).filter(has_text="(active)")).to_be_visible()
        page.get_by_role("button", name="Restore retained copy").click()
        expect(page.locator("main .heading")).to_contain_text("Browser Recovery Journey")
        expect(page.get_by_role("button", name="Enable recovery")).to_be_enabled()
        page.get_by_role("button", name="Inspect retained copy").click()
        page.get_by_role("button", name="Discard retained copy").click()
        assert page.evaluate("(key) => localStorage.getItem(key)", RECOVERY_KEY) is None

        page.locator(".workspace-preferences summary").click()
        picker = page.locator(".workspace-preferences select").first
        for language in LANGUAGES:
            picker.select_option(language)
            expect(page.locator("html")).to_have_attribute("lang", language)
            expect(page.locator("html")).to_have_attribute("dir", "rtl" if language == "ar" else "ltr")
        page.reload()
        expect(page.locator("html")).to_have_attribute("lang", "ar")
        expect(page.locator("html")).to_have_attribute("dir", "rtl")
        page.locator(".workspace-preferences summary").click()
        picker.select_option("en")
        expect(page.locator("html")).to_have_attribute("lang", "en")
        for width in (1440, 900, 600):
            page.set_viewport_size({"width": width, "height": 900})
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f"horizontal overflow at {width}px"
        page.set_viewport_size({"width": 1440, "height": 1000})
        nav.get_by_role("button", name="Vehicle", exact=True).click()
        expect(page.locator("canvas.viewport")).to_be_visible(timeout=30000)
        assert any("/viewport-" in request for request in requests), "renderer chunk not requested"
        renderer = page.get_by_role("status").filter(has_text=re.compile(r"WebGPU|WebGL fallback|No supported graphics renderer|Renderer error"))
        expect(renderer).to_be_visible(timeout=30000)
        mode = renderer.inner_text()
        assert "Renderer error" not in mode, mode
        print("Renderer status:", mode)
        print("PASS: asset isolation, recovery opt-in, edit, reload, review, restore and delete; all 13 locale selections, persisted Arabic direction, 3 responsive widths, lazy viewport load")
        nav.get_by_role("button", name="Simulation", exact=True).click()
        page.get_by_role("button", name="Step 100 ms").click()
        expect(page.get_by_role("status").filter(has_text="logical 0.1 s")).to_be_visible()
        page.get_by_role("button", name="Open retained recording in measurement").click()
        expect(page.locator("main .heading h1")).to_have_text("Measurement")
        # Navigation/panel placement checks, not complete engineering journey parity.
        for index in range(13):
            button = nav.locator(":scope > button").nth(index)
            title = button.inner_text()
            button.click()
            expect(page.locator("main .heading h1")).to_have_text(title)
            expect(page.locator(".workspace-pane.primary-pane")).to_be_visible()
        root = Path(__file__).resolve().parents[2]
        preset_data = json.loads(subprocess.check_output(
            ["node", "--input-type=module", "-e",
             "import {perspectiveIds,perspectiveDescriptor} from './lab/w3-ux-perspectives.mjs'; console.log(JSON.stringify(perspectiveIds.map(perspectiveDescriptor)))"],
            cwd=root, text=True,
        ))
        for preset in preset_data:
            if not nav.is_visible():
                page.locator("header").get_by_role("button", name="Explorer", exact=True).click()
            nav.locator("select").nth(1).select_option(preset["id"])
            expect(page.locator(".workspace-pane.primary-pane")).to_have_attribute("aria-label", preset["page"].capitalize() + " workspace")
            assert nav.is_visible() == preset["panels"]["explorer"]
            assert page.locator(".inspector").is_visible() == preset["panels"]["inspector"]
            assert page.locator(".metrics").is_visible() == preset["panels"]["monitor"]
            secondary = page.locator(".workspace-pane.secondary-pane")
            if preset["secondary"]:
                expect(secondary).to_have_attribute("aria-label", preset["secondary"].capitalize() + " workspace")
                expect(secondary).to_be_visible()
            else:
                expect(secondary).to_have_count(0)
        print("PASS: 13 view entry points and 20 preset primary/secondary/panel placements")
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    run()
