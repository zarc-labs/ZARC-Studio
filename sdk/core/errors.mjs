// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Error taxonomy for the headless core. Codes are stable strings so that a
   caller, a log reader and a test can agree without parsing prose. */

/**
 * Stable error codes used across the headless core and every boundary.
 * Each code is a kebab-case string that travels in diagnostics and responses.
 * @readonly
 * @enum {string}
 */
export const CODES=Object.freeze({
 INVALID_INPUT:'invalid-input',UNSUPPORTED_VERSION:'unsupported-version',LIMIT_EXCEEDED:'limit-exceeded',
 UNKNOWN_IDENTIFIER:'unknown-identifier',CONFLICT:'conflict',CANCELLED:'cancelled',INTERNAL:'internal'});
const CATALOGUE=new Set(Object.values(CODES));
/**
 * Typed error that carries a stable {@link CODES} code, a human-readable
 * message and an optional details payload.
 */
export class StudioError extends Error{
 constructor(code,message,details){
  if(!CATALOGUE.has(code))throw new TypeError('Unknown error code: '+code);
  if(typeof message!=='string'||!message.trim())throw new TypeError('StudioError requires a message');
  super(message);this.name='StudioError';this.code=code;this.details=details===undefined?null:details;
 }
}
/**
 * @param {unknown} value
 * @returns {boolean} true when the value is a {@link StudioError}.
 */
export const isStudioError=value=>value instanceof StudioError;
/** Extract the error code from a caught value; non-StudioError values return {@link CODES.INTERNAL}. */
export const codeOf=value=>isStudioError(value)?value.code:CODES.INTERNAL;
/**
 * Produce a human-readable `code: message` description of a caught value.
 * Non-StudioError values are reported as `internal: <message>`.
 * @param {unknown} value
 * @returns {string}
 */
export function describe(value){
 if(isStudioError(value))return value.code+': '+value.message;
 if(value instanceof Error)return CODES.INTERNAL+': '+value.message;
 return CODES.INTERNAL+': '+String(value);
}
/** Throw a {@link StudioError} with the given code, message and optional details. */
export function fail(code,message,details){throw new StudioError(code,message,details)}
/** Assert a condition; throw a {@link StudioError} when it is false. */
export function expect(condition,code,message,details){if(!condition)fail(code,message,details)}
