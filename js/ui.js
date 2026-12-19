// Small building blocks for the screens. Text is always set as text, never as HTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [name, val] of Object.entries(v)) el.style.setProperty(name, val);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const ICONS = {
  today: 'M4 18a8.5 8.5 0 1 1 16 0M12 17l4-6',
  friends: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.7-5 6-5s6 2 6 5M15.5 5.2a3 3 0 1 1 .8 5.8M17.5 14.2c2.100.5 3.500 2.200 3.500 4.800',
  history: 'M5 7h14M5 12h14M5 17h9',
  settings: 'M4 8h8M16 8h4M14 6v4M4 16h3M11 16h9M9 14v4',
  spent: 'M3 7h18v10H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  bet: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8l3.500 2.600-1.300 4.100H9.800L8.500 10.600zM12 3v5M15.500 10.600l5-1.400M14.200 14.700l3 4.200M9.800 14.700l-3 4.200M8.500 10.600l-5-1.400',
  lent: 'M4 12h11M11 8l4 4-4 4M20 5v14',
  erase: 'M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4',
  close: 'M6 6l12 12M18 6L6 18',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

export const buzz = (ms = 8) => navigator.vibrate?.(ms);
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A slide-up panel. Closes by the X, Escape, tapping outside, or dragging down. */
export function sheet(title, build) {
  const dialog = h('dialog', { class: 'sheet', tabindex: '-1', 'aria-label': title });
  const close = () => dialog.close();
  const grab = h('div', { class: 'grab' }, h('div', {}, h('h2', {}, title),
    h('button', { type: 'button', 'aria-label': 'Close', onclick: close }, icon('close'))));
  dialog.append(grab, h('div', { class: 'stack' }, build(close, dialog)));

  let from = null;
  grab.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    from = e.clientY;
    grab.setPointerCapture(e.pointerId);
    dialog.classList.add('dragging');
  });
  grab.addEventListener('pointermove', e => {
    if (from !== null) dialog.style.setProperty('--drag', Math.max(0, e.clientY - from) + 'px');
  });
  const drop = e => {
    if (from === null) return;
    const far = e.type === 'pointerup' && e.clientY - from > 90;
    from = null;
    dialog.classList.remove('dragging');
    dialog.style.removeProperty('--drag');
    if (far) close();
  };
  grab.addEventListener('pointerup', drop);
  grab.addEventListener('pointercancel', drop);

  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => setTimeout(() => dialog.remove(), 400));
  document.body.append(dialog);
  dialog.showModal();
  dialog.focus();
  return dialog;
}

export function confirmSheet(title, text, action, run) {
  sheet(title, close => [
    h('p', {}, text),
    h('button', { class: 'btn danger', type: 'button', onclick: () => { close(); run(); } }, action),
    h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'),
  ]);
}

let toastTimer;
export function toast(text, undo) {
  const box = document.getElementById('toast');
  const hide = () => box.classList.remove('show');
  box.replaceChildren(h('span', {}, text),
    undo ? h('button', { type: 'button', onclick: () => { hide(); undo(); } }, 'Undo') : h('span', { vars: { width: '10px' } }));
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, 5000);
}

/** One block per day, the last one part-filled. */
export const blocks = days => h('span', { class: 'blocks', 'aria-hidden': 'true' },
  Array.from({ length: Math.min(31, Math.ceil(days)) }, (_, i) =>
    h('i', { vars: { '--i': i, '--fill': Math.max(.12, Math.min(1, days - i)) } })));
