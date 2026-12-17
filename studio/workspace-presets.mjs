// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Presentation presets only: never alter project data, authorization or evidence.
const definitions = Object.freeze({
  explorer: {page:'vehicle',tabs:['vehicle','architecture'],secondary:null,panels:[true,true,false]},
  student: {page:'simulation',tabs:['vehicle','simulation','measurement'],secondary:'vehicle',panels:[false,true,true]},
  engineer: {page:'architecture',tabs:['architecture','hardware','simulation','measurement','verification'],secondary:'hardware',panels:[true,true,true]},
  developer: {page:'software',tabs:['software','architecture','simulation','diagnostics'],secondary:null,panels:[true,true,false]},
  oem: {page:'requirements',tabs:['requirements','architecture','verification','project'],secondary:'verification',panels:[true,true,false]},
  executive: {page:'vehicle',tabs:['vehicle','project','verification'],secondary:null,panels:[false,false,false]}
});
export const workspacePresetIds = Object.freeze(Object.keys(definitions));
export function workspacePreset(id) {
  if (!Object.hasOwn(definitions,id)) throw new RangeError('Unknown workspace preset');
  const {page,tabs,secondary,panels}=definitions[id];
  return {version:1,page,secondary,tabs:tabs.slice(),splitDirection:'horizontal',splitRatio:50,explorer:210,inspector:248,monitorHeight:150,arrangement:'standard',panels:{explorer:panels[0],inspector:panels[1],monitor:panels[2]}};
}
