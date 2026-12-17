// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Read-only live DOM inventory. A discovered control is not a passed test.
export function snapshotControls(root = document) {
  const selector = 'button,input,select,textarea,summary,dialog,canvas,a[href],[role],[contenteditable=true],[tabindex]';
  const roles = new Set(['button','checkbox','combobox','dialog','grid','gridcell','link','listbox','menu','menuitem','menuitemcheckbox','menuitemradio','option','radio','radiogroup','scrollbar','searchbox','separator','slider','spinbutton','switch','tab','tablist','textbox','tree','treeitem']);
  const seen = new Set(), controls = [];
  const clean = value => String(value ?? '').replace(/\s+/g,' ').trim().slice(0,160);
  function visit(scope) {
    for (const element of scope.querySelectorAll(selector)) {
      if (seen.has(element)) continue;
      seen.add(element);
      const tag = element.localName, role = element.getAttribute('role');
      if (!element.matches('button,input,select,textarea,summary,dialog,canvas,a[href],[contenteditable=true],[tabindex]') && !roles.has(role)) continue;
      const view = element.ownerDocument.defaultView, style = view.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const visible = element.getClientRects().length > 0 && style.visibility !== 'hidden' && style.visibility !== 'collapse';
      const page = element.closest('[data-page]')?.getAttribute('data-page') ?? null;
      const dialog = element.closest('dialog,[role=dialog]');
      const labelRefs = (element.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
      const label = clean(element.getAttribute('aria-label') || labelRefs.map(id => scope.getElementById?.(id)?.textContent ?? '').join(' ') || Array.from(element.labels ?? [], label => label.textContent).join(' ') || (['button','summary','a'].includes(tag) ? element.textContent : '') || element.getAttribute('title'));
      controls.push({ordinal:controls.length,id:element.id||null,tag,role:role||null,type:element.getAttribute('type'),workspace:page,dialog:dialog?.id||null,labelCandidate:label||null,visible,disabled:element.matches(':disabled')||element.closest('[aria-disabled=true]')!==null,tabIndex:element.tabIndex,rect:{x:Math.round(rect.x),y:Math.round(rect.y),width:Math.round(rect.width),height:Math.round(rect.height)},functionalResult:'NOT_RUN'});
    }
    for (const element of scope.querySelectorAll('*')) if (element.shadowRoot) visit(element.shadowRoot);
  }
  visit(root);
  return {classification:'live DOM discovery only; labels are candidates; no input values retained',controls,acceptance:'NOT_RUN'};
}
