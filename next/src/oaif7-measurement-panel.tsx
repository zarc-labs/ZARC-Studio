// SPDX-License-Identifier: Apache-2.0
import {useRef,useState} from 'react';
import {measurementRelease,loadMeasurements,exportMeasurements,changeMeasurementUnit,compareMeasurements,compatibleMeasurementUnits,measurementPage} from './oaif7-measurements.mjs';

type MeasurementDocument = ReturnType<typeof loadMeasurements>;
type MeasurementIdentity = {id:string};
type Unit = {id:string;symbol:string};
type MeasurementRow = {id:string;quantity:string;quality:string;clock?:string;ticks?:string;value:string;unit:string;uncertainty:string};
function save(name:string,content:BlobPart){
  const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const link=document.createElement('a'); link.href=url; link.download=name; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function OAIF7MeasurementPanel(){
  const [document,setDocument]=useState<MeasurementDocument|null>(null);
  const [error,setError]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0);
  const [selected,setSelected]=useState(''),[unit,setUnit]=useState('');
  const [reference,setReference]=useState<string[]>([]),[candidate,setCandidate]=useState<string[]>([]);
  const [report,setReport]=useState<ReturnType<typeof compareMeasurements>|null>(null);
  const file=useRef<HTMLInputElement>(null),generation=useRef(0);

  async function load(f:File){
    const ticket=++generation.current;
    setDocument(null); setReport(null); setReference([]); setCandidate([]); setSelected(''); setUnit(''); setPage(0); setQuery(''); setError('');
    try{
      const next=loadMeasurements(new Uint8Array(await f.arrayBuffer()));
      if(ticket!==generation.current)return;
      setDocument(next); setSelected(next.measurements[0]?.id??''); setUnit(next.measurements[0]?.unit??'');
    }catch(e){if(ticket===generation.current)setError(String(e));}
  }
  function perform(fn:()=>void){try{fn();setError('');}catch(e){setError(String(e));}}
  const view=document?measurementPage(document,page,query):null;
  const measurements:MeasurementIdentity[]=document?.measurements??[];
  const units:Unit[]=document?compatibleMeasurementUnits(document,selected):[];
  return <section className="panel" aria-label="OAIF 7 measurement document">
    <h2>OAIF {measurementRelease} — exact measurement documents</h2>
    <p className="note">Offline engineering data; exact values and nominal ticks. No live acquisition or physical qualification.</p>
    <input hidden ref={file} type="file" accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void load(f)}}/>
    <div className="panel-actions"><button onClick={()=>file.current?.click()}>Import OAIF measurement JSON</button>
      <button disabled={!document} onClick={()=>document&&perform(()=>save('oaif-measurement.json',new Uint8Array(exportMeasurements(document))))}>Export current document</button></div>
    {error&&<p role="alert">{error}</p>}
    {document&&view&&<>
      <label>Filter measurements<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
      <p role="status">{view.total} matching measurements · Page {view.page+1} of {view.pages}</p>
      <div style={{overflowX:'auto'}}><table><thead><tr><th>Measurement</th><th>Quantity</th><th>Quality</th><th>Clock</th><th>Tick</th><th>Value</th><th>Unit</th><th>Uncertainty</th></tr></thead>
      <tbody>{view.rows.map((row:MeasurementRow)=><tr key={row.id}><td>{row.id}</td><td>{row.quantity}</td><td>{row.quality}</td><td>{row.clock}</td><td>{row.ticks}</td><td>{row.value}</td><td>{row.unit}</td><td>{row.uncertainty}</td></tr>)}</tbody></table></div>
      <div className="panel-actions"><button disabled={view.page===0} onClick={()=>setPage(view.page-1)}>Previous</button><button disabled={view.page+1===view.pages} onClick={()=>setPage(view.page+1)}>Next</button></div>
      <h3>Convert units</h3>
      <div className="panel-actions">
        <label>Measurement<select value={selected} onChange={e=>{const id=e.target.value;setSelected(id);setUnit(document.measurements.find((row:MeasurementIdentity)=>row.id===id)?.unit??'')}}>{measurements.map(row=><option key={row.id} value={row.id}>{row.id}</option>)}</select></label>
        <label>Target unit<select value={unit} onChange={e=>setUnit(e.target.value)}>{units.map(row=><option key={row.id} value={row.id}>{row.id} · {row.symbol}</option>)}</select></label>
        <button disabled={!selected||!unit} onClick={()=>perform(()=>{setDocument(changeMeasurementUnit(document,selected,unit));setReport(null)})}>Apply exact conversion</button>
      </div>
      <h3>Compare selected series</h3>
      <p className="note">Both series must share the declared quantity, frame and clock. Select samples explicitly; no interpolation is performed.</p>
      <div className="panel-actions">
        <label>Reference samples<select multiple size={5} value={reference} onChange={e=>{setReference(Array.from(e.target.selectedOptions,option=>option.value));setReport(null)}}>{measurements.map(row=><option key={row.id} value={row.id}>{row.id}</option>)}</select></label>
        <label>Candidate samples<select multiple size={5} value={candidate} onChange={e=>{setCandidate(Array.from(e.target.selectedOptions,option=>option.value));setReport(null)}}>{measurements.map(row=><option key={row.id} value={row.id}>{row.id}</option>)}</select></label>
        <button disabled={!reference.length||!candidate.length} onClick={()=>{setReport(null);perform(()=>setReport(compareMeasurements(document,reference,candidate)))}}>Compare exact ticks</button>
      </div>
      {report&&<><p role="status">{report.counts.compared} compared · {report.counts.referenceAbsent} reference missing · {report.counts.candidateAbsent} candidate missing</p><button onClick={()=>save('oaif-measurement-comparison.json',JSON.stringify(report,null,2))}>Export comparison</button><pre className="wrap-pre">{JSON.stringify(report.counts,null,2)}</pre></>}
    </>}
  </section>;
}
