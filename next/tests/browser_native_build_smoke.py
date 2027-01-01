# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Production candidate, mocked stored-build API; no actual native build."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None,headless=True)
    page=browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True)
    context={"version":1,"scope":"STORED_CONFIGURATION","acceptance":"NOT RUN","projectBuild":True,"projectBuildMode":"HOST_COMPOSITION","workspaceSha256":"a"*64,"projectSha256":"b"*64,"sourceRevision":"c"*40,"projectIndex":0,"name":"Fixture","architecture":"zonal","kind":"EV"}
    host={"job":None,"starts":0,"cancels":0}
    def route_api(route):
        path=route.request.url.split("/api/v1/")[-1]
        def reply(value,status=200):route.fulfill(status=status,json=value)
        if path=="session":return reply({"version":1,"scope":{"workspaceId":"workspace","projectId":"project","sessionGeneration":1},"profiles":[{"id":"native-service","mode":"native-host","origin":"fixture"}]})
        if path=="project-context":return reply(context)
        if path=="project-build":return reply({"build":host["job"]})
        if path=="project-build/start":
            assert route.request.post_data_json=={k:context[k] for k in ("workspaceSha256","projectSha256","projectIndex")}
            host["starts"]+=1
            host["job"]={"version":1,"id":"build-1","state":"RUNNING","context":dict(context),"topologySha256":"d"*64,"acceptance":"NOT RUN"}
            return reply({},503)
        if path=="project-build/cancel":
            assert route.request.post_data_json=={"id":"build-1"}
            host["cancels"]+=1
            host["job"]["state"]="CANCELLED"
            return reply(host["job"])
        if path=="project-build/history":return reply({"version":1,"acceptance":"NOT RUN","records":[{"retained":"project-build-abcdef","state":"REPORT_DIGEST_MATCHED","acceptance":"NOT RUN","projectSha256":context["projectSha256"],"topologySha256":"d"*64,"reportSha256":"e"*64,"sourceRevision":context["sourceRevision"]}]})
        raise AssertionError(path)
    page.route("**/api/v1/**",route_api)
    page.on("dialog",lambda d:d.accept())
    page.goto("http://127.0.0.1:4173/")
    page.locator(".nav").get_by_role("button",name="Project",exact=True).click()
    panel=page.get_by_role("region",name="Exact stored project build")
    build=panel.get_by_role("button",name="Build stored revision")
    expect(build).to_be_disabled()
    panel.get_by_label("Operator token").fill("a"*64)
    panel.get_by_role("button",name="Connect",exact=True).click()
    expect(build).to_be_enabled()
    context["projectSha256"]="f"*64
    build.click()
    expect(panel.get_by_role("alert")).to_contain_text("changed")
    assert host["starts"]==0
    panel.get_by_role("button",name="Refresh status").click()
    expect(build).to_be_enabled()
    build.click()
    expect(panel.get_by_role("status")).to_contain_text("unconfirmed")
    expect(build).to_be_disabled()
    assert host["starts"]==1
    panel.get_by_role("button",name="Refresh status").click()
    cancel=panel.get_by_role("button",name="Cancel build")
    expect(cancel).to_be_enabled()
    cancel.click()
    expect(panel.get_by_role("status")).to_have_text("CANCELLED")
    panel.get_by_role("button",name="Retained build history").click()
    expect(panel.get_by_text("project-build-abcdef",exact=False)).to_be_visible()
    with page.expect_download() as downloaded:panel.get_by_role("button",name="Export review JSON").click()
    report=json.loads(downloaded.value.path().read_text())
    assert report["acceptance"]=="NOT RUN" and report["job"]["state"]=="CANCELLED" and host["starts"]==host["cancels"]==1
    print("PASS: stored revision refusal, uncertain start, refresh without repeated execution, cancel, retained history and export")
    browser.close()
