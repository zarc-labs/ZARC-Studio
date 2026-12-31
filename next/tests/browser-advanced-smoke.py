# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Focused production browser scene authoring and mocked native bridge journey.

No actual native filesystem session or hardware GPU qualification is implied.
"""
import json
import os
import shutil
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:4173/"
MOCK_BRIDGE = """(() => {
 let workspace=null, sha=null, saves=0;
 const revision=()=>({version:1,state:workspace?'VALID':'MISSING',sha256:sha});
 const result=(changed=null,durability=null)=>({...revision(),workspace,changed,durability});
 window.zarcNativeWorkspace={
  read:async()=>structuredClone(result()),
  revision:async()=>revision(),
  save:async(expected,text)=>{if(expected!==sha)throw Error('CAS refused');saves++;workspace=JSON.parse(text);sha=String(saves).padStart(64,'0');return structuredClone(result(true,'FILE_AND_DIRECTORY_SYNCED'))},
  restore:async()=>{throw Error('Unexpected restore')},
  selectionRead:async()=>({version:1,selection:null}),
  selectionPublish:async()=>{throw Error('Unexpected publication')}
 };
 window.mockNativeState=()=>({saves,workspace:structuredClone(workspace)});
 window.mockNativeExternalRevision=()=>{sha='f'.repeat(64)};
})()"""

def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("ZARC_TEST_CHROMIUM") or shutil.which("chromium") or None,headless=True)
        page = browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True)
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.on("dialog",lambda dialog:dialog.accept())
        page.add_init_script(MOCK_BRIDGE)
        page.goto(URL)
        nav=page.locator(".nav")
        nav.get_by_role("button",name="Vehicle",exact=True).click()
        expect(page.locator("canvas.viewport")).to_be_visible(timeout=30000)
        page.get_by_role("button",name="Hide body geometry").click()
        page.get_by_label("Object name",exact=True).fill("Viewport proof")
        page.get_by_role("button",name="Add object",exact=True).click()
        scene=page.get_by_role("region",name="Interactive scene transforms")
        scene.get_by_label("Scene object",exact=True).select_option(label="Viewport proof · box-1")
        expect(scene.get_by_label("Position X",exact=True)).to_be_visible()
        # The default engineering camera and root at origin project the red
        # translation axis 47 px left of canvas center at this fixed viewport.
        canvas=page.locator("canvas.viewport")
        canvas.scroll_into_view_if_needed()
        page.wait_for_timeout(1500)
        box=canvas.bounding_box()
        x=box["x"]+box["width"]/2-47
        y=box["y"]+box["height"]/2
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x-60,y,steps=12)
        page.mouse.up()
        expect(scene.get_by_label("Position X",exact=True)).not_to_have_value("0")
        scene.get_by_label("Position X",exact=True).fill("3")
        scene.get_by_label("Position Y",exact=True).fill("1")
        def export_project():
            with page.expect_download() as download:
                page.locator("header").get_by_role("button",name="Export",exact=True).click()
            return json.loads(download.value.path().read_text())
        def entity(project):
            return next(e for e in project["scene"]["entities"] if e["name"]=="Viewport proof")
        before=entity(export_project())
        assert before["position"] != [3,1,0],before
        scene.get_by_role("button",name="Apply scene transform").click()
        after=entity(export_project())
        assert after["position"][:2]==[3,1],after
        page.locator("header").get_by_role("button",name="Undo",exact=True).click()
        assert entity(export_project())==before
        page.locator("header").get_by_role("button",name="Redo",exact=True).click()
        assert entity(export_project())==after
        page.get_by_text("Graphics observation",exact=True).click()
        export_graphics=page.get_by_role("button",name="Export graphics observation")
        expect(export_graphics).to_be_visible(timeout=30000)
        with page.expect_download() as download:
            export_graphics.click()
        report=json.loads(download.value.path().read_text())
        assert report["frames"]>=1 and report["hardwareQualification"]=="NOT RUN",report
        print("PASS: pointer gizmo, numeric staged scene transform, export, undo/redo; observed renderer",report["backend"],report["frames"])
        # New translated controls update after lazy catalog admission.
        page.locator(".workspace-preferences summary").click()
        picker=page.locator(".workspace-preferences select").first
        picker.select_option("de")
        expect(page.locator("html")).to_have_attribute("lang","de")
        expect(scene.get_by_role("heading",name="Interaktive Szenentransformation")).to_be_visible()
        picker.select_option("ar")
        expect(page.locator("html")).to_have_attribute("dir","rtl")
        expect(scene.get_by_role("heading",name="تحويلات المشهد التفاعلية")).to_be_visible()
        picker.select_option("en")
        expect(page.locator("html")).to_have_attribute("lang","en")
        nav.get_by_role("button",name="Project",exact=True).click()
        native=page.get_by_role("region",name="Trusted native workspace")
        expect(native.get_by_role("button",name="Inspect native workspace")).to_be_visible()
        assert page.evaluate("window.mockNativeState().saves")==0
        native.get_by_role("button",name="Inspect native workspace").click()
        expect(native.get_by_text("MISSING · —",exact=True)).to_be_visible()
        native.get_by_role("button",name="Save stored project",exact=True).click()
        expect(native.get_by_text("Native configuration read-back confirmed",exact=False)).to_be_visible()
        assert page.evaluate("window.mockNativeState().saves")==1
        native.get_by_role("button",name="Apply reviewed native workspace").click()
        expect(page.get_by_text("Native workspace configuration restored",exact=True)).to_be_visible()
        # Applying a workspace starts a new session and invalidates the old review.
        native.get_by_role("button",name="Inspect native workspace").click()
        expect(native.get_by_role("button",name="Apply reviewed native workspace")).to_be_enabled()
        page.evaluate("window.mockNativeExternalRevision()")
        native.get_by_role("button",name="Apply reviewed native workspace").click()
        expect(native.get_by_role("alert")).to_contain_text("revision changed")
        expect(native.get_by_role("button",name="Save stored project",exact=True)).to_be_disabled()
        assert page.evaluate("window.mockNativeState().saves")==1
        assert not errors,errors
        print("PASS: localized scene labels, RTL, mocked native workspace inspection, confirmed CAS save, apply and stale revision refusal")
        browser.close()

if __name__=="__main__":
    run()
