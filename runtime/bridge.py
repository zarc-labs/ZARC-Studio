#!/usr/bin/env python3
"""Offline, trusted-local-operator ZARC Studio runtime bridge (POSIX host).
No renderer, network listener, arbitrary commands, or synthetic fallback.
"""
# SPDX-License-Identifier: MIT
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import uuid

PIN = "9800eea6666e158f48b291eda43d99078f0bb36e"
HERE = Path(__file__).resolve().parent
LIMIT = 16 * 1024 * 1024
_IN_WORKER = False
PROVIDERS = {
    "native-core": ("NATIVE_RUNTIME_COMPONENT", ["fixed batch stimulus", "service state", "request admission", "event queue"]),
    "reference-host": ("COMPILED_REFERENCE_FIXTURE", ["21 logical roles", "fixed graph frames"]),
    "reference-socket": ("COMPILED_REFERENCE_FIXTURE", ["21 logical roles", "fixed graph frames", "local datagram transcript"]),
    "reference-qemu": ("COMPILED_REFERENCE_FIXTURE", ["three target vector verifiers", "validated emulator marker"]),
    "renode-native": ("NATIVE_FIRMWARE_FIXTURE", ["four-role batch", "validated UART observations"]),
    "qemu-native": ("NATIVE_FIRMWARE_FIXTURE", ["single-board batch", "validated UART observations"]),
}

class Failure(Exception):
    pass

class Cancelled(Failure):
    pass

class TimedOut(Failure):
    pass

def require(condition, message):
    if not condition:
        raise Failure(message)

def sha(path):
    with Path(path).open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def bounded(argv, *, cwd, timeout, env=None, cancel=None, limit=LIMIT):
    """Fixed argv supplied by bridge, drain both streams, terminate group on failure.
    POSIX only. Providers spawning independent sessions remain separately scoped.
    """
    require(os.name == "posix", "POSIX host required (Linux/WSL)")
    require(type(timeout) in (int,float) and 0 < timeout <= 3600, "invalid deadline")
    deadline = time.monotonic() + timeout
    proc = subprocess.Popen([str(x) for x in argv], cwd=cwd, env=env,
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        start_new_session=not _IN_WORKER)
    data = {"stdout":bytearray(), "stderr":bytearray()}
    try:
        with selectors.DefaultSelector() as selector:
            for name in data:
                selector.register(getattr(proc,name), selectors.EVENT_READ, name)
            while selector.get_map() or proc.poll() is None:
                if cancel and cancel():
                    raise Cancelled("execution cancelled")
                left = deadline - time.monotonic()
                if left <= 0:
                    raise TimedOut("execution deadline exceeded")
                for key,_ in selector.select(min(left,0.1)):
                    chunk = os.read(key.fd,65536)
                    if not chunk:
                        selector.unregister(key.fileobj)
                        continue
                    data[key.data].extend(chunk)
                    require(sum(map(len,data.values())) <= limit, "execution output limit exceeded")
            rc=proc.wait(timeout=max(0.01,deadline-time.monotonic()))
            require(rc == 0, "process failed (exit %d): %s" %
                (rc,bytes(data["stderr"][-4096:]).decode("utf-8","replace")))
        return bytes(data["stdout"]), bytes(data["stderr"])
    finally:
        # Even when the leader exited, terminate remaining members of its group.
        try:
            if _IN_WORKER:
                if proc.poll() is None:
                    proc.kill()
            else:
                os.killpg(proc.pid,signal.SIGKILL)
        except ProcessLookupError:
            pass
        proc.wait(timeout=5)
        proc.stdout.close()
        proc.stderr.close()

def git(root,*args):
    return bounded(["git","-C",root,*args],cwd=root,timeout=15,limit=1024*1024)[0].decode().strip()

def checkout(root, revision):
    root=Path(root).resolve(strict=True)
    require(re.fullmatch(r"[a-f0-9]{40}",revision) is not None, "exact Git revision required")
    require(Path(git(root,"rev-parse","--show-toplevel")).resolve()==root,"source must be repository root")
    require(git(root,"rev-parse","HEAD")==revision,"source revision mismatch")
    require(not git(root,"status","--porcelain","--untracked-files=all"),"source checkout must be clean")
    return root

def discovery(root,revision):
    root=checkout(root,revision)
    tools={name:shutil.which(name) for name in ("cc","clang","ld.lld","west","renode-test","qemu-system-arm","qemu-system-riscv32")}
    out={}
    for name,(origin,supported) in PROVIDERS.items():
        needed={"native-core":["cc"],"reference-host":["cc"],"reference-socket":["cc"],
            "reference-qemu":["cc","clang","ld.lld","qemu-system-arm","qemu-system-riscv32"],
            "renode-native":["west","renode-test"],"qemu-native":["west"]}[name]
        missing=[x for x in needed if not tools[x]]
        out[name]={"origin":origin,"mode":"batch","supported":supported,
            "health":"unavailable" if missing or os.name!="posix" else "unknown",
            "missing_tools":missing,"unsupported":[
                {"capability":x,"reason":"no admitted interactive provider interface"}
                for x in ("step","pause","live-stimulus","live-ecu-control")],
            "cancellable":name not in ("renode-native","qemu-native"),
            "execution_verified":False}
    return {"schema":"zarc.studio-runtime-discovery/1","revision":revision,
        "checkout":str(root),"tools":tools,"providers":out,"acceptance":"NOT RUN"}

def core_run(root,value,output):
    require(type(value) is int and 0<=value<=100,"value must be integer 0..100")
    cc=shutil.which("cc")
    require(cc is not None,"host compiler unavailable")
    cc=Path(cc).resolve()
    src=root/"src/runtime/core/src/core.c"
    header=root/"src/runtime/core/include/zarc/core.h"
    harness=HERE/"native_scenario.c"
    paths={"compiler":cc,"source":src,"header":header,"harness":harness}
    before={k:sha(p) for k,p in paths.items()}
    version=bounded([cc,"--version"],cwd=root,timeout=10)[0].decode().splitlines()[0]
    binary=output/"native-scenario"
    bounded([cc,"-std=c11","-Wall","-Wextra","-Werror","-pedantic",
        "-I",header.parent.parent,src,harness,"-o",binary],cwd=root,timeout=30)
    binary_pin=sha(binary)
    raw,err=bounded([binary,str(value)],cwd=root,timeout=10,limit=65536)
    require(not err,"unexpected scenario stderr")
    require(binary_pin==sha(binary) and before=={k:sha(p) for k,p in paths.items()},"build inputs changed")
    observations=[json.loads(line) for line in raw.splitlines()]
    expected=[
        {"event":"composed","ready":False,"services":[0,0]},
        {"event":"started","ready":True,"services":[1,1]},
        {"event":"request-admitted","value":value,"result":0,"request_id":1,"repeat":False},
        {"event":"request-repeated","repeat":True,"result":0},
        {"event":"queue-delivery","code":42,"sequence":1,"epoch":1,"timestamp_ms":12},
        {"event":"faulted","ready":False,"services":[3,3]},
        {"event":"stopped","ready":False,"services":[0,0]}]
    require(observations==expected,"native runtime observation mismatch")
    (output/"native.stdout.jsonl").write_bytes(raw)
    return {"observations":observations,"stimulus":{"request_value":value},
        "build":{"inputs_sha256":before,"binary_sha256":binary_pin,"compiler_version":version},
        "stdout_sha256":hashlib.sha256(raw).hexdigest(),
        "scope":"two logical services in one actual portable runtime process; no physical ECU or wire transport"}

def reference_run(provider,root):
    # Only import from the selected local checkout, in the isolated worker.
    from engineering.simulation.reference_topology import fingerprint
    from engineering.simulation.reference_host_campaign import run_host_campaign
    from engineering.simulation.reference_socket_campaign import run_socket_campaign, verify_delivery
    result=(run_host_campaign() if provider=="reference-host" else run_socket_campaign())
    require(fingerprint(result["record"])==result["record_sha256"],"reference envelope mismatch")
    host=result if provider=="reference-host" else result["record"]["host_run"]
    r=host["record"]
    require(fingerprint(r)==host["record_sha256"] and r["comparison"]=="MATCH"
        and r["host_execution"]=="COMPLETED" and r["acceptance"]=="NOT RUN","reference host evidence invalid")
    frames=r["host_graph"]["record"]["graph_run"]["record"]["frames"]
    require(len(frames)==24 and r["executed_role_steps"]==504
        and all(f["sequence"]==i and len(f["outputs"])==21 for i,f in enumerate(frames)),
        "reference frame inventory mismatch")
    if provider=="reference-socket":
        verify_delivery(result["record"]["delivery"],frames)
    return {"observations":frames,"provider_report":result,"scope":"compiled fixture, not production runtime or physical wire"}

def reference_qemu_run(output,config):
    from engineering.simulation.reference_qemu_campaign import run_qemu_campaign
    from engineering.simulation.reference_topology import fingerprint
    require(type(config) is dict and set(config)=={"emulator_sha256"},"exact emulator digest inventory required")
    result=run_qemu_campaign(output/"targets",config["emulator_sha256"])
    r=result["record"]
    require(fingerprint(r)==result["record_sha256"] and r["target_execution"]=="COMPLETED"
        and r["acceptance"]=="NOT RUN","reference QEMU evidence mismatch")
    executions=r["executions"]
    require(set(executions)=={"arm-m3","arm-m4","riscv32"} and
        all(v["result"]=="PASS" and v["vectors_checked"]==504 for v in executions.values()),
        "QEMU vector inventory mismatch")
    return {"observations":executions,"provider_report":result,
        "scope":"three compiled fixed-vector reference target verifiers; no live firmware control or physical acceptance"}

def firmware_run(provider,root,revision,output,config):
    from engineering.simulation.provider_session import ProviderSession
    session=ProviderSession()
    require(type(config) is dict,"provider configuration object required")
    if provider=="renode-native":
        require(set(config)=={"zephyr_workspace","variant"},"invalid Renode configuration")
        vehicle=root/"simulation/vehicle"
        cfg={"topology":json.loads((vehicle/"topology-reference.json").read_text()),
            "coverage":json.loads((vehicle/"coverage-matrix.json").read_text()),
            "source_root":root,"zephyr_workspace":config["zephyr_workspace"],
            "variant":config["variant"],"output_dir":output/"provider"}
    else:
        require(set(config) in ({"zephyr_workspace","sdk","binary"},{"zephyr_workspace","sdk","binary","board"}),
            "invalid QEMU configuration")
        cfg={**config,"source_root":root,"source_commit":revision,"output":output/"provider"}
    session.configure(provider,cfg)
    result=session.run_batch()
    report=result["batch_report"]
    require(result["state"]=="COMPLETED" and report["acceptance"]=="NOT RUN","native batch incomplete")
    if provider=="qemu-native":
        require(report["source_commit"]==revision and report["native_result"]=="PASS","QEMU report mismatch")
    return {"observations":report["observations"],"provider_report":result,
        "scope":"upstream native batch fixture; no live control or physical acceptance"}

def worker(request):
    root=checkout(request["source"],request["revision"])
    # -I drops ambient PYTHONPATH; explicitly use the trusted selected checkout.
    sys.path[:0]=[str(root/"src"),str(root)]
    output=Path(request["output"])
    name=request["provider"]
    if name=="native-core":
        result=core_run(root,request["value"],output)
    elif name in ("reference-host","reference-socket"):
        result=reference_run(name,root)
    elif name=="reference-qemu":
        result=reference_qemu_run(output,request["config"])
    else:
        result=firmware_run(name,root,request["revision"],output,request["config"])
    checkout(root,request["revision"])
    return result

def run(provider,source,revision,output,*,value=50,config=None,timeout=120,cancel=None):
    require(provider in PROVIDERS,"unsupported provider")
    require(type(timeout) is int and 1<=timeout<=3600,"timeout must be 1..3600 seconds")
    require(type(value) is int and 0<=value<=100,"invalid batch stimulus")
    require(provider=="native-core" or value==50,"stimulus unavailable for this provider")
    require(provider in ("renode-native","qemu-native","reference-qemu") or config is None,"configuration unavailable for this provider")
    require(provider not in ("renode-native","qemu-native") or cancel is None,"provider descendant cancellation not admitted")
    root=checkout(source,revision)
    output=Path(output).resolve()
    require(output!=root and root not in output.parents,"output must be outside source checkout")
    output.mkdir(parents=True,exist_ok=False)
    request={"provider":provider,"source":str(root),"revision":revision,"output":str(output),
        "value":value,"config":config}
    (output/"request.json").write_text(json.dumps(request,sort_keys=True),encoding="utf-8")
    envelope={"schema":"zarc.studio-runtime-session/1","session_id":str(uuid.uuid4()),
        "provider":provider,"source_commit":revision,"origin":PROVIDERS[provider][0],
        "mode":"batch","state":"RUNNING","health":"unknown","acceptance":"NOT RUN",
        "reverse_authority":False,"verified_observations":False}
    try:
        # Worker process group owns execution. Its nested host subprocess calls
        # are individually bounded; upstream emulators may own other groups.
        # Those providers are NOT advertised as cancellable/kill-tree verified.
        raw,err=bounded([sys.executable,"-I","-B",HERE/"bridge.py","_worker",output/"request.json"],
            cwd=output,timeout=timeout,cancel=cancel)
        result=json.loads(raw)
        require(type(result) is dict and "observations" in result,"missing provider observations")
        (output/"worker.stdout.json").write_bytes(raw)
        (output/"worker.stderr").write_bytes(err)
        envelope.update(state="COMPLETED",health="ok",verified_observations=True,result=result,
            worker_stdout_sha256=hashlib.sha256(raw).hexdigest())
    except (Exception,KeyboardInterrupt) as exc:
        envelope.update(state="CANCELLED" if isinstance(exc,(Cancelled,KeyboardInterrupt)) else
            "TIMED_OUT" if isinstance(exc,TimedOut) else "FAILED",health="unknown",
            error=str(exc)[:4096] or type(exc).__name__)
    with (output/"session.json").open("x",encoding="utf-8") as f:
        json.dump(envelope,f,sort_keys=True,indent=2,allow_nan=False)
        f.write("\n")
    return envelope

def main():
    if len(sys.argv)==3 and sys.argv[1]=="_worker":
        # Internal entry point: trusted operator only, not a network protocol.
        global _IN_WORKER
        _IN_WORKER=True
        # Keep provider/compiler stdout out of the result protocol, including child FDs.
        original=os.dup(1)
        try:
            os.dup2(2,1)
            result=worker(json.loads(Path(sys.argv[2]).read_text()))
            sys.stdout.flush()
        finally:
            os.dup2(original,1)
            os.close(original)
        print(json.dumps(result,allow_nan=False))
        return 0
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source",required=True,type=Path)
    parser.add_argument("--revision",default=PIN)
    sub=parser.add_subparsers(dest="command",required=True)
    sub.add_parser("discover")
    execute=sub.add_parser("run")
    execute.add_argument("provider",choices=PROVIDERS)
    execute.add_argument("--output",required=True,type=Path)
    execute.add_argument("--value",default=50,type=int)
    execute.add_argument("--config",type=Path)
    execute.add_argument("--timeout",default=120,type=int)
    args=parser.parse_args()
    if args.command=="discover":
        print(json.dumps(discovery(args.source,args.revision),indent=2))
        return 0
    config=json.loads(args.config.read_text()) if args.config else None
    result=run(args.provider,args.source,args.revision,args.output,value=args.value,config=config,timeout=args.timeout)
    print(json.dumps(result,indent=2))
    return 0 if result["state"]=="COMPLETED" else 1

if __name__=="__main__":
    try:
        sys.exit(main())
    except (Failure,OSError,ValueError) as exc:
        print(str(exc),file=sys.stderr)
        sys.exit(1)
