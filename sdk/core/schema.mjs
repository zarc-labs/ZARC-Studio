import {CODES,StudioError,fail} from './errors.mjs';

/* Versioned document contracts. A document is admitted only when its name and
   integer version are registered, and it reaches a newer version only through
   a registered step. There is no best-effort upgrade: an unregistered version
   is refused, which is what keeps a silently reinterpreted file out of the
   project. */
/**
 * Versioned document contracts. A document is admitted only when its name and
 * integer version are registered, and it reaches a newer version only through
 * a registered step. There is no best-effort upgrade: an unregistered version
 * is refused, which keeps a silently reinterpreted file out of the project.
 */
const NAME=/^[a-z][a-z0-9-]{1,39}$/;
/**
 * Registry of named, versioned document schemas. Each version may carry a
 * `validate` function (admission check) and a `step` function (one-version
 * migration upgrade).
 */
export class SchemaRegistry{
 constructor(){this.schemas=new Map()}
 /**
  * Register one version of a named schema.
  * @param {string} name — lower-case kebab-case schema name.
  * @param {number} version — positive integer version.
  * @param {object} [options]
  * @param {Function} [options.validate] — returns true to admit, or a string reason to refuse.
  * @param {Function} [options.step] — migrates a document from `version` to `version+1`.
  * @returns {this}
  */
 register(name,version,{validate,step}={}){
  if(!NAME.test(String(name||'')))fail(CODES.INVALID_INPUT,'Schema name must be lower-case kebab-case',{name});
  if(!Number.isInteger(version)||version<1)fail(CODES.INVALID_INPUT,'Schema version must be a positive integer',{version});
  if(validate!==undefined&&typeof validate!=='function')fail(CODES.INVALID_INPUT,'validate must be a function');
  if(step!==undefined&&typeof step!=='function')fail(CODES.INVALID_INPUT,'step must be a function');
  const known=this.schemas.get(name)||new Map();
  if(known.has(version))fail(CODES.CONFLICT,'Schema '+name+' version '+version+' is already registered');
  known.set(version,{validate:validate||null,step:step||null});this.schemas.set(name,known);
  return this;
 }
 /** Return the sorted list of registered versions for a named schema. */
 versions(name){
  const known=this.schemas.get(name);
  if(!known)fail(CODES.UNKNOWN_IDENTIFIER,'Unknown schema '+name,{name});
  return [...known.keys()].sort((left,right)=>left-right);
 }
 /** Return the latest registered version for a named schema. */
 latest(name){const all=this.versions(name);return all[all.length-1]}
 /**
  * Admit a document at a specific version. Runs the registered validator
  * if one exists.
  * @param {string} name — registered schema name.
  * @param {number} version — integer version to admit.
  * @param {object} document — payload to validate and return.
  * @returns {object} the admitted document.
  */
 admit(name,version,document){
  const known=this.schemas.get(name);
  if(!known)fail(CODES.UNKNOWN_IDENTIFIER,'Unknown schema '+name,{name});
  const entry=known.get(version);
  if(!entry)fail(CODES.UNSUPPORTED_VERSION,'Unsupported '+name+' version '+JSON.stringify(version),{name,version,supported:[...known.keys()]});
  if(entry.validate){const verdict=entry.validate(document);if(verdict!==true)fail(CODES.INVALID_INPUT,'Invalid '+name+' document: '+String(verdict),{name,version})}
  return document;
 }
 /* Upgrade one version at a time so that every intermediate step is a
    registered function, not an implicit assumption about the gap. Validate
    the source and every produced document, including a no-op migration. */
 /**
  * Migrate a document from its current version to a target version, one
  * registered step at a time. Each intermediate is validated.
  * @param {string} name — registered schema name.
  * @param {object} document — document with an integer `version` field.
  * @param {number} target — destination version.
  * @returns {{ document: object, from: number, to: number, applied: number[] }}
  */
 migrate(name,document,target){
  const known=this.schemas.get(name);
  if(!known)fail(CODES.UNKNOWN_IDENTIFIER,'Unknown schema '+name,{name});
  let current=document&&document.version;
  if(!Number.isInteger(current))fail(CODES.INVALID_INPUT,name+' document has no integer version');
  if(!known.has(current))fail(CODES.UNSUPPORTED_VERSION,'Unsupported '+name+' version '+current,{name,version:current});
  if(!known.has(target))fail(CODES.UNSUPPORTED_VERSION,'Unsupported '+name+' target version '+target,{name,version:target});
  if(target<current)fail(CODES.CONFLICT,name+' cannot be downgraded from '+current+' to '+target);
  const from=current;
  let working=this.admit(name,current,document),applied=[];
  while(current<target){
   const entry=known.get(current);
   if(!entry||!entry.step)fail(CODES.UNSUPPORTED_VERSION,'No migration step for '+name+' '+current+' to '+(current+1),{name,from:current});
   if(!known.has(current+1))fail(CODES.UNSUPPORTED_VERSION,'Unregistered intermediate '+name+' version '+(current+1),{name,version:current+1});
   let next;
   try{next=entry.step(working)}catch(error){throw new StudioError(CODES.CONFLICT,'Migration of '+name+' from '+current+' failed',{name,from:current,reason:error instanceof Error?error.message:String(error)})}
   if(!next||next.version!==current+1)fail(CODES.INTERNAL,'Migration step for '+name+' '+current+' did not produce version '+(current+1));
   working=this.admit(name,current+1,next);current=next.version;applied.push(current);
  }
  return{ document:working, from, to:target, applied};
 }
}
/** Shared global schema registry instance. */
export const schemas=new SchemaRegistry();
