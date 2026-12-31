// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// Mechanical candidate localization inventory, not translation quality review.
import ts from "typescript";
import {readdirSync,readFileSync} from "node:fs";
import {join,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {candidateCatalogs} from "../src/candidate-locales.mjs";
import {localeCodes} from "../../studio/i18n-locales.mjs";
const root=fileURLToPath(new URL("../src/",import.meta.url));
const catalogs=Object.fromEntries(await Promise.all(localeCodes.map(async locale=>[locale,{...(await import("../../studio/i18n-"+locale+".mjs")).catalog,...candidateCatalogs[locale]}])));
function* files(dir){for(const item of readdirSync(dir,{withFileTypes:true})){const path=join(dir,item.name);if(item.isDirectory())yield* files(path);else if(item.isFile()&&/\.tsx?$/.test(item.name))yield path}}
const references=[],literalReview=[];
for(const path of files(root)){
 const source=readFileSync(path,"utf8"),ast=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,path.endsWith("tsx")?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 const location=node=>({file:relative(root,path),line:ast.getLineAndCharacterOfPosition(node.getStart(ast)).line+1});
 function visit(node){
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==="t"&&node.arguments.length&&ts.isStringLiteral(node.arguments[0]))references.push({...location(node),key:node.arguments[0].text});
  if(ts.isJsxAttribute(node)){
   const name=node.name.getText(ast),value=node.initializer;
   if(value&&ts.isStringLiteral(value)){
    if(name==="code"&&node.parent.parent.tagName?.getText(ast)==="LocaleText")references.push({...location(node),key:value.text});
    if(["aria-label","placeholder","title","alt"].includes(name)&&value.text.trim())literalReview.push({...location(node),kind:name,text:value.text});
   }
  }
  if(ts.isJsxText(node)){
   const text=node.getText(ast).trim().replace(/\s+/g," ");
   if(text&&/\p{L}/u.test(text))literalReview.push({...location(node),kind:"visible-text",text});
  }
  ts.forEachChild(node,visit);
 }
 visit(ast);
}
const keys=[...new Set(references.map(x=>x.key))].sort();
const missing=keys.flatMap(key=>localeCodes.filter(locale=>typeof catalogs[locale][key]!=="string"||!catalogs[locale][key].trim()).map(locale=>({locale,key})));
console.log(JSON.stringify({scope:"STATIC_CANDIDATE_LOCALIZATION_INVENTORY",locales:localeCodes,staticKeyReferences:references.length,uniqueStaticKeys:keys.length,missing,literalReview,limitations:"Static JSX text and selected attribute literals only. Dynamic, computed or concatenated strings and technical data are not comprehensively detected. Literal candidates can be technical identifiers and not necessarily untranslated UI. No linguistic quality or accessibility verdict."},null,2));
process.exitCode=missing.length?1:0;
