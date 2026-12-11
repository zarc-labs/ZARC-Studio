/* Error taxonomy for the headless core. Codes are stable strings so that a
   caller, a log reader and a test can agree without parsing prose. */
export const CODES=Object.freeze({
 INVALID_INPUT:'invalid-input',UNSUPPORTED_VERSION:'unsupported-version',LIMIT_EXCEEDED:'limit-exceeded',
 UNKNOWN_IDENTIFIER:'unknown-identifier',CONFLICT:'conflict',CANCELLED:'cancelled',INTERNAL:'internal'});
const CATALOGUE=new Set(Object.values(CODES));
export class StudioError extends Error{
 constructor(code,message,details){
  if(!CATALOGUE.has(code))throw new TypeError('Unknown error code: '+code);
  if(typeof message!=='string'||!message.trim())throw new TypeError('StudioError requires a message');
  super(message);this.name='StudioError';this.code=code;this.details=details===undefined?null:details;
 }
}
export const isStudioError=value=>value instanceof StudioError;
export const codeOf=value=>isStudioError(value)?value.code:CODES.INTERNAL;
export function describe(value){
 if(isStudioError(value))return value.code+': '+value.message;
 if(value instanceof Error)return CODES.INTERNAL+': '+value.message;
 return CODES.INTERNAL+': '+String(value);
}
export function fail(code,message,details){throw new StudioError(code,message,details)}
export function expect(condition,code,message,details){if(!condition)fail(code,message,details)}
