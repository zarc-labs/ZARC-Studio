# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""Reproduce candidate and retained repository checks. Not a release decision."""
import argparse
import hashlib
import socket
import urllib.request
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

ROOT=Path(__file__).resolve().parents[2]
NEXT=ROOT/"next"
BROWSER=("accessibility","advanced","environment","genesis","native-build","parity","recovery","cutover")
LIMITATIONS=("Exit codes and source identity only; test skips remain visible in local logs. "
             "Not the consolidated CI pilot, independent review, dependency admission, physical hardware "
             "qualification, native provider acceptance, WCAG conformance or legacy cutover authorization.")

def git(*args):
    try:
        return subprocess.check_output(["git","-C",str(ROOT),*args],stderr=subprocess.DEVNULL,text=True,timeout=20).strip()
    except (OSError,subprocess.SubprocessError):
        return None

def digest(path):
    if not path.is_file():
        return None
    h=hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda:stream.read(65536),b""):
            h.update(chunk)
    return h.hexdigest()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path,required=True,help="New evidence directory outside the checkout")
    parser.add_argument("--candidate-only",action="store_true",help="Run candidate checks even without a complete Git checkout")
    parser.add_argument("--base",default="origin/pre-main",help="Existing dependency-gate comparison ref")
    args=parser.parse_args()
    output=args.output.resolve()
    if output==ROOT or ROOT in output.parents or output.exists():
        parser.error("--output must be a new directory outside the repository")
    output.mkdir(parents=True)
    revision=git("rev-parse","HEAD")
    git_root=git("rev-parse","--show-toplevel")
    clean=git("status","--porcelain","--untracked-files=normal")
    full=bool(revision and git_root and Path(git_root).resolve()==ROOT and clean=="")
    report={"schema":"zarc-studio.candidate-verification/1","revision":revision if full else None,
            "sourceBinding":"CLEAN_GIT_CHECKOUT" if full else "UNBOUND_OR_DIRTY",
            "checks":[],"limitations":LIMITATIONS,"acceptance":"NOT RUN",
            "candidateDependencies":{name:{"sha256":digest(NEXT/name),"tracked":bool(full and git("ls-files","--","next/"+name))} for name in ("package.json","package-lock.json")}}
    def save():
        (output/"verification.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    def record(name,command,cwd,timeout=1800):
        log=output/(name+".log")
        row={"id":name,"command":command,"cwd":str(cwd.relative_to(ROOT)),"result":"NOT_RUN","exitCode":None,"log":log.name}
        report["checks"].append(row)
        start=time.monotonic()
        try:
            with log.open("wb") as stream:
                result=subprocess.run(command,cwd=cwd,stdout=stream,stderr=subprocess.STDOUT,timeout=timeout,check=False)
            row.update(exitCode=result.returncode,result="EXIT_ZERO" if result.returncode==0 else "FAILED")
        except (OSError,subprocess.TimeoutExpired) as error:
            row.update(result="NOT_COMPLETED",error=type(error).__name__)
        row["elapsedSeconds"]=round(time.monotonic()-start,2)
        save()
        print(name,row["result"],flush=True)
        return row["result"]=="EXIT_ZERO"
    def omitted(name,reason):
        report["checks"].append({"id":name,"result":"NOT_RUN","reason":reason});save()
    npm=shutil.which("npm.cmd" if os.name=="nt" else "npm") or "npm"
    if not args.candidate_only and not full:
        omitted("repository-and-candidate","A clean full Git checkout is required; no release range was evaluated.")
        return 2
    if not args.candidate_only:
        record("root-javascript",[npm,"test"],ROOT)
        record("register",[sys.executable,"tools/verify.py"],ROOT)
        record("root-python",[sys.executable,"-B","-m","unittest","discover","-s","tests","-p","test_*.py","-v"],ROOT)
        for fixture in ("nested-docking-browser-test","assistant-browser-fixture"):
            record(fixture,[sys.executable,"-B",f"tests/{fixture}.py"],ROOT)
        record("dependency-record-gate",["node","tools/dependency-change-gate.mjs","--base",args.base,"--head",revision,"--json"],ROOT)
    else:
        omitted("repository","Candidate-only requested")
    record("candidate-dependency-inventory",["node","tools/dependency-review.mjs"],NEXT)
    record("candidate-localization-inventory",["node","tools/locale-inventory.mjs"],NEXT)
    record("candidate-unit",[npm,"test"],NEXT)
    built=record("candidate-build",[npm,"run","build"],NEXT)
    if built:
        # Do not silently use a pre-existing server or an unrestricted source host.
        # All journeys run on the same hardened React build entrypoint used by the cutover smoke.
        local=("127.0.0.1",4173)
        try:
            with socket.socket() as check:
                check.bind(local)
        except OSError:
            omitted("candidate-browser","Cannot bind private trusted host port 4173; no existing server was reused")
        else:
            with (output/"candidate-host.log").open("wb") as host_log:
                host=subprocess.Popen(["node","tools/serve.mjs","--port","4173"],cwd=NEXT,stdout=host_log,stderr=subprocess.STDOUT)
                try:
                    ready=False
                    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
                    for _ in range(50):
                        if host.poll() is not None: break
                        try:
                            with opener.open("http://127.0.0.1:4173/",timeout=1) as response:
                                ready=response.status==200 and bool(response.headers.get("Content-Security-Policy")) and b"data-next-workbench" in response.read(65536)
                        except OSError:
                            pass
                        if ready: break
                        time.sleep(.2)
                    if not ready or host.poll() is not None:
                        omitted("candidate-browser","Hardened React host failed to launch")
                    else:
                        for name in BROWSER:
                            path="tests/browser_"+name.replace("-","_")+"_smoke.py"
                            record("browser-"+name,[sys.executable,path],NEXT,180)
                finally:
                    if host.poll() is None:
                        host.terminate()
                        try: host.wait(timeout=15)
                        except subprocess.TimeoutExpired: host.kill();host.wait()
    else:
        omitted("candidate-browser","Candidate production build did not complete successfully")
    omitted("physical-webgpu","Requires a separately observed supported physical device")
    omitted("native-provider-qualification","Requires authorized real host and admitted provider inputs")
    omitted("dependency-admission","Requires owner-authored exact revision-bound decision; no decision created")
    omitted("legacy-cutover","Requires complete comparative parity, independent review and approved entrypoint changes")
    if full and (git("rev-parse","HEAD")!=revision or git("status","--porcelain","--untracked-files=normal")!=""):
        report["sourceBinding"]="CHANGED_DURING_RUN"
        save()
        return 2
    save()
    # The program never grants release. Nonzero when an attempted check failed
    # or the browser journey could not be run.
    return 0 if all(row["result"]=="EXIT_ZERO" for row in report["checks"] if row["id"] not in {"repository","physical-webgpu","native-provider-qualification","dependency-admission","legacy-cutover"}) else 1

if __name__=="__main__":
    sys.exit(main())
