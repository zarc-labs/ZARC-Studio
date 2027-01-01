// SPDX-License-Identifier: Apache-2.0
// Supported by the native Node host; admission only, not a deployment action.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { admitBytes, OAIF_RELEASE } from "../next/src/oaif-admission.mjs";
try {
  const {values,positionals}=parseArgs({allowPositionals:true,options:{
    "contract-directory":{type:"string"},library:{type:"string"},timing:{type:"string"},help:{type:"boolean"}
  }});
  if (values.help) {
    console.log("Usage: node tools/oaif-native-admit.mjs DOCUMENT --contract-directory PATH [--library PATH] [--timing PATH]");
  } else {
    if (positionals.length!==1||!values["contract-directory"]) throw new Error("Expected one document and --contract-directory");
    const bytes=readFileSync(positionals[0]);
    const outcome=admitBytes(bytes,values["contract-directory"],{
      libraryBytes:values.library?readFileSync(values.library):undefined,
      timingBytes:values.timing?readFileSync(values.timing):undefined
    });
    console.log(JSON.stringify({release:OAIF_RELEASE.version,commit:OAIF_RELEASE.commit,
      sourceSha256:createHash("sha256").update(bytes).digest("hex"),outcome,
      scope:"document admission only; no product acceptance"}));
    process.exitCode=outcome==="ADMIT"?0:1;
  }
} catch(error) {
  console.error("Native admission unavailable:",error.message);
  process.exitCode=2;
}
