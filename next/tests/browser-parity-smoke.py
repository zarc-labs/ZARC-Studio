# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Focused candidate layout, local source, and read-only cockpit workflows."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright,expect

def recording():
    identity={"version":1,"workspaceId":"fixture-workspace","projectId":"fixture-project","sessionGeneration":1,"sessionId":"fixture-session","providerId":"fixture-provider","mode":"synthetic"}
    definitions=[{"namespace":"fixture","schemaVersion":1,"localId":name,"sourceId":"controller","clockDomain":"simulation","type":"number","unit":"m/s","min":0,"max":100,"staleAfterMs":None} for name in ("speed","brake")]
    def event(sequence,index,quality,value):
        d=definitions[index]
        return {"version":1,"identity":identity,"sequence":sequence,"timestamp":{"clockDomain":"simulation","timeMs":sequence*100},"type":"signal","payload":{"schema":"zarc-studio.measurement/1","signalKey":json.dumps([d[k] for k in ("namespace","schemaVersion","localId","sourceId","clockDomain")],separators=(",",":")),"quality":quality,"value":value}}
    return {"schema":"zarc-studio.measurement-recording/1","identity":identity,"provenance":{"providerVersion":"1.0.0","sourceRevision":None,"artifactSha256":None,"origin":"Fictional browser regression fixture"},"catalog":definitions,"capacity":8,"dropped":0,"droppedSignals":0,"events":[event(0,0,"valid",42),event(1,1,"valid",10),event(2,1,"missing",None)]}

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None,headless=True)
    page=browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True)
    page.on("dialog",lambda d:d.accept())
    page.goto("http://127.0.0.1:4173/")
    nav=page.get_by_role("complementary",name="Engineering workspaces")
    nav.get_by_role("button",name="Software",exact=True).click()
    source=page.get_by_role("region",name="Local source workbench")
    editor=source.get_by_role("textbox",name="Scratch source")
    editor.fill("int foo;")
    source.get_by_label("New source filename").fill("second.h")
    source.get_by_role("button",name="Add scratch document").click()
    editor.fill("int foo; foo;")
    source.get_by_label("Find text").fill("foo")
    source.get_by_label("Replace with").fill("bar")
    source.get_by_role("button",name="Preview replacement",exact=True).click()
    apply=source.get_by_role("button",name="Apply preview",exact=True)
    expect(apply).to_be_enabled()
    editor.fill("int foo; foo; // changed")
    expect(apply).to_be_disabled()
    source.get_by_role("button",name="Preview replacement",exact=True).click()
    apply.click()
    expect(editor).to_have_value("int bar; bar; // changed")
    source.get_by_label("Source document name").select_option("example.c")
    expect(editor).to_have_value("int bar;")
    with page.expect_download() as downloaded:source.get_by_role("button",name="Export source").click()
    assert downloaded.value.path().read_text()=="int bar;"
    source.get_by_role("button",name="Undo last edit").click()
    expect(editor).to_have_value("int foo;")
    source.get_by_label("Source document name").select_option("second.h")
    expect(editor).to_have_value("int foo; foo; // changed")
    print("PASS: multi-document scratch, stale preview refusal, exact replacement and export")

    preferences=page.locator(".workspace-preferences")
    preferences.locator("summary").click()
    layout=page.get_by_role("region",name="Named workspace layouts")
    preferences.get_by_label("Text size").select_option("150")
    preferences.get_by_label("High contrast").check()
    layout.get_by_label("Layout name").fill("Review layout")
    layout.get_by_role("button",name="Save layout").click()
    expect(layout.get_by_label("Saved layout")).to_have_value("Review layout")
    with page.expect_download() as downloaded:layout.get_by_role("button",name="Export current layout").click()
    layout_data=json.loads(downloaded.value.path().read_text())
    assert layout_data["view"]=="Software" and layout_data["textScale"]==150 and layout_data["contrast"] is True
    page.reload()
    preferences.locator("summary").click()
    layout.get_by_label("Saved layout").select_option("Review layout")
    layout.get_by_role("button",name="Restore",exact=True).click()
    expect(nav.get_by_role("button",name="Software",exact=True)).to_have_attribute("aria-current","page")
    expect(preferences.get_by_label("Text size")).to_have_value("150")
    expect(preferences.get_by_label("High contrast")).to_be_checked()
    # Test that saved preferences don't inadvertently retain scratch.
    expect(source.get_by_role("textbox",name="Scratch source")).to_have_value("")
    preferences.get_by_label("Text size").select_option("100")
    print("PASS: named layout save, export, reload/restore and configuration-only boundary")
    nav.get_by_role("button",name="Measurement",exact=True).click()
    with page.expect_file_chooser() as chooser:page.get_by_role("button",name="Import canonical JSON / CSV").click()
    chooser.value.set_files({"name":"fictional.json","mimeType":"application/json","buffer":json.dumps(recording()).encode()})
    cockpit=page.get_by_role("region",name="Declared SDV signal bindings")
    expect(cockpit).to_be_visible()
    cockpit.get_by_label("Binding identifier").fill("test-speed")
    cockpit.get_by_label("Binding label").fill("Speed gauge")
    cockpit.get_by_label("Widget").select_option("gauge")
    cockpit.get_by_role("button",name="Create declared binding").click()
    expect(cockpit.get_by_role("meter",name="Speed gauge")).to_be_visible()
    expect(cockpit.locator("article").first).to_contain_text("42")
    cockpit.get_by_label("Binding identifier").fill("test-brake")
    cockpit.get_by_label("Binding label").fill("Brake readout")
    cockpit.get_by_label("Signal",exact=True).select_option(index=1)
    cockpit.get_by_label("Widget").select_option("readout")
    cockpit.get_by_role("button",name="Create declared binding").click()
    expect(cockpit.locator("article").nth(1)).to_contain_text("missing")
    with page.expect_download() as downloaded:cockpit.get_by_role("button",name="Export cockpit layout").click()
    exported=json.loads(downloaded.value.path().read_text())
    assert len(exported["bindings"])==2 and exported["catalog"]==recording()["catalog"]
    cockpit.get_by_role("button",name="Remove Speed gauge").click()
    expect(cockpit.get_by_role("meter",name="Speed gauge")).to_have_count(0)
    with page.expect_file_chooser() as chooser:cockpit.get_by_role("button",name="Import cockpit layout").click()
    chooser.value.set_files({"name":"cockpit.json","mimeType":"application/json","buffer":json.dumps(exported).encode()})
    expect(cockpit.get_by_role("meter",name="Speed gauge")).to_be_visible()
    exported["catalog"][0]["unit"]="km/h"
    with page.expect_file_chooser() as chooser:cockpit.get_by_role("button",name="Import cockpit layout").click()
    chooser.value.set_files({"name":"stale-cockpit.json","mimeType":"application/json","buffer":json.dumps(exported).encode()})
    expect(cockpit.get_by_role("alert")).to_contain_text("definitions differ")
    expect(cockpit.get_by_role("meter",name="Speed gauge")).to_be_visible()
    preferences.locator("summary").click() if preferences.get_attribute("open") is None else None
    preferences.locator("select").first.select_option("de")
    expect(page.locator("html")).to_have_attribute("lang","de")
    expect(page.get_by_role("region",name="Deklarierte SDV-Signalbindungen")).to_be_visible()
    print("PASS: read-only gauge, missing sample, exact portable import/export, mismatch refusal, localized controls")
    browser.close()
