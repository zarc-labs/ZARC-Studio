/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// External calibration interface boundaries (mission §31). This module records
// compatibility honestly and gates physical operations. No external interface
// is consumed here: A2L support is bounded content parsing (lab/comm-a2l.mjs,
// inventory S29-05) with the legacy header sniff remaining metadata-only,
// XCP/CCP are not supported, and every physical calibration operation is
// refused with its reasons. Per §31, actual physical calibration requires
// explicit authorization, compatible hardware and safeguards — none of which
// exist in this virtual environment.
const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));

export const EXTERNAL_INTERFACES=Object.freeze([
 {interface:'A2L',support:'BOUNDED',detail:'Bounded ASAP2 content parsing and measurement/characteristic metadata extraction exists (lab/comm-a2l.mjs; FORMAT_REGISTRY declares A2L bounded parse/write, inventory S29-05 IMPLEMENTED). The legacy header/version sniff (lab/legacy-format-metadata.mjs) remains metadata-only. No live external A2L calibration session is consumed and characteristic writes to external targets are not implemented.'},
 {interface:'XCP',support:'NOT_SUPPORTED',detail:'No XCP transport, page/segment concept or measurement/calibration list consumption exists.'},
 {interface:'CCP',support:'NOT_SUPPORTED',detail:'No CCP protocol support exists.'},
 {interface:'ODX-D',support:'METADATA_ONLY',detail:'ODX/PDX DTC metadata inspection exists (diagnostics/odx_metadata.py); calibration sections are not consumed.'},
 {interface:'physical-calibration-operations',support:'GATED_DEFERRED',detail:'Refused by design: §31 requires explicit authorization, compatible hardware and safeguards, which this virtual environment does not provide.'}
]);

export function describeExternalCalibrationInterfaces(){
 return copy({schema:'zarc-studio.calibration-interface-compatibility/1',informationClass:'SYNTHETIC',
  interfaces:copy(EXTERNAL_INTERFACES),
  interpretation:'Honest compatibility record; no external calibration interface is consumed or emulated',
  acceptance:'NOT RUN'});
}

// A2L consumption hook: accepts the bounded metadata inspection result of the
// existing legacy-format sniffer and records compatibility without escalating
// it into parsed content.
export function recordA2lCompatibility(inspection){
 check(fields(inspection,['profile','format','declaredVersion','metadata','completeness','schemaValidated','sourcePreserved'])&&inspection.profile==='zarc-studio.legacy-format-metadata/1'&&inspection.format==='A2L','Expected an A2L legacy-format metadata inspection');
 check(inspection.completeness==='metadata-only'&&inspection.schemaValidated===false&&inspection.sourcePreserved===false,'A2L inspection must remain metadata-only');
 return copy({schema:'zarc-studio.a2l-compatibility-record/1',informationClass:'SYNTHETIC',
  declaredVersion:inspection.declaredVersion,completeness:'metadata-only',
  contentConsumed:false,characteristicsExtracted:false,calibrationWrites:false,
  interpretation:'A2L header metadata recorded; no A2L content was parsed or consumed',
  acceptance:'NOT RUN'});
}

// Physical calibration gate. Even an explicit authorization request is
// refused while this environment is virtual: there is no compatible hardware
// and no safeguard implementation to admit.
export function authorizePhysicalCalibrationOperation(request){
 check(request!==null&&plain(request),'Invalid physical operation request');
 return copy({schema:'zarc-studio.physical-calibration-authorization/1',informationClass:'SYNTHETIC',
  authorized:false,
  reasons:['No compatible hardware is present or admitted in this environment','No safeguard implementation exists to verify','Physical calibration is deferred by design (§31)'],
  requestAcceptedShape:true,
  interpretation:'Every physical calibration operation is refused in the virtual environment; this record is the honest refusal, not a denied-but-valid path',
  acceptance:'NOT RUN'});
}