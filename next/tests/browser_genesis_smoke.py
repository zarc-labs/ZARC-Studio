# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Production-candidate Genesis fixture journey (requires Playwright/Chromium).

Start the built next/ preview on loopback port 4173. All state is isolated in a
test browser context. Synthetic calculations and fixture lifecycle only.
"""
import hashlib
import json
import os
import re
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
        page.goto(URL)
        page.locator(".nav").get_by_role("button", name="Genesis", exact=True).click()
        pane = page.locator(".workspace-pane.primary-pane")
        guide = pane.locator("details").filter(has_text="Guided Genesis demonstration")
        step = guide.locator("select")
        execute = guide.get_by_role("button", name=re.compile("^Execute:"))
        expect(guide).to_be_visible()
        step.select_option("12")
        expect(execute).to_be_disabled()
        package = None
        for index in range(20):
            step.select_option(str(index))
            expect(execute).to_be_enabled()
            if index == 18:
                with page.expect_download() as downloaded:
                    execute.click()
                download = downloaded.value
                assert download.suggested_filename == "genesis-synthetic-evidence.json"
                with open(download.path(), encoding="utf-8") as file:
                    package = json.load(file)
            else:
                execute.click()
            expect(guide.locator("progress")).to_have_attribute("value", str(index+1))
            if index == 0:
                expect(pane.get_by_role("heading", name="Declared zonal E/E topology")).to_be_visible()
                pane.get_by_label("Genesis zone").select_option("fr")
                pane.get_by_label("Genesis link").select_option(index=1)
                expect(pane.get_by_label("Genesis selected link")).to_be_visible()
                pane.get_by_label("Genesis zone").select_option("all")
            elif index == 6:
                expect(pane.get_by_role("heading", name="Selected alternatives")).to_be_visible()
                expect(pane.get_by_text("DK-ESC 3", exact=True)).not_to_have_count(0)
            elif index == 7:
                expect(pane.get_by_role("status").filter(has_text="Replacement refused")).to_be_visible()
                pane.get_by_role("button", name="Attempt virtual replacement").click()
                expect(pane.get_by_role("status").filter(has_text="Replacement refused")).to_be_visible()
            elif index == 8:
                expect(pane.get_by_role("status").filter(has_text="Semantic unit mismatch")).to_be_visible()
            elif index == 12:
                expect(pane.get_by_role("status").filter(has_text="Guided replacement installed")).to_be_visible()
            elif index == 14:
                expect(pane.get_by_role("status").filter(has_text="1000 ms comparison cursor")).to_be_visible()
            elif index == 16:
                row = pane.get_by_role("table", name="Genesis calculated regression comparison").get_by_role("row").filter(has_text="ESC end-to-end latency")
                expect(row).to_contain_text("3.16")
                expect(row).to_contain_text("2.66")
                expect(row).to_contain_text("-0.5")
            elif index == 17:
                row = pane.get_by_role("table", name="Genesis allocation comparison").get_by_role("row").filter(has_text="Stability Control")
                expect(row).to_contain_text("DK-ESC 3 (changed)")
                expect(row).to_contain_text("+800")
            elif index == 19:
                row = pane.get_by_role("table", name="Genesis allocation comparison").get_by_role("row").filter(has_text="Stability Control")
                expect(row).not_to_contain_text("(changed)")
                expect(row).to_contain_text("ESC-9")
        assert package is not None
        assert package["provenance"]["data"] == "synthetic"
        assert package["replacements"][0]["to"]["id"] == "cmp-delta-dk3"
        assert package["replacements"][0]["admissible"] is True
        assert len(package["campaignRecords"]) == 2
        assert package["campaignRecords"][0]["contracts"] == package["campaignRecords"][1]["contracts"]
        assert next(row for row in package["comparison"] if row["test"] == "TC-ESC-LAT")["delta"] == -.5
        print("PASS: all 20 ordered guide actions, rejection, semantic mismatch, installation, calculated comparison, downloaded evidence and reference restore")

        # Test fixture lifecycle at controlled logical instants without a wall-time race.
        pane.get_by_role("button", name="Runtime", exact=True).click()
        pane.get_by_role("button", name="Step 100 ms").click()
        signal = pane.get_by_role("table", name="Nominal signal projection").get_by_role("row").filter(has_text="vehicle.speed")
        expect(signal).to_contain_text("Synthetic")
        pane.get_by_role("button", name="Inject synthetic offline fault").click()
        expect(signal).to_contain_text("Unavailable")
        expect(signal.get_by_role("cell").last).to_have_text("10")
        pane.get_by_role("button", name="Step 100 ms").click()
        pane.get_by_role("button", name="Recover synthetic offline fault").click()
        expect(signal).to_contain_text("Synthetic")
        expect(signal.get_by_role("cell").last).to_have_text("11")
        trace = pane.get_by_label("Genesis fixture trace")
        expect(trace.get_by_role("row").filter(has_text="Offline fault injected")).to_be_visible()
        expect(trace.get_by_role("row").filter(has_text="Offline fault recovered")).to_be_visible()
        cursor = pane.get_by_role("slider", name="Logical timeline")
        cursor.press("Home")
        cursor.press("ArrowRight")
        expect(signal).to_contain_text("Unavailable")
        expect(trace.get_by_role("row").filter(has_text="Offline fault recovered")).to_have_count(0)
        expect(pane.get_by_role("button", name="Inject synthetic offline fault")).to_be_disabled()
        cursor.press("ArrowRight")
        expect(signal).to_contain_text("Synthetic")
        trace.get_by_label("Trace severity").select_option("error")
        expect(trace.get_by_role("row").filter(has_text="Offline fault injected")).to_be_visible()
        expect(trace.get_by_role("row").filter(has_text="Offline fault recovered")).to_have_count(0)
        with page.expect_download() as trace_download:
            trace.get_by_role("button", name="Export complete fixture trace").click()
        with open(trace_download.value.path(), encoding="utf-8") as file:
            recorded = json.load(file)
        assert [event["action"] for event in recorded["events"]] == ["inject-offline", "recover"]
        assert [event["timeMs"] for event in recorded["events"]] == [100, 200]
        print("PASS: fault projection, recovery, cursor replay, severity filter and full trace export")

        pane.get_by_role("button", name="Catalog", exact=True).click()
        pane.get_by_label("Target slot").select_option("esc")
        pane.get_by_label("Search supplier catalog").fill("Corvane")
        expect(pane.get_by_text("1 matching catalog declarations")).to_be_visible()
        pane.get_by_label("Compatible declarations only").check()
        expect(pane.get_by_text("0 matching catalog declarations")).to_be_visible()
        pane.get_by_label("Search supplier catalog").fill("")
        expect(pane.get_by_text("2 matching catalog declarations")).to_be_visible()
        pane.get_by_role("button", name="Snapshots", exact=True).click()
        pane.get_by_label("Named configuration").fill("Before contract edit")
        pane.get_by_role("button", name="Save session snapshot").click()
        pane.get_by_role("button", name="Contracts", exact=True).click()
        pane.get_by_label("Genesis contract", exact=True).select_option("ct-chassis")
        pane.get_by_label("vehicle.speed maximum", exact=True).fill("240")
        pane.get_by_role("button", name="Validate and save contract").click()
        expect(pane.get_by_role("status").filter(has_text="prior campaigns retained")).to_be_visible()
        expect(pane.get_by_label("Genesis contract", exact=True).locator("option:checked")).to_contain_text("2.3.1")
        pane.get_by_role("button", name="Regression", exact=True).click()
        expect(pane.get_by_text("Reference run needed", exact=False)).to_be_visible()
        expect(pane.get_by_role("table", name="Genesis calculated regression comparison")).to_have_count(0)
        pane.get_by_role("button", name="Snapshots", exact=True).click()
        pane.get_by_role("button", name="Restore", exact=True).click()
        expect(pane.get_by_role("status").filter(has_text="Snapshot declaration basis differs")).to_be_visible()
        print("PASS: catalog filters, contract revision, stale campaign exclusion and stale snapshot refusal")
        # Test-only capture grammar fixture, not a physical observation.
        prefix = "ZARC-GENESIS-HPC "
        lines = ["READY zones=5", "SAMPLE seq=1 zone=1 value=1", "SAMPLE seq=1 zone=2 value=0",
                 "UNAVAILABLE seq=1 zone=3", "SAMPLE seq=1 zone=4 value=0", "SAMPLE seq=1 zone=5 value=1",
                 "ACK seq=1 zone=1 led=0", "NO_ACK seq=1 zone=2 led=0", "ACK seq=1 zone=4 led=0",
                 "ACK seq=1 zone=5 led=0", "ROUND seq=1 complete=0 warning=0", "SAMPLE seq=2 zone=1 value=0"]
        raw = ("\r\n".join(prefix + line for line in lines) + "\r\n").encode()
        pin = hashlib.sha256(raw).hexdigest()
        pane.get_by_role("button", name="Native capture", exact=True).click()
        native = pane.get_by_role("region", name="Retained native capture inspection")
        digest = native.get_by_label("Independent capture SHA-256")
        source = native.get_by_label("Raw UART capture file")
        file = {"name":"synthetic-fixture.txt","mimeType":"text/plain","buffer":raw}
        expect(source).to_be_disabled()
        digest.fill("0"*64)
        source.set_input_files(file)
        expect(native.get_by_role("alert")).to_contain_text("Capture digest mismatch")
        digest.fill(pin)
        source.set_input_files(file)
        expect(native.get_by_role("status")).to_contain_text("1 completed rounds")
        native.get_by_label("Native capture zone").select_option("rear-left")
        expect(native.get_by_role("row").filter(has_text="rear-left")).to_contain_text("UNAVAILABLE")
        native.get_by_label("Native capture zone").select_option("front-right")
        native.get_by_label("Native capture filter").select_option("unacknowledged")
        expect(native.get_by_role("row").filter(has_text="front-right")).to_contain_text("NO_ACK")
        with page.expect_download() as downloaded:
            native.get_by_role("button",name="Export native capture inspection").click()
        inspection=json.loads(downloaded.value.path().read_text())
        assert inspection["capture_sha256"]==pin and inspection["clock_order"]=="SEQUENCE_ONLY"
        assert inspection["acceptance"]=="NOT RUN" and inspection["trailing_round_incomplete"]
        print("PASS: offline test capture pin refusal, admitted sequence, unavailable/NO_ACK, native inspection export")
        pane.get_by_role("button", name="Evaluation", exact=True).click()
        expect(pane.get_by_role("heading",name="Customer evaluation and fixture preflight")).to_be_visible()
        with page.expect_download() as downloaded:
            pane.get_by_role("button",name="Export customer evaluation").click()
        evaluation=json.loads(downloaded.value.path().read_text())
        assert evaluation["scope"]=="SYNTHETIC_FIXTURE_ONLY"
        assert evaluation["guide"]["actionsVisited"]==20
        assert evaluation["campaigns"]["comparable"] is False
        assert evaluation["acceptance"]=="NOT RUN"
        pane.get_by_role("button",name="Reset demonstration session").click()
        expect(guide.locator("progress")).to_have_attribute("value","0")
        pane.get_by_role("button",name="Evaluation",exact=True).click()
        with page.expect_download() as downloaded:
            pane.get_by_role("button",name="Export customer evaluation").click()
        reset=json.loads(downloaded.value.path().read_text())
        assert reset["guide"]["actionsVisited"]==0 and reset["campaigns"]["current"] is None
        print("PASS: synthetic customer evaluation export, stale campaign refusal and confirmed session reset")
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    run()
