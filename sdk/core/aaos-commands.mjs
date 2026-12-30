// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* The AAOS central-ECU command vocabulary: the VHAL property table, the two dumpsys value readers,
   the write-admission rule and the bridge argument parser. Held in `core` so the delivered reference
   bridge under `examples/aaos-central/` and the test that pins its bounds read one table instead of
   two. Pure by the layer rule: `core/` may not use Node built-ins, so nothing here opens a process,
   touches a filesystem or reaches an emulator. */

export const PROPS = Object.freeze({
  speed:{id:'0x11600207',min:0,max:45,area:0},
  temperatureSet:{id:'0x15600503',min:16,max:30},
  headlights:{id:'0x11400e00',min:0,max:1,area:0,type:'int'}
});

export function parseFloatValue(text){
  if(typeof text!=='string'||/failed to|no property|permission denied|exception|status:\s*(?:UNAVAILABLE|ERROR|[12]\b)/i.test(text))return null;
  const match=text.match(/floatValues\s*[:=]\s*\[\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i);
  if(!match)return null;const n=Number(match[1]);return Number.isFinite(n)?n:null;
}

export function parseIntValue(text){
  if(typeof text!=='string'||/failed to|no property|permission denied|exception|status:\s*(?:UNAVAILABLE|ERROR|[12]\b)/i.test(text))return null;
  const match=text.match(/int32Values\s*[:=]\s*\[\s*(-?\d+)/i);
  if(!match)return null;const n=Number(match[1]);return Number.isFinite(n)?n:null;
}

export function validateCommand(c,session,last){
  if(!c||c.schema!=='zarc.aaos.commands/1'||c.sessionId!==session||!Number.isSafeInteger(c.sequence)||c.sequence<=last||
    !Object.hasOwn(PROPS,c.property)||!Number.isFinite(c.value))return false;
  const p=PROPS[c.property];return c.value>=p.min&&c.value<=p.max&&(p.type!=='int'||Number.isInteger(c.value));
}

export function parseArgs(args){
  const options={};for(let i=0;i<args.length;i++){
    const k=args[i];if(k==='--allow-writes'){options.write=true;continue;}
    if(!['--serial','--dir','--temp-area'].includes(k)||!args[i+1])throw Error('Use --serial emulator-N --dir PATH [--temp-area N] [--allow-writes]');
    options[k.slice(2)]=args[++i];
  }
  if(!/^emulator-\d+$/.test(options.serial??'')||!options.dir||!/^\d+$/.test(options['temp-area']??'1'))throw Error('A virtual emulator serial and dedicated directory are required');
  options.area=Number(options['temp-area']??1);if(!Number.isSafeInteger(options.area)||options.area<1||options.area>65535)throw Error('Invalid temperature area');
  return options;
}
