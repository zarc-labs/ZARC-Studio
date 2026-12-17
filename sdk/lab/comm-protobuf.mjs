/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual Protocol Buffers codec for bounded message encoding/decoding.
// Implements varint, length-delimited, and fixed-width field types.
// Bounded subset: no conformance claim for full protobuf specification.
// All encoding/decoding is in-memory with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// Protobuf wire types.
export const WIRE_TYPES=Object.freeze({
 VARINT:0, // int32, int64, uint32, uint64, sint32, sint64, bool, enum
 FIXED64:1, // fixed64, sfixed64, double
 LENGTH_DELIMITED:2, // string, bytes, embedded messages
 START_GROUP:3, // groups (deprecated)
 END_GROUP:4, // groups (deprecated)
 FIXED32:5 // fixed32, sfixed32, float
});

/** Encode a varint (protobuf base 128 encoding). */
export function encodeVarint(value){
 check(Number.isSafeInteger(value)&&value>=0,'Value must be a non-negative safe integer');
 const bytes=[];
 let v=value;
 do{
  let byte=v&0x7f;
  v>>>=7;
  if(v>0) byte|=0x80;
  bytes.push(byte);
 }while(v>0);
 return Object.freeze({schema:'zarc-studio.protobuf-varint/1',interpretation:'protobuf varint encoding',
  value,bytes:copy(bytes),byteCount:bytes.length});
}

/** Decode a varint from bytes. */
export function decodeVarint({bytes,offset=0}){
 check(Array.isArray(bytes),'Bytes must be an array');
 check(Number.isSafeInteger(offset)&&offset>=0,'Invalid offset');
 let value=0;
 let shift=0;
 let pos=offset;
 while(pos<bytes.length){
  const byte=bytes[pos];
  value|=(byte&0x7f)<<shift;
  pos++;
  if((byte&0x80)===0) break;
  shift+=7;
  if(shift>63) throw new TypeError('Varint too long');
 }
 return Object.freeze({schema:'zarc-studio.protobuf-varint/1',interpretation:'protobuf varint decoding',
  value,bytesConsumed:pos-offset});
}

/** Encode a field tag (field number + wire type). */
export function encodeFieldTag({fieldNumber,wireType}){
 check(Number.isSafeInteger(fieldNumber)&&fieldNumber>0,'Invalid field number');
 check(Object.values(WIRE_TYPES).includes(wireType),'Invalid wire type');
 return encodeVarint((fieldNumber<<3)|wireType);
}

/** Decode a field tag. */
export function decodeFieldTag({bytes,offset=0}){
 const tag=decodeVarint({bytes,offset});
 const fieldNumber=tag.value>>>3;
 const wireType=tag.value&0x07;
 return Object.freeze({schema:'zarc-studio.protobuf-field-tag/1',interpretation:'protobuf field tag decoding',
  fieldNumber,wireType,bytesConsumed:tag.bytesConsumed});
}

/** Encode a protobuf message from a field map. */
export function encodeMessage({fields}){
 check(fields&&typeof fields==='object','Fields must be an object');
 const bytes=[];

 for(const [fieldName,fieldValue] of Object.entries(fields)){
  // Field name format: "fieldNumber:type" or just field number as string.
  const parts=fieldName.split(':');
  const fieldNumber=parseInt(parts[0],10);
  check(Number.isSafeInteger(fieldNumber)&&fieldNumber>0,'Invalid field number');

  const wireType=parts[1]?wireTypeFromTypeName(parts[1]):WIRE_TYPES.VARINT;

  // Encode tag.
  const tag=encodeFieldTag({fieldNumber,wireType});
  bytes.push(...tag.bytes);

  // Encode value based on wire type.
  if(wireType===WIRE_TYPES.VARINT){
   const varint=encodeVarint(fieldValue);
   bytes.push(...varint.bytes);
  }else if(wireType===WIRE_TYPES.FIXED32){
   // Fixed 32-bit (little-endian).
   const buf=new Uint8Array(4);
   new DataView(buf.buffer).setUint32(0,fieldValue,true);
   bytes.push(...Array.from(buf));
  }else if(wireType===WIRE_TYPES.FIXED64){
   // Fixed 64-bit (little-endian).
   const buf=new Uint8Array(8);
   const view=new DataView(buf.buffer);
   view.setUint32(0,fieldValue>>>0,true);
   view.setUint32(4,Math.floor(fieldValue/0x100000000),true);
   bytes.push(...Array.from(buf));
  }else if(wireType===WIRE_TYPES.LENGTH_DELIMITED){
   // Length-delimited (string or bytes).
   const dataBytes=typeof fieldValue==='string'?new TextEncoder().encode(fieldValue):
    fieldValue instanceof Uint8Array?fieldValue:new Uint8Array(fieldValue);
   const length=encodeVarint(dataBytes.length);
   bytes.push(...length.bytes);
   bytes.push(...Array.from(dataBytes));
  }
 }

 return Object.freeze({schema:'zarc-studio.protobuf-message/1',interpretation:'protobuf message encoding',
  fieldCount:Object.keys(fields).length,
  bytes:copy(bytes),byteCount:bytes.length});
}

/** Decode a protobuf message from bytes. */
export function decodeMessage({bytes}){
 check(Array.isArray(bytes),'Bytes must be an array');
 const fields=[];
 let offset=0;

 while(offset<bytes.length){
  // Decode field tag.
  const tag=decodeFieldTag({bytes,offset});
  offset+=tag.bytesConsumed;

  const {fieldNumber,wireType}=tag;

  if(wireType===WIRE_TYPES.VARINT){
   const varint=decodeVarint({bytes,offset});
   offset+=varint.bytesConsumed;
   fields.push({fieldNumber,wireType,value:varint.value});
  }else if(wireType===WIRE_TYPES.FIXED32){
   check(offset+4<=bytes.length,'Incomplete fixed32 field');
   const value=new DataView(new Uint8Array(bytes.slice(offset,offset+4)).buffer).getUint32(0,true);
   offset+=4;
   fields.push({fieldNumber,wireType,value});
  }else if(wireType===WIRE_TYPES.FIXED64){
   check(offset+8<=bytes.length,'Incomplete fixed64 field');
   const view=new DataView(new Uint8Array(bytes.slice(offset,offset+8)).buffer);
   const low=view.getUint32(0,true);
   const high=view.getUint32(4,true);
   const value=high*0x100000000+low;
   offset+=8;
   fields.push({fieldNumber,wireType,value});
  }else if(wireType===WIRE_TYPES.LENGTH_DELIMITED){
   const length=decodeVarint({bytes,offset});
   offset+=length.bytesConsumed;
   check(offset+length.value<=bytes.length,'Incomplete length-delimited field');
   const data=bytes.slice(offset,offset+length.value);
   offset+=length.value;
   // Try to decode as UTF-8 string.
   let stringValue=null;
   try{
    stringValue=new TextDecoder().decode(new Uint8Array(data));
   }catch(e){
    // Not valid UTF-8; keep as bytes.
   }
   fields.push({fieldNumber,wireType,value:stringValue!==null?stringValue:copy(data)});
  }else{
   // Unknown wire type; skip or error.
   throw new TypeError(`Unsupported wire type ${wireType}`);
  }
 }

 return Object.freeze({schema:'zarc-studio.protobuf-message/1',interpretation:'protobuf message decoding',
  fieldCount:fields.length,
  fields:copy(fields)});
}

/** Map protobuf type names to wire types. */
function wireTypeFromTypeName(typeName){
 switch(typeName){
  case 'int32':case 'int64':case 'uint32':case 'uint64':
  case 'sint32':case 'sint64':case 'bool':case 'enum':
   return WIRE_TYPES.VARINT;
  case 'fixed64':case 'sfixed64':case 'double':
   return WIRE_TYPES.FIXED64;
  case 'string':case 'bytes':case 'message':
   return WIRE_TYPES.LENGTH_DELIMITED;
  case 'fixed32':case 'sfixed32':case 'float':
   return WIRE_TYPES.FIXED32;
  default:
   return WIRE_TYPES.VARINT;
 }
}

/** Convert JSON object to protobuf-compatible field map. */
export function jsonToFieldMap({json,schema}){
 check(json&&typeof json==='object','JSON must be an object');
 check(schema&&typeof schema==='object','Schema must be an object');
 const fields={};
 for(const [fieldName,value] of Object.entries(json)){
  const fieldSchema=schema[fieldName];
  check(fieldSchema,'Field not in schema: '+fieldName);
  const fieldNumber=fieldSchema.number;
  const typeName=fieldSchema.type||'uint32';
  fields[`${fieldNumber}:${typeName}`]=value;
 }
 return Object.freeze({schema:'zarc-studio.protobuf-field-map/1',interpretation:'JSON to protobuf field map',
  fields:copy(fields)});
}

/** Convert protobuf field map back to JSON. */
export function fieldMapToJson({decodedMessage,schema}){
 check(decodedMessage&&decodedMessage.schema==='zarc-studio.protobuf-message/1','Invalid decoded message');
 check(schema&&typeof schema==='object','Schema must be an object');
 const json={};
 // Build reverse lookup: fieldNumber -> {name,type}
 const reverseSchema={};
 for(const [fieldName,fieldSchema] of Object.entries(schema)){
  reverseSchema[fieldSchema.number]={name:fieldName,type:fieldSchema.type||'uint32'};
 }
 for(const field of decodedMessage.fields){
  const schemaInfo=reverseSchema[field.fieldNumber];
  if(schemaInfo){
   json[schemaInfo.name]=field.value;
  }
 }
 return Object.freeze({schema:'zarc-studio.protobuf-json/1',interpretation:'protobuf to JSON',
  json:copy(json)});
}