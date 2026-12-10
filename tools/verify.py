import json, pathlib, sys, hashlib
root=pathlib.Path(__file__).resolve().parents[1]
r=json.loads((root/'requirements/register.json').read_text())['requirements']
ids=[x['id'] for x in r]; vids=[x['verification_id'] for x in r]
assert len(ids)==len(set(ids)) and len(vids)==len(set(vids))
assert all(all(x.get(k) for k in ('id','domain','statement','acceptance','verification_id','method','status','evidence')) for x in r)
assert all(x['status']=='DRAFT' and x['evidence']=='NOT RUN' for x in r)
lines=['# Generated Studio requirements','', 'Draft; no product acceptance. Edit requirements/register.json, not this publication.','', '| ID | Domain | Requirement | Acceptance | Verification | Evidence |','|---|---|---|---|---|---|']
for x in r: lines.append('| '+' | '.join(x[k].replace('|','\\|') for k in ('id','domain','statement','acceptance','verification_id','evidence'))+' |')
expected='\n'.join(lines)+'\n'; target=root/'docs/requirements.md'
if '--generate' in sys.argv: target.write_text(expected)
else: assert target.read_text()==expected, 'Publication drift'
print(f'{len(r)} unique requirements; generated publication consistent')

trace=root/"requirements/trace.json"
if trace.exists():
    records=json.loads(trace.read_text())["records"]
    assert [(x["requirement_id"],x["verification_id"],x["method"],x["evidence"]) for x in records]==[(x["id"],x["verification_id"],x["method"],x["evidence"]) for x in r], "Trace drift"
