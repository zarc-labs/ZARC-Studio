// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {compareDraft,draftReport,historicalDraft,impactDraft,projectTrace} from "../../requirements/draft-model.mjs";
/** Compose domain analyses without changing controlled baseline or imported history. */
export function buildDraftAnalysis(draft,baseline,filters,selected,revision){
 const trace=projectTrace(draft,baseline,filters);
 return {scope:"LOCAL DECLARATIONS ONLY",acceptance:"NOT RUN",report:draftReport(draft),trace,impact:selected&&draft.records.some(r=>r.id===selected)?impactDraft(draft,selected):null,comparison:compareDraft(historicalDraft(draft,revision),draft),comparedFrom:revision};
}
