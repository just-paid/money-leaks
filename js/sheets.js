// Slide-up panels: adding and editing entries, repayments, and the card to post.
import { h, icon, sheet, toast, buzz } from './ui.js';
import { get, set, today, exact } from './state.js';
import { removeEntry, newId } from './store.js';
import { digitsFor } from './format.js';
import { daysBetween, daysText } from './money.js';

/** A big amount with its own keypad, so the phone's keyboard never covers the screen. */
function keypad(start, onchange) {
  const cur = get().currency, digits = digitsFor(cur);
  let raw = start ? String(start / 10 ** digits) : '';
  const out = h('div', { class: 'amount', 'aria-live': 'polite' });
  const value = () => Math.round(Number(raw || 0) * 10 ** digits);
  const draw = () => {
    const decimals = raw.split('.')[1]?.length ?? 0;
    out.textContent = new Intl.NumberFormat(undefined, {
      style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: decimals, maximumFractionDigits: decimals,
    }).format(Number(raw || 0)) + (raw.endsWith('.') ? '.' : '');
    out.style.setProperty('--chars', out.textContent.length);
    out.classList.toggle('zero', !value());
    onchange(value());
  };
  const press = k => {
    let next = raw;
    if (k === 'erase') next = raw.slice(0, -1);
    else if (k === '.') next = digits && !raw.includes('.') ? (raw || '0') + '.' : raw;
    else next = (raw === '0' ? '' : raw) + k;
    if (/^0+$/.test(next)) next = '0';
    const [whole, part = ''] = next.split('.');
    if (whole.length > 10 || part.length > digits) return;
    raw = next;
    buzz();
    draw();
  };
  const key = (k, label) => h('button', { type: 'button', 'aria-label': label, onclick: () => press(k) }, k === 'erase' ? icon('erase') : k);
  const keys = h('div', { class: 'keys' }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => key(String(d))),
    digits ? key('.', 'Decimal point') : key('000'), key('0'), key('erase', 'Erase'));
  const typed = e => {
    if (e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === '.' || e.key === ',') press('.');
    else if (e.key === 'Backspace') press('erase');
    else return;
    e.preventDefault();
  };
  return { out, keys, value, draw, typed };
}

function chips(options, chosen, label, onpick) {
  const box = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  const draw = () => box.replaceChildren(...options().map(([v, text]) => h('button', {
    type: 'button', 'aria-pressed': String(v === chosen()), onclick: () => { onpick(v); buzz(); draw(); },
  }, text)));
  draw();
  return { box, draw };
}

const TITLES = { spent: 'What did you spend?', bet: 'Betting', won: 'Betting', lent: 'Money you lent', in: 'Money you got', repaid: 'Paid back' };
const HELP = 'https://www.gamblingtherapy.org/';

/** Add an entry of this kind, or edit an existing one. */
export function entrySheet(kind, entry, loan) {
  const state = get(), now = today();
  const draft = { kind, tag: entry?.tag, friend: entry?.friend ?? '', date: entry?.date ?? now };
  const thisPeriod = !entry || entry.period === state.period.id;
  const extraNames = new Set();

  sheet(entry ? 'Edit' : TITLES[kind], (close, dialog) => {
    const error = h('span', { class: 'error', role: 'alert' });
    const go = h('button', { type: 'button', class: 'btn main go', onclick: () => submit() });
    const refresh = () => {
      error.textContent = '';
      const v = pad?.value() ?? 0;
      go.disabled = !v;
      go.textContent = entry ? 'Save' : v ? `Add ${exact(v)}` : 'Add';
    };
    let pad;
    pad = keypad(entry?.amount ?? loan?.owed, refresh);
    dialog.addEventListener('keydown', e => {
      pad.typed(e);
      if (e.key === 'Enter' && !e.target.matches('button') && !go.disabled) submit();
    });

    const parts = [];
    if (draft.kind === 'spent') {
      const naming = h('input', { 'aria-label': 'Name this leak', placeholder: 'Name this leak', maxlength: 40 });
      const form = h('div', { class: 'row', hidden: true }, naming);
      naming.addEventListener('input', () => { draft.tag = naming.value.trim() || undefined; });
      const list = chips(
        () => [[undefined, 'Just spending'], ...[...new Set([...state.leakNames, ...(entry?.tag ? [entry.tag] : [])])].map(t => [t, t]), ['+', 'New leak']],
        () => (form.hidden ? draft.tag : '+'), 'Is it a leak?',
        v => {
          form.hidden = v !== '+';
          draft.tag = v === '+' ? naming.value.trim() || undefined : v;
          if (v === '+') naming.focus();
        });
      parts.push(list.box, form);
    }
    if (draft.kind === 'bet' || draft.kind === 'won') {
      parts.push(chips(() => [['bet', 'I bet'], ['won', 'I won']], () => draft.kind, 'Bet or win', v => { draft.kind = v; }).box);
    }
    if (draft.kind === 'lent') {
      const names = [...new Set(state.entries.filter(e => e.friend).map(e => e.friend))];
      const input = h('input', { 'aria-label': "Friend's name", placeholder: "Friend's name", maxlength: 60, autocomplete: 'off', value: draft.friend });
      input.addEventListener('input', () => { draft.friend = input.value; error.textContent = ''; list.draw(); });
      const list = chips(() => names.slice(-4).map(x => [x, x]), () => draft.friend, 'Friends you lent to before', v => { draft.friend = v; input.value = v; });
      parts.push(input);
      if (names.length) parts.push(list.box);
    }
    if (loan) parts.push(h('p', { class: 'muted' }, `${loan.friend} owes you ${exact(loan.owed)}.`));

    const when = h('input', { type: 'date', 'aria-label': 'Date', min: state.period.start, max: now, value: draft.date });
    when.addEventListener('change', () => {
      if (when.value >= state.period.start && when.value <= now) draft.date = when.value;
      else when.value = draft.date;
    });

    function submit() {
      const amount = pad.value();
      if (!amount) return;
      const friend = draft.friend.trim();
      if (draft.kind === 'lent' && !friend) { error.textContent = 'Who did you lend it to?'; return; }
      const loanId = entry?.loanId ?? loan?.id;
      if (draft.kind === 'repaid') {
        const l = state.entries.find(e => e.id === loanId);
        const others = state.entries.filter(e => e.loanId === loanId && e.id !== entry?.id).reduce((t, e) => t + e.amount, 0);
        if (amount > l.amount - others) { error.textContent = `They only owed ${exact(l.amount - others)}.`; return; }
      }
      if (entry?.kind === 'lent') {
        const back = state.entries.filter(e => e.loanId === entry.id).reduce((t, e) => t + e.amount, 0);
        if (amount < back) { error.textContent = `${friend} already paid back ${exact(back)}.`; return; }
      }
      const next = {
        id: entry?.id ?? newId(), period: entry?.period ?? state.period.id, date: draft.date, kind: draft.kind, amount,
        ...(draft.kind === 'spent' && draft.tag && { tag: draft.tag }),
        ...(draft.kind === 'lent' && { friend }),
        ...(draft.kind === 'repaid' && { loanId }),
      };
      const leakNames = next.tag && !state.leakNames.includes(next.tag) ? [...state.leakNames, next.tag] : state.leakNames;
      const entries = entry ? state.entries.map(e => (e.id === entry.id ? next : e)) : [...state.entries, next];
      close();
      buzz(15);
      set({ ...state, entries, leakNames }, next.tag ? 'tag:' + next.tag : next.kind === 'won' ? 'bet' : next.kind);
      toast(entry ? 'Saved' : `Added ${exact(amount)}`, () => set(state));
    }

    return [
      pad.out, ...parts,
      thisPeriod && h('label', { class: 'when' }, h('span', { class: 'muted' }, 'When'), when),
      error, pad.keys, (pad.draw(), go),
      entry && h('button', { type: 'button', class: 'btn danger', onclick: () => {
        close();
        set(removeEntry(state, entry.id));
        toast('Deleted', () => set(state));
      } }, 'Delete'),
      (kind === 'bet' || kind === 'won') && h('a', { class: 'link muted', href: HELP, target: '_blank', rel: 'noopener noreferrer' }, 'Want to cut down?'),
    ];
  });
}

/** Full-screen card with no amounts or names on it, so it is safe to screenshot. */
export function leakCard(leak) {
  const { start, payday } = get().period;
  const total = daysBetween(start, payday);
  const dialog = h('dialog', { class: 'card', 'aria-label': leak.label },
    h('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close')),
    h('div', { class: 'say' },
      h('p', { class: 'line' }, leak.key === 'lent' ? 'My friends owe me ' : `${leak.label} cost me `, h('strong', {}, daysText(leak.days))),
      h('div', { class: 'grid', 'aria-hidden': 'true' }, Array.from({ length: Math.min(total, 35) }, (_, i) =>
        h('i', { class: i < leak.days ? 'lost' : '', vars: { '--i': i, '--fill': Math.min(1, Math.max(0, leak.days - i)) } }))),
      h('p', {}, `out of ${total} days between paydays`)),
    h('p', { class: 'sign' }, 'Money Leaks'));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}



