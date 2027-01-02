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
        def export_project():
            with page.expect_download() as download:
                page.locator("header").get_by_role("button",name="Export",exact=True).click()
            return json.loads(download.value.path().read_text())
        declared=export_project()
        page.get_by_text("Vehicle inspection overlays",exact=True).click()
        page.get_by_label("X-ray body").check()
        page.get_by_label("Exploded body offset (m)").press("End")
        page.get_by_label("Body part isolation").select_option(index=1)
        page.get_by_label("Declared link overlay").select_option("network")
        page.get_by_label("Body section plane").select_option("z")
        page.get_by_label("Section offset (m)").fill("0.5")
        inspection=page.get_by_role("region",name="Controller inspection")
        first,second=declared["ecus"][:2]
        inspection.get_by_label("Selected controller").select_option(second["id"])
        expect(nav.locator(".selected")).to_have_text(second["name"])
        inspection.get_by_text("Declared controller distance",exact=True).click()
        inspection.get_by_label("From controller").select_option(first["id"])
        inspection.get_by_label("To controller").select_option(second["id"])
        import math
        expected=math.dist(first["xyz"],second["xyz"])
        expect(inspection.get_by_role("status")).to_have_text(f"{expected:.3f} m (declared coordinate separation)")
        assert export_project()==declared
        page.get_by_role("button",name="Reset inspection overlays").click()
        expect(page.get_by_label("X-ray body")).not_to_be_checked()
        expect(page.get_by_label("Body section plane")).to_have_value("off")
        page.get_by_text("Vehicle inspection overlays",exact=True).click()
        print("PASS: body overlays, section, controller identity and declared distance; exported configuration unchanged")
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
        print("PASS: localized scene labels, RTL, mocked native workspace inspection, confirmed CAS save, apply and stale revision refusal")
        # Same-origin typed transport fixture, deliberately not a physical run.
        scope={"workspaceId":"workspace-test","projectId":"host-project","sessionGeneration":1}
        profile={"id":"native-service","mode":"native-host","origin":"test-only-protocol-fixture"}
        report={"version":1,"profile":profile["id"],"mode":profile["mode"],"origin":profile["origin"],
                "sourceRevision":"b"*40,"studioRevision":"c"*40,"providerSha256":"d"*64,"acceptance":"NOT RUN",
                "frames":[{"sequence":0,"controller_epoch":1,"guest_epoch":1,"session":True,"snapshot":True,
                           "availability_mask":3,"service_available":True,"restarts":0,"service_expiries":0}],
                "omissionReason":None}
        host={"started":False,"interrupted":False,"runs":0}
        def operation(status):
            return {"id":"operation-test",**scope,"sequence":1,"status":status,"progress":None,
                    "cancellable":status=="running","diagnostics":[]}
        def route_api(route):
            request=route.request
            path=request.url.split("/api/v1/")[-1]
            body=request.post_data_json if request.method=="POST" else None
            def reply(value,status=200):route.fulfill(status=status,json=value)
            if path=="session":return reply({"version":1,"scope":scope,"profiles":[profile]})
            if path=="runtime-recovery/list":
                return reply({"version":1,"operations":[{"operationId":"operation-test","profileId":profile["id"],"status":"succeeded","cleanupPending":False,"reportAvailable":True}] if host["started"] else []})
            if path=="runtime-recovery/attach":
                return reply({"version":1,"operationId":"operation-test","profileId":profile["id"],"subscription":"subscription-test"})
            if path=="observe":
                if not host["interrupted"]:
                    host["interrupted"]=True
                    return reply({},503)
                return reply({"operation":operation("succeeded"),"cleanupPending":False,"cancelRequested":False,"report":report})
            assert path=="invoke"
            method,req=body["method"],body["request"]
            if method=="providerCapabilities":
                data={"provider":{"id":profile["id"],"version":"1.0.0","health":"ok","authorization":{"state":"granted","grantId":"test-grant"},"capabilities":["run-batch","observe","cancel"],"unsupported":[]}}
            elif method=="startOperation":
                host["runs"]+=1
                host["started"]=True
                data={"operation":operation("running")}
            elif method=="subscribeOperation":data={"subscription":"subscription-test"}
            elif method=="unsubscribeOperation":data={"removed":True}
            else:raise AssertionError(method)
            return reply({"protocolVersion":req["protocolVersion"],"requestId":req["requestId"],**scope,"ok":True,"data":data})
        page.route("**/api/v1/**",route_api)
        nav.get_by_role("button",name="Simulation",exact=True).click()
        runtime=page.get_by_role("region",name="Authorized native runtime")
        run=runtime.get_by_role("button",name="Run native",exact=True)
        expect(run).to_be_disabled()
        runtime.get_by_label("Operator token").fill("a"*64)
        runtime.get_by_role("button",name="Connect",exact=True).click()
        expect(run).to_be_enabled()
        expect(runtime.get_by_label("Operator token")).to_have_value("")
        run.click()
        expect(runtime.get_by_role("status").filter(has_text="Observation interrupted")).to_be_visible(timeout=15000)
        expect(runtime.get_by_role("button",name="Export observed result")).to_have_count(0)
        runtime.get_by_role("button",name="Retry observation").click()
        expect(runtime.get_by_role("status").filter(has_text="succeeded · settled")).to_be_visible()
        with page.expect_download() as downloaded:
            runtime.get_by_role("button",name="Export observed result").click()
        assert json.loads(downloaded.value.path().read_text())==report
        expect(runtime.get_by_role("button",name="Inspect admitted measurement")).to_be_disabled()
        runtime.get_by_role("button",name="Disconnect",exact=True).click()
        expect(run).to_be_disabled()
        expect(runtime.get_by_role("button",name="Export observed result")).to_have_count(0)
        runtime.get_by_label("Operator token").fill("a"*64)
        runtime.get_by_role("button",name="Connect",exact=True).click()
        runtime.get_by_text("Retained operation",exact=True).first.click()
        runtime.get_by_role("button",name="Reattach",exact=True).click()
        expect(runtime.get_by_role("button",name="Export observed result")).to_be_visible(timeout=15000)
        assert host["runs"]==1
        assert not errors,errors
        print("PASS: native protocol fixture connection, run, interrupted observation, explicit retry, retained export, disconnect and reattach without repeat execution")
        browser.close()

if __name__=="__main__":
    run()
