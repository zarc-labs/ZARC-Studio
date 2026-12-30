// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {ROLES,DEVICES,USE_CASES,SUPPLIERS,INPUT_RANGES,composeArchitecture,
  replaceAssemblyEcu,evaluateAssembly,exportPortableTopology} from '../lab/vehicle-composer.mjs';
export function mountComposer(lab,changed=()=>{}) {
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const root=el('details');root.className='vehicle-composer';
  root.append(el('summary','Architecture designer and ECU workbench'),
    el('p','Choose functions or devices. The designer adds required controllers, ports and connections. All components are synthetic.'));
  const group=(title,items,initial=[])=>{
    const field=el('fieldset');field.append(el('legend',title));const inputs={};
    for(const [id,name] of items){
      const label=el('label'),input=el('input');input.type='checkbox';input.checked=initial.includes(id);
      inputs[id]=input;label.append(input,document.createTextNode(' '+name));field.append(label);
    }
    return {field,values:()=>Object.keys(inputs).filter(id=>inputs[id].checked),inputs};
  };
  const cases=group('Vehicle use cases',Object.entries(USE_CASES).map(([k,v])=>[k,v.name]),['driving','lighting','climate','braking','media']);
  const devices=group('Additional sensors and devices',Object.entries(DEVICES).map(([k,v])=>[k,v.name]));
  const ecus=group('Additional ECUs',ROLES.map(k=>[k,k]));
  const makeSelect=(title,items)=>{
    const label=el('label',title+' '),s=el('select');s.setAttribute('aria-label',title);
    for(const [id,name] of items){const o=el('option',name);o.value=id;s.append(o);}label.append(s);return [label,s];
  };
  const [roleLabel,role]=makeSelect('Workbench ECU',ROLES.map(k=>[k,k]));
  const [supplierLabel,supplier]=makeSelect('ECU supplier',Object.entries(SUPPLIERS).map(([k,v])=>[k,v.name]));
  const number=(title,min,max,step,value)=>{
    const label=el('label',title+' '),input=el('input');input.type='number';input.min=min;input.max=max;
    input.step=step;input.value=value;input.setAttribute('aria-label',title);label.append(input);return [label,input];
  };
  const [gainLabel,gain]=number('Signal gain',0,2,0.1,1);
  const [offsetLabel,offset]=number('Signal offset',-10,10,0.1,0);
  const [sensorLabel,sensor]=makeSelect('Sensor input',Object.keys(INPUT_RANGES).map(k=>[k,DEVICES[k].name]));
  const [valueLabel,value]=number('Sensor value',0,45,1,1);
  const wiring=el('fieldset');wiring.append(el('legend','Peripheral connections'));
  const deviceRoles={};
  for(const [id,d] of Object.entries(DEVICES)){
    const [label,control]=makeSelect(d.name+' ECU',ROLES.map(k=>[k,k]));
    control.value=d.role;deviceRoles[id]=control;wiring.append(label);
  }
  function range(){const [lo,hi]=INPUT_RANGES[sensor.value];value.min=lo;value.max=hi;value.step=['switch','door'].includes(sensor.value)?1:0.1;value.value=Math.max(lo,Math.min(hi,Number(value.value)));}
  sensor.addEventListener('change',range);range();
  const drafts=Object.fromEntries(ROLES.map(id=>[id,{supplier:'reference',gain:1,offset:0}]));
  let editing=role.value,plan=null;
  const status=el('p');status.setAttribute('role','status');
  const preview=el('pre');preview.className='vehicle-composer-preview';preview.tabIndex=0;
  const bench=el('pre');bench.className='vehicle-composer-preview';bench.tabIndex=0;
  function save(){drafts[editing]={supplier:supplier.value,gain:Number(gain.value),offset:Number(offset.value)};}
  function load(){editing=role.value;const d=drafts[editing];supplier.value=d.supplier;gain.value=d.gain;offset.value=d.offset;}
  role.addEventListener('change',()=>{save();load();});
  const build=()=>{
    save();return composeArchitecture({useCases:cases.values(),devices:devices.values(),ecus:ecus.values(),
      deviceRoles:Object.fromEntries(Object.entries(deviceRoles).map(([id,c])=>[id,c.value])),
      suppliers:Object.fromEntries(ROLES.map(id=>[id,drafts[id].supplier])),
      tuning:Object.fromEntries(ROLES.map(id=>[id,{gain:drafts[id].gain,offset:drafts[id].offset}]))});
  };
  const action=(title,fn)=>{
    const b=el('button',title);b.type='button';b.addEventListener('click',()=>{
      try{fn();changed();}catch(e){status.textContent=e.message;}
    });return b;
  };
  function show(p){
    plan=p;preview.textContent=['Controllers',...p.nodes.map(n=>n.id+' · '+SUPPLIERS[n.supplier].name+' · '+n.ports.join(', ')),
      'Connections',...[...p.peripherals,...p.links].map(l=>l.source+' → '+l.destination+' · '+l.bus+' · '+l.signal+' ['+l.unit+']')].join('\n');
  }
  const workbench=el('fieldset');workbench.append(el('legend','ECU workbench'),roleLabel,supplierLabel,gainLabel,offsetLabel);
  workbench.append(action('Test ECU candidate',()=>{
    const p=build(),id=role.value;if(!p.nodes.some(n=>n.id===id))throw Error('Select this ECU in the architecture first');
    const inputs={[sensor.value]:Number(value.value)};
    const rows=evaluateAssembly(p,{active:[id],deviceValues:inputs});
    bench.textContent=JSON.stringify(rows,null,2);status.textContent='Candidate bench evaluated';
  }),sensorLabel,valueLabel,bench);
  const controls=el('div');controls.className='vehicle-live-controls';
  const pinLabel=el('label','ZARC source commit '),pin=el('input');pin.type='text';pin.maxLength=40;
  pin.placeholder='40 lowercase hex characters';pin.setAttribute('aria-label','ZARC source commit');pinLabel.append(pin);
  const [kindLabel,kind]=makeSelect('Vehicle kind',['EV','ICE','Hybrid','Commercial'].map(k=>[k,k]));
  const targetNote=el('p','Native export targets the existing Linux-hosted Zephyr/Nucleo Renode Ethernet campaign. The portable topology omits peripheral wiring and tuning. QEMU and Linux guest deployment are not admitted by this adapter.');
  const download=(name,data)=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  controls.append(action('Preview architecture',()=>{show(build());status.textContent='Validated candidate';}),
    action('Install architecture while off',()=>{const p=build();lab.configure(p);show(p);status.textContent='Architecture installed. Start ignition in the lab.';}),
    action('Apply live sensor input',()=>{lab.setDeviceInput(sensor.value,Number(value.value));status.textContent='Sensor input applied';}),
    action('Use reference lab',()=>{lab.clearAssembly();plan=null;preview.textContent='';status.textContent='Reference lab restored';}),
    action('Export native topology',()=>{download('zarc-portable-topology.json',exportPortableTopology(build(),pin.value.trim(),kind.value));status.textContent='Topology exported for native runner';}),
    action('Export assembly plan',()=>{download('zarc-vehicle-assembly.json',build());status.textContent='Assembly plan exported';}));
  root.append(cases.field,devices.field,ecus.field,wiring,workbench,pinLabel,kindLabel,targetNote,controls,status,preview);
  show(build());return root;
}
