# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Collect headed-browser WebGPU observations on an operator-declared physical device."""
import argparse
import datetime
import json
import os
from pathlib import Path
import platform
import re
import shutil
import sys
from playwright.sync_api import sync_playwright,expect

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device",required=True,help="Operator-declared GPU model")
    parser.add_argument("--driver",required=True,help="Operator-declared driver version")
    parser.add_argument("--revision",required=True,help="Exact source revision of the served candidate (operator declared)")
    parser.add_argument("--output",type=Path,required=True,help="New JSON observation file")
    args=parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{40}",args.revision) or not args.device.strip() or not args.driver.strip():
        parser.error("Exact 40-hex source revision, GPU model and driver are required")
    report={"schema":"zarc-studio.webgpu-device-observation/1","sourceRevision":args.revision,
            "sourceBinding":"OPERATOR_DECLARED","device":{"model":args.device,"driver":args.driver,"os":platform.platform(),"identity":"OPERATOR_DECLARED"},
            "observedAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),"renderer":None,"compute":[],"result":"NOT_COMPLETED",
            "hardwareQualification":"NOT_RUN","acceptance":"NOT RUN"}
    def download(page,button):
        with page.expect_download() as downloaded:
            button.click()
        return json.loads(downloaded.value.path().read_text(encoding="utf-8"))
    try:
        # Never pass software rendering, unsafe WebGPU, or force-adapter flags.
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None,headless=False)
            try:
                report["browserVersion"]=browser.version
                page=browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True)
                page.goto("http://127.0.0.1:4173/")
                nav=page.locator(".nav")
                nav.get_by_role("button",name="Vehicle",exact=True).click()
                page.get_by_text("Graphics observation",exact=True).click()
                button=page.get_by_role("button",name="Export graphics observation")
                expect(button).to_be_enabled(timeout=30000)
                expect(page.get_by_text(re.compile("≥60 completed frames"))).to_be_visible(timeout=30000)
                report["renderer"]=download(page,button)
                nav.get_by_role("button",name="Verification",exact=True).click()
                for _ in range(3):
                    page.get_by_role("button",name="Run WebGPU probe").click()
                    button=page.get_by_role("button",name="Export WebGPU observation")
                    expect(button).to_be_enabled(timeout=20000)
                    report["compute"].append(download(page,button))
                rendered=report["renderer"]
                functional=rendered.get("backend")=="WebGPU" and rendered.get("frames",0)>=60 and all(
                    p.get("status")=="FUNCTIONAL_PASS" and p.get("reportedFallback") is False and p.get("values")==[7,10,13,16]
                    for p in report["compute"])
                report["result"]="FUNCTIONAL_OBSERVATION_MATCHED" if functional else "FUNCTIONAL_OBSERVATION_NOT_MATCHED"
            finally:
                browser.close()
    except Exception as error:
        report["errorType"]=type(error).__name__
    with args.output.open("x",encoding="utf-8") as file:
        json.dump(report,file,indent=2);file.write("\n")
    print(report["result"])
    print("Physical hardware qualification and product acceptance require independent review; this tool does not confer either.")
    return 0 if report["result"]=="FUNCTIONAL_OBSERVATION_MATCHED" else 1

if __name__=="__main__":
    sys.exit(main())
