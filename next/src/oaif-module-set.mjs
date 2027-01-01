// SPDX-License-Identifier: Apache-2.0
// Admit an entire declared module set using only its own selected contexts.
import { matchOaifDeclarationStructure, admitTimingDocument } from "./oaif-timing.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { admitComposition } from "./oaif-composition.mjs";
import { admitInteractions } from "./oaif-interactions.mjs";
import { admitRepresentations } from "./oaif-representations.mjs";
import { admitValueDocument } from "./oaif-value-document.mjs";
import { admitMeasurementDocument } from "./oaif-measurement-document.mjs";
import { admitDomainCatalog } from "./oaif-domain-catalog.mjs";
import { canonicalArtifactText } from "./oaif-artifact-identity.mjs";
import { OAIFValueError } from "./oaif-values.mjs";

export function admitModuleSet(document, schemas, isIntegerToken) {
  if (!matchOaifDeclarationStructure(document,schemas["module-set"],Object.values(schemas))) return "SCHEMA";
  const library=document.semanticLibrary, timing=document.timing;
  let outcome=admitSemanticLibrary(library,schemas["semantic-library"]);
  if (outcome!=="ADMIT") return outcome;
  for (const [member,admit] of [
    ["composition",d=>admitComposition(d,library,schemas)],
    ["timing",d=>admitTimingDocument(d,schemas.timing)],
    ["interaction",d=>admitInteractions(d,library,schemas,isIntegerToken,timing)],
    ["representations",d=>admitRepresentations(d,library,schemas,isIntegerToken)],
  ]) {
    if (Object.hasOwn(document,member)) {
      outcome=admit(document[member]);
      if (outcome!=="ADMIT") return outcome;
    }
  }
  const context={semanticLibrary:library};
  if (timing!==undefined) context.timing=timing;
  if (Object.hasOwn(document,"values")) {
    outcome=admitValueDocument({format:schemas["value-document"].properties.format.const,...context,entries:document.values},schemas,isIntegerToken);
    if (outcome!=="ADMIT") return outcome;
  }
  if (Object.hasOwn(document,"measurements")) {
    outcome=admitMeasurementDocument({format:schemas["measurement-document"].properties.format.const,...context,measurements:document.measurements},schemas);
    if (outcome!=="ADMIT") return outcome;
  }
  if (Object.hasOwn(document,"domainCatalog")) {
    const catalog=document.domainCatalog;
    outcome=admitDomainCatalog(catalog,schemas,isIntegerToken);
    if (outcome!=="ADMIT") return outcome;
    const matches=catalog.libraries.map(x=>x.document).filter(x=>x.library===library.library&&x.version===library.version);
    try {
      if (matches.length!==1||canonicalArtifactText(matches[0],isIntegerToken)!==canonicalArtifactText(library,isIntegerToken)) {
        return "MODULE_CATALOG_LIBRARY";
      }
    } catch (error) {
      if (error instanceof OAIFValueError) return "MODULE_CATALOG_LIBRARY";
      throw error;
    }
  }
  return "ADMIT";
}
