// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Progressive enhancement of the existing workbench. All actions delegate to
// the admitted application controls; this module owns no engineering state.
export const PRIMARY_WORKSPACES = Object.freeze(['vehicle', 'architecture', 'simulation', 'measurement', 'diagnostics', 'requirements']);
export const OTHER_WORKSPACES = Object.freeze(['hardware', 'software', 'verification', 'project', 'assistant']);

export function mountCockpit(document) {
  const byId = id => document.getElementById(id);
  const nav = byId('nav');
  const top = document.querySelector('.topbar');
  const tools = top?.querySelector('.top-actions');
  const viewport = byId('vehicleViewport');
  const view = byId('vehicleView');
  if (!nav || !top || !tools || !viewport || !view || byId('cockpitNavigation')) return () => {};
  const create = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const button = (label, action) => {
    const el = create('button', '', label);
    el.type = 'button';
    el.addEventListener('click', action);
    return el;
  };
  const bar = create('nav', 'cockpit-navigation');
  bar.id = 'cockpitNavigation';
  bar.setAttribute('aria-label', 'Workspace navigation');
  const primary = create('div', 'cockpit-primary');
  const more = create('details', 'cockpit-more');
  const summary = create('summary', '', 'More workspaces');
  const menu = create('div', 'cockpit-menu');
  more.append(summary, menu);
  bar.append(primary, more);
  top.after(bar);
  const entries = new Map();
  for (const id of [...PRIMARY_WORKSPACES, ...OTHER_WORKSPACES]) {
    const entry = button(id, () => {
      nav.querySelector('[data-page-id="' + id + '"]')?.click();
      more.open = false;
    });
    entry.dataset.workspace = id;
    entries.set(id, entry);
    (PRIMARY_WORKSPACES.includes(id) ? primary : menu).append(entry);
  }
  const syncNav = () => {
    for (const [id, entry] of entries) {
      const original = nav.querySelector('[data-page-id="' + id + '"]');
      if (!original) { entry.disabled = true; continue; }
      entry.disabled = original.disabled;
      entry.textContent = original.textContent;
      const active = original.getAttribute('aria-current') === 'page';
      if (active) entry.setAttribute('aria-current', 'page');
      else entry.removeAttribute('aria-current');
    }
    const active = menu.querySelector('[aria-current="page"]');
    summary.classList.toggle('cockpit-active', Boolean(active));
  };
  const advanced = button('Workspace tools', () => {
    const open = document.body.classList.toggle('cockpit-tools-open');
    advanced.setAttribute('aria-pressed', String(open));
    document.defaultView.dispatchEvent(new Event('resize'));
  });
  advanced.id = 'cockpitTools';
  advanced.setAttribute('aria-pressed', 'false');
  tools.append(advanced);
  const strip = create('div', 'cockpit-view-strip');
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Vehicle display mode');
  const caption = create('span', 'cockpit-view-caption', 'Display');
  strip.append(caption);
  const viewButtons = new Map();
  for (const [value, label] of [['xray', 'X-ray'], ['solid', 'Exterior'], ['network', 'Network'], ['wireframe', 'Wireframe']]) {
    if (![...view.options].some(option => option.value === value)) continue;
    const item = button(label, () => {
      view.value = value;
      view.dispatchEvent(new Event('change', { bubbles: true }));
      syncViews();
    });
    viewButtons.set(value, item);
    strip.append(item);
  }
  const syncViews = () => {
    for (const [value, item] of viewButtons) item.setAttribute('aria-pressed', String(view.value === value));
  };
  view.addEventListener('change', syncViews);
  viewport.before(strip);
  const observer = new MutationObserver(syncNav);
  observer.observe(nav, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-current', 'disabled'] });
  syncNav();
  syncViews();
  document.body.classList.add('cockpit-ready');
  return () => {
    observer.disconnect();
    view.removeEventListener('change', syncViews);
    bar.remove(); advanced.remove(); strip.remove();
    document.body.classList.remove('cockpit-ready', 'cockpit-tools-open');
  };
}

if (typeof document !== 'undefined') mountCockpit(document);
